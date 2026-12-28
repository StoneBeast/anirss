'use strict';

/**
 * 本地端到端烟测：
 *   - 内置一个假 qBittorrent WebUI
 *   - 内置一个假 RSS 源（可动态加条目）
 *   - 拉起真实 anirss 服务，逐项断言追番 / 正则 / 去重 / 失败重试 / 种子提交
 *
 * 运行：node dev/smoke.js [--runtime | --entry <server/index.js>]
 */

const http = require('http');
const fs = require('fs');
const path = require('path');
const os = require('os');
const assert = require('assert');
const { parseTorrentInfo } = require('../app/server/bencode');
const { buildZip } = require('./zip-builder');
const { AuthClient } = require('./auth-helper');
const { testTarget, withTestWorkspace, freePort, launch, waitHealthy, stopService, exitCode } = require('./runtime-test-helper');

const TARGET = testTarget(process.argv.slice(2));
// All test paths and fixture ports are owned by this run. An optional
// ANIRSS_SMOKE_DATA is a parent directory, never a recursive-delete target.
let DATA_DIR, PROD_DATA_DIR, APP_PORT, QB_PORT, RSS_PORT, PROXY_PORT, PROD_PORT, APP, PROD_APP, QB;
const PNG_1PX = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');

let qbMode = 'ok'; // ok | fail | down
let rssItems = [];
const qbAdds = [];
const qbDeletes = [];
const knownHashes = new Set();
const qbTorrents = new Map();
const qbFiles = new Map();
let rssHits = 0;
let proxyHits = 0;
// 站点搜索页（/Home/Search）的行为开关：ok 正常返回 / fail 直接 500 / slow 延迟 worksDelay 毫秒
let worksMode = 'ok';
let worksDelay = 0;
let worksHits = 0;

function torrentFor(id) {
  const name = `demo-${id}`;
  const info = `d4:name${name.length}:${name}6:lengthi1024ee`;
  return Buffer.from(`d8:announce3:url4:info${info}e`, 'utf8');
}

function startServer(handler, port) {
  return new Promise((resolve, reject) => {
    const server = http.createServer(handler);
    server.once('error', reject);
    server.listen(port ?? 0, '127.0.0.1', () => resolve(server));
  });
}

function readBody(req) {
  return new Promise((resolve) => {
    const chunks = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', () => resolve(Buffer.concat(chunks)));
  });
}

function json(res, data, status) {
  const body = Buffer.from(JSON.stringify(data));
  res.writeHead(status || 200, { 'Content-Type': 'application/json', 'Content-Length': body.length });
  res.end(body);
}

function text(res, body, status, headers) {
  const buf = Buffer.from(String(body));
  res.writeHead(status || 200, {
    'Content-Type': 'text/plain; charset=utf-8',
    'Content-Length': buf.length,
    ...(headers || {}),
  });
  res.end(buf);
}

async function startQbMock() {
  return startServer(async (req, res) => {
    const u = new URL(req.url, QB);
    const p = u.pathname;

    if (p === '/api/v2/auth/login') {
      const body = (await readBody(req)).toString();
      if (qbMode === 'down') return text(res, 'Service Unavailable', 503);
      if (!body.includes('username=admin') || !body.includes('password=secret')) {
        return text(res, 'Fails.');
      }
      return text(res, 'Ok.', 200, { 'Set-Cookie': 'SID=smoke-session; HttpOnly; path=/' });
    }

    if (!String(req.headers.cookie || '').includes('SID=smoke-session')) {
      return text(res, 'Forbidden', 403);
    }
    if (qbMode === 'down') return text(res, 'Service Unavailable', 503);

    if (p === '/api/v2/app/version') return text(res, 'v5.0.2');
    if (p === '/api/v2/app/webapiVersion') return text(res, '2.11.2');
    if (p === '/api/v2/app/defaultSavePath') return text(res, '/downloads/default');
    if (p === '/api/v2/transfer/info') {
      return json(res, {
        dl_info_speed: 1024 * 1024,
        up_info_speed: 2048,
        dl_info_data: 1024 * 1024 * 100,
        up_info_data: 1024 * 1024,
        connection_status: 'connected',
      });
    }
    if (p === '/api/v2/torrents/info') {
      if (u.searchParams.has('hashes')) {
        const wanted = String(u.searchParams.get('hashes') || '').split('|').filter(Boolean);
        const out = [];
        for (const hash of wanted) {
          if (qbTorrents.has(hash)) out.push({ hash, ...qbTorrents.get(hash) });
          else if (knownHashes.has(hash)) out.push({ hash, name: 'known', size: 1, progress: 1, state: 'stalledUP', save_path: '/downloads/anime' });
        }
        return json(res, out);
      }
      return json(res, [{
        hash: 'abc123', name: 'Test Anime - 01', size: 1024 * 1024 * 500,
        progress: 0.42, dlspeed: 1024 * 1024, upspeed: 2048,
        state: 'downloading', eta: 300, save_path: '/downloads/anime',
      }]);
    }
    if (p === '/api/v2/torrents/files') {
      const hash = String(u.searchParams.get('hash') || '').toLowerCase();
      return json(res, qbFiles.get(hash) || []);
    }
    if (p === '/api/v2/torrents/delete') {
      const raw = (await readBody(req)).toString('utf8');
      const form = new URLSearchParams(raw);
      const hashes = String(form.get('hashes') || '').split('|').filter(Boolean);
      for (const hash of hashes) {
        knownHashes.delete(hash);
        qbTorrents.delete(hash);
      }
      qbDeletes.push({ hashes, deleteFiles: form.get('deleteFiles') === 'true', at: Date.now() });
      return text(res, 'Ok.');
    }
    if (p === '/api/v2/torrents/add') {
      // qB 的 multipart 文件上传需要标准 Content-Length；chunked 请求可能被拒绝
      if (!req.headers['content-length']) return text(res, 'Length Required', 411);
      const body = await readBody(req);
      const hasFile = body.includes('filename="');
      if (qbMode === 'fail') return text(res, 'Fails.');
      if (qbMode === 'reject-file' && hasFile) return text(res, 'Fails.');
      const raw = body.toString('utf8');
      let savePath = '';
      const mp = /name="savepath"\r\n\r\n([^\r]*)/.exec(raw);
      if (mp) savePath = mp[1];
      else {
        const form = new URLSearchParams(raw);
        savePath = form.get('savepath') || '';
      }
      qbAdds.push({ savePath, hasFile, size: body.length, at: Date.now() });
      return text(res, 'Ok.');
    }
    return text(res, 'Not Found', 404);
  }, QB_PORT);
}

function rssXml() {
  const items = rssItems.map((it) => `
    <item>
      <title><![CDATA[${it.title}]]></title>
      <link>http://127.0.0.1:${RSS_PORT}/post/${it.id}</link>
      <guid isPermaLink="false">mock-${it.id}</guid>
      <pubDate>${new Date(it.at).toUTCString()}</pubDate>
      <description><![CDATA[<p>Mock item ${it.id}</p>]]></description>
      <enclosure url="http://127.0.0.1:${RSS_PORT}/t/${it.id}.torrent" length="123456" type="application/x-bittorrent" />
    </item>`).join('');
  return `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0">
  <channel>
    <title>Mock Anime Feed</title>
    <link>http://127.0.0.1:${RSS_PORT}/</link>
    <description>smoke test feed</description>
    ${items}
  </channel>
</rss>`;
}

const SEARCH_EPISODES = [
  { hash: 'a'.repeat(40), subgroup: '203', title: '【字幕组A】FX战士久留美 - 01 [1080p]' },
  { hash: 'b'.repeat(40), subgroup: '71', title: '【字幕组B】FX战士久留美 - 02 [1080p]' },
  { hash: 'c'.repeat(40), subgroup: '900', title: '【字幕组C】FX战士久留美 - 03 [1080p]' },
];

// 搜索用字幕组：A 逐集 300–302MB；B 逐集 410–411MB；C 只有一份 01-12 合集 9.8GB
const SUBGROUPS = {
  203: { label: 'A', count: 3, baseMB: 300 },
  71: { label: 'B', count: 2, baseMB: 410 },
};

function subgroupXml(count, subgroupId) {
  const label = SUBGROUPS[subgroupId].label;
  const baseMB = SUBGROUPS[subgroupId].baseMB;
  const items = Array.from({ length: count }, (_, i) => `
    <item>
      <title><![CDATA[【字幕组${label}】FX战士久留美 [${String(i + 1).padStart(2, '0')}] [1080p]]]></title>
      <link>http://127.0.0.1:${RSS_PORT}/Home/Episode/${String(i + 1).padStart(40, 'a')}</link>
      <guid isPermaLink="false">sg-${subgroupId}-${i + 1}</guid>
      <pubDate>${new Date().toUTCString()}</pubDate>
      <enclosure url="http://127.0.0.1:${RSS_PORT}/t/${i + 1}.torrent" length="${(baseMB + i) * 1024 * 1024}" type="application/x-bittorrent" />
    </item>`).join('');
  return `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0"><channel>
  <title>Mikan Project - 字幕组${subgroupId}</title>
  <link>http://127.0.0.1:${RSS_PORT}/</link>
  ${items}
</channel></rss>`;
}

function batchSubgroupXml(subgroupId) {
  const size = Math.round(9.8 * 1024 * 1024 * 1024);
  return `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0"><channel>
  <title>Mikan Project - 字幕组C</title>
  <link>http://127.0.0.1:${RSS_PORT}/</link>
  <item>
    <title><![CDATA[【字幕组C】FX战士久留美 [01-12][合集] [1080p]]]></title>
    <link>http://127.0.0.1:${RSS_PORT}/Home/Episode/${'c'.repeat(40)}</link>
    <guid isPermaLink="false">sg-${subgroupId}-batch</guid>
    <pubDate>${new Date().toUTCString()}</pubDate>
    <enclosure url="http://127.0.0.1:${RSS_PORT}/t/batch.torrent" length="${size}" type="application/x-bittorrent" />
  </item>
</channel></rss>`;
}

function searchXml() {
  const items = SEARCH_EPISODES.map((e) => `
    <item>
      <title><![CDATA[${e.title}]]></title>
      <link>http://127.0.0.1:${RSS_PORT}/Home/Episode/${e.hash}</link>
      <guid isPermaLink="false">${e.hash}</guid>
      <pubDate>${new Date().toUTCString()}</pubDate>
      <enclosure url="http://127.0.0.1:${RSS_PORT}/Download/20261018/${e.hash}.torrent" length="123456" type="application/x-bittorrent" />
    </item>`).join('');
  return `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0"><channel>
  <title>Mikan Project - 搜索结果</title>
  <link>http://127.0.0.1:${RSS_PORT}/</link>
  ${items}
</channel></rss>`;
}

function emptySearchXml() {
  return `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0"><channel>
  <title>Mikan Project - 搜索结果</title>
  <link>http://127.0.0.1:${RSS_PORT}/</link>
</channel></rss>`;
}

/**
 * 站点搜索页（/Home/Search）。默认只列出 4059；老番/慢/恢复 这几个词会多出一部只存在于
 * 搜索页的「老番」9999；空番 则只有 9999（连 RSS 都是空的），用来验证「RSS 里没有、
 * 搜索页里有」的补齐逻辑。
 */
function worksPage(q) {
  const items = [];
  if (q !== '空番') {
    items.push('<div class="list"><a href="/Home/Bangumi/4059"><div class="an-text" title="FX&#x6218;&#x58EB;&#x4E45;&#x7559;&#x7F8E;">FX战士久留美</div></a></div>');
  }
  if (q !== '久留美') {
    items.push('<div class="list"><a href="/Home/Bangumi/9999"><div class="an-text" title="老番：死神（已完结）">老番：死神（已完结）</div></a></div>');
  }
  return `<!doctype html><html><head><title>Mikan Project - 搜索</title></head><body>${items.join('')}</body></html>`;
}

function oldHomePage() {
  return `<!doctype html><html><head><title>Mikan Project - 老番</title></head><body>
    <p class="bangumi-title">老番：死神（已完结）</p>
    <p class="bangumi-info">总集数：366</p>
  </body></html>`;
}

async function startRssMock() {
  return startServer((req, res) => {
    const u = new URL(req.url, `http://127.0.0.1:${RSS_PORT}`);
    if (u.pathname === '/feed' || u.pathname === '/RSS/Bangumi') {
      const sg = u.searchParams.get('subgroupid');
      if (sg === '203') return text(res, subgroupXml(3, sg), 200, { 'Content-Type': 'application/rss+xml; charset=utf-8' });
      if (sg === '71') return text(res, subgroupXml(2, sg), 200, { 'Content-Type': 'application/rss+xml; charset=utf-8' });
      if (sg === '900') return text(res, batchSubgroupXml(sg), 200, { 'Content-Type': 'application/rss+xml; charset=utf-8' });
      rssHits++;
      return text(res, rssXml(), 200, { 'Content-Type': 'application/rss+xml; charset=utf-8' });
    }
    if (u.pathname === '/RSS/Search') {
      // 「空番」模拟 RSS 里一条近期更新都没有、结果只在搜索页里的老作品
      const q = u.searchParams.get('searchStr') || '';
      return text(res, q === '空番' ? emptySearchXml() : searchXml(), 200, { 'Content-Type': 'application/rss+xml; charset=utf-8' });
    }
    if (u.pathname === '/Home/Search') {
      worksHits++;
      const q = u.searchParams.get('searchStr') || '';
      if (worksMode === 'fail') return text(res, 'boom', 500, { 'Content-Type': 'text/plain; charset=utf-8' });
      const body = worksPage(q);
      const send = () => {
        if (res.destroyed || res.writableEnded) return;
        text(res, body, 200, { 'Content-Type': 'text/html; charset=utf-8' });
      };
      if (worksMode === 'slow') return setTimeout(send, worksDelay);
      return send();
    }
    if (u.pathname === '/Home/Bangumi/9999') {
      return text(res, oldHomePage(), 200, { 'Content-Type': 'text/html; charset=utf-8' });
    }
    if (/^\/Home\/Episode\/[0-9a-f]{40}$/i.test(u.pathname)) {
      const hash = u.pathname.split('/').pop();
      const ep = SEARCH_EPISODES.find((x) => x.hash === hash) || SEARCH_EPISODES[0];
      return text(res, `<!doctype html><html><head><title>Mikan Project - Episode</title></head><body>
        <div class="bangumi-poster" style="background-image: url('http://127.0.0.1:${RSS_PORT}/cover.jpg');"></div>
        <p class="bangumi-title"><a href="/Home/Bangumi/4059">FX&#x6218;&#x58EB;&#x4E45;&#x7559;&#x7F8E;</a>
          <a href="/RSS/Bangumi?bangumiId=4059&subgroupid=${ep.subgroup}" class="mikan-rss">RSS</a></p>
      </body></html>`, 200, { 'Content-Type': 'text/html; charset=utf-8' });
    }
    if (u.pathname === '/Home/Bangumi/4059') {
      return text(res, `<!doctype html><html><head><title>Mikan Project - Mock</title></head><body>
        <div class="bangumi-poster" style="background-image: url('http://127.0.0.1:${RSS_PORT}/cover.jpg');"></div>
        <p class="bangumi-title">FX&#x6218;&#x58EB;&#x4E45;&#x7559;&#x7F8E;</p>
        <p class="bangumi-info">放送日期：星期四</p>
        <p class="bangumi-info">总集数：12</p>
        <p class="bangumi-info">Bangumi番组计划链接：<br /><a href="https://bgm.tv/subject/622288">https://bgm.tv/subject/622288</a></p>
        <div class="subgroup-text" id="203"><a href="/Home/PublishGroup/70">字幕组A</a>
          <a href="/RSS/Bangumi?bangumiId=4059&subgroupid=203" class="mikan-rss">RSS</a></div>
        <div class="episode-table">
          <tr><td><input type="checkbox" class="js-episode-select" /></td><td><a class="magnet-link-wrap" href="/Home/Episode/${'1'.repeat(40)}">【字幕组A】FX战士久留美 [01] [1080p]</a></td><td>300 MB</td></tr>
          <tr><td><input type="checkbox" class="js-episode-select" /></td><td><a class="magnet-link-wrap" href="/Home/Episode/${'2'.repeat(40)}">【字幕组A】FX战士久留美 [02] [1080p]</a></td><td>301 MB</td></tr>
          <tr><td><input type="checkbox" class="js-episode-select" /></td><td><a class="magnet-link-wrap" href="/Home/Episode/${'3'.repeat(40)}">【字幕组A】FX战士久留美 [03] [1080p]</a></td><td>302 MB</td></tr>
        </div>
        <div class="subgroup-text" id="71"><a href="/Home/PublishGroup/70">字幕组B</a>
          <a href="/RSS/Bangumi?bangumiId=4059&subgroupid=71" class="mikan-rss">RSS</a></div>
        <div class="episode-table">
          <tr><td><input type="checkbox" class="js-episode-select" /></td><td><a class="magnet-link-wrap" href="/Home/Episode/${'4'.repeat(40)}">【字幕组B】FX战士久留美 - 01 [1080p]</a></td><td>410 MB</td></tr>
          <tr><td><input type="checkbox" class="js-episode-select" /></td><td><a class="magnet-link-wrap" href="/Home/Episode/${'5'.repeat(40)}">【字幕组B】FX战士久留美 - 02 [1080p]</a></td><td>411 MB</td></tr>
        </div>
        <div class="subgroup-text" id="900"><a href="/Home/PublishGroup/90">字幕组C</a>
          <a href="/RSS/Bangumi?bangumiId=4059&subgroupid=900" class="mikan-rss">RSS</a></div>
        <div class="episode-table">
          <tr><td><input type="checkbox" class="js-episode-select" /></td><td><a class="magnet-link-wrap" href="/Home/Episode/${'c'.repeat(40)}">【字幕组C】FX战士久留美 [01-12][合集] [1080p]</a></td><td>9.8 GB</td></tr>
        </div>
      </body></html>`, 200, { 'Content-Type': 'text/html; charset=utf-8' });
    }
    if (u.pathname === '/cover.jpg') {
      res.writeHead(200, { 'Content-Type': 'image/png', 'Content-Length': PNG_1PX.length });
      return res.end(PNG_1PX);
    }
    if (/^\/t\/\d+\.torrent$/.test(u.pathname)) {
      const id = Number(u.pathname.match(/\/t\/(\d+)\.torrent/)[1]);
      const buf = torrentFor(id);
      res.writeHead(200, { 'Content-Type': 'application/x-bittorrent', 'Content-Length': buf.length });
      return res.end(buf);
    }
    if (/^\/subs\/dl\/[\w.-]+\.(ass|srt|zip)$/.test(u.pathname)) {
      const body = Buffer.from('url subtitle content');
      res.writeHead(200, { 'Content-Type': 'application/octet-stream', 'Content-Length': body.length });
      return res.end(body);
    }
    return text(res, 'Not Found', 404);
  }, RSS_PORT);
}

async function startProxyMock() {
  return startServer((req, res) => {
    proxyHits++;
    let target;
    try {
      target = new URL(req.url);
    } catch {
      res.writeHead(400);
      return res.end('bad proxy target');
    }
    if (target.protocol !== 'http:' || target.hostname !== '127.0.0.1' || ![QB_PORT, RSS_PORT].includes(Number(target.port))) {
      res.writeHead(403);
      return res.end('outside smoke fixtures');
    }
    const proxied = http.request({
      hostname: target.hostname,
      port: Number(target.port) || 80,
      path: target.pathname + target.search,
      method: req.method,
      headers: { ...req.headers, host: target.host },
    }, (upstream) => {
      res.writeHead(upstream.statusCode || 502, upstream.headers);
      upstream.pipe(res);
    });
    proxied.on('error', () => {
      res.writeHead(502);
      res.end('proxy upstream error');
    });
    req.pipe(proxied);
  }, PROXY_PORT);
}

function seedItems() {
  const now = Date.now();
  rssItems = [
    { id: 1, title: '[Sub] Test Anime - 01 [1080p][简日]', at: now - 4000 },
    { id: 2, title: '[Sub] Test Anime - 02 [720p][简日]', at: now - 3000 },
    { id: 3, title: '[Sub] Test Anime - 03 [1080p][合集]', at: now - 2000 },
    { id: 4, title: '[Other] Another Show - 01 [1080p]', at: now - 1000 },
    { id: 5, title: '[Sub] Test Anime - 04 [1080p][简日]', at: now },
  ];
}

const authClients = new Map();
function clientFor(base) {
  const key = base || APP;
  if (!authClients.has(key)) authClients.set(key, new AuthClient(key));
  return authClients.get(key);
}

async function api(pathname, options, base) {
  const opts = options || {};
  const client = clientFor(base);
  const res = await client.raw(pathname, {
    method: opts.method || 'GET',
    headers: opts.headers || {},
    body: opts.body,
    skipCookie: opts.skipCookie,
    skipCsrf: opts.skipCsrf,
  });
  const raw = await res.text();
  let data;
  try { data = JSON.parse(raw); } catch { data = { raw }; }
  if (data && data.csrfToken) client.csrfToken = data.csrfToken;
  if (!res.ok) {
    const err = new Error(data.error || `HTTP ${res.status}`);
    err.status = res.status;
    err.data = data;
    throw err;
  }
  return data;
}

async function expectError(fn, status, substr) {
  try {
    await fn();
  } catch (e) {
    assert.strictEqual(e.status, status, `期望 HTTP ${status}，实际 ${e.status}：${e.message}`);
    if (substr) assert.ok(e.message.includes(substr), `错误信息应包含「${substr}」，实际：${e.message}`);
    return e;
  }
  throw new Error('期望请求失败，但它成功了');
}

async function mediaLibraryChecks() {
  const source = path.join(DATA_DIR, 'local-source');
  const library = path.join(DATA_DIR, 'local-library');
  const episode = path.join(source, 'Raw - 01.mkv');
  fs.mkdirSync(path.join(source, 'chs'), { recursive: true });
  fs.mkdirSync(library);
  fs.writeFileSync(episode, 'first episode');
  fs.writeFileSync(path.join(source, 'Raw - 02.mkv'), 'second episode');
  const subtitle = path.join(source, 'chs', '字幕 - 01.zh-Hans.ass');
  fs.writeFileSync(subtitle, 'subtitle');
  fs.writeFileSync(path.join(source, 'chs', '字幕 - 99.ass'), 'unmatched subtitle');
  const browse = (dir) => api('/api/media-library/directories', { method: 'POST', body: { path: dir } });
  const device = await browse('');
  assert.strictEqual(device.parent, null);
  if (process.platform === 'win32') assert.ok(device.directories.some((dir) => dir.path.toLowerCase() === path.parse(source).root.toLowerCase()));
  else assert.strictEqual(device.current, '/');
  const folders = await browse(source);
  const realSource = fs.realpathSync(source);
  assert.strictEqual(folders.current, realSource);
  assert.strictEqual(folders.parent, path.dirname(realSource));
  assert.deepStrictEqual(folders.directories, [{ name: 'chs', path: path.join(realSource, 'chs') }]);
  const child = await browse(folders.directories[0].path);
  assert.strictEqual(child.parent, realSource);
  assert.deepStrictEqual(child.directories, []);
  await expectError(() => browse('relative/path'), 400, '绝对路径');
  await expectError(() => browse(episode), 400, '文件夹');
  const body = { source, library, name: '测试:番剧', season: 2, offset: 12, rename: true };
  const preview = (fields = body) => api('/api/media-library/preview', { method: 'POST', body: fields });
  const apply = (token) => api('/api/media-library/apply', { method: 'POST', body: { ...body, token } });
  const initial = await preview();
  const dest = path.join(library, '测试_番剧', 'Season 2');
  assert.strictEqual(initial.destRoot, dest);
  assert.strictEqual(initial.unmatchedSubtitles, 1);
  assert.deepStrictEqual(initial.rows.map((row) => row.status), ['ready', 'ready', 'ready']);
  assert.ok(!fs.existsSync(dest), '预览不能创建目录');
  await expectError(() => apply(), 400, '预览');
  fs.writeFileSync(episode, 'first episode updated');
  await expectError(() => apply(initial.token), 409, '重新生成预览');
  assert.ok(!fs.existsSync(dest), '过期预览不能创建目录');

  fs.mkdirSync(dest, { recursive: true });
  const conflict = path.join(dest, '测试_番剧 - 14.mkv');
  fs.writeFileSync(conflict, 'existing media');
  const planned = await preview();
  assert.deepStrictEqual(planned.rows.map((row) => [row.target, row.status]), [
    ['测试_番剧 - 13.mkv', 'ready'], ['测试_番剧 - 14.mkv', 'conflict'], ['测试_番剧 - 13.zh.ass', 'ready'],
  ]);
  const applied = await apply(planned.token);
  assert.deepStrictEqual(applied.rows.map((row) => row.status), ['linked', 'conflict', 'linked']);
  assert.strictEqual(fs.statSync(episode, { bigint: true }).ino, fs.statSync(path.join(dest, '测试_番剧 - 13.mkv'), { bigint: true }).ino);
  assert.strictEqual(fs.statSync(subtitle, { bigint: true }).ino, fs.statSync(path.join(dest, '测试_番剧 - 13.zh.ass'), { bigint: true }).ino);
  assert.strictEqual(fs.readFileSync(conflict, 'utf8'), 'existing media');
  assert.strictEqual(fs.readFileSync(episode, 'utf8'), 'first episode updated');
  assert.deepStrictEqual((await preview()).rows.map((row) => row.status), ['existing', 'conflict', 'existing']);

  const lateSubtitle = path.join(source, 'Raw - 01.en.srt');
  fs.writeFileSync(lateSubtitle, 'English subtitle');
  const supplement = await apply((await preview()).token);
  assert.deepStrictEqual(supplement.rows.filter((row) => row.status === 'linked').map((row) => row.target), ['测试_番剧 - 13.en.srt']);

  const { path: savedLibrary } = await api('/api/paths', {
    method: 'POST', body: { name: '动画媒体库', root: library, layout: '归档/${series}/S${season}' },
  });
  const libraryFields = { ...body, library: '', libraryId: savedLibrary.id };
  const configured = await preview(libraryFields);
  assert.deepStrictEqual(configured.folders, ['归档', '测试_番剧', 'S2']);
  const linked = await api('/api/media-library/apply', { method: 'POST', body: { ...libraryFields, token: configured.token } });
  assert.ok(linked.rows.some((row) => row.kind === 'sub' && row.status === 'linked'));
  assert.ok(fs.existsSync(path.join(library, '归档', '测试_番剧', 'S2', '测试_番剧 - 13.mkv')));
  await api(`/api/paths/${savedLibrary.id}`, { method: 'DELETE' });

  const redirect = path.join(library, 'Directory link');
  fs.symlinkSync(source, redirect, process.platform === 'win32' ? 'junction' : 'dir');
  const blocked = await preview({ ...body, name: 'Directory link' });
  assert.ok(blocked.rows.every((row) => row.status === 'blocked'));
  for (const season of [1, 2]) {
    const folder = path.join(source, `Season ${season}`);
    fs.mkdirSync(folder);
    fs.writeFileSync(path.join(folder, 'Raw - 01.mkv'), 'episode');
  }
  await expectError(() => preview(), 400, '多季');
  console.log('✓ 管理媒体库：目录浏览 / 无下载器入库 / 预览失效 / 同名冲突 / 安全目录边界');
}

async function mediaToolsChecks() {
  const target = path.join(DATA_DIR, 'media-tools-target');
  const source = path.join(DATA_DIR, 'media-tools-subtitles');
  fs.mkdirSync(target);
  fs.mkdirSync(path.join(source, 'chs'), { recursive: true });
  const first = path.join(target, 'Original - 01.mkv');
  const second = path.join(target, 'Original - 02.mkv');
  fs.writeFileSync(first, 'video 1');
  fs.writeFileSync(second, 'video 2');
  const { path: library } = await api('/api/paths', {
    method: 'POST', body: { name: '工具库', root: target, layout: '' },
  });
  const call = (tool, action, body) => api(`/api/media-library/${tool}/${action}`, { method: 'POST', body: { libraryId: library.id, ...body } });

  const zip = buildZip([{ name: 'chs/Original - 01.zh.ass', data: 'first subtitle', utf8Name: true }]);
  const upload = { files: [{ name: '字幕包.zip', data: zip.toString('base64') }] };
  const importPreview = await call('subtitles', 'preview', upload);
  assert.deepStrictEqual(importPreview.rows.map((row) => [row.target, row.status]), [['Original - 01.zh.ass', 'ready']]);
  assert.ok(!fs.existsSync(path.join(target, 'Original - 01.zh.ass')));
  const imported = await call('subtitles', 'apply', { ...upload, token: importPreview.token });
  assert.strictEqual(imported.rows[0].status, 'done');
  assert.strictEqual(fs.readFileSync(path.join(target, 'Original - 01.zh.ass'), 'utf8'), 'first subtitle');
  assert.strictEqual((await call('subtitles', 'preview', upload)).rows[0].status, 'conflict');

  const subtitle = path.join(source, 'chs', 'Other - 01.srt');
  fs.writeFileSync(subtitle, 'second subtitle');
  const subtitleFields = { source, subtitleOffset: 1 };
  const folderPreview = await call('subtitles', 'preview', subtitleFields);
  assert.strictEqual(folderPreview.rows[0].target, 'Original - 02.zh.srt');
  assert.strictEqual((await call('subtitles', 'apply', { ...subtitleFields, token: folderPreview.token })).rows[0].status, 'done');
  assert.strictEqual(fs.readFileSync(subtitle, 'utf8'), 'second subtitle');

  const rename = { rule: 'episode', name: '新番剧', season: 2, offset: 12 };
  const old = await call('rename', 'preview', rename);
  fs.appendFileSync(first, ' updated');
  await expectError(() => call('rename', 'apply', { ...rename, token: old.token }), 409, '重新生成预览');
  const renamePreview = await call('rename', 'preview', rename);
  const inode = fs.statSync(first, { bigint: true }).ino;
  const renamed = await call('rename', 'apply', { ...rename, token: renamePreview.token });
  assert.strictEqual(renamed.rows.filter((row) => row.status === 'done').length, 4);
  assert.ok(!fs.existsSync(first) && !fs.existsSync(second));
  assert.strictEqual(fs.statSync(path.join(target, '新番剧 - 13.mkv'), { bigint: true }).ino, inode);
  assert.ok(fs.existsSync(path.join(target, '新番剧 - 13.zh.ass')));

  fs.writeFileSync(path.join(target, '已有 - 13.mkv'), 'existing file');
  const replace = { rule: 'replace', find: '新番剧', replacement: '已有' };
  const replacement = await call('rename', 'preview', replace);
  assert.strictEqual(replacement.rows.find((row) => row.source === '新番剧 - 13.mkv').status, 'conflict');
  assert.strictEqual(replacement.rows.find((row) => row.source === '新番剧 - 13.zh.ass').status, 'skipped');
  await call('rename', 'apply', { ...replace, token: replacement.token });
  assert.strictEqual(fs.readFileSync(path.join(target, '已有 - 13.mkv'), 'utf8'), 'existing file');
  assert.ok(fs.existsSync(path.join(target, '新番剧 - 13.mkv')));

  const regexDir = path.join(DATA_DIR, 'media-tools-regex');
  fs.mkdirSync(regexDir);
  fs.writeFileSync(path.join(regexDir, 'Team - 01 power POWER.mkv'), 'video');
  fs.writeFileSync(path.join(regexDir, 'Team - 01 power POWER.zh.ass'), 'subtitle');
  const regex = { libraryId: '', target: regexDir, rule: 'regex', find: 'power', replacement: 'X' };
  const regexPreview = (options) => call('rename', 'preview', { ...regex, ...options });
  const videoTarget = (report) => report.rows.find((row) => row.source.endsWith('.mkv')).target;
  assert.strictEqual(videoTarget(await regexPreview()), 'Team - 01 X POWER.mkv');
  assert.strictEqual(videoTarget(await regexPreview({ matchAll: true })), 'Team - 01 X X.mkv');
  assert.strictEqual(videoTarget(await regexPreview({ matchAll: true, caseSensitive: true })), 'Team - 01 X POWER.mkv');
  assert.strictEqual(videoTarget(await regexPreview({ part: 'extension', find: '^mkv$', replacement: 'mp4' })), 'Team - 01 power POWER.mp4');
  assert.strictEqual(videoTarget(await regexPreview({ part: 'full', find: '\\.mkv$', replacement: '.mp4' })), 'Team - 01 power POWER.mp4');
  await expectError(() => regexPreview({ find: '(' }), 400, '正则表达式无效');
  const captures = { ...regex, find: '^(Team) - (\\d+)', replacement: '$2 - $1' };
  const capturePreview = await regexPreview(captures);
  assert.strictEqual(videoTarget(capturePreview), '01 - Team power POWER.mkv');
  const regexResult = await call('rename', 'apply', { ...captures, token: capturePreview.token });
  assert.ok(regexResult.rows.every((row) => row.status === 'done'));
  assert.ok(fs.existsSync(path.join(regexDir, '01 - Team power POWER.zh.ass')));
  await api(`/api/paths/${library.id}`, { method: 'DELETE' });
  console.log('✓ 媒体库工具：字幕上传与目录复制 / 正片字幕同步改名 / 正则范围与捕获组 / 冲突和过期预览');
}

/**
 * 生产模式（不带任何测试开关）单独起一个实例，验证：
 *   - 启动时把配置里的自定义站点替换成两个内置站点，并把追番迁到内置站点
 *   - /api/bases 的增删改返回 403
 *   - 导入配置后内存态与磁盘一致（导入文件里的站点被忽略，追番迁到内置站点）
 *   - 导出不包含站点
 */
async function productionChecks() {
  PROD_PORT = await freePort();
  PROD_APP = `http://127.0.0.1:${PROD_PORT}`;
  fs.mkdirSync(PROD_DATA_DIR, { recursive: true });
  const sourceRoot = path.join(PROD_DATA_DIR, 'Private parent', 'Downloads');
  const libraryRoot = path.join(PROD_DATA_DIR, 'Another parent', 'Library');
  fs.mkdirSync(path.join(sourceRoot, 'Season 1'), { recursive: true });
  fs.mkdirSync(libraryRoot, { recursive: true });
  // 预置一份「升级前」的配置：自定义站点 + 引用它的追番
  fs.writeFileSync(path.join(PROD_DATA_DIR, 'config.json'), JSON.stringify({
    version: 1,
    bases: [{ id: 'b_legacy', name: '旧站点', url: 'https://legacy.example', note: '' }],
    paths: [],
    subs: [{
      id: 's_legacy', name: '旧追番', baseId: 'b_legacy', path: 'RSS/Bangumi?bangumiId=7',
      url: 'https://legacy.example/RSS/Bangumi?bangumiId=7', include: '1080p', enabled: false,
    }],
    extras: [], downloads: [], logs: [],
  }, null, 2));

  const env = {
    ANIRSS_DATA: PROD_DATA_DIR, ANIRSS_PORT: String(PROD_PORT), ANIRSS_HOST: '127.0.0.1',
    ANIRSS_AUTH_USER: 'admin',
    ANIRSS_AUTH_PASS: 'prod-secret-123',
    TRIM_SERVICE_PORT: String(PROD_PORT),
    TRIM_DATA_ACCESSIBLE_PATHS: [sourceRoot, libraryRoot, sourceRoot, path.join(PROD_DATA_DIR, 'missing')].join(path.delimiter),
  };
  const service = launch(TARGET, { env, logFile: path.join(PROD_DATA_DIR, 'stdout.log') });
  try {
    await waitHealthy(service, PROD_APP, TARGET);

    // 环境变量预置成功时，首个请求即看到已初始化状态
    const prodClient = clientFor(PROD_APP);
    const firstStatus = await prodClient.status();
    assert.strictEqual(firstStatus.body.initialized, true, '环境变量预置后首个请求应已初始化');
    assert.strictEqual(firstStatus.body.authenticated, false);
    await prodClient.ensureAuthenticated({ username: 'admin', password: 'prod-secret-123' });

    const state = await api('/api/state', {}, PROD_APP);
    assert.deepStrictEqual(state.bases.map((b) => b.id), ['b_mikan', 'b_mikan_overseas'], '无开关启动应只剩内置站点');
    assert.strictEqual(state.subs.length, 1);
    assert.strictEqual(state.subs[0].baseId, 'b_mikan', '旧追番应迁移到内置站点');
    assert.ok(state.subs[0].url.startsWith('https://mikanime.tv/'), '旧追番地址应重拼到内置站点');
    console.log('✓ 生产模式：启动替换旧站点 / 追番迁移 / 环境变量首启鉴权');

    // 生产模式下 /api/image 禁止回环地址
    const localImgRes = await prodClient.raw(`/api/image?url=${encodeURIComponent(`http://127.0.0.1:${RSS_PORT}/cover.jpg`)}`);
    assert.ok(localImgRes.status === 400 || localImgRes.status === 403, `生产模式 /api/image 应拒绝回环地址，实际 ${localImgRes.status}`);
    console.log('✓ 生产模式：/api/image 拒绝回环地址');

    const browse = (dir) => api('/api/media-library/directories', { method: 'POST', body: { path: dir } }, PROD_APP);
    const realSourceRoot = fs.realpathSync(sourceRoot);
    const realLibraryRoot = fs.realpathSync(libraryRoot);
    assert.deepStrictEqual(await browse(''), {
      current: '', parent: null, authorized: true,
      directories: [{ name: 'Downloads', path: realSourceRoot }, { name: 'Library', path: realLibraryRoot }],
    });
    const authorized = await browse(realSourceRoot);
    assert.strictEqual(authorized.parent, '', '授权根的上一级应返回授权目录列表');
    assert.strictEqual((await browse(authorized.directories[0].path)).parent, realSourceRoot);
    await expectError(() => browse(path.dirname(realSourceRoot)), 400, '已授权目录');
    console.log('✓ fnOS 授权目录：跳过上级目录 / 边界内浏览 / 授权范围外不可列出');

    for (const [method, pathname] of [
      ['POST', '/api/bases'],
      ['PUT', '/api/bases/b_mikan'],
      ['DELETE', '/api/bases/b_mikan'],
    ]) {
      const body = method === 'DELETE' ? undefined : { name: 'x', url: 'https://example.com' };
      await expectError(() => api(pathname, { method, body }, PROD_APP), 403, '内置');
    }
    console.log('✓ 生产模式：bases 增删改 403');

    const imported = await api('/api/import', {
      method: 'POST',
      body: {
        app: 'anirss',
        bases: [{ id: 'b_imported', name: '导入站点', url: 'https://example.test', note: '' }],
        paths: [],
        subs: [{
          id: 's_imported', name: '导入追番', baseId: 'b_imported',
          path: 'RSS/Bangumi?bangumiId=9', url: 'https://example.test/RSS/Bangumi?bangumiId=9', enabled: false,
        }],
        proxy: { enabled:false, type:'http', host:'127.0.0.1', port:PROXY_PORT,
          scopes:['rss'], username:'import-fixture', password:'file-only' },
      },
    }, PROD_APP);
    assert.strictEqual(imported.totals.bases, 2, '导入后站点应仍是 2 个内置站点');
    const after = await api('/api/state', {}, PROD_APP);
    assert.deepStrictEqual(after.bases.map((b) => b.id), ['b_mikan', 'b_mikan_overseas'], '导入后内存态也应是内置站点');
    assert.strictEqual(after.subs[0].baseId, 'b_mikan', '导入的追番应迁移到内置站点');
    assert.strictEqual(imported.imported.proxy, 1, '未配置的新设备应导入非敏感代理字段');
    assert.strictEqual(after.proxy.host, '127.0.0.1');
    assert.strictEqual(after.proxy.port, PROXY_PORT);
    assert.strictEqual(after.proxy.username, 'import-fixture');
    assert.strictEqual(after.proxy.hasPassword, false);
    assert.deepStrictEqual(after.proxy.scopes, ['rss']);
    const second = await api('/api/import', { method:'POST', body:{
      proxy:{ enabled:false, type:'http', host:'127.0.0.1', port:1, scopes:[], password:'ignored' },
    } }, PROD_APP);
    assert.strictEqual(second.imported.proxy, undefined, '已有本机代理设置时导入不得覆盖');
    assert.deepStrictEqual((await api('/api/state', {}, PROD_APP)).proxy, after.proxy);
    const exp = await (await prodClient.raw('/api/export')).json();
    assert.strictEqual(exp.bases, undefined, '导出不应包含站点');
    assert.strictEqual(exp.auth, undefined, '导出不应包含鉴权信息');
    console.log('✓ 生产模式：导入后内存/磁盘一致 / 新设备代理仅导入非敏感字段 / 保持本机代理与作用范围 / 导出不含站点与鉴权');
  } finally {
    await stopService(service);
  }
}

async function securityLifecycleChecks() {
  const SEC_PORT = await freePort();
  const SEC_APP = `http://127.0.0.1:${SEC_PORT}`;
  const SEC_DATA = `${DATA_DIR}-sec`;
  fs.mkdirSync(SEC_DATA, { recursive: true });
  fs.writeFileSync(path.join(SEC_DATA, 'config.json'), '{}');

  const spawnSec = (extraEnv = {}) => {
    const env = {
      ANIRSS_DATA: SEC_DATA,
      ANIRSS_PORT: String(SEC_PORT),
      ANIRSS_HOST: '127.0.0.1',
      ...extraEnv,
    };
    return launch(TARGET, { env, logFile: path.join(SEC_DATA, 'stdout.log') });
  };

  const waitUp = () => waitHealthy(child, SEC_APP, TARGET);
  const stopChild = stopService;

  // 1) 无效 ANIRSS_AUTH_PASS 启动必须 fail-fast 退出
  const badProc = spawnSec({ ANIRSS_AUTH_PASS: 'short' });
  const badExit = await exitCode(badProc);
  assert.notStrictEqual(badExit, 0, '过短 ANIRSS_AUTH_PASS 应启动失败');

  // 2) 正常环境变量初始化 + 写入一条业务数据（后续验证离线重置不丢数据）
  let child = spawnSec({ ANIRSS_AUTH_USER: 'admin', ANIRSS_AUTH_PASS: 'init-pass-1234' });
  try {
    await waitUp();
    const c1 = new AuthClient(SEC_APP);
    const st1 = await c1.status();
    assert.strictEqual(st1.body.initialized, true);
    await c1.ensureAuthenticated({ username: 'admin', password: 'init-pass-1234', remember: true });
    const addedPath = await c1.json('/api/paths', { method: 'POST', body: { name: '保留测试库', root: SEC_DATA, layout: '' } });
    assert.strictEqual(addedPath.status, 201);
    const savedQb = await c1.json('/api/qb/config', {
      method: 'PUT',
      body: { baseUrl: '', username: 'sec-qb', password: 'sec-qb-password-!@#', skipTlsVerify: false },
    });
    assert.strictEqual(savedQb.status, 200);
    const savedProxy = await c1.json('/api/proxy', {
      method: 'PUT',
      body: { enabled: false, type: 'http', host: '127.0.0.1', port: PROXY_PORT, username: 'sec-proxy', password: 'sec-proxy-password-!@#' },
    });
    assert.strictEqual(savedProxy.status, 200);

    // 验证磁盘配置为 AES-256-GCM 密文且不含明文密码
    const secCfgPath = path.join(SEC_DATA, 'config.json');
    const secKeyPath = path.join(SEC_DATA, '.secret.key');
    assert.ok(fs.existsSync(secKeyPath), '保存凭据后应在数据目录生成 .secret.key');
    const diskRawAfterSave = fs.readFileSync(secCfgPath, 'utf8');
    assert.ok(!diskRawAfterSave.includes('sec-qb-password-!@#'), 'config.json 不得明文保存 qB 密码');
    assert.ok(!diskRawAfterSave.includes('sec-proxy-password-!@#'), 'config.json 不得明文保存代理密码');
    const diskObjAfterSave = JSON.parse(diskRawAfterSave);
    assert.strictEqual(diskObjAfterSave.qb.password.$anirssSecret, 1);
    assert.strictEqual(diskObjAfterSave.proxy.password.$anirssSecret, 1);
    assert.strictEqual((await c1.status()).body.security.recoveryCodePrompt, true);
    assert.strictEqual((await c1.json('/api/auth/recovery-code', {
      method: 'POST', body: { currentPassword: 'init-pass-1234' },
    })).status, 200);

    // 3) 持久化会话与加密凭据重启后保持有效
    await stopChild(child);
    const legacyRecoveryConfig = JSON.parse(fs.readFileSync(secCfgPath, 'utf8'));
    delete legacyRecoveryConfig.auth.recoveryCodeMask;
    fs.writeFileSync(secCfgPath, JSON.stringify(legacyRecoveryConfig, null, 2));
    child = spawnSec();
    await waitUp();
    const afterRestart = await c1.json('/api/state');
    assert.strictEqual(afterRestart.status, 200, '重启后持久化会话应继续有效');
    assert.strictEqual(afterRestart.body.paths.length, 1);
    assert.strictEqual(afterRestart.body.qb.hasPassword, true, '重启后加密 qB 凭据应正常加载');
    assert.strictEqual(afterRestart.body.proxy.hasPassword, true, '重启后加密代理凭据应正常加载');
    const legacyRecoverySecurity = (await c1.status()).body.security;
    assert.strictEqual(legacyRecoverySecurity.hasRecoveryCode, true);
    assert.strictEqual(legacyRecoverySecurity.recoveryCodeMask, '');

    // 4) 免密白名单：开启 -> 免密登录 -> 退出暂停自动免密 -> 主动免密重进 -> 删除白名单条目后原免密会话立即失效
    const secSave = await c1.json('/api/auth/security', {
      method: 'PUT',
      body: { bypassEnabled: true, bypassAllowlist: '127.0.0.1', trustedProxies: '', currentPassword: 'init-pass-1234' },
    });
    assert.strictEqual(secSave.status, 200);
    const bypassClient = new AuthClient(SEC_APP);
    const bSt = await bypassClient.status();
    assert.strictEqual(bSt.body.bypassEligible, true);
    assert.strictEqual(bSt.body.bypassPaused, false);
    const bLogin = await bypassClient.json('/api/auth/bypass', { method: 'POST', body: {} });
    assert.strictEqual(bLogin.status, 200);
    assert.strictEqual(bLogin.body.sessionType, 'bypass');
    assert.strictEqual((await bypassClient.json('/api/state')).status, 200);

    // 免密会话退出：暂停自动免密
    const bOut = await bypassClient.json('/api/auth/logout', { method: 'POST', body: {} });
    assert.strictEqual(bOut.status, 200);
    const bAfterOut = await bypassClient.status();
    assert.strictEqual(bAfterOut.body.authenticated, false);
    assert.strictEqual(bAfterOut.body.bypassEligible, true);
    assert.strictEqual(bAfterOut.body.bypassPaused, true, '免密退出后应暂停自动免密');

    // 点击「使用当前网络免密进入」重新拿免密会话
    const bReenter = await bypassClient.json('/api/auth/bypass', { method: 'POST', body: {} });
    assert.strictEqual(bReenter.status, 200);
    assert.strictEqual((await bypassClient.json('/api/state')).status, 200);

    // 从白名单移除 127.0.0.1 后，原免密会话立即被拒绝
    const rmWhitelist = await c1.json('/api/auth/security', {
      method: 'PUT',
      body: { bypassEnabled: true, bypassAllowlist: '192.0.2.10', trustedProxies: '', currentPassword: 'init-pass-1234' },
    });
    assert.strictEqual(rmWhitelist.status, 200);
    assert.strictEqual((await bypassClient.json('/api/state')).status, 401, '白名单变更后原免密会话应立即失效');

    // 5) 登录暴破限流：连续 5 次错误密码触发 429 与 Retry-After
    const brute = new AuthClient(SEC_APP);
    await brute.status();
    for (let i = 0; i < 5; i++) {
      const r = await brute.json('/api/auth/login', { method: 'POST', body: { username: 'admin', password: `wrong-pass-${i}` } });
      assert.strictEqual(r.status, 401);
    }
    const locked = await brute.json('/api/auth/login', { method: 'POST', body: { username: 'admin', password: 'init-pass-1234' } });
    assert.strictEqual(locked.status, 429, '连续 5 次失败后应触发 429 限流');
    assert.ok(Number(locked.headers.get('retry-after')) >= 1, '429 响应应含 Retry-After');

    // 6) 退出后立即终止并重启，已吊销会话仍被拒绝
    const savedCookie = c1.cookieHeader();
    const savedCsrf = c1.csrfToken;
    await c1.json('/api/auth/logout', { method: 'POST', body: {} });
    await stopChild(child);
    child = spawnSec();
    await waitUp();
    const deadRes = await fetch(`${SEC_APP}/api/state`, { headers: { Cookie: savedCookie, 'X-CSRF-Token': savedCsrf } });
    assert.strictEqual(deadRes.status, 401, '退出后重启，旧会话仍须被拒绝');
    const deadLogs = await fetch(`${SEC_APP}/api/logs`, { headers: { Cookie: savedCookie } });
    assert.strictEqual(deadLogs.status, 401);
    assert.strictEqual((await deadLogs.json()).code, 'AUTH_REQUIRED');

    // 7) 改密后重启，旧会话被拒绝
    const c2 = new AuthClient(SEC_APP);
    await c2.ensureAuthenticated({ username: 'admin', password: 'init-pass-1234' });
    const codeBeforeChange = await c2.json('/api/auth/recovery-code', {
      method: 'POST', body: { currentPassword: 'init-pass-1234' },
    });
    assert.strictEqual(codeBeforeChange.status, 200);
    const oldCookie = c2.cookieHeader();
    const changed = await c2.json('/api/auth/password', {
      method: 'PUT',
      body: { currentPassword: 'init-pass-1234', newPassword: 'new-pass-5678' },
    });
    assert.strictEqual(changed.status, 200);
    assert.strictEqual(changed.body.security.hasRecoveryCode, false);
    assert.strictEqual(changed.body.security.recoveryCodeMask, '');
    assert.strictEqual(changed.body.security.recoveryCodePrompt, true);
    assert.strictEqual(changed.body.security.canGenerateRecoveryCodeWithoutPassword, true);
    await stopChild(child);
    child = spawnSec();
    await waitUp();
    assert.strictEqual((await fetch(`${SEC_APP}/api/state`, { headers: { Cookie: oldCookie } })).status, 401, '改密后旧会话重启仍须失效');
    assert.strictEqual((await c2.json('/api/state')).status, 200, '改密签发的新会话重启后应有效');
    const afterRestartCode = await c2.json('/api/auth/recovery-code', { method: 'POST', body: {} });
    assert.strictEqual(afterRestartCode.body.code, 'EMPTY_CURRENT_PASSWORD');

    // 8) 离线 --reset-auth：停服重置密码，旧会话失效且全部业务数据完好
    const preResetCookie = c2.cookieHeader();
    await stopChild(child);
    const resetProc = launch(TARGET, {
      args: ['--reset-auth', '--password-stdin'],
      env: { ANIRSS_DATA: SEC_DATA },
      stdin: true,
    });
    resetProc.child.stdin.end('offline-reset-9999\n');
    const resetCode = await exitCode(resetProc);
    assert.strictEqual(resetCode, 0, '离线重置密码应返回 0');

    child = spawnSec();
    await waitUp();
    assert.strictEqual((await fetch(`${SEC_APP}/api/state`, { headers: { Cookie: preResetCookie } })).status, 401, '离线重置后旧会话应全部失效');
    const c3 = new AuthClient(SEC_APP);
    await c3.ensureAuthenticated({ username: 'admin', password: 'offline-reset-9999' });
    assert.strictEqual((await c3.status()).body.security.recoveryCodePrompt, true);
    const afterResetState = await c3.json('/api/state');
    assert.strictEqual(afterResetState.status, 200);
    assert.strictEqual(afterResetState.body.paths.length, 1, '离线重置密码不应损毁业务数据');
    assert.strictEqual(afterResetState.body.paths[0].name, '保留测试库');
    assert.strictEqual(afterResetState.body.qb.hasPassword, true, '离线重置登录密码后加密 qB 凭据仍须保持有效');
    assert.strictEqual(afterResetState.body.proxy.hasPassword, true, '离线重置登录密码后加密代理凭据仍须保持有效');

    // 8.5) P1 缺钥与错钥启动必须 fail-fast 退出，保留原配置且不生成替代密钥；通过外部密钥环境变量可正常恢复
    await stopChild(child);
    const savedKeyHex = fs.readFileSync(secKeyPath, 'utf8').trim();
    const cfgBeforeKeyLoss = fs.readFileSync(secCfgPath, 'utf8');
    fs.unlinkSync(secKeyPath);

    const missingKeyProc = spawnSec();
    const missingKeyCode = await exitCode(missingKeyProc);
    assert.notStrictEqual(missingKeyCode, 0, '缺少密钥时服务必须拒绝启动');
    assert.strictEqual(fs.existsSync(secKeyPath), false, '缺钥失败时不得自动生成替代 .secret.key');
    assert.strictEqual(fs.readFileSync(secCfgPath, 'utf8'), cfgBeforeKeyLoss, '缺钥失败时不得改写 config.json');

    const wrongKeyProc = spawnSec({ ANIRSS_SECRET_KEY: 'a'.repeat(64) });
    const wrongKeyCode = await exitCode(wrongKeyProc);
    assert.notStrictEqual(wrongKeyCode, 0, '错误密钥时服务必须拒绝启动');
    assert.strictEqual(fs.readFileSync(secCfgPath, 'utf8'), cfgBeforeKeyLoss, '错误密钥时不得改写 config.json');

    // 通过 ANIRSS_SECRET_KEY 恢复启动
    child = spawnSec({ ANIRSS_SECRET_KEY: savedKeyHex });
    await waitUp();
    assert.strictEqual(fs.existsSync(secKeyPath), false, '通过外部环境变量恢复时不应写入本地 .secret.key');
    const afterKeyRestore = await c3.json('/api/state');
    assert.strictEqual(afterKeyRestore.status, 200);
    assert.strictEqual(afterKeyRestore.body.qb.hasPassword, true);
    assert.strictEqual(afterKeyRestore.body.proxy.hasPassword, true);
    // 放回 .secret.key 供后续鉴权损坏场景使用
    fs.writeFileSync(secKeyPath, `${savedKeyHex}\n`, { mode: 0o600 });

    // 网页找回：验证生成权限、旧码替换、重启持久化、并发一次消费、旧会话失效与限流。
    const recoveryUser = new AuthClient(SEC_APP);
    const recoverRequest = (recoveryCode, newPassword = 'web-recovered-1234') => ({
      method: 'POST', body: { recoveryCode, newPassword },
    });
    const generateRequest = (currentPassword) => ({ method: 'POST', body: { currentPassword } });
    const anonymousStatus = await recoveryUser.status();
    assert.ok(!Object.hasOwn(anonymousStatus.body, 'hasRecoveryCode'));
    assert.strictEqual((await recoveryUser.json('/api/auth/recovery-code', generateRequest('offline-reset-9999'))).status, 401);
    assert.strictEqual((await c3.json('/api/auth/recovery-code', generateRequest('incorrect-password'))).status, 403);
    const firstCode = await c3.json('/api/auth/recovery-code', generateRequest('offline-reset-9999'));
    const nextCode = await c3.json('/api/auth/recovery-code', generateRequest('offline-reset-9999'));
    assert.strictEqual(firstCode.status, 200);
    assert.strictEqual(nextCode.status, 200);
    assert.match(nextCode.headers.get('cache-control'), /no-store/);
    const { recoveryCode } = nextCode.body;
    assert.match(recoveryCode, /^[a-f0-9]{8}(?:-[a-f0-9]{8}){3}$/);
    assert.notStrictEqual(firstCode.body.recoveryCode, recoveryCode);
    const expectedMask = `${recoveryCode.slice(0, 4)}${'*'.repeat(24)}${recoveryCode.slice(-4)}`;
    assert.strictEqual(nextCode.body.security.recoveryCodeMask, expectedMask);
    assert.strictEqual(nextCode.body.security.recoveryCodePrompt, false);
    const diskConfig = fs.readFileSync(secCfgPath, 'utf8');
    const { recoveryCodeHash, recoveryCodeMask } = JSON.parse(diskConfig).auth;
    assert.match(recoveryCodeHash, /^[a-f0-9]{64}$/);
    assert.strictEqual(recoveryCodeMask, expectedMask);
    assert.ok(!diskConfig.includes(recoveryCode.replaceAll('-', '')));
    assert.ok(!diskConfig.includes(recoveryCode));
    const security = (await c3.json('/api/auth/security')).body.security;
    assert.strictEqual(security.hasRecoveryCode, true);
    assert.strictEqual(security.recoveryCodeMask, expectedMask);
    assert.ok(!Object.hasOwn((await recoveryUser.status()).body, 'security'));
    for (const pathname of ['/api/auth/status', '/api/auth/security', '/api/state', '/api/export']) {
      const res = await c3.raw(pathname);
      assert.strictEqual(res.status, 200);
      const body = await res.text();
      assert.ok(!body.includes(recoveryCode) && !body.includes(recoveryCodeHash));
      if (pathname === '/api/state' || pathname === '/api/export') assert.ok(!body.includes(expectedMask));
    }

    await stopChild(child);
    child = spawnSec({ ANIRSS_SECRET_KEY: savedKeyHex });
    await waitUp();
    assert.strictEqual((await c3.status()).body.security.recoveryCodeMask, expectedMask);
    await recoveryUser.status();
    const secondRecoveryUser = new AuthClient(SEC_APP);
    await secondRecoveryUser.status();
    const missingCsrf = await recoveryUser.json('/api/auth/recover', { ...recoverRequest(recoveryCode), skipCsrf: true });
    assert.strictEqual(missingCsrf.body.code, 'CSRF_FAILED');
    const replacedCode = await recoveryUser.json('/api/auth/recover', recoverRequest(firstCode.body.recoveryCode));
    assert.strictEqual(replacedCode.status, 401, '重新生成后旧码必须失效');
    const invalidPassword = await recoveryUser.json('/api/auth/recover', recoverRequest(recoveryCode, 'short'));
    assert.strictEqual(invalidPassword.body.code, 'PASSWORD_TOO_SHORT');
    const concurrent = await Promise.all([
      recoveryUser.json('/api/auth/recover', recoverRequest(recoveryCode)),
      secondRecoveryUser.json('/api/auth/recover', recoverRequest(recoveryCode.toUpperCase().replaceAll('-', ''))),
    ]);
    assert.deepStrictEqual(concurrent.map((r) => r.status).sort(), [200, 401], '并发只能成功消费一次');
    assert.strictEqual((await c3.json('/api/state')).status, 401, '网页重置须吊销旧会话');
    const resetAuth = JSON.parse(fs.readFileSync(secCfgPath, 'utf8')).auth;
    assert.strictEqual(resetAuth.recoveryCodeHash, '');
    assert.strictEqual(resetAuth.recoveryCodeMask, '');
    assert.strictEqual((await recoveryUser.status()).body.authenticated, false, '恢复后仍须正常登录');

    await stopChild(child);
    child = spawnSec({ ANIRSS_SECRET_KEY: savedKeyHex });
    await waitUp();
    assert.strictEqual((await c3.json('/api/state')).status, 401, '重启后旧会话仍失效');
    await recoveryUser.status();
    for (let i = 0; i < 5; i++) {
      const replay = await recoveryUser.json('/api/auth/recover', recoverRequest(recoveryCode));
      assert.strictEqual(replay.body.code, 'INVALID_RECOVERY_CODE');
    }
    const retry = await recoveryUser.json('/api/auth/recover', recoverRequest(recoveryCode));
    assert.strictEqual(retry.status, 429);
    assert.ok(Number(retry.headers.get('retry-after')) >= 1);
    await recoveryUser.ensureAuthenticated({ username: 'admin', password: 'web-recovered-1234' });
    const recoveredState = (await recoveryUser.json('/api/state')).body;
    assert.strictEqual(recoveredState.paths[0].name, '保留测试库');
    assert.strictEqual(recoveredState.qb.hasPassword, true);
    assert.strictEqual(recoveredState.proxy.hasPassword, true);
    const recoveredSecurity = (await recoveryUser.json('/api/auth/security')).body.security;
    assert.strictEqual(recoveredSecurity.hasRecoveryCode, false);
    assert.strictEqual(recoveredSecurity.recoveryCodeMask, '');
    assert.strictEqual(recoveredSecurity.recoveryCodePrompt, true);
    console.log('✓ 一次性恢复码：权限、存储、替换、重启、并发消费、吊销旧会话、独立限流与数据保留');

    // 9) 鉴权状态损坏时禁止降级为匿名访问
    await stopChild(child);
    const cfgPath = path.join(SEC_DATA, 'config.json');
    const cfgObj = JSON.parse(fs.readFileSync(cfgPath, 'utf8'));
    cfgObj.auth.passwordHash = 'corrupted-hash-value';
    fs.writeFileSync(cfgPath, JSON.stringify(cfgObj, null, 2));
    child = spawnSec();
    await waitUp();
    const corruptState = await fetch(`${SEC_APP}/api/state`);
    assert.strictEqual(corruptState.status, 503, '鉴权损坏应返回 503 而非匿名放行');
    assert.strictEqual((await corruptState.json()).code, 'AUTH_CORRUPT');
    console.log('✓ 安全全生命周期：环境变量 fail-fast / 持久化会话 / 免密白名单重判 / 429 限流 / 吊销落盘 / 离线重置 / 损坏拒绝降级');
  } finally {
    await stopChild(child);
  }
}

async function main(workspace) {
  DATA_DIR = path.join(workspace, 'main');
  PROD_DATA_DIR = path.join(workspace, 'production');
  fs.mkdirSync(DATA_DIR, { recursive: true });
  fs.writeFileSync(path.join(DATA_DIR, 'config.json'), '{}');

  const fixtures = [];
  let service;
  try {
    seedItems();
    const qbServer = await startQbMock();
    fixtures.push(qbServer);
    QB_PORT = qbServer.address().port;
    QB = `http://127.0.0.1:${QB_PORT}`;
    const rssServer = await startRssMock();
    fixtures.push(rssServer);
    RSS_PORT = rssServer.address().port;
    const proxyServer = await startProxyMock();
    fixtures.push(proxyServer);
    PROXY_PORT = proxyServer.address().port;
    APP_PORT = await freePort();
    APP = `http://127.0.0.1:${APP_PORT}`;
    // Test-only custom bases allow the isolated mock qB/RSS fixtures.
    service = launch(TARGET, {
      env: { ANIRSS_DATA: DATA_DIR, ANIRSS_PORT: String(APP_PORT), ANIRSS_HOST: '127.0.0.1', ANIRSS_DEV_ALLOW_CUSTOM_BASES: '1' },
      logFile: path.join(DATA_DIR, 'stdout.log'),
    });
    await waitHealthy(service, APP, TARGET);

    // 1) 未初始化拦截 + 安全响应头 + 并发 setup 原子性（仅 1 个成功，其余 409）
    const homeRes = await fetch(`${APP}/`);
    assert.strictEqual(homeRes.headers.get('x-frame-options'), 'DENY', 'HTML 应带 X-Frame-Options: DENY');
    assert.match(homeRes.headers.get('content-security-policy') || '', /frame-ancestors 'none'/, 'CSP 应带 frame-ancestors none');
    assert.deepStrictEqual(Buffer.from(await homeRes.arrayBuffer()), fs.readFileSync(path.join(TARGET.www, 'index.html')));
    assert.strictEqual((await fetch(`${APP}/app.js`)).status, 404, '新版运行目录不得回退旧页面');
    const anonState = await fetch(`${APP}/api/state`);
    assert.strictEqual(anonState.status, 401);
    assert.strictEqual((await anonState.json()).code, 'AUTH_SETUP_REQUIRED');
    const healthResponse = await fetch(`${APP}/api/health?probe=1`);
    assert.strictEqual(healthResponse.status, 200);
    assert.match(healthResponse.headers.get('content-type'), /^application\/json/);
    const healthProbe = await healthResponse.json();
    assert.strictEqual(healthProbe.ok, true);
    assert.strictEqual(healthProbe.app, TARGET.app);
    assert.strictEqual(healthProbe.version, TARGET.version);
    assert.strictEqual(healthProbe.port, Number(new URL(APP).port));
    assert.strictEqual(typeof healthProbe.socket, 'boolean');
    assert.ok(Number.isInteger(healthProbe.uptime) && healthProbe.uptime >= 0);
    const setupLogs = await fetch(`${APP}/api/logs`);
    assert.strictEqual(setupLogs.status, 401);
    assert.strictEqual((await setupLogs.json()).code, 'AUTH_SETUP_REQUIRED');

    const racers = [0, 1, 2, 3].map(() => new AuthClient(APP));
    await Promise.all(racers.map((c) => c.status()));
    const raceResults = await Promise.all(racers.map((c, idx) => c.json('/api/auth/setup', {
      method: 'POST',
      body: { username: 'admin', password: `smoke-pass-${idx}-ok`, remember: true },
    })));
    const winners = raceResults.filter((r) => r.status === 201);
    const losers = raceResults.filter((r) => r.status === 409 && r.body.code === 'ALREADY_INITIALIZED');
    assert.strictEqual(winners.length, 1, `并发首次初始化应仅 1 个成功，实际：${JSON.stringify(raceResults.map((r) => r.status))}`);
    assert.strictEqual(winners[0].body.security.recoveryCodePrompt, true);
    assert.strictEqual(winners[0].body.security.canGenerateRecoveryCodeWithoutPassword, true);
    assert.strictEqual(losers.length, 3, '其余并发初始化应返回 409 ALREADY_INITIALIZED');
    const winnerIdx = raceResults.findIndex((r) => r.status === 201);
    authClients.set(APP, racers[winnerIdx]);
    // 缺少 CSRF 令牌与跨站请求应返回 403
    await expectError(() => api('/api/check-all', { method: 'POST', skipCsrf: true }), 403, 'CSRF');
    await expectError(() => api('/api/check-all', { method: 'POST', headers: { 'Sec-Fetch-Site': 'cross-site' } }), 403, '跨站');
    console.log('✓ 鉴权初始化：未初始化拦截 / 并发 setup 原子性 / CSRF 与安全响应头');

    const recoveryRequest = { method: 'POST', body: {} };
    const setupClient = racers[winnerIdx];
    const anonymousLogs = await fetch(`${APP}/api/logs`);
    assert.strictEqual(anonymousLogs.status, 401);
    assert.strictEqual((await anonymousLogs.json()).code, 'AUTH_REQUIRED');
    for (const path of ['/api/health', '/api/logs']) {
      assert.strictEqual((await setupClient.json(path, { method: 'HEAD' })).status, 404);
      const trailing = await setupClient.json(`${path}/`);
      assert.strictEqual(trailing.status, 404);
      assert.strictEqual(trailing.body.code, 'API_NOT_FOUND');
    }
    const otherClient = new AuthClient(APP);
    await otherClient.ensureAuthenticated({ password: `smoke-pass-${winnerIdx}-ok` });
    const missingCurrentPassword = await setupClient.json('/api/auth/password', { method: 'PUT', body: { newPassword: 'change-pass-1234' } });
    assert.strictEqual(missingCurrentPassword.body.code, 'EMPTY_CURRENT_PASSWORD');
    assert.strictEqual((await otherClient.json('/api/auth/recovery-code', recoveryRequest)).body.code, 'EMPTY_CURRENT_PASSWORD');
    assert.strictEqual((await setupClient.json('/api/auth/recovery-code', { ...recoveryRequest, skipCsrf: true })).status, 403);
    const attempts = await Promise.all([0, 1].map(() => setupClient.json('/api/auth/recovery-code', recoveryRequest)));
    assert.deepStrictEqual(attempts.map((result) => result.status).sort(), [200, 400]);
    const generated = attempts.find((result) => result.status === 200).body;
    assert.match(generated.recoveryCode, /^[a-f0-9]{8}(?:-[a-f0-9]{8}){3}$/);
    assert.strictEqual(generated.security.canGenerateRecoveryCodeWithoutPassword, false);
    console.log('✓ 首次设密会话可免重复验证生成一次恢复码，普通会话和缺少 CSRF 的请求被拒绝');

    let state = await api('/api/state');
    assert.strictEqual(state.bases.length, 2, '应有内置的两个站点');
    assert.strictEqual(state.bases[0].id, 'b_mikan');
    assert.strictEqual(state.bases[1].id, 'b_mikan_overseas');
    assert.ok(state.bases[0].url.includes('mikanime.tv'));
    assert.ok(state.bases[1].url.includes('mikanani.me'));
    console.log('✓ 初始状态 / 内置站点');

    await mediaLibraryChecks();
    await mediaToolsChecks();

    const test = await api('/api/qb/test', {
      method: 'POST',
      body: { baseUrl: QB, username: 'admin', password: 'secret', skipTlsVerify: false },
    });
    assert.strictEqual(test.ok, true);
    assert.strictEqual(test.version, 'v5.0.2');
    assert.strictEqual(test.defaultSavePath, '/downloads/default');
    console.log('✓ qBittorrent 连接测试');

    await api('/api/qb/config', {
      method: 'PUT',
      body: { baseUrl: QB, username: 'admin', password: 'secret', skipTlsVerify: false },
    });
    state = await api('/api/state');
    assert.strictEqual(state.qb.hasPassword, true);
    assert.strictEqual(state.qb.baseUrl, QB);
    assert.ok(state.qb.verifiedAt > 0, '保存刚测试成功的配置应保留验证');
    assert.strictEqual(state.qb.verifiedAt, state.qb.lastTest.at);
    await api('/api/qb/test', { method: 'POST', body: { skipTlsVerify: true } });
    await api('/api/qb/config', { method: 'PUT', body: { skipTlsVerify: true, password: 'different' } });
    assert.strictEqual((await api('/api/state')).qb.verifiedAt, 0, '测试后换密码不能沿用验证');
    await api('/api/qb/config', { method: 'PUT', body: { skipTlsVerify: false, password: 'secret' } });
    await api('/api/qb/test', { method: 'POST', body: {} });
    assert.ok((await api('/api/state')).qb.verifiedAt > 0, '先保存再测试应通过验证');
    const qbDisk = JSON.parse(fs.readFileSync(path.join(DATA_DIR, 'config.json'), 'utf8'));
    assert.strictEqual(qbDisk.qb.password.$anirssSecret, 1, 'qB 密码落盘应为加密信封而非明文');
    console.log('✓ qBittorrent 配置保存 / 密码不明文回传 / 静态加密落盘');

    const pathRes = await api('/api/paths', {
      method: 'POST',
      body: { name: '番剧', root: '/downloads/anime', layout: '' },
    });
    assert.strictEqual(pathRes.path.isDefault, false);
    const defaultDownload = (libraryId) => api('/api/paths/default-download', { method: 'PUT', body: { libraryId } });
    await defaultDownload(pathRes.path.id);
    assert.strictEqual((await api('/api/paths')).paths.find((entry) => entry.isDefault).id, pathRes.path.id);
    await expectError(() => defaultDownload('missing'), 400, '选中的媒体库不存在');
    await defaultDownload('');
    assert.ok((await api('/api/paths')).paths.every((entry) => !entry.isDefault));
    console.log('✓ 媒体库预设');

    const baseRes = await api('/api/bases', {
      method: 'POST',
      body: { name: 'Mock 站点', url: `http://127.0.0.1:${RSS_PORT}`, note: '本地烟测' },
    });
    const mockBaseId = baseRes.base.id;
    assert.strictEqual(baseRes.base.url, `http://127.0.0.1:${RSS_PORT}`);

    const preview = await api('/api/preview', {
      method: 'POST',
      body: {
        baseId: mockBaseId,
        path: '/feed',
        include: '1080p',
        exclude: '合集',
        ignoreCase: true,
      },
    });
    assert.strictEqual(preview.total, 5);
    assert.strictEqual(preview.matched, 3);
    assert.strictEqual(preview.url, `http://127.0.0.1:${RSS_PORT}/feed`);
    console.log('✓ 基础地址 + 路径拼接 / 正则预览');

    const created = await api('/api/subs', {
      method: 'POST',
      body: {
        name: '测试番剧',
        baseId: mockBaseId,
        path: '/feed',
        include: '1080p',
        exclude: '合集',
        ignoreCase: true,
        savePath: '/downloads/anime',
        category: 'anime',
        tags: 'rss,test',
        intervalMin: 10,
        maxPerCheck: 5,
        enabled: true,
        downloadExisting: true,
      },
    });
    const subId = created.sub.id;
    assert.strictEqual(created.check.downloaded, 3, '初始应下载 3 个匹配条目');
    assert.strictEqual(qbAdds.length, 3, 'qB 应收到 3 个种子');
    assert.strictEqual(qbAdds[0].savePath, '/downloads/anime');
    assert.strictEqual(qbAdds[0].hasFile, true, '应优先上传种子文件');
    console.log('✓ 新增追番 / 下载现有匹配 / 保存路径 / 种子文件上传');

    let check = await api(`/api/subs/${subId}/check`, { method: 'POST', body: {} });
    assert.strictEqual(check.newCount, 0);
    assert.strictEqual(check.downloaded, 0);
    assert.strictEqual(qbAdds.length, 3);
    console.log('✓ 去重：重复检查不会重复下载');

    rssItems.push({ id: 6, title: '[Sub] Test Anime - 05 [1080p][简日]', at: Date.now() });
    check = await api(`/api/subs/${subId}/check`, { method: 'POST', body: {} });
    assert.strictEqual(check.newCount, 1);
    assert.strictEqual(check.downloaded, 1);
    assert.strictEqual(qbAdds.length, 4);
    console.log('✓ 自动发现新增条目');

    rssItems.push({ id: 7, title: '[Sub] Test Anime - 06 [1080p][合集]', at: Date.now() });
    check = await api(`/api/subs/${subId}/check`, { method: 'POST', body: {} });
    assert.strictEqual(check.newCount, 1);
    assert.strictEqual(check.downloaded, 0);
    const item7 = check.items.find((it) => it.title.includes('06'));
    assert.ok(item7 && !item7.matched && item7.reason === 'exclude', '合集应被排除规则过滤');
    assert.strictEqual(qbAdds.length, 4);
    console.log('✓ 排除规则生效');

    const created2 = await api('/api/subs', {
      method: 'POST',
      body: {
        name: '重复追番',
        baseId: mockBaseId,
        path: '/feed',
        include: '1080p',
        exclude: '合集',
        savePath: '/downloads/anime',
        downloadExisting: true,
      },
    });
    assert.strictEqual(qbAdds.length, 4, '跨追番相同种子地址不应重复提交');
    assert.ok(created2.check.downloaded >= 1);
    console.log('✓ 跨追番重复地址去重');

    const stateBefore = await api('/api/state');
    const subBefore = stateBefore.subs.find((s) => s.id === subId);
    const seenBefore = subBefore.seenCount;
    const previewSub = await api(`/api/subs/${subId}/preview`, { method: 'POST', body: {} });
    assert.strictEqual(previewSub.total, 7);
    const stateAfterPreview = await api('/api/state');
    assert.strictEqual(stateAfterPreview.subs.find((s) => s.id === subId).seenCount, seenBefore);
    console.log('✓ 预览不会标记已见');

    rssItems.push({ id: 8, title: '[Sub] Test Anime - 07 [1080p][简日]', at: Date.now() });
    qbMode = 'down';
    const outage = await expectError(
      () => api(`/api/subs/${subId}/check`, { method: 'POST', body: {} }),
      502,
      '服务器内部错误',
    );
    assert.strictEqual(outage.data.code, 'QB_UNAVAILABLE');
    // The Fastify contract deliberately redacts public 5xx details while
    // preserving the stable business code and authenticated diagnostic log.
    assert.strictEqual(outage.data.error, '服务器内部错误');
    const diagnostic = await api('/api/logs');
    assert.ok(diagnostic.logs.some((entry) => entry.msg.includes('qBittorrent 不可用')));
    const stateDown = await api('/api/state');
    assert.strictEqual(stateDown.subs.find((s) => s.id === subId).seenCount, seenBefore, 'qB 不可用时不应吞掉新条目');
    qbMode = 'ok';
    check = await api(`/api/subs/${subId}/check`, { method: 'POST', body: {} });
    assert.strictEqual(check.downloaded, 1);
    assert.strictEqual(qbAdds.length, 5);
    console.log('✓ qB 不可用时不标记已见，恢复后自动补下');

    rssItems.push({ id: 9, title: '[Sub] Test Anime - 08 [1080p][简日]', at: Date.now() });
    qbMode = 'fail';
    check = await api(`/api/subs/${subId}/check`, { method: 'POST', body: {} });
    assert.strictEqual(check.downloaded, 0);
    assert.strictEqual(check.failed, 1);
    qbMode = 'ok';
    const downloads = (await api('/api/state')).downloads;
    const failedRec = downloads.find((d) => d.status === 'failed' && d.title.includes('08'));
    assert.ok(failedRec, '应有失败记录');
    const retried = await api(`/api/downloads/${failedRec.id}/retry`, { method: 'POST', body: {} });
    assert.strictEqual(retried.record.status, 'ok');
    console.log('✓ 失败记录与手动重试');

    // qB 中已经存在同 infohash：应标记为 duplicate，而不是 failed
    rssItems.push({ id: 10, title: '[Sub] Test Anime - 09 [1080p][简日]', at: Date.now() });
    const knownInfo = parseTorrentInfo(torrentFor(10));
    assert.ok(knownInfo && knownInfo.hash);
    knownHashes.add(knownInfo.hash);
    const addsBeforeDuplicate = qbAdds.length;
    check = await api(`/api/subs/${subId}/check`, { method: 'POST', body: {} });
    assert.strictEqual(check.downloaded, 1);
    assert.strictEqual(qbAdds.length, addsBeforeDuplicate, '重复种子不应再次提交到 qB');
    const dupRec = (await api('/api/state')).downloads.find((d) => d.title.includes('09') && d.status === 'duplicate');
    assert.ok(dupRec, '重复种子应记录为 duplicate');
    assert.ok(dupRec.error.includes('已存在相同种子'), dupRec.error);
    console.log('✓ 已存在于 qB 的种子识别为重复，不再误报失败');

    // qB 拒绝 .torrent 文件上传时，应自动改用 URL 再提交一次
    rssItems.push({ id: 11, title: '[Sub] Test Anime - 10 [1080p][简日]', at: Date.now() });
    qbMode = 'reject-file';
    const addsBeforeFallback = qbAdds.length;
    check = await api(`/api/subs/${subId}/check`, { method: 'POST', body: {} });
    qbMode = 'ok';
    assert.strictEqual(check.downloaded, 1);
    assert.strictEqual(qbAdds.length, addsBeforeFallback + 1);
    assert.strictEqual(qbAdds[qbAdds.length - 1].hasFile, false, '回退请求应使用 URL，而不是文件');
    const urlRec = (await api('/api/state')).downloads.find((d) => d.title.includes('10') && d.status === 'ok');
    assert.ok(urlRec, 'URL 回退应成功写入记录');
    assert.strictEqual(urlRec.mode, 'url');
    console.log('✓ qB 拒绝 .torrent 文件时自动改用 URL 重试');

    // 一键补下当前已存在的匹配条目（会重置已见后立即检查）
    const existing = await api(`/api/subs/${subId}/download-existing`, { method: 'POST', body: {} });
    assert.ok(existing.downloaded >= 1, '补下现有应至少处理一条');
    console.log('✓ 补下现有匹配');

    // 清空已见 + 旧下载记录不再去重：模拟用户在 qB 里删掉任务后要重新下载
    const resetRes = await api(`/api/subs/${subId}/reset`, { method: 'POST', body: {} });
    assert.ok(resetRes.sub.clearedRecords >= 1, JSON.stringify(resetRes.sub));
    const addsBeforeRedownload = qbAdds.length;
    check = await api(`/api/subs/${subId}/check`, { method: 'POST', body: {} });
    assert.ok(check.downloaded >= 1, JSON.stringify(check));
    assert.ok(qbAdds.length > addsBeforeRedownload, '清空已见后应能重新提交历史条目');
    console.log('✓ 清空已见后旧记录不再拦下载');

    // 单条「重新下载」：忽略本应用的下载记录，强制再提交一次
    const stateForForce = await api('/api/state');
    const forceTarget = stateForForce.downloads.find((d) => d.status === 'ok' && d.itemKey);
    assert.ok(forceTarget, '应有一条成功记录可用于强制重下');
    const forceRes = await api(`/api/subs/${subId}/download`, {
      method: 'POST',
      body: { key: forceTarget.itemKey, force: true },
    });
    assert.strictEqual(forceRes.record.status, 'ok', JSON.stringify(forceRes.record));
    console.log('✓ 单条强制重新下载');

    // 下载记录页的「允许重下」
    const allowTarget = (await api('/api/state')).downloads.find((d) => d.status === 'ok' && d.dedupe !== false);
    if (allowTarget) {
      const allowRes = await api(`/api/downloads/${allowTarget.id}/allow-redownload`, { method: 'POST', body: {} });
      assert.strictEqual(allowRes.ok, true);
      const after = (await api('/api/state')).downloads.find((d) => d.id === allowTarget.id);
      assert.strictEqual(after.dedupe, false);
      console.log('✓ 下载记录标记为允许重下');
    }

    await expectError(
      () => api('/api/preview', { method: 'POST', body: { url: `http://127.0.0.1:${RSS_PORT}/feed`, include: '[' } }),
      400,
      '正则',
    );
    console.log('✓ 非法正则被拒绝');

    await expectError(
      () => api(`/api/bases/${mockBaseId}`, { method: 'DELETE' }),
      409,
      '正在使用',
    );
    console.log('✓ 使用中的站点不可删除');

    const status = await api('/api/qb/status');
    assert.strictEqual(status.ok, true);
    assert.strictEqual(status.active.length, 1);
    console.log('✓ qBittorrent 状态/活动任务');

    // 番组主页 / 封面 / bgm.tv 链接
    const resolved = await api('/api/resolve', {
      method: 'POST',
      body: { url: `http://127.0.0.1:${RSS_PORT}/RSS/Bangumi?bangumiId=4059` },
    });
    assert.strictEqual(resolved.name, 'FX战士久留美');
    assert.ok(resolved.meta && resolved.meta.bgmUrl.includes('bgm.tv/subject/622288'), JSON.stringify(resolved.meta));
    const metaRes = await api('/api/subs', {
      method: 'POST',
      body: {
        url: `http://127.0.0.1:${RSS_PORT}/RSS/Bangumi?bangumiId=4059`,
        downloadExisting: false,
      },
    });
    const metaSub = metaRes.sub;
    assert.strictEqual(metaSub.name, 'FX战士久留美', '未填名称时应从追番地址自动获取');
    assert.ok(metaSub.meta.homeUrl.includes('/Home/Bangumi/4059'), JSON.stringify(metaSub.meta));
    assert.ok(metaSub.meta.bgmUrl.includes('bgm.tv/subject/622288'), JSON.stringify(metaSub.meta));
    assert.ok(metaSub.meta.title.includes('FX战士久留美'), JSON.stringify(metaSub.meta));
    const coverRes = await clientFor(APP).raw(`/api/cover/${metaSub.id}`);
    assert.strictEqual(coverRes.status, 200);
    assert.ok((coverRes.headers.get('content-type') || '').startsWith('image/'));
    assert.strictEqual(coverRes.headers.get('cache-control'), 'private, no-store', '封面代理应禁止共享缓存');
    assert.strictEqual(coverRes.headers.get('content-security-policy'), 'sandbox', '封面代理应启用 sandbox CSP');
    assert.ok((await coverRes.arrayBuffer()).byteLength > 0);
    await api(`/api/subs/${metaSub.id}`, { method: 'DELETE' });
    console.log('✓ 番组主页封面 / bgm.tv 链接');

    // 网络代理保存与测试
    await api('/api/proxy', {
      method: 'PUT',
      body: { enabled: true, type: 'http', host: '127.0.0.1', port: PROXY_PORT, noProxy: '' },
    });
    const proxyState = await api('/api/state');
    assert.strictEqual(proxyState.proxy.enabled, true);
    assert.strictEqual(proxyState.proxy.hasPassword, false);
    const proxyTest = await api('/api/proxy/test', {
      method: 'POST',
      body: { url: `http://127.0.0.1:${RSS_PORT}/feed` },
    });
    if (!proxyTest.ok) console.error('proxyTest debug:', JSON.stringify(proxyTest));
    assert.strictEqual(proxyTest.ok, true, String(proxyTest.error || ''));    assert.ok(proxyHits > 0, '代理服务器应收到请求');
    await api('/api/proxy', {
      method: 'PUT',
      body: { enabled: false, type: 'http', host: '', port: 0, noProxy: '' },
    });
    console.log('✓ 网络代理保存 / 测试');

    // 搜索番剧：番剧 + 发布组
    const found = await api(`/api/search?q=${encodeURIComponent('久留美')}&baseId=${mockBaseId}`);
    assert.strictEqual(found.results.length, 1, JSON.stringify(found));
    const hit = found.results[0];
    assert.strictEqual(hit.bangumiId, '4059');
    assert.ok(hit.title.includes('FX战士久留美'), hit.title);
    const groupNames = hit.subgroups.map((s) => s.name);
    assert.ok(groupNames.includes('字幕组A') && groupNames.includes('字幕组B'), JSON.stringify(groupNames));
    assert.ok(groupNames.includes('字幕组C'), JSON.stringify(groupNames));
    const hitSub = hit.subgroups.find((s) => s.id === '203');
    assert.ok(hitSub && hitSub.matched >= 1 && hitSub.rssUrl.includes('subgroupid=203'), JSON.stringify(hitSub));
    assert.strictEqual(hitSub.episodeCount, 3, '应按番组主页统计真实集数，而不是搜索样本数');
    assert.strictEqual(hitSub.episodeText, '1-3', hitSub.episodeText);
    // 单集体积范围取自字幕组 RSS 的 enclosure 长度（300 / 301 / 302 MB）
    assert.strictEqual(hitSub.sizeCount, 3, JSON.stringify(hitSub));
    assert.strictEqual(hitSub.sizeMin, 300 * 1024 * 1024);
    assert.strictEqual(hitSub.sizeMax, 302 * 1024 * 1024);
    assert.strictEqual(hitSub.batchSize, 0, JSON.stringify(hitSub));
    const hitSubB = hit.subgroups.find((s) => s.id === '71');
    assert.strictEqual(hitSubB.episodeCount, 2, JSON.stringify(hitSubB));
    assert.strictEqual(hitSubB.sizeMin, 410 * 1024 * 1024);
    assert.strictEqual(hitSubB.sizeMax, 411 * 1024 * 1024);
    // 只有一份 01-12 合集的字幕组：没有单集范围，显示合集合计大小
    const hitSubC = hit.subgroups.find((s) => s.id === '900');
    assert.strictEqual(hitSubC.episodeCount, 12, JSON.stringify(hitSubC));
    assert.strictEqual(hitSubC.sizeCount, 0, JSON.stringify(hitSubC));
    assert.strictEqual(hitSubC.batchSize, Math.round(9.8 * 1024 * 1024 * 1024));
    assert.strictEqual(hitSubC.batchLabel, '第 1–12 集');
    console.log('✓ 站点搜索：番剧 + 发布组 + 真实集数 + 体积范围/合集合计');

    // 两段式搜索：core 先返回（体积取番组主页大小），full 再用字幕组 RSS 校正
    // 用 limit=8 让缓存键与上面的默认搜索区分开，才能看到未 enrich 的 core
    const CORE_QUERY = `q=${encodeURIComponent('久留美')}&baseId=${mockBaseId}&limit=8`;
    const core = await api(`/api/search?${CORE_QUERY}&phase=core`);
    assert.strictEqual(core.phase, 'core', JSON.stringify(core.timings));
    assert.strictEqual(core.pending, true);
    assert.strictEqual(core.enriched, false);
    assert.ok(core.timings && core.timings.total >= 0, 'core 应带 timings');
    const coreHit = core.results[0];
    assert.strictEqual(coreHit.bangumiId, '4059');
    const coreSubA = coreHit.subgroups.find((s) => s.id === '203');
    assert.ok(coreSubA, JSON.stringify(coreHit.subgroups.map((s) => s.id)));
    // 主页大小列：300 / 301 / 302 MB 中取最小/最大
    assert.strictEqual(coreSubA.sizeMin, 300 * 1024 * 1024);
    assert.strictEqual(coreSubA.sizeMax, 302 * 1024 * 1024);
    assert.strictEqual(coreSubA.countSource, undefined, 'core 阶段还没读字幕组 RSS');
    const coreSubC = coreHit.subgroups.find((s) => s.id === '900');
    assert.strictEqual(coreSubC.batchSize, Math.round(9.8 * 1024 * 1024 * 1024), 'core 也应显示主页的合集合计大小');
    const enriched = await api(`/api/search?${CORE_QUERY}&phase=full`);
    assert.strictEqual(enriched.phase, 'full');
    assert.strictEqual(enriched.pending, false);
    assert.strictEqual(enriched.enriched, true);
    const enrichedSubA = enriched.results[0].subgroups.find((s) => s.id === '203');
    assert.strictEqual(enrichedSubA.countSource, 'rss', 'full 阶段应由字幕组 RSS 校正');
    assert.strictEqual(enrichedSubA.sizeMax, 302 * 1024 * 1024);
    console.log('✓ 两段式搜索：core 先出主页大小，full 再补 RSS 精确体积');

    // 搜索页（/Home/Search）补齐：只在搜索页里出现的老作品也要能搜到
    const withOld = await api(`/api/search?q=${encodeURIComponent('老番')}&baseId=${mockBaseId}&phase=core`);
    assert.ok(withOld.results.some((r) => r.bangumiId === '9999'), JSON.stringify(withOld.results.map((r) => r.bangumiId)));
    assert.strictEqual(withOld.timings.worksIncomplete, false, JSON.stringify(withOld.timings));
    assert.ok(worksHits > 0, '搜索页应真的被请求到');
    // 只在搜索页出现的那条要能被前端认出来（避免显示「本次匹配 0 条」）
    const worksOnlyHit = withOld.results.find((r) => r.bangumiId === '9999');
    assert.strictEqual(worksOnlyHit.fromWorks, true, JSON.stringify(worksOnlyHit));
    assert.strictEqual(worksOnlyHit.hitCount, 0, JSON.stringify(worksOnlyHit));
    assert.strictEqual(withOld.results.find((r) => r.bangumiId === '4059').fromWorks, false);
    console.log('✓ 搜索页补齐：RSS 里没有的老番也能搜到');

    // RSS 为空、只有搜索页有结果：不能当成「没有匹配的番剧」
    // （RSS 为空时如果提前引用还没赋值的 works，会直接 ReferenceError → 500）
    const worksOnly = await api(`/api/search?q=${encodeURIComponent('空番')}&baseId=${mockBaseId}&phase=core`);
    assert.deepStrictEqual(worksOnly.results.map((r) => r.bangumiId), ['9999']);
    console.log('✓ RSS 为空时按搜索页返回结果（不再误判为没搜到）');

    // 搜索页比旧的 7 秒上限慢：仍要等齐再返回，别退回只剩 RSS 的「一部」
    worksMode = 'slow';
    worksDelay = 7500;
    const slowStart = Date.now();
    const slow = await api(`/api/search?q=${encodeURIComponent('慢')}&baseId=${mockBaseId}&phase=core`);
    const slowMs = Date.now() - slowStart;
    worksMode = 'ok';
    worksDelay = 0;
    assert.ok(slow.results.some((r) => r.bangumiId === '9999'), JSON.stringify(slow.results.map((r) => r.bangumiId)));
    assert.strictEqual(slow.timings.worksIncomplete, false, JSON.stringify(slow.timings));
    assert.ok(slowMs >= 7000 && slowMs < 12000, `应在 7.5s 左右返回，实际 ${slowMs}ms`);
    console.log(`✓ 搜索页慢（7.5s）也会等齐再返回：${slowMs}ms`);

    // 搜索页取不到：先按 RSS 兜底、标记未完成，并把这次 job 摘掉，重搜能补全
    worksMode = 'fail';
    const failedQuery = `q=${encodeURIComponent('恢复')}&baseId=${mockBaseId}&limit=12`;
    const failedCore = await api(`/api/search?${failedQuery}&phase=core`);
    assert.strictEqual(failedCore.timings.worksIncomplete, true, JSON.stringify(failedCore.timings));
    assert.deepStrictEqual(failedCore.results.map((r) => r.bangumiId), ['4059']);
    await api(`/api/search?${failedQuery}&phase=full`); // full 收尾时把半成品从 job 缓存里摘掉
    worksMode = 'ok';
    const retriedSearch = await api(`/api/search?${failedQuery}&phase=core`);
    assert.ok(retriedSearch.results.some((r) => r.bangumiId === '9999'), '重搜应补全老番');
    console.log('✓ 搜索页失败时按 RSS 兜底，重搜可补全');

    // 集数识别工具
    const guessed = await api('/api/guess-episode', {
      method: 'POST',
      body: { text: '[LoliHouse] 某番剧 - 07 [WebRip 1080p HEVC-10bit AAC]\n某番剧 第12集 [1080p]\n[Sub] 某番剧 [01-12合集][1080p]' },
    });
    assert.strictEqual(guessed.results[0].episode, 7);
    assert.strictEqual(guessed.results[1].episode, 12);
    assert.strictEqual(guessed.results[2].kind, 'range');
    assert.strictEqual(guessed.results[2].to, 12);
    console.log('✓ 集数识别工具');

    // 搜索结果封面走同源代理
    const imgRes = await clientFor(APP).raw(`/api/image?url=${encodeURIComponent(`http://127.0.0.1:${RSS_PORT}/cover.jpg`)}`);
    assert.strictEqual(imgRes.status, 200);
    assert.strictEqual(imgRes.headers.get('cache-control'), 'private, no-store', '图片代理应禁止共享缓存');
    assert.strictEqual(imgRes.headers.get('content-security-policy'), 'sandbox', '图片代理应启用 sandbox CSP');
    assert.ok((imgRes.headers.get('content-type') || '').startsWith('image/'));
    console.log('✓ 搜索结果封面同源代理');

    // 补番：磁力链接 + 状态刷新
    const magnetHash = 'c'.repeat(40);
    const magnetUri = `magnet:?xt=urn:btih:${magnetHash}&dn=Extra+Test+01`;
    const extraAddsBefore = qbAdds.length;
    const extraRes = await api('/api/extras', {
      method: 'POST',
      body: { magnet: magnetUri, savePath: '/downloads/anime', category: 'anime', tags: 'extra' },
    });
    assert.strictEqual(extraRes.extra.hash, magnetHash);
    assert.strictEqual(extraRes.extra.source, 'magnet');
    assert.strictEqual(extraRes.extra.name, 'Extra Test 01');
    assert.strictEqual(extraRes.extra.episodeLabel, '第 1 集');
    assert.strictEqual(qbAdds.length, extraAddsBefore + 1, '补番应提交到 qB');
    qbTorrents.set(magnetHash, {
      name: 'Extra Test 01', size: 1000, progress: 0.25, dlspeed: 100, upspeed: 0,
      state: 'downloading', eta: 60, save_path: '/downloads/anime',
    });
    const extraStatus = await api('/api/extras/status', { method: 'POST', body: {} });
    const extraRec = extraStatus.extras.find((x) => x.hash === magnetHash);
    assert.ok(extraRec && extraRec.qb, JSON.stringify(extraStatus.extras));
    assert.strictEqual(extraRec.qb.progress, 0.25);
    assert.strictEqual(extraRec.qb.state, 'downloading');
    console.log('✓ 补番：磁力链接提交 / 状态刷新');

    // 补番：种子文件（base64 上传）
    await expectError(
      () => api('/api/extras/upload', {
        method: 'POST',
        body: { fileBase64: Buffer.from('not-a-torrent').toString('base64'), fileName: 'broken.torrent' },
      }),
      400,
      '种子文件解析失败',
    );
    const fileBuf = torrentFor(99);
    const fileRes = await api('/api/extras/upload', {
      method: 'POST',
      body: { fileBase64: fileBuf.toString('base64'), fileName: 'extra-99.torrent', savePath: '/downloads/anime' },
    });
    assert.strictEqual(fileRes.extra.source, 'file');
    assert.ok(/^[a-f0-9]{40}$/.test(fileRes.extra.hash), fileRes.extra.hash);
    console.log('✓ 补番：种子文件上传');

    // 重复补番应被拒绝
    await expectError(
      () => api('/api/extras', { method: 'POST', body: { magnet: magnetUri } }),
      409,
      '已在补番记录',
    );
    knownHashes.add('d'.repeat(40));
    await expectError(
      () => api('/api/extras', { method: 'POST', body: { magnet: `magnet:?xt=urn:btih:${'d'.repeat(40)}&dn=Dup` } }),
      409,
      '已存在相同种子',
    );
    console.log('✓ 补番：重复种子识别');

    // 补番：下载完成后自动挑正片 + 字幕，平铺到季目录
    const hlHash = 'e'.repeat(40);
    const dlRoot = fs.mkdtempSync(path.join(workspace, 'dl-'));
    const linkRoot = fs.mkdtempSync(path.join(workspace, 'hl-'));
    const showDir = path.join(dlRoot, 'Show');
    fs.mkdirSync(path.join(showDir, 'subs'), { recursive: true });
    fs.mkdirSync(path.join(showDir, 'CDs'), { recursive: true });
    fs.mkdirSync(path.join(showDir, 'Scans'), { recursive: true });
    fs.writeFileSync(path.join(showDir, '[G] Show [01][1080p].mkv'), Buffer.alloc(2048, 7));
    fs.writeFileSync(path.join(showDir, '[G] Show [01][1080p].ass'), 'ass1');
    fs.writeFileSync(path.join(showDir, '[G] Show [02][1080p].mkv'), Buffer.alloc(1024, 8));
    fs.writeFileSync(path.join(showDir, 'subs', '[G] Show [02].ass'), 'ass2');
    fs.writeFileSync(path.join(showDir, '[G] Show [NCOP][1080p].mkv'), 'ncop');
    fs.writeFileSync(path.join(showDir, 'CDs', '01.flac'), 'flac');
    fs.writeFileSync(path.join(showDir, 'Scans', '01.webp'), 'webp');
    const destTpl = path.join(linkRoot, '${name}', 'Season ${season}');
    const hlAdd = await api('/api/extras', {
      method: 'POST',
      body: {
        magnet: `magnet:?xt=urn:btih:${hlHash}&dn=Hardlink+Test`,
        name: 'Hardlink Test',
        savePath: dlRoot,
        hardlinkDest: destTpl,
        season: 1,
      },
    });
    const hlRec = hlAdd.extra;
    assert.strictEqual(hlRec.hardlink.dest, destTpl);
    assert.strictEqual(hlRec.hardlink.season, 1);
    assert.ok(/Hardlink Test[\\/]Season 1$/.test(hlRec.hardlink.destResolved), hlRec.hardlink.destResolved);
    qbTorrents.set(hlHash, {
      name: 'Hardlink Test', size: 4096, progress: 1, dlspeed: 0, upspeed: 0,
      state: 'stalledUP', eta: 0, save_path: dlRoot,
    });
    qbFiles.set(hlHash, [
      { name: 'Show/[G] Show [01][1080p].mkv', size: 2048, progress: 1, priority: 1 },
      { name: 'Show/[G] Show [01][1080p].ass', size: 4, progress: 1, priority: 1 },
      { name: 'Show/[G] Show [02][1080p].mkv', size: 1024, progress: 1, priority: 1 },
      { name: 'Show/subs/[G] Show [02].ass', size: 4, progress: 1, priority: 1 },
      { name: 'Show/[G] Show [NCOP][1080p].mkv', size: 4, progress: 1, priority: 1 },
      { name: 'Show/CDs/01.flac', size: 4, progress: 1, priority: 1 },
      { name: 'Show/Scans/01.webp', size: 4, progress: 1, priority: 1 },
      { name: 'Show/[G] Show [03][1080p].mkv', size: 100, progress: 0.4, priority: 1 },
    ]);
    const hlStatus = await api('/api/extras/status', { method: 'POST', body: {} });
    const hlDone = hlStatus.extras.find((x) => x.hash === hlHash);
    assert.ok(hlDone && hlDone.hardlink && hlDone.hardlink.done, JSON.stringify(hlDone && hlDone.hardlink));
    const seasonDir = path.join(linkRoot, 'Hardlink Test', 'Season 1');
    assert.strictEqual(hlDone.hardlink.videos, 2);
    assert.strictEqual(hlDone.hardlink.subs, 2);
    assert.strictEqual(hlDone.hardlink.linked, 4);
    assert.ok(fs.existsSync(path.join(seasonDir, '[G] Show [01][1080p].mkv')), '正片应平铺到季目录');
    assert.ok(fs.existsSync(path.join(seasonDir, '[G] Show [01][1080p].ass')), '同名字幕应一起链接');
    assert.ok(fs.existsSync(path.join(seasonDir, '[G] Show [02][1080p].ass')), 'subs/ 里的同集字幕应匹配并跟随剧集命名');
    assert.ok(!fs.existsSync(path.join(seasonDir, '01.flac')), 'CDs 应被排除');
    assert.ok(!fs.existsSync(path.join(seasonDir, '[G] Show [NCOP][1080p].mkv')), 'NCOP 应被排除');
    assert.ok(!fs.existsSync(path.join(seasonDir, '[G] Show [03][1080p].mkv')), '未下载完的文件不应链接');
    assert.strictEqual(fs.statSync(path.join(showDir, '[G] Show [01][1080p].mkv')).nlink, 2, '源文件应保持做种');
    console.log('✓ 补番：自动挑正片 + 字幕到季目录');

    // 手动再跑一次：识别为已存在，不重复创建
    const hlAgain = await api(`/api/extras/${hlRec.id}/hardlink`, { method: 'POST', body: {} });
    assert.strictEqual(hlAgain.ok, true, JSON.stringify(hlAgain));
    assert.strictEqual(hlAgain.result.linked, 0);
    assert.strictEqual(hlAgain.result.existed, 4);
    console.log('✓ 补番：硬链接幂等');

    // 集数偏移 + 重命名：视频 01/02 → 13/14，字幕按目标集数配对
    const renamedRoot = path.join(linkRoot, 'renamed');
    const renamed = await api(`/api/extras/${hlRec.id}/hardlink`, {
      method: 'PUT',
      body: { dest: renamedRoot, rename: true, offset: 12 },
    });
    assert.strictEqual(renamed.extra.hardlink.rename, true, JSON.stringify(renamed.extra.hardlink));
    assert.strictEqual(renamed.extra.hardlink.offset, 12);
    assert.strictEqual(renamed.extra.hardlink.subOffset, null, '字幕偏移缺省应表示「跟随整体偏移」');
    const renamedRun = await api(`/api/extras/${hlRec.id}/hardlink`, { method: 'POST', body: {} });
    assert.strictEqual(renamedRun.ok, true, JSON.stringify(renamedRun));
    assert.ok(fs.existsSync(path.join(renamedRoot, 'Hardlink Test - 13.mkv')), '视频应重命名为 13');
    assert.ok(fs.existsSync(path.join(renamedRoot, 'Hardlink Test - 13.ass')), '同名字幕应跟随 13');
    assert.ok(fs.existsSync(path.join(renamedRoot, 'Hardlink Test - 14.ass')), 'subs/ 里的 02 集字幕应配对到 14');
    console.log('✓ 补番：集数偏移 + 重命名');

    // 外挂字幕库：上传 zip（含目录层级）→ 自动解压入库 → 自动重新硬链接
    const subsZip = buildZip([
      { name: 'chs/02.ass', data: 'chs subtitle', utf8Name: true },
      { name: 'cht/02.ass', data: 'cht subtitle', utf8Name: true },
      { name: 'readme.txt', data: '不是字幕', utf8Name: true },
    ]);
    const subsUp = await api(`/api/extras/${hlRec.id}/subs/upload`, {
      method: 'POST',
      body: { files: [{ name: 'subs.zip', data: subsZip.toString('base64') }] },
    });
    assert.strictEqual(subsUp.ok, true, JSON.stringify(subsUp));
    assert.strictEqual(subsUp.added.length, 2, JSON.stringify(subsUp));
    assert.deepStrictEqual(subsUp.added.map((s) => s.name), ['chs/02.ass', 'cht/02.ass'], JSON.stringify(subsUp));
    assert.ok(subsUp.skipped.some((s) => s.name === 'readme.txt'), '非字幕文件应被跳过');
    assert.ok(subsUp.link && (subsUp.link.linked + subsUp.link.copied) >= 2, JSON.stringify(subsUp.link));
    // 同集字幕总数变多后，种子自带字幕也会改用带序号的新名字（sub1）；
    // 外挂字幕按目录识别语言（chs → zh、cht → zh-Hant），跟随剧集最终文件名
    assert.ok(fs.existsSync(path.join(renamedRoot, 'Hardlink Test - 14.sub1.ass')), '种子字幕随同集多份改为序号命名');
    assert.ok(fs.existsSync(path.join(renamedRoot, 'Hardlink Test - 14.zh.ass')), '外挂字幕应按目标集数配对并带语言标签');
    assert.ok(fs.existsSync(path.join(renamedRoot, 'Hardlink Test - 14.zh-Hant.ass')), '第二份字幕应有独立语言标签');
    assert.ok(fs.existsSync(path.join(DATA_DIR, 'subtitles', hlRec.id, 'chs', '02.ass')), '字幕应保留压缩包目录层级入库');
    console.log('✓ 补番：字幕 zip 上传自动解压并重新硬链接');

    // 从链接抓取单个字幕文件
    const subsFetch = await api(`/api/extras/${hlRec.id}/subs/fetch`, {
      method: 'POST',
      body: { url: `http://127.0.0.1:${RSS_PORT}/subs/dl/02.ass` },
    });
    assert.strictEqual(subsFetch.ok, true, JSON.stringify(subsFetch));
    assert.strictEqual(subsFetch.added.length, 1, JSON.stringify(subsFetch));
    assert.ok(fs.existsSync(path.join(renamedRoot, 'Hardlink Test - 14.sub4.ass')), 'URL 字幕应入库并链接');
    console.log('✓ 补番：从链接抓取字幕');

    // 删除单个 / 清空字幕库
    const rmOne = await api(`/api/extras/${hlRec.id}/subs?name=${encodeURIComponent('chs/02.ass')}`, { method: 'DELETE' });
    assert.strictEqual(rmOne.ok, true, JSON.stringify(rmOne));
    assert.ok(!fs.existsSync(path.join(DATA_DIR, 'subtitles', hlRec.id, 'chs', '02.ass')), '删除后源文件应消失');
    const stateAfterRm = await api('/api/extras/status', { method: 'POST', body: {} });
    const recAfterRm = stateAfterRm.extras.find((x) => x.hash === hlHash);
    assert.strictEqual(recAfterRm.subs.length, 2, JSON.stringify(recAfterRm.subs));
    const uploadLabel = (label, name) => api(`/api/extras/${hlRec.id}/subs/upload`, {
      method: 'POST', body: { label, files: [{ name, data: Buffer.from(label || 'auto').toString('base64') }] },
    });
    await expectError(() => uploadLabel('../bad', '02.ass'), 400, '字幕标识');
    await uploadLabel('', '[星空组] 02.CHS.srt');
    assert.ok(fs.existsSync(path.join(renamedRoot, 'Hardlink Test - 14.srt')));
    for (const label of ['甲组.修订版', '乙组']) {
      await uploadLabel(label, '02.CHT.ass');
      assert.strictEqual(fs.readFileSync(path.join(renamedRoot, `Hardlink Test - 14.${label}.ass`), 'utf8'), label);
    }
    await api(`/api/extras/${hlRec.id}/subs/fetch`, {
      method: 'POST', body: { label: '下载组.V2', url: `http://127.0.0.1:${RSS_PORT}/subs/dl/02.ass` },
    });
    assert.ok(fs.existsSync(path.join(renamedRoot, 'Hardlink Test - 14.下载组.V2.ass')));
    const collisionZip = buildZip([{ name: '@乙组/02.CHT.ass', data: 'overwrite', utf8Name: true }]);
    const collision = await api(`/api/extras/${hlRec.id}/subs/upload`, {
      method: 'POST', body: { label: '', files: [{ name: 'collision.zip', data: collisionZip.toString('base64') }] },
    });
    assert.strictEqual(collision.added.length, 0);
    assert.strictEqual(fs.readFileSync(path.join(renamedRoot, 'Hardlink Test - 14.乙组.ass'), 'utf8'), '乙组');
    await uploadLabel('简繁组', '02.ass');
    assert.ok(fs.existsSync(path.join(renamedRoot, 'Hardlink Test - 14.简繁组.ass')));
    const labeled = (await api('/api/state')).extras.find((x) => x.id === hlRec.id).subs;
    assert.ok(labeled.some((s) => s.label === '甲组.修订版'));
    await uploadLabel('', 'Show - 99.chs_jpn.ass');
    const unmatched = (await api('/api/state')).extras.find((x) => x.id === hlRec.id);
    assert.match(unmatched.hardlink.error, /字幕未匹配到视频/);
    const rmAll = await api(`/api/extras/${hlRec.id}/subs?all=1`, { method: 'DELETE' });
    assert.strictEqual(rmAll.ok, true, JSON.stringify(rmAll));
    const stateAfterAll = await api('/api/extras/status', { method: 'POST', body: {} });
    assert.strictEqual(stateAfterAll.extras.find((x) => x.hash === hlHash).subs.length, 0);
    console.log('✓ 补番：字幕库删除 / 清空');

    // 本次不硬链接：手动触发也会被拒绝，目标模板保留
    const disabled = await api(`/api/extras/${hlRec.id}/hardlink`, { method: 'PUT', body: { enabled: false } });
    assert.strictEqual(disabled.extra.hardlink.enabled, false);
    await expectError(
      () => api(`/api/extras/${hlRec.id}/hardlink`, { method: 'POST', body: {} }),
      400,
      '已关闭',
    );
    const reenabled = await api(`/api/extras/${hlRec.id}/hardlink`, {
      method: 'PUT',
      body: { enabled: true, rename: false, offset: 0 },
    });
    assert.strictEqual(reenabled.extra.hardlink.enabled, true);
    assert.strictEqual(reenabled.extra.hardlink.rename, false);
    console.log('✓ 补番：本次是否硬链接开关');

    // 修改目标模板与季：旧目录里的链接保留，新目录由手动/巡检补齐
    const movedRoot = path.join(linkRoot, 'moved');
    const moved = await api(`/api/extras/${hlRec.id}/hardlink`, {
      method: 'PUT',
      body: { dest: path.join(movedRoot, '${name}', 'Season ${season}'), season: 2 },
    });
    assert.strictEqual(moved.extra.hardlink.season, 2);
    assert.strictEqual(moved.extra.hardlink.done, false);
    assert.ok(/Hardlink Test[\\/]Season 2$/.test(moved.extra.hardlink.destResolved), moved.extra.hardlink.destResolved);
    const movedRun = await api(`/api/extras/${hlRec.id}/hardlink`, { method: 'POST', body: {} });
    assert.strictEqual(movedRun.ok, true, JSON.stringify(movedRun));
    assert.strictEqual(movedRun.result.linked, 4);
    assert.ok(fs.existsSync(path.join(movedRoot, 'Hardlink Test', 'Season 2', '[G] Show [01][1080p].mkv')));
    assert.ok(fs.existsSync(path.join(seasonDir, '[G] Show [01][1080p].mkv')), '旧目录里的硬链接应保留');
    console.log('✓ 补番：修改目标/季后重新链接');

    // 设置：模式、扩展名、排除规则、默认模板
    const hlCfg = await api('/api/hardlink', {
      method: 'PUT',
      body: {
        mode: 'season', videoExts: 'mkv', subExts: 'ass', excludeDirs: 'cds,scans,sp',
        excludeTags: 'ncop,sp', includeFonts: false, stripRoot: false, defaultDest: destTpl,
      },
    });
    assert.strictEqual(hlCfg.hardlink.mode, 'season');
    assert.strictEqual(hlCfg.hardlink.videoExts, 'mkv');
    assert.strictEqual(hlCfg.hardlink.subExts, 'ass');
    assert.strictEqual(hlCfg.hardlink.defaultDest, destTpl);
    const stateHl = (await api('/api/state')).hardlink;
    assert.strictEqual(stateHl.excludeTags, 'ncop,sp');
    await expectError(
      () => api('/api/hardlink', { method: 'PUT', body: { defaultDest: 'relative/path' } }),
      400,
      '绝对路径',
    );
    console.log('✓ 补番：硬链接设置保存 / 校验');

    // 目录权限检查：用于解释「无法创建目标目录」
    const probe = await api(`/api/hardlink/probe?path=${encodeURIComponent(dlRoot)}`);
    assert.strictEqual(probe.probe.exists, true, JSON.stringify(probe));
    assert.strictEqual(probe.probe.writable, true, JSON.stringify(probe));
    await expectError(() => api('/api/hardlink/probe?path=relative/path'), 400, '绝对路径');
    console.log('✓ 补番：目录权限检查');

    // 镜像模式：全部匹配文件 + 去掉种子顶层目录
    const mirrorDest = path.join(linkRoot, 'mirror');
    const mirrorCfg = await api('/api/hardlink', { method: 'PUT', body: { mode: 'mirror', stripRoot: true } });
    assert.strictEqual(mirrorCfg.hardlink.mode, 'mirror');
    await api(`/api/extras/${hlRec.id}/hardlink`, { method: 'PUT', body: { dest: mirrorDest } });
    const mirrorRun = await api(`/api/extras/${hlRec.id}/hardlink`, { method: 'POST', body: {} });
    assert.strictEqual(mirrorRun.ok, true, JSON.stringify(mirrorRun));
    assert.strictEqual(mirrorRun.result.linked, 3);
    assert.ok(fs.existsSync(path.join(mirrorDest, '[G] Show [01][1080p].mkv')), 'stripRoot 后应去掉 Show/ 这一层');
    assert.ok(fs.existsSync(path.join(mirrorDest, '[G] Show [NCOP][1080p].mkv')), '镜像模式不排除 NCOP');
    console.log('✓ 补番：镜像模式 / 去掉种子顶层目录');

    // 没有设置硬链接目录时手动触发应报错
    await expectError(
      () => api(`/api/extras/${extraRec.id}/hardlink`, { method: 'POST', body: {} }),
      400,
      '没有设置硬链接目录',
    );
    fs.rmSync(dlRoot, { recursive: true, force: true });
    fs.rmSync(linkRoot, { recursive: true, force: true });
    console.log('✓ 补番：未设置目标目录时拒绝执行');

    // 删除补番记录 / 删除 qB 任务
    const delRes = await api(`/api/extras/${extraRec.id}`, { method: 'DELETE' });
    assert.strictEqual(delRes.ok, true);
    const fileRec = (await api('/api/extras')).extras.find((x) => x.source === 'file' && x.ok);
    assert.ok(fileRec, '应有种子文件补番记录');
    await api(`/api/extras/${fileRec.id}?deleteTorrent=1&deleteFiles=1`, { method: 'DELETE' });
    assert.ok(qbDeletes.length >= 1, '应调用 qB 删除接口');
    assert.strictEqual(qbDeletes[qbDeletes.length - 1].deleteFiles, true);
    console.log('✓ 补番：删除记录 / 删除任务');

    const exported = await clientFor(APP).raw('/api/export');
    assert.strictEqual(exported.status, 200);
    const exp = await exported.json();
    assert.ok(exp.subs.length >= 2);
    assert.strictEqual(exp.qb.password, undefined);
    assert.strictEqual(exp.bases, undefined, '导出不应包含内置站点');
    assert.ok(exp.extras.every((x) => x.qb === undefined), '导出不应包含 qB 运行快照');
    assert.ok(exp.extras.every((x) => !x.hardlink || x.hardlink.done === undefined), '导出不应包含硬链接运行态');
    console.log('✓ 配置导出不含密码 / 不含站点 / 不含补番运行态');

    const finalState = await api('/api/state');
    const stats = finalState.stats;
    assert.strictEqual(stats.subs, 2);
    assert.ok(stats.downloadsTotal >= 4);
    console.log(`✓ 统计：追番 ${stats.subs}，下载成功 ${stats.downloadsTotal}，失败 ${stats.failed}`);

    const libraryRoot = path.join(DATA_DIR, 'routing-library');
    fs.mkdirSync(libraryRoot);
    const { path: routingLibrary } = await api('/api/paths', {
      method: 'POST', body: { name: '路由测试库', root: libraryRoot, layout: '${series}/S${season}' },
    });
    const libraryId = routingLibrary.id;
    const resolve = (season) => api('/api/media-library/resolve', { method: 'POST', body: { libraryId, name: '测试:番剧', season } });
    assert.strictEqual((await resolve(2)).import.path, path.join(libraryRoot, '测试_番剧', 'S2'));
    assert.match((await resolve('')).import.error, /季号/);
    const routed = await api('/api/extras', { method: 'POST', body: { libraryId, season: 2, name: '测试:番剧', magnet: `magnet:?xt=urn:btih:${'f0'.repeat(20)}&dn=Routing` } });
    assert.strictEqual(routed.extra.savePath, '');
    assert.strictEqual(routed.extra.hardlink.dest, path.join(libraryRoot, '测试_番剧', 'S2'));
    const subBinding = await api(`/api/subs/${subId}`, { method: 'PUT', body: { libraryId, librarySeason: 2, savePath: '' } });
    assert.strictEqual(subBinding.sub.libraryId, libraryId);
    await expectError(() => api(`/api/paths/${libraryId}`, { method: 'DELETE' }), 409, '正在使用');
    await api(`/api/paths/${libraryId}`, { method: 'PUT', body: { layout: '${series}/Season ${season}' } });
    const rerouted = await api(`/api/subs/${subId}/download`, { method: 'POST', body: { key: forceTarget.itemKey, force: true } });
    assert.strictEqual(path.dirname(path.dirname(rerouted.record.savePath)), libraryRoot);
    assert.strictEqual(path.basename(rerouted.record.savePath), 'Season 2');
    const oldExtra = (await api('/api/extras')).extras.find((entry) => entry.id === routed.extra.id);
    assert.strictEqual(oldExtra.hardlink.dest, routed.extra.hardlink.dest);
    assert.strictEqual(oldExtra.savePath, routed.extra.savePath);
    console.log('✓ 媒体库引用：共用变量、追番采用最新目录、补番保留提交时的目录');

    const downloadRoot = path.join(DATA_DIR, 'extra-downloads');
    const sharedDownload = path.join(downloadRoot, '别名');
    const { path: downloadPreset } = await api('/api/paths', {
      method: 'POST', body: { name: '补番下载库', root: downloadRoot, layout: '${series}/S${season}' },
    });
    const pathSettings = { libraryId, seriesName: 'abcd', savePath: downloadRoot, downloadFolder: '别名' };
    const season2 = path.join(libraryRoot, 'abcd', 'Season 2');
    const season3 = path.join(libraryRoot, 'abcd', 'Season 3');
    const seasonEntries = [2, 3].map((season) => ({
      magnet: `magnet:?xt=urn:btih:${String(season).repeat(38)}a9&dn=Release+S${season}`, season,
    }));
    const { entries: taskFolders } = await api('/api/extras/preview-paths', {
      method: 'POST', body: { downloadLibraryId: downloadPreset.id, useTaskNameFolder: true, downloadFolder: '  ', entries: seasonEntries },
    });
    assert.deepStrictEqual(taskFolders.map((item) => item.savePath), ['Release S2', 'Release S3'].map((name) => path.join(downloadRoot, name)));
    const { entries: extraPaths } = await api('/api/extras/preview-paths', {
      method: 'POST', body: { ...pathSettings, downloadLibraryId: downloadPreset.id, savePath: '', entries: seasonEntries },
    });
    assert.deepStrictEqual(extraPaths, [
      { name: 'Release S2', savePath: sharedDownload, destResolved: season2 },
      { name: 'Release S3', savePath: sharedDownload, destResolved: season3 },
    ]);
    const { entries: customPaths } = await api('/api/extras/preview-paths', {
      method: 'POST',
      body: { libraryId, seriesName: 'abcd', hardlinkDest: path.join(libraryRoot, 'Specials'), entries: [seasonEntries[0]] },
    });
    assert.deepStrictEqual(customPaths, [{ name: 'Release S2', savePath: '', destResolved: path.join(libraryRoot, 'Specials') }]);
    const { extra: extraS2 } = await api('/api/extras', { method: 'POST', body: { ...pathSettings, ...seasonEntries[0] } });
    const { extra: extraS3 } = await api('/api/extras', {
      method: 'POST', body: { ...pathSettings, downloadLibraryId: downloadPreset.id, savePath: '', ...seasonEntries[1] },
    });
    assert.strictEqual(extraS2.savePath, sharedDownload);
    assert.strictEqual(extraS3.savePath, sharedDownload);
    assert.strictEqual(extraS3.hardlink.destResolved, season3);
    fs.mkdirSync(sharedDownload, { recursive: true });
    const sourceFile = 'Release S2 - 01.mkv';
    fs.writeFileSync(path.join(sharedDownload, sourceFile), 'video');
    qbTorrents.set(extraS2.hash, { name: extraS2.name, progress: 1, state: 'stalledUP', save_path: sharedDownload });
    qbFiles.set(extraS2.hash, [{ name: sourceFile, size: 5, progress: 1 }]);
    const runExtraS2 = await api(`/api/extras/${extraS2.id}/hardlink`, { method: 'POST', body: {} });
    assert.strictEqual(runExtraS2.ok, true, JSON.stringify(runExtraS2));
    assert.strictEqual(runExtraS2.extra.hardlink.lastDest, season2);
    assert.strictEqual(fs.statSync(path.join(season2, sourceFile)).ino, fs.statSync(path.join(sharedDownload, sourceFile)).ino);
    const updatedSeason = await api(`/api/extras/${extraS2.id}/hardlink`, { method: 'PUT', body: { season: 4 } });
    assert.strictEqual(updatedSeason.extra.hardlink.destResolved, path.join(libraryRoot, 'abcd', 'Season 4'));
    assert.strictEqual(updatedSeason.extra.hardlink.lastDest, season2);

    const routeInput = { libraryId, name: 'abcd:efg', seriesName: 'abcd', librarySeason: 2, savePath: '' };
    const directPreview = await api('/api/media-library/resolve', { method: 'POST', body: { ...routeInput, season: 2 } });
    assert.strictEqual(directPreview.import.path, season2);
    await api(`/api/subs/${subId}`, { method: 'PUT', body: routeInput });
    const { sub: renamedSub } = await api(`/api/subs/${subId}`, { method: 'PUT', body: { name: 'abbr:renamed' } });
    assert.strictEqual(renamedSub.seriesName, 'abcd');
    const downloadS2 = await api(`/api/subs/${subId}/download`, { method: 'POST', body: { key: forceTarget.itemKey, force: true } });
    assert.strictEqual(downloadS2.record.savePath, season2);
    const { entries: unresolvedPaths } = await api('/api/extras/preview-paths', {
      method: 'POST', body: { ...pathSettings, savePath: '', entries: [seasonEntries[0]] },
    });
    assert.match(unresolvedPaths[0].error, /下载目录/);
    console.log('✓ 路径预览与实际提交：续作沿用系列，补番共用下载目录并分季入库');

    const submittedBeforeManual = qbAdds.length;
    for (const id of [201, 202, 203]) rssItems.push({ id, title: `手动检查测试 - ${id}`, at: Date.now() });
    const seeded = await api('/api/subs', {
      method: 'POST',
      body: { name: '手动检查', baseId: mockBaseId, path: '/feed', include: '手动检查测试', maxPerCheck: 1, enabled: false, fetchMeta: false },
    });
    assert.strictEqual(seeded.check.seedOnly, true);
    assert.strictEqual(qbAdds.length, submittedBeforeManual);
    const seededUrl = `/api/subs/${seeded.sub.id}`;
    const checkSeeded = (body) => api(`${seededUrl}/check`, { method: 'POST', body });
    const skipItem = (key, skipped) => api(`${seededUrl}/skip-item`, { method: 'PUT', body: { key, skipped } });
    const skipKey = 'mock-201';
    const diskConfig = () => JSON.parse(fs.readFileSync(path.join(DATA_DIR, 'config.json'), 'utf8'));
    await skipItem(skipKey, true);
    assert.deepStrictEqual(diskConfig().subs.find((sub) => sub.id === seeded.sub.id).skippedItemKeys, [skipKey]);
    await expectError(() => api(`${seededUrl}/download`, { method: 'POST', body: { key: skipKey, force: true } }), 409, '该条目已跳过');
    const previewSeeded = await api(`${seededUrl}/preview`, { method: 'POST', body: {} });
    assert.strictEqual(previewSeeded.items.find((item) => item.key === skipKey).skipped, true);
    assert.strictEqual((await checkSeeded({})).downloaded, 0, '常规检查只处理新增条目');

    const firstManualCheck = await checkSeeded({ includeExisting: true });
    assert.strictEqual(firstManualCheck.newCount, 0);
    assert.strictEqual(firstManualCheck.downloaded, 1);
    assert.strictEqual(firstManualCheck.skippedCount, 1);
    assert.strictEqual((await checkSeeded({ includeExisting: true })).downloaded, 1, '后续检查能继续处理超额的已见条目');
    assert.strictEqual((await checkSeeded({ includeExisting: true })).downloaded, 0, '重复检查不重新提交');
    assert.strictEqual(qbAdds.length, submittedBeforeManual + 2);
    assert.strictEqual((await api('/api/state')).downloads.some((entry) => entry.subId === seeded.sub.id && entry.itemKey === skipKey), false);
    await skipItem(skipKey, false);
    assert.strictEqual((await checkSeeded({})).downloaded, 1, '恢复后常规检查可提交被跳过的条目');
    assert.strictEqual(qbAdds.length, submittedBeforeManual + 3);
    console.log('✓ 手动检查补下初始化已见条目，逐条跳过与恢复，遵守上限并去重');

    // 健康检查标识与导入配置（放在统计之后，因为导入是覆盖式的）
    const health = await api('/api/health');
    assert.strictEqual(health.app, TARGET.app);
    // 导入前先让 qB 处于「已验证」、代理带密码，验证导入会保留验证状态和密码
    await api('/api/qb/test', { method: 'POST', body: {} });
    await api('/api/proxy', {
      method: 'PUT',
      body: { enabled: false, type: 'http', host: '', port: 0, noProxy: '', password: 'proxy-secret' },
    });
    const beforeImport = await api('/api/state');
    const logPage = await api('/api/logs');
    assert.ok(Array.isArray(logPage.logs) && logPage.logs.length > 0 && logPage.logs.length <= 200);
    assert.ok(beforeImport.qb.verifiedAt > 0, '导入前应处于已验证状态');
    assert.strictEqual(beforeImport.proxy.hasPassword, true, '导入前代理应已保存密码');
    const pwBefore = beforeImport.qb.hasPassword;
    const imported = await api('/api/import', {
      method: 'POST',
      body: {
        app: 'anirss',
        bases: [{ id: 'b_imported', name: '导入站点', url: 'https://example.test', note: '' }],
        paths: [{ id: 'p_imported', name: '导入路径', template: '/imported/${name}' }],
        subs: [{
          id: 's_imported',
          name: '导入追番',
          url: 'https://example.test/RSS/Bangumi?bangumiId=1',
          include: '1080p',
          exclude: '',
          savePath: '/imported/导入追番',
          enabled: false,
          intervalMinutes: 30,
          maxPerCheck: 3,
          ignoreCase: true,
          needsSeed: true,
        }],
        extras: [],
        qb: { baseUrl: QB, username: 'admin', skipTlsVerify: false, password: 'file-qb-pass' },
        proxy: { enabled: false, type: 'http', host: '', port: 0, username: '', noProxy: '', skipTlsVerify: false, password: 'file-proxy-pass' },
      },
    });
    assert.strictEqual(imported.totals.subs, 1);
    assert.strictEqual(imported.totals.bases, 1);
    assert.strictEqual(imported.totals.paths, 1);
    const afterImport = await api('/api/state');
    assert.strictEqual(afterImport.subs.length, 1, '导入是覆盖式的');
    assert.strictEqual(afterImport.subs[0].name, '导入追番');
    assert.strictEqual(afterImport.qb.hasPassword, pwBefore, '导入不应清掉本机 qB 密码');
    assert.deepStrictEqual(afterImport.qb, beforeImport.qb);
    assert.deepStrictEqual(afterImport.proxy, beforeImport.proxy);
    assert.strictEqual(afterImport.proxy.hasPassword, true, '导入不应清掉本机代理密码');
    // 文件里塞的密码不能被采用：仍用本机保存的密码登录 mock qB（它只认 secret）
    const retest = await api('/api/qb/test', { method: 'POST', body: {} });
    assert.strictEqual(retest.ok, true, '导入文件里的密码不应生效');
    await expectError(() => api('/api/import', { method: 'POST', body: { hello: 1 } }), 400, '没有可导入的配置项');
    console.log('✓ 配置导入（覆盖式 / 保留密码 / 保留 qB 验证 / 拒绝空文件）');

    await productionChecks();
    await securityLifecycleChecks();

    console.log(`\n全部通过。qB 收到 ${qbAdds.length} 个种子，RSS 拉取 ${rssHits} 次。`);
  } finally {
    await stopService(service);
    for (const server of fixtures) {
      server.closeAllConnections?.();
      await new Promise((resolve) => server.close(resolve));
    }
  }
}

withTestWorkspace(process.env.ANIRSS_SMOKE_DATA || os.tmpdir(), 'anirss-smoke-', async (workspace) => {
  console.log(`烟测：Fastify ${TARGET.app} ${TARGET.version}`);
  try { await main(workspace); } catch (error) {
    for (const dir of [DATA_DIR, PROD_DATA_DIR, `${DATA_DIR}-sec`]) {
      try {
        const log = fs.readFileSync(path.join(dir, 'stdout.log'), 'utf8');
        console.error(`\n--- anirss log (${path.basename(dir)}) ---\n${log.slice(-4000)}`);
      } catch { /* ignore */ }
    }
    throw error;
  }
}).catch((e) => {
  console.error('\n烟测失败：', e && e.stack ? e.stack : e);
  process.exitCode = 1;
});
