'use strict';

const assert = require('assert');
const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { parseFeed, decodeEntities } = require('../app/server/rss');
const { parseTorrentInfo, magnetInfoHash } = require('../app/server/bencode');
const {
  deriveHomeUrl, parseMikanDetail, parseMikanHome, parseMikanSearch, parseEpisodePage, parseSubgroups, parseSubgroupEpisodes, cleanFeedTitle,
  parseSizeText, classifySizeItem, sizeStats,
} = require('../app/server/meta');
const { normalizeProxy, isNoProxy, publicProxy, prepareProxyRequest, proxyError, proxyFor, isProxyEnabled } = require('../app/server/proxy');
const { extractArchive, archiveKind } = require('../app/server/archive');
const { buildZip } = require('./zip-builder');
const zlib = require('zlib');
const {
  compileFilters, matchTitle, composeUrl, normalizeBaseUrl,
  isHttpUrl, filenameFromUrl, formatBytes, guessEpisode, episodeRanges,
} = require('../app/server/util');

let passed = 0;
function test(name, fn) {
  try {
    fn();
    passed++;
    console.log(`✓ ${name}`);
  } catch (e) {
    console.error(`✗ ${name}`);
    throw e;
  }
}

async function testAsync(name, fn) {
  try {
    await fn();
    passed++;
    console.log(`✓ ${name}`);
  } catch (e) {
    console.error(`✗ ${name}`);
    throw e;
  }
}

test('蜜柑 API：番组详情与订阅地址映射', () => {
  const home = 'https://mikanani.me/Home/Bangumi/42';
  const detail = parseMikanDetail({
    id: 42, title: '示例', coverUrl: '/poster.jpg', bangumiUrl: 'https://bgm.tv/subject/123',
    subtitleGroups: [{ id: 7, name: '测试组', episodeCount: 24 }], officialHomePage: 'System.Collections.Generic.List',
  }, home);
  assert.strictEqual(detail.cover, 'https://mikanani.me/poster.jpg');
  assert.strictEqual(detail.bgmId, '123');
  assert.strictEqual(detail.officialSite, '');
  assert.strictEqual(detail.subgroups[0].rssUrl, 'https://mikanani.me/RSS/Bangumi?bangumiId=42&subgroupid=7');
  assert.strictEqual(detail.subgroups[0].episodeRows, 24);
  assert.throws(() => parseMikanDetail({ id: 43, title: '错误', subtitleGroups: [] }, home));
});

test('状态缓存：条件命中不构建，压缩与原文复用快照，版本变化后刷新', () => {
  const { createStateCache } = require('../app/server/state-cache');
  let revision = 1;
  let builds = 0;
  const read = createStateCache({
    stateEtag: () => `"${revision}"`,
    state: () => ({ revision, builds: ++builds }),
  });
  assert.deepStrictEqual(read('"1"', true), { etag: '"1"', body: null });
  assert.strictEqual(builds, 0);
  const plain = read(undefined, false);
  const compressed = read(undefined, true);
  assert.strictEqual(read(undefined, false).body, plain.body);
  assert.strictEqual(read(undefined, true).body, compressed.body);
  assert.deepStrictEqual(zlib.gunzipSync(compressed.body), plain.body);
  assert.strictEqual(read(plain.etag, false).body, null);
  assert.strictEqual(builds, 1);
  revision++;
  const changed = read(plain.etag, true);
  assert.strictEqual(changed.etag, '"2"');
  assert.deepStrictEqual(JSON.parse(zlib.gunzipSync(changed.body)), { revision: 2, builds: 2 });
  assert.strictEqual(read(changed.etag, true).body, null);
  assert.strictEqual(builds, 2);
});

test('公共工具：正式版身份、正则错误详情与缓存淘汰', () => {
  const { APP_NAME, APP_VERSION, UA, ByteLruCache } = require('../app/server/util');
  assert.strictEqual(APP_NAME, 'anirss');
  assert.strictEqual(APP_VERSION, require('../package.json').version);
  assert.ok(UA.endsWith(`anirss/${APP_VERSION}`));
  assert.throws(() => compileFilters('ok\n[\n(', ''), (error) => {
    assert.strictEqual(error.status, 400);
    assert.strictEqual(error.code, 'BAD_REGEX');
    assert.deepStrictEqual(error.details.map((item) => item.line), [2, 3]);
    return true;
  });
  const cache = new ByteLruCache(5, 2);
  cache.set('a', 1, 2);
  cache.set('b', 2, 2);
  assert.strictEqual(cache.get('a'), 1);
  cache.set('c', 3, 1);
  assert.deepStrictEqual([...cache.keys()], ['a', 'c']);
  cache.set('c', 4, 5);
  assert.deepStrictEqual([...cache.keys()], ['c']);
  assert.strictEqual(cache.bytes, 5);
});

test('媒体库路径：保留空布局，区分媒体库和下载变量，兼容远端目录格式', () => {
  const {
    normalizeLibraryPath, previewLibraryPaths, resolveDownloadDirectory, resolveExtraDownloadDirectory,
  } = require('../app/server/library-paths');
  const root = path.resolve('media');
  const library = { root, layout: '${series}/S${season}' };
  assert.deepStrictEqual(normalizeLibraryPath({ layout: '' }, library), { root, layout: '' });
  assert.throws(() => normalizeLibraryPath({ root, layout: '../outside' }), { status: 400 });
  assert.throws(() => normalizeLibraryPath({ root, layout: '${downloadFolder}' }), { status: 400 });
  assert.match(previewLibraryPaths(library, { name: 'Demo', season: 0 }).import.error, /季号/);
  const context = { seriesName: 'Series', downloadFolder: 'Release', season: 2 };
  assert.strictEqual(resolveDownloadDirectory('/data/${series}/${downloadFolder}', context), '/data/Series/Release');
  assert.strictEqual(resolveExtraDownloadDirectory('/data', 'a/b'), '/data/a_b');
  assert.strictEqual(resolveExtraDownloadDirectory('C:\\data', 'Demo'), 'C:\\data\\Demo');
});

test('媒体库迁移：保留预设身份和已有任务的下载位置', () => {
  const { Store } = require('../app/server/store');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'anirss-library-migration-'));
  const configFile = path.join(dir, 'config.json');
  const library = path.join(dir, 'library');
  try {
    fs.writeFileSync(configFile, JSON.stringify({
      paths: [
        { id: 'old', name: '旧季度', path: path.join(library, '${{1}}', 'Season ${{}}'), isDefault: true },
        { id: 'structured', name: '归档', root: library, layout: '${name}/S${season}', downloadDir: '/downloads/${name}/S${season}', extraDownloadDir: '/other', isDefault: true },
      ],
      subs: [
        { id: 'download', name: 'Release S2', seriesName: 'Show', libraryId: 'structured', librarySeason: 2, downloadToLibrary: false },
        { id: 'direct', name: 'Release S2', seriesName: 'Show', libraryId: 'structured', librarySeason: 2, downloadToLibrary: true },
        { id: 'pre-flag', name: 'Release S3', libraryId: 'structured', librarySeason: 3 },
      ],
      extras: [{ id: 'x_old', libraryId: 'structured', name: 'Release S2', savePath: '/downloads/alias', hardlink: { dest: '/library/Show/S2' } }],
    }), 'utf8');
    const { data } = new Store(configFile);
    assert.strictEqual(data.paths[0].id, 'old');
    assert.strictEqual(data.paths[0].root, library);
    assert.strictEqual(data.paths[0].layout.replaceAll('\\', '/'), '${series}/Season ${season}');
    assert.deepStrictEqual(Object.keys(data.paths[1]).sort(), ['createdAt', 'id', 'isDefault', 'layout', 'name', 'root']);
    assert.deepStrictEqual(data.paths.filter((entry) => entry.isDefault).map((entry) => entry.id), ['old']);
    assert.strictEqual(data.paths[1].layout, '${series}/S${season}');
    assert.strictEqual(data.subs[0].libraryId, '');
    assert.strictEqual(data.subs[0].savePath, '/downloads/Show/S2');
    assert.strictEqual(data.subs[1].libraryId, 'structured');
    assert.strictEqual(data.subs[2].savePath, '/downloads/Release S3/S3');
    assert.strictEqual(data.extras[0].savePath, '/downloads/alias');
    assert.strictEqual(data.extras[0].hardlink.dest, '/library/Show/S2');
    const reloaded = new Store(configFile).data;
    assert.strictEqual(reloaded.paths[0].isDefault, true);
    assert.strictEqual(reloaded.subs[1].libraryId, 'structured');
    assert.strictEqual(reloaded.subs[0].savePath, '/downloads/Show/S2');
  } finally {
    fs.unlinkSync(configFile);
    fs.rmdirSync(dir);
  }
});

test('RSS：编码回退、磁力优先、空源与网页错误', () => {
  const { decodeBuffer } = require('../app/server/rss');
  assert.strictEqual(decodeBuffer(Buffer.from([0xd6, 0xd0]), 'text/xml; charset=gb2312'), '中');
  assert.strictEqual(decodeBuffer(Buffer.from('追番'), 'text/xml; charset=unknown-charset'), '追番');
  const url = 'https://example.test/feed';
  const xml = '<rss><item><enclosure url="/a.torrent"/><link href="magnet:?xt=urn:btih:abc"/></item></rss>';
  assert.strictEqual(parseFeed(xml, url).items[0].torrentUrl, 'magnet:?xt=urn:btih:abc');
  assert.deepStrictEqual(parseFeed('<rss/>', url).items, []);
  assert.throws(() => parseFeed('<html>offline</html>', url), { status: 502, code: 'NOT_A_FEED' });
});

test('RSS 2.0：CDATA、实体、相对 enclosure、guid', () => {
  const xml = `<?xml version="1.0" encoding="UTF-8"?>
  <rss version="2.0"><channel>
    <title>测试 &amp; 番剧</title>
    <item>
      <title><![CDATA[[Sub] 测试番剧 - 01 [1080p] & 简日]]></title>
      <link>/post/1</link>
      <guid isPermaLink="false">guid-1</guid>
      <pubDate>Sat, 18 Oct 2026 01:00:00 +0800</pubDate>
      <description><![CDATA[<p>hello &amp; world</p>]]></description>
      <enclosure url="/t/1.torrent" length="123456" type="application/x-bittorrent" />
    </item>
    <item>
      <title>测试番剧 - 02 [720p]</title>
      <link>https://example.com/post/2</link>
      <guid>guid-2</guid>
      <enclosure url="https://cdn.example.com/2.torrent" type="application/x-bittorrent" />
    </item>
  </channel></rss>`;
  const feed = parseFeed(xml, 'https://example.com/rss');
  assert.strictEqual(feed.title, '测试 & 番剧');
  assert.strictEqual(feed.items.length, 2);
  const one = feed.items[0];
  assert.strictEqual(one.title, '[Sub] 测试番剧 - 01 [1080p] & 简日');
  assert.strictEqual(one.key, 'guid-1');
  assert.strictEqual(one.link, 'https://example.com/post/1');
  assert.strictEqual(one.torrentUrl, 'https://example.com/t/1.torrent');
  assert.strictEqual(one.size, 123456);
  assert.ok(one.pubDate > 0);
  assert.strictEqual(feed.items[1].torrentUrl, 'https://cdn.example.com/2.torrent');
});

test('Atom：link rel=alternate / enclosure、id、时间', () => {
  const xml = `<?xml version="1.0" encoding="utf-8"?>
  <feed xmlns="http://www.w3.org/2005/Atom">
    <title>Atom 番剧</title>
    <entry>
      <title>Atom Show - 03 [1080p]</title>
      <id>urn:uuid:abc-3</id>
      <updated>2026-10-18T02:30:00Z</updated>
      <link rel="alternate" href="/post/3" />
      <link rel="enclosure" type="application/x-bittorrent" href="/torrents/3.torrent" length="98765" />
      <summary type="html">&lt;b&gt;简介&lt;/b&gt;</summary>
    </entry>
  </feed>`;
  const feed = parseFeed(xml, 'https://atom.example.com/feed.xml');
  assert.strictEqual(feed.title, 'Atom 番剧');
  assert.strictEqual(feed.items.length, 1);
  const item = feed.items[0];
  assert.strictEqual(item.title, 'Atom Show - 03 [1080p]');
  assert.strictEqual(item.key, 'urn:uuid:abc-3');
  assert.strictEqual(item.link, 'https://atom.example.com/post/3');
  assert.strictEqual(item.torrentUrl, 'https://atom.example.com/torrents/3.torrent');
  assert.strictEqual(item.size, 98765);
  assert.ok(item.pubDate > 0);
});

test('条目正文里的 magnet 兜底', () => {
  const xml = `<rss><channel><title>M</title><item>
    <title>Magnet Show 01</title>
    <link>https://example.com/post/9</link>
    <description><![CDATA[<a href="magnet:?xt=urn:btih:abcdef&dn=test">magnet</a>]]></description>
  </item></channel></rss>`;
  const feed = parseFeed(xml, 'https://example.com/feed');
  assert.ok(feed.items[0].torrentUrl.startsWith('magnet:?xt=urn:btih:abcdef'));
});

test('HTML 实体解码（命名 + 十进制 + 十六进制）', () => {
  const out = decodeEntities('A &amp; B &lt; C &#65; &#x42; &nbsp;');
  assert.ok(out.includes('A & B < C A B'));
});

test('包含 / 排除正则与忽略大小写', () => {
  const filters = compileFilters('1080p\n简日', '合集', true);
  assert.deepStrictEqual(matchTitle('[Sub] Show - 01 [1080P][简日]', filters), { matched: true, reason: 'match' });
  assert.deepStrictEqual(matchTitle('[Sub] Show - 01 [720p][繁日]', filters), { matched: false, reason: 'include' });
  assert.deepStrictEqual(matchTitle('[Sub] Show 合集 [1080p]', filters), { matched: false, reason: 'exclude' });
  const all = compileFilters('', '', true);
  assert.strictEqual(matchTitle('anything', all).matched, true);
});

test('非法正则报错', () => {
  assert.throws(() => compileFilters('[', '', true), /正则表达式无效/);
});

test('基础地址 + 路径拼接', () => {
  assert.strictEqual(
    composeUrl('https://mikanime.tv/', '/RSS/Bangumi?bangumiId=3870&subgroupid=203'),
    'https://mikanime.tv/RSS/Bangumi?bangumiId=3870&subgroupid=203',
  );
  assert.strictEqual(composeUrl('https://mikanime.tv', 'RSS/x'), 'https://mikanime.tv/RSS/x');
  assert.strictEqual(composeUrl('https://mikanime.tv', 'https://other/x'), 'https://other/x');
  assert.strictEqual(composeUrl('https://mikanime.tv', ''), 'https://mikanime.tv');
});

test('URL 规范化与校验', () => {
  assert.strictEqual(normalizeBaseUrl('127.0.0.1:8080'), 'http://127.0.0.1:8080');
  assert.strictEqual(normalizeBaseUrl('https://mikanime.tv/'), 'https://mikanime.tv');
  assert.strictEqual(isHttpUrl('https://a/b'), true);
  assert.strictEqual(isHttpUrl('magnet:?xt=1'), false);
  assert.throws(() => normalizeBaseUrl('ftp://x'), /http/);
});

test('文件名与大小格式化', () => {
  assert.strictEqual(filenameFromUrl('https://x/a/b.torrent?x=1'), 'b.torrent');
  assert.ok(filenameFromUrl('https://x/').endsWith('.torrent'));
  assert.strictEqual(formatBytes(1024), '1.0 KB');
  assert.strictEqual(formatBytes(1024 * 1024), '1.0 MB');
});

test('IP 列表：地址族隔离、前缀边界、去重及严格模式错误码', () => {
  const { parseIpList, ipMatchesParsed } = require('../app/server/ip');
  const allV4 = parseIpList('0.0.0.0/0');
  assert.strictEqual(ipMatchesParsed('255.255.255.255', allV4), true);
  assert.strictEqual(ipMatchesParsed('::1', allV4), false);
  const list = parseIpList(['::ffff:c000:0201', '192.0.2.1', '2001:db8::/127', 'bad']);
  assert.deepStrictEqual(list.map((entry) => entry.raw), ['192.0.2.1', '2001:db8::/127']);
  assert.strictEqual(ipMatchesParsed('192.0.2.2', list), false);
  assert.strictEqual(ipMatchesParsed('2001:db8::1', list), true);
  assert.strictEqual(ipMatchesParsed('2001:db8::2', list), false);
  assert.throws(() => parseIpList('::1/129', { strict: true }), { status: 400, code: 'BAD_IP_CIDR' });
  assert.throws(() => parseIpList('::1;::2', { strict: true, max: 1 }), { status: 400, code: 'IP_LIST_TOO_LONG' });
});

test('torrent infohash 解析', () => {
  const info = 'd4:name4:test6:lengthi1024ee';
  const raw = Buffer.from(`d8:announce3:url4:info${info}e`, 'utf8');
  const expected = crypto.createHash('sha1').update(info).digest('hex');
  const parsed = parseTorrentInfo(raw);
  assert.ok(parsed);
  assert.strictEqual(parsed.hash, expected);
  assert.strictEqual(parseTorrentInfo(Buffer.from('not-bencode')), null);
  assert.strictEqual(parseTorrentInfo(Buffer.alloc(0)), null);
});

test('torrent 保留二进制 info 边界，截断数据返回 null', () => {
  const prefix = Buffer.from('d4:info');
  const info = Buffer.concat([Buffer.from('d4:name3:'), Buffer.from([0xff, 0, 0x65]), Buffer.from('e')]);
  const raw = Buffer.concat([prefix, info, Buffer.from('7:comment1:xe')]);
  assert.deepStrictEqual(parseTorrentInfo(raw), {
    hash: crypto.createHash('sha1').update(info).digest('hex'),
    infoStart: prefix.length,
    infoEnd: prefix.length + info.length,
  });
  for (const input of [null, 'de', Buffer.from('de'), raw.subarray(0, -1), Buffer.from('d4:info9:xe')]) {
    assert.strictEqual(parseTorrentInfo(input), null);
  }
});

test('magnet infohash（hex / base32）', () => {
  const hex = '0123456789abcdef0123456789abcdef01234567';
  assert.strictEqual(magnetInfoHash(`magnet:?xt=urn:btih:${hex}`), hex);
  assert.strictEqual(
    magnetInfoHash('magnet:?xt=urn:btih:AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA&dn=x'),
    '0'.repeat(40),
  );
  assert.strictEqual(magnetInfoHash('magnet:?dn=x&xt=urn:btih:'.concat(hex.toUpperCase())), hex);
  assert.strictEqual(magnetInfoHash('magnet:?xt=urn:btih:'.concat('1'.repeat(32))), '');
  assert.strictEqual(magnetInfoHash('not-a-magnet'), '');
});

test('Mikan 追番地址推导番组主页', () => {
  assert.strictEqual(
    deriveHomeUrl('https://mikanime.tv/RSS/Bangumi?bangumiId=4059&subgroupid=203'),
    'https://mikanime.tv/Home/Bangumi/4059',
  );
  assert.strictEqual(
    deriveHomeUrl('https://mikanani.me/Home/Bangumi/4059'),
    'https://mikanani.me/Home/Bangumi/4059',
  );
  assert.strictEqual(deriveHomeUrl('https://example.com/feed.xml'), '');
});

test('解析 Mikan 番组主页封面 / bgm 链接 / 放送信息', () => {
  const html = `
    <div class="bangumi-poster" style="background-image: url('/images/Bangumi/202610/abc.jpg?width=400&amp;height=560');"></div>
    <p class="bangumi-title">FX&#x6218;&#x58EB;&#x4E45;&#x7559;&#x7F8E; <a href="/RSS/Bangumi?bangumiId=4059">RSS</a></p>
    <p class="bangumi-info">放送日期：星期四</p>
    <p class="bangumi-info">总集数：12</p>
    <p class="bangumi-info">放送开始：10/1/2026</p>
    <p class="bangumi-info">官方网站：<br /><a href="https://fxkurumi-info.com/">官网</a></p>
    <p class="bangumi-info">Bangumi番组计划链接：<br /><a href="https://bgm.tv/subject/622288">https://bgm.tv/subject/622288</a></p>`;
  const meta = parseMikanHome(html, 'https://mikanime.tv/Home/Bangumi/4059');
  assert.strictEqual(meta.cover, 'https://mikanime.tv/images/Bangumi/202610/abc.jpg?width=400&height=560');
  assert.strictEqual(meta.title, 'FX战士久留美');
  assert.strictEqual(meta.bgmUrl, 'https://bgm.tv/subject/622288');
  assert.strictEqual(meta.bgmId, '622288');
  assert.strictEqual(meta.airWeekday, '星期四');
  assert.strictEqual(meta.episodes, '12');
  assert.strictEqual(meta.startDate, '10/1/2026');
  assert.strictEqual(meta.officialSite, 'https://fxkurumi-info.com/');
});

test('解析 Mikan 搜索页：多部作品、去重、排除导航链接', () => {
  // RSS/Search 只有近期更新的条目，搜索页才是完整作品列表（搜「死神」时 RSS 只有 1 部，页面有 4 部）
  const html = `
    <ul class="list-inline an-ul">
      <li><a href="/Home/Bangumi/4032" target="_blank">
        <span data-src="/images/Bangumi/202607/a7ad9c81.jpg?width=400&amp;height=400&amp;format=webp" class="b-lazy"></span>
        <div class="an-info"><div class="an-info-group">
          <div class="an-text" title="&#x6B7B;&#x795E; &#x5343;&#x5E74;&#x8840;&#x6218;&#x7BC7;-&#x7978;&#x8FDB;&#x8C2D;-" style="width:170px;">&#x6B7B;&#x795E; &#x5343;&#x5E74;&#x8840;&#x6218;&#x7BC7;-&#x7978;&#x8FDB;&#x8C2D;-</div>
        </div></div></a></li>
      <li><a href="/Home/Bangumi/2841" target="_blank">
        <span data-src="/images/Bangumi/202210/2b4d3c36.jpg?width=400" class="b-lazy"></span>
        <div class="an-info"><div class="an-info-group">
          <div class="an-text" title="&#x6B7B;&#x795E; &#x5343;&#x5E74;&#x8840;&#x6218;&#x7BC7;" style="width:170px;">&#x6B7B;&#x795E; &#x5343;&#x5E74;&#x8840;&#x6218;&#x7BC7;</div>
        </div></div></a></li>
      <li><a href="https://mikanime.tv/Home/Bangumi/4032" target="_blank">
        <div class="an-info"><div class="an-info-group">
          <div class="an-text" title="重复的一条">重复的一条</div>
        </div></div></a></li>
    </ul>
    <div class="nav"><a href="/Home/Bangumi/9999">导航里的其他番组</a></div>`;

  const works = parseMikanSearch(html, 'https://mikanime.tv/Home/Search?searchStr=%E6%AD%BB%E7%A5%9E');
  assert.strictEqual(works.length, 2);
  assert.deepStrictEqual(works.map((w) => w.bangumiId), ['4032', '2841']);
  assert.strictEqual(works[0].title, '死神 千年血战篇-祸进谭-');
  // 缩略图参数被去掉，拿原图
  assert.strictEqual(works[0].cover, 'https://mikanime.tv/images/Bangumi/202607/a7ad9c81.jpg');
  assert.strictEqual(works[1].title, '死神 千年血战篇');
  assert.strictEqual(works[0].homeUrl, 'https://mikanime.tv/Home/Bangumi/4032');
});

test('统一运行时代理作用范围：空范围直连、按服务选择并兼容旧配置', () => {
  const proxy = normalizeProxy({ scopes: [], enabled: true, host: 'localhost:7890' });
  assert.deepStrictEqual(proxy.scopes, []);
  assert.deepStrictEqual(publicProxy(proxy).scopes, []);
  assert.strictEqual(isProxyEnabled(proxyFor('rss', proxy)), false);
  const scoped = normalizeProxy({ ...proxy, scopes: ['rss', 'unknown', 'rss'] });
  assert.deepStrictEqual(scoped.scopes, ['rss']);
  assert.strictEqual(isProxyEnabled(proxyFor('rss', scoped)), true);
  assert.strictEqual(isProxyEnabled(proxyFor('images', scoped)), false);
  const migrated = normalizeProxy({ enabled: true, host: 'localhost:7890' });
  assert.deepStrictEqual(migrated.scopes, ['rss', 'search', 'metadata', 'images', 'torrents', 'subtitles', 'updates']);
  assert.strictEqual(isProxyEnabled(proxyFor('updates', migrated)), true);
});

test('代理配置规范化与 noProxy', () => {
  const http = normalizeProxy({ enabled: true, host: 'http://127.0.0.1:7890', username: 'u', password: 'p' });
  assert.strictEqual(http.type, 'http');
  assert.strictEqual(http.host, '127.0.0.1');
  assert.strictEqual(http.port, 7890);
  const socks = normalizeProxy({ enabled: true, type: 'socks5', host: 'proxy.local:1080' });
  assert.strictEqual(socks.type, 'socks5');
  assert.strictEqual(socks.host, 'proxy.local');
  assert.strictEqual(socks.port, 1080);
  assert.strictEqual(isNoProxy({ noProxy: 'localhost, .lan' }, 'nas.lan'), true);
  assert.strictEqual(isNoProxy({ noProxy: 'localhost, .lan' }, 'mikanime.tv'), false);
});

test('代理配置合并、公开字段和绕过规则', () => {
  const base = normalizeProxy({ enabled: true, host: 'https://proxy.invalid', password: 'demo', noProxy: '*.lan;example.org:80' });
  assert.strictEqual(base.port, 443);
  const next = normalizeProxy({ username: 'user' }, base);
  assert.strictEqual(next.password, 'demo');
  assert.strictEqual(publicProxy(next).hasPassword, true);
  assert.strictEqual(Object.hasOwn(publicProxy(next), 'password'), false);
  assert.strictEqual(isNoProxy(next, 'NAS.LAN'), true);
  assert.strictEqual(isNoProxy(next, 'notexample.org'), false);
  assert.strictEqual(isNoProxy(next, 'a.example.org'), true);
  assert.strictEqual(normalizeProxy({ type: 'socks5h' }).type, 'socks5');
  assert.strictEqual(normalizeProxy({ port: 65536 }).port, 0);
  assert.strictEqual(proxyError({ message: 'offline' }).code, 'PROXY_ERROR');
});

test('追番标题清理', () => {
  assert.strictEqual(cleanFeedTitle('Mikan Project - FX战士久留美'), 'FX战士久留美');
  assert.strictEqual(cleanFeedTitle('蜜柑计划 - 某番剧'), '某番剧');
  assert.strictEqual(cleanFeedTitle('SubsPlease - Show Name - RSS'), 'SubsPlease - Show Name');
});

test('解析 Mikan 单集页：番剧与字幕组', () => {
  const html = `
    <div class="bangumi-poster" style="background-image: url('/images/Bangumi/202610/fd74ed32.jpg?width=400');"></div>
    <p class="bangumi-title"><a class="w-other-c" href="/Home/Bangumi/4059#71">FX&#x6218;&#x58EB;&#x4E45;&#x7559;&#x7F8E;</a>
      <a href="/RSS/Bangumi?bangumiId=4059&subgroupid=71" class="mikan-rss">RSS</a></p>`;
  const ep = parseEpisodePage(html, `https://mikanani.me/Home/Episode/${'a'.repeat(40)}`);
  assert.strictEqual(ep.bangumiId, '4059');
  assert.strictEqual(ep.subgroupId, '71');
  assert.strictEqual(ep.title, 'FX战士久留美');
  assert.strictEqual(ep.cover, 'https://mikanani.me/images/Bangumi/202610/fd74ed32.jpg?width=400');
  assert.strictEqual(ep.homeUrl, 'https://mikanani.me/Home/Bangumi/4059');
  assert.ok(ep.rssUrl.includes('subgroupid=71'));
});

test('解析番组主页字幕组列表', () => {
  const html = `
    <div class="subgroup-text" id="71"><a href="/Home/PublishGroup/70" style="color:#3bc0c3;">TSDM&#x5B57;&#x5E55;&#x7EC4;</a>
      <a href="/RSS/Bangumi?bangumiId=4059&subgroupid=71" class="mikan-rss">RSS</a></div>
    <div class="subgroup-text" id="203"><a href="/Home/PublishGroup/12">桜都字幕组</a>
      <a href="/RSS/Bangumi?bangumiId=4059&subgroupid=203" class="mikan-rss">RSS</a></div>`;
  const list = parseSubgroups(html, 'https://mikanani.me/Home/Bangumi/4059', '4059');
  assert.strictEqual(list.length, 2);
  assert.strictEqual(list[0].id, '71');
  assert.strictEqual(list[0].name, 'TSDM字幕组');
  assert.strictEqual(list[1].name, '桜都字幕组');
  assert.ok(list[1].rssUrl.includes('subgroupid=203'));
});

test('解析字幕组无发布者链接的直属名称和空名称兜底', () => {
  const html = `
    <div class="subgroup-text" id="202">
      &#x751F;&#x8089;/&#x4E0D;&#x660E;&#x5B57;&#x5E55;
      <a href="/RSS/Bangumi?bangumiId=4059&subgroupid=202"><i></i></a>
    </div>
    <div class="subgroup-text" id="99"><a href="/RSS/Bangumi?bangumiId=4059&subgroupid=99"><i></i></a></div>
    <div class="subgroup-text" id="100"><a href="/RSS/Bangumi?bangumiId=4059&subgroupid=100">旧 RSS 组</a></div>`;
  const list = parseSubgroups(html, 'https://mikanime.tv/Home/Bangumi/4059', '4059');
  assert.deepStrictEqual(list.map(({ id, name }) => ({ id, name })), [
    { id: '202', name: '生肉/不明字幕' },
    { id: '99', name: '字幕组 99' },
    { id: '100', name: '旧 RSS 组' },
  ]);
  assert.ok(list[0].rssUrl.includes('subgroupid=202'));
});

test('集数识别：常见命名', () => {
  assert.strictEqual(guessEpisode('[猎户压制部] 矢野同学的普通日常 / Yano-kun no Futsuu no Hibi [12] [1080p] [繁日内嵌] [2025年10月番]').episode, 12);
  assert.strictEqual(guessEpisode('[LoliHouse] 矢野同学的普通日常 - 12 [WebRip 1080p HEVC-10bit AAC][简繁内封][END]').episode, 12);
  assert.strictEqual(guessEpisode('[黒ネズミたち] 矢野同学的普通日常 - 11 (ABEMA 1920x1080 AVC AAC MP4)').episode, 11);
  assert.strictEqual(guessEpisode('[ANi] 矢野同学的普通日常 - 07 [1080P][Baha][WEB-DL]').episode, 7);
  assert.strictEqual(guessEpisode('某番剧 第12集 [1080p]').episode, 12);
  assert.strictEqual(guessEpisode('Show S02E05 1080p WEB-DL').episode, 5);
  assert.strictEqual(guessEpisode('Show EP12 1080p').episode, 12);
  const range = guessEpisode('[Sub] 某番剧 [01-12合集][1080p]');
  assert.strictEqual(range.kind, 'range');
  assert.strictEqual(range.from, 1);
  assert.strictEqual(range.to, 12);
  const special = guessEpisode('[Sub] 某番剧 NCOP [1080p]');
  assert.strictEqual(special.kind, 'special');
  assert.strictEqual(guessEpisode('[Sub] 某番剧 [1080p][HEVC-10bit]'), null);
  assert.strictEqual(episodeRanges([1, 2, 3, 5, 6, 12]), '1-3, 5-6, 12');
});

test('番组主页：按字幕组统计真实集数', () => {
  const row = (t) => `<tr><td><input type="checkbox" class="js-episode-select" /></td><td><a class="magnet-link-wrap" href="/Home/Episode/${'a'.repeat(40)}">${t}</a></td></tr>`;
  const html = `
    <div class="subgroup-text" id="597"><a href="/Home/PublishGroup/373">猎户发布组</a>
      <a href="/RSS/Bangumi?bangumiId=3735&subgroupid=597" class="mikan-rss">RSS</a></div>
    <div class="episode-table">${row('[猎户] 某番剧 [12] [1080p]')}${row('[猎户] 某番剧 [11] [1080p]')}${row('[猎户] 某番剧 [10] [1080p]')}</div>
    <div class="subgroup-text" id="370"><a href="/Home/PublishGroup/12">LoliHouse</a>
      <a href="/RSS/Bangumi?bangumiId=3735&subgroupid=370" class="mikan-rss">RSS</a></div>
    <div class="episode-table">${row('[LoliHouse] 某番剧 - 01 [WebRip]')}${row('[LoliHouse] 某番剧 - 02 [WebRip]')}</div>`;
  const map = parseSubgroupEpisodes(html);
  assert.strictEqual(map.get('597').episodes.length, 3);
  assert.strictEqual(map.get('597').episodes[0], 10);
  assert.strictEqual(map.get('597').rows, 3);
  assert.strictEqual(map.get('370').rows, 2);
  assert.deepStrictEqual(map.get('370').episodes, [1, 2]);
  const home = parseMikanHome(html, 'https://mikanani.me/Home/Bangumi/3735');
  assert.strictEqual(home.subgroups.length, 2);
  assert.strictEqual(home.subgroups[0].episodeCount, 3);
  assert.strictEqual(home.subgroups[0].name, '猎户发布组');
});

test('体积文本解析与单集/合集分类', () => {
  assert.strictEqual(parseSizeText('48.5 GB'), Math.round(48.5 * 1024 ** 3));
  assert.strictEqual(parseSizeText('[466.82 MB]'), Math.round(466.82 * 1024 ** 2));
  assert.strictEqual(parseSizeText('1,024 MB'), 1024 * 1024 ** 2);
  assert.strictEqual(parseSizeText('1024 B'), 1024);
  assert.strictEqual(parseSizeText('1080p HEVC-10bit'), 0);
  assert.strictEqual(parseSizeText(''), 0);
  assert.strictEqual(classifySizeItem('[Sub] 某番剧 [01-12][合集][1080p]').kind, 'batch');
  assert.strictEqual(classifySizeItem('[Sub] 某番剧 - 03 [1080p]').kind, 'single');
  assert.strictEqual(classifySizeItem('[Sub] 某番剧 NCOP [1080p]').kind, 'special');
  assert.strictEqual(classifySizeItem('[Sub] 某番剧 全集 [BDRip]').kind, 'batch');
  const stats = sizeStats([
    { size: 300, kind: 'single' },
    { size: 320, kind: 'single' },
    { size: 9999, kind: 'batch', label: '第 1–12 集' },
    { size: 400, kind: 'special' },
    { size: 0, kind: 'single' },
  ]);
  assert.deepStrictEqual(stats, {
    sizeMin: 300, sizeMax: 320, sizeCount: 2, batchSize: 9999, batchLabel: '第 1–12 集', batchCount: 1,
  });
});

test('番组主页：同集多版本去重，特别篇单计，无标题时回退到行数', () => {
  const row = (title) => `<tr><td class="js-episode-select"></td><td><a class="magnet-link-wrap">${title}</a></td></tr>`;
  const html = `<div class="subgroup-text" id="1"></div>${row('Demo [01]')}${row('Demo [01v2]')}${row('Demo OVA')}
    <div class="subgroup-text" id="2"></div>${row('')}${row('')}`;
  const [first, second] = parseMikanHome(html, 'https://example.test/Home/Bangumi/42').subgroups;
  assert.deepStrictEqual(first.episodes, [1]);
  assert.strictEqual(first.episodeRows, 3);
  assert.strictEqual(first.episodeCount, 1);
  assert.strictEqual(first.specials, 1);
  assert.strictEqual(second.episodeCount, 2);
  assert.deepStrictEqual(second.episodes, []);
  assert.strictEqual(second.name, '字幕组 2');
});

test('番组主页：字幕组单集体积范围与合集合计', () => {
  const row = (t, size) => `<tr><td><input type="checkbox" class="js-episode-select" /></td><td><a class="magnet-link-wrap" href="/Home/Episode/${'a'.repeat(40)}">${t}</a></td><td>${size}</td></tr>`;
  const html = `
    <div class="subgroup-text" id="597"><a href="/Home/PublishGroup/373">猎户发布组</a>
      <a href="/RSS/Bangumi?bangumiId=3735&subgroupid=597" class="mikan-rss">RSS</a></div>
    <div class="episode-table">
      ${row('[猎户] 某番剧 [12] [1080p]', '520.5 MB')}
      ${row('[猎户] 某番剧 [11] [1080p]', '530 MB')}
      ${row('[猎户] 某番剧 [10] [1080p]', '540.25 MB')}
    </div>
    <div class="subgroup-text" id="370"><a href="/Home/PublishGroup/12">LoliHouse</a>
      <a href="/RSS/Bangumi?bangumiId=3735&subgroupid=370" class="mikan-rss">RSS</a></div>
    <div class="episode-table">
      ${row('[LoliHouse] 某番剧 - 01 [WebRip]', '300 MB')}
      ${row('[LoliHouse] 某番剧 - 02 [WebRip]', '310 MB')}
      ${row('[LoliHouse] 某番剧 [01-12][合集] [BDRip]', '6.02 GB')}
    </div>`;
  const home = parseMikanHome(html, 'https://mikanani.me/Home/Bangumi/3735');
  const a = home.subgroups.find((s) => s.id === '597');
  const b = home.subgroups.find((s) => s.id === '370');
  assert.strictEqual(a.sizeCount, 3);
  assert.strictEqual(a.sizeMin, Math.round(520.5 * 1024 ** 2));
  assert.strictEqual(a.sizeMax, Math.round(540.25 * 1024 ** 2));
  assert.strictEqual(a.batchSize, 0);
  assert.strictEqual(b.sizeCount, 2);
  assert.strictEqual(b.sizeMin, 300 * 1024 ** 2);
  assert.strictEqual(b.sizeMax, 310 * 1024 ** 2);
  assert.strictEqual(b.batchSize, Math.round(6.02 * 1024 ** 3));
  assert.strictEqual(b.batchLabel, '第 1–12 集');
  assert.strictEqual(b.episodeCount, 12);
  assert.strictEqual(b.batch, true);
});

test('硬链接：正片/字幕识别与规划', () => {
  const { parseExtensions, extensionOf, safeRelPath, planSeason, planMirror, probePath } = require('../app/server/hardlink');
  assert.deepStrictEqual([...parseExtensions('MKV, mp4、.ts  srt\n.avi')].sort(), ['avi', 'mkv', 'mp4', 'srt', 'ts']);
  assert.strictEqual(extensionOf('a/b/C.MKV'), 'mkv');
  assert.strictEqual(extensionOf('README'), '');
  assert.strictEqual(safeRelPath('../../etc/passwd'), 'etc/passwd');
  assert.strictEqual(safeRelPath('a//b/./c.mkv'), 'a/b/c.mkv');

  const files = [
    { name: 'Show/[VCB-Studio] Show [01][Ma10p_1080p][x265_flac].mkv', size: 100 },
    { name: 'Show/[VCB-Studio] Show [01][Ma10p_1080p][x265_flac].ass', size: 1 },
    { name: 'Show/[VCB-Studio] Show [02][Ma10p_1080p][x265_flac].mkv', size: 100 },
    { name: 'Show/subs/[VCB-Studio] Show [02].ass', size: 1 },
    { name: 'Show/CDs/[241106] Single/01. flac', size: 10 },
    { name: 'Show/Scans/01.webp', size: 2 },
    { name: 'Show/[VCB-Studio] Show [NCOP][Ma10p_1080p].mkv', size: 100 },
    { name: 'Show/SP/[VCB-Studio] Show [SP01].mkv', size: 100 },
    { name: 'Show/1080p/[VCB-Studio] Show [01][Ma10p_1080p].mkv', size: 90 },
  ];
  const plan = planSeason({ files });
  assert.deepStrictEqual(plan.episodes, [1, 2]);
  assert.strictEqual(plan.mains, 2);
  assert.deepStrictEqual(plan.files.filter((f) => f.kind === 'video').map((f) => f.dest), [
    '[VCB-Studio] Show [01][Ma10p_1080p][x265_flac].mkv',
    '[VCB-Studio] Show [02][Ma10p_1080p][x265_flac].mkv',
  ]);
  assert.strictEqual(plan.files.filter((f) => f.kind === 'sub').length, 2);
  assert.strictEqual(plan.stats.excludedDir, 1);
  assert.strictEqual(plan.stats.excludedTag, 1);
  assert.strictEqual(plan.stats.duplicate, 1);

  // 剧场版：没有集数时取最浅一层的视频
  const movie = planSeason({ files: [{ name: 'Movie/xxx 2024/movie.mkv', size: 5 }, { name: 'Movie/xxx 2024/fonts/a.ttf', size: 1 }] });
  assert.strictEqual(movie.mains, 1);
  assert.deepStrictEqual(movie.files.map((f) => f.dest), ['movie.mkv']);

  // 镜像模式保持旧行为（包含 NCOP、SP 等全部匹配扩展名的文件）
  const mirror = planMirror({ files, extensions: 'mkv', stripRoot: true });
  assert.strictEqual(mirror.prefix, 'Show');
  assert.ok(mirror.files.some((f) => f.dest === '[VCB-Studio] Show [NCOP][Ma10p_1080p].mkv'));

  // 关掉字幕扩展名后不再链接字幕
  const noSubs = planSeason({ files, subExts: '' });
  assert.strictEqual(noSubs.subs, 0);

  // 集数偏移 + 重命名：视频 01–02 偏移到 13–14，字幕 13–14 按目标集数配对
  const shiftedFiles = [
    { name: 'Show/[G] Show [01][1080p].mkv', size: 1 },
    { name: 'Show/[G] Show [02][1080p].mkv', size: 1 },
    { name: 'Show/[G] Show 13.ass', size: 1 },
    { name: 'Show/[G] Show 14.ass', size: 1 },
  ];
  const shifted = planSeason({
    files: shiftedFiles,
    name: '某番剧',
    rename: true,
    renamePattern: '${name} - ${episode2}',
    offset: 12,
    subOffset: 0, // 显式 0：字幕已按目标集数（13–24）命名，不再平移
  });
  assert.deepStrictEqual(shifted.episodes, [13, 14]);
  assert.deepStrictEqual(shifted.files.filter((f) => f.kind === 'video').map((f) => f.dest),
    ['某番剧 - 13.mkv', '某番剧 - 14.mkv']);
  assert.deepStrictEqual(shifted.files.filter((f) => f.kind === 'sub').map((f) => f.dest),
    ['某番剧 - 13.ass', '某番剧 - 14.ass']);

  // 字幕偏移缺省 = 跟随整体偏移：视频 +12，同编号的字幕一起平移并按目标集数配对
  const bothShifted = planSeason({
    files: [
      { name: 'Show/[G] Show [01].mkv', size: 1 },
      { name: 'Show/[G] Show [02].mkv', size: 1 },
      { name: 'Show/[G] Show [01].ass', size: 1 },
    ],
    name: '某番剧',
    rename: true,
    offset: 12,
  });
  assert.strictEqual(bothShifted.subOffsetFollows, true);
  assert.deepStrictEqual(bothShifted.files.filter((f) => f.kind === 'sub').map((f) => f.dest),
    ['某番剧 - 13.ass']);

  const pairs = Array.from({ length: 12 }, (_, i) => {
    const stem = `[Haruhana] Gimai Seikatsu - ${String(i + 1).padStart(2, '0')}`;
    return { video: `${stem} [HEVC-10bit 1080p][CHI_JPN].mkv`, sub: `${stem}.chs_jpn.ass` };
  });
  const paired = planSeason({ files: [
    ...pairs.map(({ video }) => ({ name: video, size: 1 })),
    ...pairs.map(({ sub }) => ({ name: sub, size: 1, subtitleLabel: '' })).reverse(),
  ] });
  assert.strictEqual(paired.stats.subtitleUnmatched, 0);
  for (const { video, sub } of pairs) {
    const item = paired.files.find((f) => f.src === sub);
    assert.strictEqual(item.pairedVideo, video);
    assert.strictEqual(item.dest, `${video.slice(0, -4)}.ass`);
  }

  const fractional = planSeason({ files: [
    { name: 'Show - 12.mkv', size: 1 },
    { name: 'Show - 12.5.chs_jpn.ass', size: 1 },
  ] });
  assert.strictEqual(fractional.stats.subtitleUnmatched, 1);

  const manual = planSeason({
    files: [
      { name: '01.mkv', size: 1 },
      { name: 'chs/01.CHS.ass', size: 1, subtitleLabel: '星空组.V2' },
      { name: 'cht/01.CHT.ass', size: 1, subtitleLabel: '' },
      { name: '01.ass', size: 1, subtitleLabel: '' },
    ],
  });
  assert.deepStrictEqual(manual.files.filter((f) => f.kind === 'sub').map((f) => f.dest),
    ['01.星空组.V2.ass', '01.ass', '01.2.ass']);

  // 多份字幕：按语言后缀区分，避免重名冲突
  const multiSub = planSeason({
    files: [
      { name: 'Show/[G] Show [01].mkv', size: 1 },
      { name: 'Show/[G] Show [01].CHS.ass', size: 1 },
      { name: 'Show/[G] Show [01].CHT.ass', size: 1 },
    ],
    name: '某番剧',
    rename: true,
  });
  assert.deepStrictEqual(multiSub.files.filter((f) => f.kind === 'sub').map((f) => f.dest),
    ['某番剧 - 01.zh.ass', '某番剧 - 01.zh-Hant.ass']);

  // 字幕重命名与偏移无关：没开重命名、字幕文件名和剧集完全不同时，
  // 按集数配对后字幕仍会重命名成与剧集最终文件名对应（含目录语言标签）
  const renamedSubs = planSeason({
    files: [
      { name: 'Show/[G] Show [01][1080p].mkv', size: 1 },
      { name: 'Show/[G] Show [02][1080p].mkv', size: 1 },
      { name: 'Show/subs/第01话.ass', size: 1 },
      { name: 'Show/chs/02.ass', size: 1 },
      { name: 'Show/cht/02.ass', size: 1 },
    ],
  });
  assert.deepStrictEqual(renamedSubs.files.filter((f) => f.kind === 'sub').map((f) => f.dest), [
    '[G] Show [01][1080p].ass',
    '[G] Show [02][1080p].zh.ass',
    '[G] Show [02][1080p].zh-Hant.ass',
  ]);

  const languageSuffixes = planSeason({
    files: ['Show - 01.mkv', 'Show - 01.zh.srt', 'Subs/Another - 01.cht.ass', 'Subs/99.zh-Hans.ass']
      .map((name) => ({ name, size: 1 })),
    name: '整理后',
    rename: true,
    offset: 12,
  });
  assert.deepStrictEqual(languageSuffixes.files.filter((f) => f.kind === 'sub').map((f) => f.dest), [
    '整理后 - 13.zh.srt', '整理后 - 13.zh-Hant.ass',
  ]);
  assert.strictEqual(languageSuffixes.stats.subtitleUnmatched, 1);

  const movieSubs = planSeason({
    files: ['Movie Alpha.mkv', 'Movie Beta.mkv', 'Subs/Movie Alpha.zh-Hans.srt', 'Subs/Movie Beta.zh-Hans.srt', 'Subs/Movie Beta.ass']
      .map((name) => ({ name, size: 1 })),
  });
  assert.deepStrictEqual(movieSubs.files.filter((f) => f.kind === 'sub').map((f) => f.dest), [
    'Movie Alpha.zh.srt', 'Movie Beta.zh.srt', 'Movie Beta.ass',
  ]);

  const ambiguousSubs = planSeason({
    files: ['A/Movie.mkv', 'B/Movie.mp4', 'Subs/Movie.en.srt'].map((name) => ({ name, size: 1 })),
  });
  assert.strictEqual(ambiguousSubs.subs, 0);
  assert.strictEqual(ambiguousSubs.stats.subtitleUnmatched, 1);

  // 目录权限诊断：不存在的深层路径要报到最近的真实目录
  const probeRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'anirss-probe-'));
  const probe = probePath(path.join(probeRoot, 'a', 'b'));
  assert.strictEqual(probe.nearest, path.resolve(probeRoot));
  assert.strictEqual(probe.writable, true, JSON.stringify(probe));
  assert.ok(/可写/.test(probe.message), probe.message);
  fs.rmSync(probeRoot, { recursive: true, force: true });
});

(async () => {
  test('Python 入口：仅 python3 时可用、python 回退及显式解释器', () => {
    const { pythonCommand } = require('./python-command');
    const env = { PATH: '/only-python3' };
    const calls = [];
    const probe = (command, args, options) => {
      calls.push(command);
      assert.ok(args[1].includes('(3, 12)'));
      assert.strictEqual(options.env, env);
      return { status: command === 'python3' ? 0 : 1 };
    };
    assert.strictEqual(pythonCommand(env, probe), 'python3');
    assert.deepStrictEqual(calls, ['python3']);
    assert.strictEqual(pythonCommand(env, (command) => ({ status: command === 'python' ? 0 : 1 })), 'python');
    const specified = { PATH: '/none', ANIRSS_PYTHON: '/my python3' };
    assert.strictEqual(pythonCommand(specified, (command) => ({ status: command === specified.ANIRSS_PYTHON ? 0 : 1 })), specified.ANIRSS_PYTHON);
    assert.throws(() => pythonCommand(specified, () => ({ status: 1 })), /ANIRSS_PYTHON/);
    if (process.platform !== 'win32') {
      const only = fs.mkdtempSync(path.join(os.tmpdir(), 'anirss-python3-only-'));
      try {
        fs.writeFileSync(path.join(only, 'python3'), '#!/bin/sh\nexit 0\n', { mode: 0o700 });
        assert.strictEqual(pythonCommand({ PATH: only }), 'python3');
      } finally {
        fs.rmSync(only, { recursive: true, force: true });
      }
    }
  });

  await testAsync('性能测试目录：保留父目录和用户文件，成功/失败均只清理独占子目录', async () => {
    const { withPerfData } = require('./perf-check');
    const parent = fs.mkdtempSync(path.join(os.tmpdir(), 'anirss-perf-parent-'));
    const sentinel = path.join(parent, 'keep.txt');
    fs.writeFileSync(sentinel, 'keep');
    let first;
    let second;
    try {
      await withPerfData(parent, async (dir) => {
        first = dir;
        assert.strictEqual(path.dirname(dir), fs.realpathSync(parent));
        fs.writeFileSync(path.join(dir, 'test.txt'), 'temporary');
      });
      assert.ok(!fs.existsSync(first));
      await assert.rejects(withPerfData(parent, async (dir) => {
        second = dir;
        fs.writeFileSync(path.join(dir, 'test.txt'), 'temporary');
        throw new Error('startup failed');
      }), /startup failed/);
      assert.notStrictEqual(second, first);
      assert.ok(!fs.existsSync(second));
      assert.strictEqual(fs.readFileSync(sentinel, 'utf8'), 'keep');
      assert.deepStrictEqual(fs.readdirSync(parent), ['keep.txt']);
    } finally {
      fs.rmSync(parent, { recursive: true, force: true });
    }
  });

  test('下载器测试草稿：相同配置可复用，修改密码或 TLS 选项后指纹失效', () => {
    const { qbFingerprint } = require('../app/server/connection-targets');
    const draft = { baseUrl: 'https://box.local', username: 'admin', password: '', skipTlsVerify: false };
    const fingerprint = qbFingerprint(draft);
    assert.ok(qbFingerprint({ ...draft }) === fingerprint);
    assert.ok(qbFingerprint({ ...draft, password: crypto.randomUUID() }) !== fingerprint);
    assert.ok(qbFingerprint({ ...draft, skipTlsVerify: true }) !== fingerprint);
  });

  test('引擎连接目标：规范化默认端口和主机名，保留路径及账号大小写', () => {
    const { qbTargetKey, sameQbTarget, proxyTargetKey, sameProxyTarget } = require('../app/server/engine');
    const qb = { baseUrl: 'https://BOX.local:443/Qb///', username: 'Admin' };
    assert.strictEqual(qbTargetKey(qb), 'https://box.local:443/Qb|Admin');
    assert.ok(sameQbTarget(qb, { ...qb, baseUrl: 'https://box.local/Qb' }));
    for (const baseUrl of ['http://box.local/Qb', 'https://box.local:8443/Qb', 'https://box.local/qb']) {
      assert.ok(!sameQbTarget(qb, { ...qb, baseUrl }));
    }
    assert.ok(!sameQbTarget(qb, { ...qb, username: 'admin' }));
    assert.strictEqual(qbTargetKey(null), '|');
    assert.strictEqual(qbTargetKey({ baseUrl: ' bad url ' }), 'bad url|');
    const proxy = { type: 'http', host: 'BOX.local', port: '8080', username: 'Admin' };
    assert.strictEqual(proxyTargetKey(proxy), 'http|box.local|8080|Admin');
    assert.ok(sameProxyTarget(proxy, { ...proxy, host: 'box.local', port: 8080 }));
    assert.ok(!sameProxyTarget(proxy, { ...proxy, port: 8081 }));
    assert.ok(!sameProxyTarget(proxy, { ...proxy, username: 'admin' }));
  });

  test('调度器停止和重启时取消首次追番和硬链接巡检', () => {
    const { Engine } = require('../app/server/engine');
    const engine = Object.create(Engine.prototype);
    engine.log = () => {};
    const pending = new Set();
    const { setTimeout, clearTimeout } = global;
    try {
      global.setTimeout = (fn) => {
        pending.add(fn);
        return fn;
      };
      global.clearTimeout = (fn) => pending.delete(fn);
      for (let i = 0; i < 2; i++) {
        engine.start();
        engine.start();
        assert.strictEqual(pending.size, 2);
        engine.stop();
        assert.strictEqual(pending.size, 0);
      }
    } finally {
      engine.stop();
      global.setTimeout = setTimeout;
      global.clearTimeout = clearTimeout;
    }
  });

  await testAsync('真实搜索验收要求 Odd Taxi 电影和 TV 均命中指定 ID，按链接优先读取字幕组名称', async () => {
    const { compareTargets, extractGroups } = require('./test-mikan-live');
    const groups = extractGroups(`
      <div class="subgroup-text" id="1">标题<a href="/RSS/Bangumi">RSS 组</a></div>
      <div class="subgroup-text" id="2">直属文字<a href="/RSS/Bangumi"><i></i></a></div>
      <div class="subgroup-text" id="3">标题<a href="/RSS/Bangumi">RSS</a><a href="/Home/PublishGroup/3">发布组</a></div>`);
    assert.deepStrictEqual(groups.map((group) => group.name), ['RSS 组', '直属文字', '发布组']);
    const compare = async (...ids) => {
      const results = ids.map((id) => ({ id, groups: groups.map((group) => ({ ...group, rssPresent: true })) }));
      const comparisons = await compareTargets('Odd Taxi', { status: 200, enriched: true, results },
        async () => ({ status: 200, groups }));
      return comparisons.map(({ id, complete }) => [id, complete]);
    };
    assert.deepStrictEqual(await compare('999'), [['2789', false], ['2431', false]]);
    assert.deepStrictEqual(await compare('2431'), [['2789', false], ['2431', true]]);
    assert.deepStrictEqual(await compare('2431', '2789'), [['2789', true], ['2431', true]]);
  });

  await testAsync('追番调度：按到期时间限流、重复检查去重，失败后继续出队并落盘', async () => {
    const { Engine } = require('../app/server/engine');
    const { Store } = require('../app/server/store');
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'anirss-scheduler-'));
    const file = path.join(dir, 'config.json');
    const options = { secret: { env: {} } };
    const store = new Store(file, options);
    try {
      const engine = new Engine(store);
      const now = Date.now();
      // 使用本地就会被拒绝的无效 RSS 地址，验证失败路径且不发起网络请求。
      store.data.subs = ['fourth', 'third', 'second', 'first', 'disabled', 'later'].map((id, i) => ({
        id, name: id, enabled: id !== 'disabled', intervalMin: 10,
        createdAt: id === 'later' ? now : now - (20 + i) * 60000,
        url: 'invalid', seen: {}, skippedItemKeys: [], include: '', exclude: '',
      }));
      store.data.qb.baseUrl = '';
      engine.tick();
      assert.strictEqual(engine.checking.size, 0);
      store.data.qb.baseUrl = 'http://127.0.0.1:1';
      engine.tick();
      assert.deepStrictEqual([...engine.checking], ['first', 'second']);
      assert.ok(engine.publicSub(engine.findSub('third')).queued);
      assert.ok(!engine.publicSub(engine.findSub('fourth')).queued);
      engine.tick();
      assert.ok(engine.publicSub(engine.findSub('fourth')).queued);
      assert.ok(!engine.publicSub(engine.findSub('later')).queued);
      assert.deepStrictEqual(engine.checkAll(), { started: 1, total: 5, queued: 3, checking: 2 });
      assert.deepStrictEqual(engine.checkAll(), { started: 0, total: 5, queued: 3, checking: 2 });
      await new Promise((resolve) => setImmediate(resolve));
      assert.strictEqual(engine.checking.size, 0);
      assert.ok(store.data.subs.every((sub) => !engine.publicSub(sub).queued));
      store.flush();
      const reloaded = new Store(file, options);
      assert.strictEqual(reloaded.data.subs.length, 6);
      for (const sub of reloaded.data.subs) {
        if (sub.enabled) {
          assert.strictEqual(sub.lastCheck.ok, false);
          assert.match(sub.lastCheck.error, /无效的地址/);
        } else {
          assert.ok(!sub.lastCheck);
        }
      }
    } finally {
      await new Promise((resolve) => setImmediate(resolve));
      store.flush();
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  await testAsync('离线改密：校验密码文件权限、仅使用首行，重载后可用新账号登录', async () => {
    const { spawnSync } = require('node:child_process');
    const { Store } = require('../app/server/store');
    const { AuthManager } = require('../app/server/auth');
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'anirss-offline-'));
    const file = path.join(dir, 'password');
    const config = path.join(dir, 'config.json');
    const password = crypto.randomUUID();
    const open = () => new Store(config, { secret: { env: {} } });
    // This unit exercises the same offline command module independently of
    // HTTP startup or the Node 24 staged runtime (also on the Node 20 matrix).
    // Real entrypoint --reset-auth/restart remains covered by smoke.js.
    const offlineCommand = `
      const { Store } = require(${JSON.stringify(require.resolve('../app/server/store'))});
      const { AuthManager } = require(${JSON.stringify(require.resolve('../app/server/auth'))});
      const { runOfflineResetAuth } = require(${JSON.stringify(require.resolve('../app/server/offline-reset'))});
      const auth = new AuthManager(new Store(${JSON.stringify(config)}));
      runOfflineResetAuth(process.argv.slice(1), auth).catch(error => {
        console.error(error.message); process.exitCode = 1;
      });`;
    const reset = (source) => {
      const result = spawnSync(process.execPath, [
        '-e', offlineCommand, '--', '--username', 'offline-admin', '--password-file', source,
      ], { env: { ANIRSS_DATA: dir }, windowsHide: true, encoding: 'utf8', timeout: 10000 });
      if (result.error) throw result.error;
      assert.ok(!result.stdout.includes(password) && !result.stderr.includes(password));
      return result;
    };
    try {
      open().flush();
      const rejectFile = (source, message) => {
        const result = reset(source);
        assert.strictEqual(result.status, 1);
        assert.match(result.stderr, message);
      };
      rejectFile(file, /密码文件不存在/);
      rejectFile(dir, /路径不是普通文件/);
      fs.writeFileSync(file, `${password}\r\nignored`, { mode: 0o600 });
      if (process.platform !== 'win32') {
        fs.chmodSync(file, 0o644);
        rejectFile(file, /权限过于宽松/);
        fs.chmodSync(file, 0o600);
      }
      assert.strictEqual(open().data.auth.initialized, false);
      assert.strictEqual(reset(file).status, 0);
      const store = open();
      const auth = new AuthManager(store);
      try {
        const login = await auth.login({ username: 'offline-admin', password }, { clientIp: '127.0.0.1' });
        assert.ok(login.record);
      } finally {
        auth.flushSessions();
        store.flush();
      }
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  await testAsync('容器改密：拒绝无效命令和超限正文，互斥执行并在失败后释放', async () => {
    const { createResetServer } = require('../app/server/control');
    const { once } = require('node:events');
    let release;
    let entered;
    const gate = new Promise((resolve) => { release = resolve; });
    const started = new Promise((resolve) => { entered = resolve; });
    let calls = 0;
    const server = createResetServer(async () => {
      if (++calls === 1) {
        entered();
        await gate;
        throw Object.assign(new Error('输入不符合要求'), { status: 400 });
      }
      if (calls === 2) return Promise.reject();
      return { username: 'admin' };
    });
    await once(server.listen(0, '127.0.0.1'), 'listening');
    try {
      const url = `http://127.0.0.1:${server.address().port}/reset-password`;
      const post = (body) => fetch(url, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body, signal: AbortSignal.timeout(5000),
      });
      assert.strictEqual((await fetch(url)).status, 404);
      assert.strictEqual((await fetch(url, { method: 'POST', body: '{}' })).status, 415);
      assert.strictEqual((await post('{')).status, 400);
      assert.strictEqual((await post('{"password":123}')).status, 400);
      const body = JSON.stringify({ password: crypto.randomUUID() }).padEnd(4096);
      assert.strictEqual((await post(`${body} `)).status, 413);
      assert.strictEqual(calls, 0);
      const first = post(body);
      await Promise.race([started, first.then(() => assert.fail('限额内请求应进入改密回调'))]);
      assert.strictEqual((await post(body)).status, 409);
      release();
      const rejected = await first;
      assert.strictEqual(rejected.status, 400);
      assert.deepStrictEqual(await rejected.json(), { error: '输入不符合要求' });
      const failed = await post(body);
      assert.strictEqual(failed.status, 500);
      assert.deepStrictEqual(await failed.json(), { error: '无法提交密码重置，请检查服务日志或重新登录确认状态' });
      const retry = await post(body);
      assert.strictEqual(retry.status, 200);
      assert.deepStrictEqual(await retry.json(), { username: 'admin' });
      assert.strictEqual(calls, 3);
    } finally {
      release();
      await new Promise((resolve) => server.close(resolve));
    }
  });

  await testAsync('重置密码：终端不回显，确认和取消都恢复输入状态', async () => {
    const { readNewPassword } = require('../app/server/password-input');
    const { PassThrough } = require('stream');
    const stdin = new PassThrough();
    stdin.isTTY = true;
    stdin.setRawMode = (raw) => { stdin.isRaw = raw; };
    const input = Object.getOwnPropertyDescriptor(process, 'stdin');
    const output = Object.getOwnPropertyDescriptor(process, 'stdout');
    let prompts = '';
    const checkCleanup = (raw) => {
      assert.strictEqual(stdin.isRaw, raw);
      assert.ok(stdin.isPaused());
      for (const event of ['data', 'error', 'end']) assert.strictEqual(stdin.listenerCount(event), 0);
    };
    try {
      Object.defineProperty(process, 'stdin', { value: stdin, configurable: true });
      Object.defineProperty(process, 'stdout', { value: { write(s) { prompts += s; } }, configurable: true });
      const confirmed = readNewPassword();
      assert.ok(stdin.isRaw);
      const sample = Buffer.from('模拟输入🙂abcd');
      stdin.write(sample.subarray(0, 2));
      stdin.write(sample.subarray(2));
      stdin.write('x\x7f\r');
      await new Promise((resolve) => setImmediate(resolve));
      stdin.write(Buffer.concat([sample, Buffer.from('\n')]));
      assert.ok(await confirmed === sample.toString());
      checkCleanup(false);
      assert.ok(prompts === '请输入新的管理员密码（至少 8 位）：\n请再次输入以确认：\n');
      stdin.isRaw = true;
      for (const cancel of ['\x03', '\x04']) {
        const pending = readNewPassword();
        stdin.write(cancel);
        await assert.rejects(pending, /已取消输入/);
        checkCleanup(true);
      }
      stdin.isTTY = false;
      await assert.rejects(readNewPassword(), /--password-stdin/);
      stdin.end('first-line\r\nignored');
      assert.ok(await readNewPassword({ fromStdin: true }) === 'first-line');
    } finally {
      Object.defineProperty(process, 'stdin', input);
      Object.defineProperty(process, 'stdout', output);
      stdin.destroy();
    }
  });

  await testAsync('HTTP 代理请求方案与直连分流', async () => {
    const proxy = normalizeProxy({ enabled: true, host: 'proxy.invalid:8080', noProxy: 'local.invalid' });
    assert.strictEqual(await prepareProxyRequest(proxy, 'https://local.invalid/'), null);
    assert.strictEqual(await prepareProxyRequest({ ...proxy, enabled: false }, 'https://remote.invalid/'), null);
    const url = new URL('http://remote.invalid:9090/feed?q=1');
    const plan = await prepareProxyRequest(proxy, url);
    assert.deepStrictEqual(plan.target, { protocol: 'http:', hostname: proxy.host, port: 8080, path: url.href });
    assert.deepStrictEqual(plan.headers, { Host: url.host });
    assert.strictEqual(plan.agent, undefined);
  });

  await testAsync('蜜柑 API：详情汇总全部字幕组并按集数去重', async () => {
    const http = require('../app/server/http');
    const { fetchSubMeta } = require('../app/server/meta');
    const original = http.fetchBuffer;
    try {
      const subtitleGroups = Array.from({ length: 11 }, (_, i) => ({ id: i + 1, episodeCount: 2 }));
      const items = subtitleGroups.flatMap(({ id }) => [0, 1].map((i) => ({
        id: id * 2 + i, title: '示例 [01] [1080P]', size: '1GB', bangumiId: 42, subtitleGroupId: id,
      })));
      http.fetchBuffer = async (url) => ({
        buffer: Buffer.from(JSON.stringify(new URL(url).pathname.endsWith('/episodes')
          ? { items, page: 1, hasMore: false } : { id: 42, title: '示例', subtitleGroups })),
      });
      const meta = await fetchSubMeta('https://mikanani.me/RSS/Bangumi?bangumiId=42');
      assert.strictEqual(meta.subgroups[10].episodeCount, 1);
      assert.strictEqual(meta.subgroups[10].sizeCount, 2);
    } finally {
      http.fetchBuffer = original;
    }
  });

  await testAsync('蜜柑 API：字幕组资源分页、同集去重与合集统计', async () => {
    const http = require('../app/server/http');
    const { Engine } = require('../app/server/engine');
    const engine = Object.create(Engine.prototype);
    engine.searchFetch = (_, run) => run();
    Object.defineProperty(engine, 'data', { value: {} });
    engine.subgroupCache = new Map();
    const original = http.fetchBuffer;
    const pages = [];
    try {
      http.fetchBuffer = async (url) => {
        const api = new URL(url);
        assert.strictEqual(api.pathname, '/api/v1/bangumi/42/episodes');
        assert.strictEqual(api.searchParams.get('subtitleGroupId'), '7');
        const page = Number(api.searchParams.get('page'));
        pages.push(page);
        const items = (page === 1 ? ['[01]', '[01]'] : ['[01-03 Fin]']).map((title, i) =>
          ({ id: page * 10 + i, title: `示例 ${title} [1080P]`, size: '1GB', bangumiId: 42, subtitleGroupId: 7 }));
        return { buffer: Buffer.from(JSON.stringify({ page, hasMore: page === 1, items })) };
      };
      const stats = await engine.fetchSubgroupRssOnce('https://mikanani.me/RSS/Bangumi?bangumiId=42&subgroupid=7');
      assert.deepStrictEqual(pages, [1, 2]);
      assert.strictEqual(stats.items, 3);
      assert.deepStrictEqual(stats.episodes, [1, 2, 3]);
      assert.strictEqual(stats.sizeCount, 2);
      assert.strictEqual(stats.batchCount, 1);
    } finally {
      http.fetchBuffer = original;
    }
  });

  await testAsync('蜜柑 API：搜索直接按番组和字幕组归类，无需访问单集页', async () => {
    const http = require('../app/server/http');
    const { Engine } = require('../app/server/engine');
    const engine = Object.create(Engine.prototype);
    Object.defineProperty(engine, 'data', { value: {} });
    engine.searchJobs = new Map();
    engine.searchFeedCache = new Map();
    engine.searchFetch = (_, run) => run();
    engine.log = () => {};
    engine.pickSearchBase = () => ({ id: 'demo', url: 'https://mikanani.me' });
    engine.fetchSearchWorks = async () => [];
    engine.fetchHomeMetaFor = async () => ({ subgroups: [] });
    let visits = 0;
    engine.fetchEpisodeInfo = async () => { visits++; };
    const original = http.fetchBuffer;
    try {
      http.fetchBuffer = async (url) => {
        assert.strictEqual(new URL(url).pathname, '/api/v1/search');
        assert.strictEqual(new URL(url).searchParams.get('q'), '示例 & A');
        const row = { hash: 'a'.repeat(40), bangumiId: 42, bangumiTitle: '示例', subtitleGroupId: 7, subtitleGroupName: '测试组' };
        return { buffer: Buffer.from(JSON.stringify({ items: [{ ...row, hash: 'b'.repeat(40), bangumiId: 0, subtitleGroupId: 0 }, row, row] })) };
      };
      const result = await engine.searchBangumi({ q: '示例 & A', phase: 'core' });
      assert.strictEqual(visits, 0);
      assert.strictEqual(result.results.length, 1);
      assert.strictEqual(result.results[0].bangumiId, '42');
      assert.strictEqual(result.results[0].subgroups[0].name, '测试组');
      assert.strictEqual(result.results[0].matched, 1);
    } finally {
      http.fetchBuffer = original;
    }
  });

  await testAsync('搜索：部分字幕组失败保留主页结果，同词重试可补全', async () => {
    const { Engine } = require('../app/server/engine');
    const engine = Object.create(Engine.prototype);
    engine.searchJobs = new Map();
    engine.log = () => {};
    engine.runSearchCore = async (job) => {
      const result = { subgroups: [{ id: '203', name: '示例' }] };
      job.groups = [{ bangumiId: '4059', merged: result.subgroups, result }];
      job.data = { results: [result] };
    };
    const base = { id: 'test', url: 'https://example.org' };
    const search = () => engine.searchJobFor(base, '示例', 4);
    engine.fetchSubgroupRss = async () => { throw new Error('timeout'); };
    const first = search();
    const response = await engine.enrichSearch(first);
    assert.strictEqual(response.enriched, false);
    assert.strictEqual(response.timings.rssPartial, true);
    assert.strictEqual(response.results[0].subgroups[0].countSource, 'home');
    const retry = search();
    assert.notStrictEqual(retry, first);
    engine.fetchSubgroupRss = async () => ({ count: 2, episodes: [1, 2], items: 2 });
    assert.strictEqual((await engine.enrichSearch(retry)).enriched, true);
    assert.strictEqual(search(), retry);
    const partial = engine.searchJobFor(base, '缺页', 4);
    await partial.core;
    partial.data.partial = true;
    await engine.enrichSearch(partial);
    assert.notStrictEqual(engine.searchJobFor(base, '缺页', 4), partial);
  });

  await testAsync('搜索：慢主页先显示作品，full 复用请求补齐名称和 RSS，保留其他缺页', async () => {
    const { Engine } = require('../app/server/engine');
    const engine = Object.create(Engine.prototype);
    engine.searchJobs = new Map();
    engine.log = () => {};
    engine.pickSearchBase = () => ({ id: 'test', url: 'https://example.org' });
    engine.fetchSearchFeed = async () => ({ items: [{ link: `/Home/Episode/${'a'.repeat(40)}` }] });
    engine.fetchEpisodeInfo = async () => ({ bangumiId: '4059', subgroupId: '1256' });
    engine.fetchSearchWorks = async () => [{ bangumiId: '4059', title: '示例' }];
    engine.fetchSubgroupRss = async () => ({ count: 2, episodes: [1, 2], items: 2 });
    for (const missing of [false, true]) {
      if (missing) engine.fetchSearchFeed = async () => { throw Object.assign(new Error('timeout'), { code: 'TIMEOUT' }); };
      let calls = 0;
      let finish;
      const home = new Promise((resolve) => { finish = resolve; });
      engine.fetchHomeMetaFor = () => { calls++; return home; };
      const q = String(missing);
      const timer = setTimeout(() => finish(null), 4000);
      try {
        const core = await engine.searchBangumi({ q, phase: 'core' });
        assert.strictEqual(core.homePending, true);
        if (missing) assert.deepStrictEqual(core.results[0].subgroups, []);
        else assert.strictEqual(core.results[0].subgroups[0].name, '字幕组 1256');
        finish({ subgroups: [{ id: '1256', name: 'Nix-Raws', episodes: [], episodeCount: 0 }] });
        const full = await engine.searchBangumi({ q });
        assert.strictEqual(calls, 1);
        assert.strictEqual(full.partial, missing);
        assert.strictEqual(full.results[0].subgroups[0].name, 'Nix-Raws');
        assert.strictEqual(full.results[0].subgroups[0].matched, missing ? 0 : 1);
        assert.strictEqual(full.results[0].subgroups[0].episodeCount, 2);
      } finally {
        clearTimeout(timer);
      }
    }
  });

  await testAsync('搜索：缺页后中断再搜应补页，搜索页超时不能当作无匹配', async () => {
    const { Engine } = require('../app/server/engine');
    const engine = Object.create(Engine.prototype);
    engine.searchJobs = new Map();
    engine.log = () => {};
    engine.pickSearchBase = () => ({ id: 'test', url: 'https://example.org' });
    engine.fetchSearchFeed = async () => ({ items: [] });
    engine.fetchSearchWorks = async () => { throw new Error('timeout'); };
    const search = () => engine.searchBangumi({ q: '示例', phase: 'core' });
    await assert.rejects(search(), { code: 'SEARCH_TIMEOUT' });
    engine.fetchSearchWorks = async () => [];
    await assert.rejects(search(), { code: 'SEARCH_EMPTY' });
    engine.fetchSearchWorks = async () => [{ bangumiId: '4059', title: '示例' }];
    engine.fetchHomeMetaFor = async () => { throw new Error('timeout'); };
    assert.strictEqual((await search()).partial, true);
    engine.fetchHomeMetaFor = async () => ({ title: '补全标题', subgroups: [] });
    const retry = await search();
    assert.strictEqual(retry.partial, false);
    assert.strictEqual(retry.results[0].title, '补全标题');
  });

  await testAsync('搜索：相同单集和字幕组按站点隔离，并发与缓存只在站内复用', async () => {
    const { Engine } = require('../app/server/engine');
    const engine = Object.create(Engine.prototype);
    engine.episodePending = new Map();
    engine.episodeCache = new Map();
    engine.subgroupPending = new Map();
    engine.subgroupCache = new Map();
    const urls = [];
    engine.searchFetch = async (url) => {
      urls.push(url);
      return { title: url, items: [], buffer: Buffer.from('<html></html>'), url };
    };
    const sites = ['https://a.example.org', 'https://b.example.org'];
    const load = (site) => Promise.all([
      engine.fetchEpisodeInfo(site, 'a'.repeat(40)),
      engine.fetchSubgroupRss(site, '4059', '203'),
    ]);
    await Promise.all([...sites, ...sites].map(load));
    assert.strictEqual(urls.length, 4);
    for (const site of sites) {
      const [, feed] = await load(site);
      assert.strictEqual(new URL(feed.url).origin, site);
      assert.strictEqual(urls.filter((url) => url.startsWith(site)).length, 2);
    }
    assert.strictEqual(urls.length, 4);
  });

  await testAsync('搜索：RSS 超时可用搜索页和番组主页，两个来源均无结果时保留错误', async () => {
    const { Engine } = require('../app/server/engine');
    const engine = Object.create(Engine.prototype);
    engine.searchJobs = new Map();
    engine.log = () => {};
    engine.pickSearchBase = () => ({ id: 'demo', url: 'https://example.org' });
    const timeout = Object.assign(new Error('RSS timeout'), { code: 'TIMEOUT' });
    engine.fetchSearchFeed = async () => { throw timeout; };
    engine.fetchSearchWorks = async () => [];
    const search = () => engine.searchBangumi({ q: '示例', phase: 'core' });
    await assert.rejects(search(), (err) => err === timeout);
    engine.fetchSearchWorks = async () => [{ bangumiId: '4059', title: '示例' }];
    engine.fetchHomeMetaFor = async () => ({ subgroups: [{ id: '203', name: '字幕组' }] });
    const response = await search();
    assert.strictEqual(response.partial, true);
    assert.strictEqual(response.results[0].subgroups[0].id, '203');
    engine.fetchSearchFeed = async () => ({ items: [] });
    assert.strictEqual((await search()).partial, false);
  });

  await testAsync('检查更新：按版本号比较并返回正式发布页', async () => {
    const { createUpdateChecker } = require('../app/server/updates');
    const { APP_VERSION } = require('../app/server/util');
    const [major, minor, patch] = APP_VERSION.split('.').map(Number);
    const version = `${major}.${minor + 1}.0`;
    const fetchRelease = (tag) => async () => ({
      buffer: Buffer.from(JSON.stringify({ tag_name: `v${tag}`, draft: false, prerelease: false, html_url: 'https://example.test/untrusted' })),
    });
    const checkNew = createUpdateChecker({ fetchRelease: fetchRelease(version) });
    assert.deepStrictEqual(await checkNew(), {
      latestVersion: version,
      updateAvailable: true,
      releaseUrl: `https://github.com/StoneBeast/anirss/releases/tag/v${version}`,
    });
    const checkCurrent = createUpdateChecker({ fetchRelease: fetchRelease(APP_VERSION) });
    assert.strictEqual((await checkCurrent()).updateAvailable, false);
    const older = patch > 0 ? `${major}.${minor}.${patch - 1}` : minor > 0 ? `${major}.${minor - 1}.999` : `${major - 1}.999.999`;
    const checkOlder = createUpdateChecker({ fetchRelease: fetchRelease(older) });
    assert.strictEqual((await checkOlder()).updateAvailable, false);
  });

  await testAsync('JSON 请求体：空白、分块 UTF-8、对象限制、各档字节上限和中断', async () => {
    const { Readable, PassThrough } = require('node:stream');
    const { readJson, BODY_LIMIT } = require('../app/server/json-body');
    const parse = (...chunks) => readJson(Readable.from(chunks));
    assert.deepStrictEqual(await parse(), {});
    assert.deepStrictEqual(await parse(Buffer.from(' \n\t')), {});
    const json = Buffer.from('{"name":"动画","enabled":false,"value":null}');
    assert.deepStrictEqual(await parse(json.subarray(0, 10), json.subarray(10)), JSON.parse(json));
    for (const value of ['null', '[]', 'true', '1', '"text"', '{']) {
      await assert.rejects(parse(Buffer.from(value)), { status: 400, code: 'BAD_BODY' });
    }
    assert.strictEqual(BODY_LIMIT, 2 * 1024 * 1024);
    for (const limit of [4096, 16384, BODY_LIMIT, 12 * 1024 * 1024, 64 * 1024 * 1024]) {
      const padding = Buffer.alloc(limit - json.length, 32);
      const exact = Readable.from([padding, json]);
      assert.deepStrictEqual(await readJson(exact, limit), JSON.parse(json));
      const over = Readable.from([padding, json, Buffer.from(' ')]);
      await assert.rejects(readJson(over, limit), { status: 413, code: 'BODY_TOO_LARGE' });
      assert.ok(over.destroyed);
    }
    const interrupted = new PassThrough();
    const result = readJson(interrupted);
    interrupted.write('{');
    interrupted.destroy(new Error('connection closed'));
    await assert.rejects(result, /connection closed/);
  });

  await testAsync('检查更新：合并并发请求并缓存成功结果，失败后可重试', async () => {
    const { createUpdateChecker } = require('../app/server/updates');
    let calls = 0;
    const check = createUpdateChecker({ fetchRelease: async () => {
      calls++;
      const release = { tag_name: 'v1.10.0', draft: false, prerelease: calls === 1 };
      return { buffer: Buffer.from(JSON.stringify(release)) };
    } });
    await assert.rejects(check, { code: 'UPDATE_CHECK_FAILED' });
    const [first, concurrent] = await Promise.all([check(), check()]);
    assert.deepStrictEqual(concurrent, first);
    assert.deepStrictEqual(await check(), first);
    assert.strictEqual(calls, 2);
  });

  await testAsync('qBittorrent 登录：兼容 SID 和带端口的会话 Cookie', async () => {
    const { QBClient } = require('../app/server/qb');
    const client = new QBClient({ baseUrl: 'http://127.0.0.1:8080' });
    client._rawRequest = async () => ({ status: 200, text: 'Ok.', setCookie: ['SID=legacy; HttpOnly'] });
    await client.login();
    assert.strictEqual(client.cookie, 'SID=legacy');

    const modern = new QBClient({ baseUrl: 'http://127.0.0.1:8080' });
    modern._rawRequest = async () => ({ status: 204, text: '', setCookie: ['other=ignored', 'QBT_SID_8123=modern; HttpOnly'] });
    await modern.login();
    assert.strictEqual(modern.cookie, 'QBT_SID_8123=modern');
    modern._rawRequest = async () => ({ status: 204, text: '', setCookie: [] });
    await modern.login();
    assert.strictEqual(modern.cookie, 'QBT_SID_8123=modern');

    const rejected = new QBClient({ baseUrl: 'http://127.0.0.1:8080' });
    for (const response of [
      { status: 204, text: '', setCookie: ['other=ignored', 'QBT_SID_8123=; Max-Age=0'] },
      { status: 401, text: '', setCookie: [] },
    ]) {
      rejected._rawRequest = async () => response;
      await assert.rejects(() => rejected.login(), { code: 'QB_AUTH' });
      assert.strictEqual(rejected.loggedIn, false);
    }
  });

  await testAsync('qBittorrent 会话过期只重登一次并复用连接', async () => {
    const { QBClient } = require('../app/server/qb');
    const { once } = require('events');
    const calls = [];
    const sockets = new Set();
    let logins = 0;
    const server = require('http').createServer((req, res) => {
      req.resume();
      sockets.add(req.socket);
      calls.push([req.url, req.headers.cookie]);
      if (req.url === '/api/v2/auth/login') {
        res.setHeader('Set-Cookie', `SID=test${++logins}; HttpOnly`);
        return res.end('Ok.');
      }
      if (req.url === '/api/v2/app/version' && logins === 2) return res.end('v5.0');
      res.writeHead(403).end();
    });
    server.listen(0, '127.0.0.1');
    await once(server, 'listening');
    try {
      const client = new QBClient({ baseUrl: `http://127.0.0.1:${server.address().port}` });
      assert.strictEqual(await client.ping(), 'v5.0');
      assert.strictEqual(await client.ping(), 'v5.0');
      await assert.rejects(client.getText('/denied'), { code: 'QB_HTTP' });
      assert.strictEqual(logins, 3);
      const login = '/api/v2/auth/login';
      const version = '/api/v2/app/version';
      assert.deepStrictEqual(calls.map(([url]) => url), [
        login, version, login, version, version, '/denied', login, '/denied',
      ]);
      assert.strictEqual(sockets.size, 1);
      assert.deepStrictEqual(calls.map(([, cookie]) => cookie), [
        undefined, 'SID=test1', undefined, 'SID=test2', 'SID=test2', 'SID=test2', undefined, 'SID=test3',
      ]);
    } finally {
      server.closeAllConnections();
      await new Promise((resolve) => server.close(resolve));
    }
  });

  await testAsync('qBittorrent 添加种子：兼容文本和 JSON 结果', async () => {
    const { QBClient } = require('../app/server/qb');
    const client = new QBClient({ baseUrl: 'http://127.0.0.1:8080' });
    client.loggedIn = true;
    const options = { urls: 'https://example.test/example.torrent' };
    const jsonResult = (success_count, pending_count, failure_count) => JSON.stringify({
      success_count, pending_count, failure_count, added_torrent_ids: [],
    });
    for (const response of [
      { status: 200, text: 'Ok.' },
      { status: 200, text: jsonResult(1, 0, 0) },
      { status: 202, text: jsonResult(0, 1, 0) },
    ]) {
      client._rawRequest = async () => response;
      assert.deepStrictEqual(await client.addTorrent(options), { ok: true });
    }
    for (const response of [
      { status: 200, text: 'Fails.' },
      { status: 409, text: jsonResult(0, 0, 1) },
      { status: 200, text: jsonResult(1, 0, 1) },
    ]) {
      client._rawRequest = async () => response;
      await assert.rejects(() => client.addTorrent(options), { code: 'QB_REJECTED' });
    }
    client._rawRequest = async () => ({ status: 200, text: '{}' });
    await assert.rejects(() => client.addTorrent(options), { code: 'QB_UNKNOWN' });
  });

  await testAsync('补番：批量字幕部分失败后重启仍能识别成功项，任务目录限定为单层', async () => {
    const { ExtrasService } = require('../app/server/extras');
    const { Store } = require('../app/server/store');
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'anirss-extra-batch-'));
    const open = () => new Store(path.join(dir, 'config.json'), { secret: { env: {} } });
    const store = open();
    try {
      const id = 'x_batch';
      store.save(store.normalize({ ...store.data, extras: [{ id, name: 'Demo' }] }));
      const service = new ExtrasService(store, { log() {} });
      const write = service.writeExtraSubFile.bind(service);
      service.writeExtraSubFile = (extra, name, ...rest) => {
        if (name === 'second.srt') throw new Error('simulated write failure');
        return write(extra, name, ...rest);
      };
      const files = ['first.srt', 'second.srt'].map((name) => ({ name, data: Buffer.from(name).toString('base64') }));
      await assert.rejects(service.addExtraSubsUpload(id, { files }), /simulated write failure/);
      store.flush();
      const restored = open();
      assert.deepStrictEqual(restored.data.extras[0].subs.map((sub) => sub.name), ['first.srt']);
      assert.deepStrictEqual(fs.readdirSync(service.subsDir(id)), ['first.srt']);
      for (const invalid of ['', '.', '..', 'a/b', 'a\\b']) {
        assert.throws(() => service.subsDir(invalid), { code: 'BAD_EXTRA_ID' });
      }
    } finally {
      store.flush();
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  await testAsync('补番：重新上传同名字幕不改写已入库的硬链接，替换失败保留原文件', async () => {
    const { ExtrasService } = require('../app/server/extras');
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'anirss-extra-sub-'));
    const rename = fs.renameSync;
    try {
      const extra = { id: 'x_demo', name: 'Demo', subs: [] };
      const service = new ExtrasService({ dir, data: { extras: [extra] }, scheduleSave() {} }, { log() {} });
      const name = 'Demo.srt';
      const upload = (text) => service.addExtraSubsUpload(extra.id, {
        files: [{ name, data: Buffer.from(text).toString('base64') }],
      });
      await upload('original');
      const folder = service.subsDir(extra.id);
      const source = path.join(folder, name);
      const linked = path.join(dir, name);
      fs.linkSync(source, linked);
      await upload('second');
      assert.strictEqual(fs.readFileSync(linked, 'utf8'), 'original');
      assert.strictEqual(fs.readFileSync(source, 'utf8'), 'second');
      const before = structuredClone(extra.subs);
      fs.renameSync = (from, to) => {
        if (to === source) throw new Error('simulated replacement failure');
        return rename(from, to);
      };
      await assert.rejects(upload('third'), /simulated replacement failure/);
      assert.deepStrictEqual(extra.subs, before);
      assert.deepStrictEqual(fs.readdirSync(folder), [name]);
      assert.strictEqual(fs.readFileSync(source, 'utf8'), 'second');
    } finally {
      fs.renameSync = rename;
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  await testAsync('媒体工具：上传字幕内容变化使预览失效，目标冲突时保留已有文件', async () => {
    const { runMediaTool } = require('../app/server/media-tools');
    const target = fs.mkdtempSync(path.join(os.tmpdir(), 'anirss-sub-import-'));
    try {
      fs.writeFileSync(path.join(target, 'Demo - 01.mkv'), 'video');
      const run = (text, token) => runMediaTool('subtitles', !!token, {
        target, token, files: [{ name: 'Demo - 01.srt', data: Buffer.from(text).toString('base64') }],
      }, { videoExts: 'mkv' }, null);
      const preview = await run('first');
      assert.strictEqual(preview.rows[0].status, 'ready');
      const dest = path.join(target, 'Demo - 01.srt');
      await assert.rejects(run('other', preview.token), { status: 409, code: 'MEDIA_PREVIEW_CHANGED' });
      assert.strictEqual(fs.existsSync(dest), false);
      assert.strictEqual((await run('first', preview.token)).rows[0].status, 'done');
      const conflict = await run('other');
      assert.strictEqual((await run('other', conflict.token)).rows[0].status, 'conflict');
      assert.strictEqual(fs.readFileSync(dest, 'utf8'), 'first');
    } finally {
      fs.rmSync(target, { recursive: true, force: true });
    }
  });

  await testAsync('媒体工具：同名短标题不能抢走按集数配对的字幕', async () => {
    const { runMediaTool } = require('../app/server/media-tools');
    const target = fs.mkdtempSync(path.join(os.tmpdir(), 'anirss-rename-season-'));
    try {
      for (const name of ['Demo.mkv', 'Demo.S01E02.1080p.mkv', 'Demo.S01E02.zh.srt']) {
        fs.writeFileSync(path.join(target, name), 'sample');
      }
      fs.mkdirSync(path.join(target, 'New.S01E02.1080p.mkv'));
      const body = { target, rule: 'replace', find: 'Demo', replacement: 'New' };
      const { rows } = await runMediaTool('rename', false, body, { videoExts: 'mkv' }, null);
      const status = (name) => rows.find((row) => row.source === name).status;
      assert.strictEqual(status('Demo.S01E02.1080p.mkv'), 'conflict');
      assert.strictEqual(status('Demo.S01E02.zh.srt'), 'skipped');
      assert.strictEqual(status('Demo.mkv'), 'ready');
    } finally {
      fs.rmSync(target, { recursive: true, force: true });
    }
  });

  await testAsync('媒体工具：重命名冲突跳过配对字幕，删除原名失败时撤销新增链接', async () => {
    const { runMediaTool } = require('../app/server/media-tools');
    const fsp = require('node:fs/promises');
    const unlink = fsp.unlink;
    const target = fs.mkdtempSync(path.join(os.tmpdir(), 'anirss-rename-unit-'));
    try {
      const original = path.join(target, 'Demo - 01.mkv');
      const subtitle = path.join(target, 'Demo - 01.srt');
      const dest = path.join(target, 'New - 01.mkv');
      fs.writeFileSync(original, 'video');
      fs.writeFileSync(subtitle, 'subtitle');
      fs.writeFileSync(dest, 'occupied');
      const tagged = path.join(target, 'Demo - 01.zh.srt');
      fs.writeFileSync(tagged, 'tagged');
      const run = (token, rule = 'replace') => runMediaTool('rename', !!token, {
        target, token, rule, find: 'Demo', replacement: 'New',
      }, { videoExts: 'mkv' }, null);
      const conflict = await run((await run()).token);
      const status = (name) => conflict.rows.find((row) => row.source === path.basename(name)).status;
      assert.strictEqual(status(original), 'conflict');
      assert.strictEqual(status(subtitle), 'skipped');
      assert.strictEqual(status(tagged), 'skipped');
      const regex = await run(undefined, 'regex');
      assert.strictEqual(regex.rows.find((row) => row.source === path.basename(tagged)).status, 'skipped');
      fs.unlinkSync(tagged);
      assert.strictEqual(fs.readFileSync(dest, 'utf8'), 'occupied');
      assert.strictEqual(fs.readFileSync(subtitle, 'utf8'), 'subtitle');
      fs.unlinkSync(dest);
      fs.unlinkSync(subtitle);
      const preview = await run();
      fsp.unlink = async (file) => {
        if (path.basename(file) === path.basename(original)) throw Object.assign(new Error('denied'), { code: 'EACCES' });
        return unlink(file);
      };
      const result = await run(preview.token);
      assert.strictEqual(result.rows[0].status, 'failed');
      assert.strictEqual(fs.readFileSync(original, 'utf8'), 'video');
      assert.strictEqual(fs.existsSync(dest), false);
    } finally {
      fsp.unlink = unlink;
      fs.rmSync(target, { recursive: true, force: true });
    }
  });

  await testAsync('媒体库：授权根、预览过期、目标冲突和重复入库', async () => {
    const { browseMediaDirectories, previewMediaLibrary, applyMediaLibrary } = require('../app/server/media-library');
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'anirss-library-unit-'));
    try {
      const source = path.join(root, 'source');
      const library = path.join(root, 'library');
      fs.mkdirSync(source);
      fs.mkdirSync(library);
      const input = { source, library, name: 'Demo', season: 1 };
      const config = { videoExts: 'mkv' };
      const video = path.join(source, 'Demo - 01.mkv');
      fs.writeFileSync(video, 'original');
      const roots = await browseMediaDirectories('', [source, source]);
      assert.deepStrictEqual(roots.directories.map((d) => d.path), [fs.realpathSync.native(source)]);
      assert.strictEqual((await browseMediaDirectories(source, [source])).parent, '');
      await assert.rejects(browseMediaDirectories(library, [source]), /已授权目录/);
      await assert.rejects(browseMediaDirectories(source, []), /已授权目录/);

      const preview = () => previewMediaLibrary(input, config);
      const apply = ({ token }) => applyMediaLibrary({ ...input, token }, config);
      const initial = await preview();
      assert.strictEqual(initial.rows[0].status, 'ready');
      fs.appendFileSync(video, ' changed');
      await assert.rejects(apply(initial), { status: 409, code: 'MEDIA_PREVIEW_CHANGED' });
      assert.strictEqual(fs.existsSync(initial.destRoot), false);

      const current = await preview();
      const target = path.join(current.destRoot, current.rows[0].target);
      fs.mkdirSync(current.destRoot, { recursive: true });
      fs.writeFileSync(target, 'other');
      await assert.rejects(apply(current), { status: 409, code: 'MEDIA_PREVIEW_CHANGED' });
      assert.strictEqual((await apply(await preview())).rows[0].status, 'conflict');
      assert.strictEqual(fs.readFileSync(target, 'utf8'), 'other');
      fs.unlinkSync(target);
      assert.strictEqual((await apply(await preview())).rows[0].status, 'linked');
      assert.strictEqual(fs.statSync(target, { bigint: true }).ino, fs.statSync(video, { bigint: true }).ino);
      assert.strictEqual((await apply(await preview())).rows[0].status, 'existing');
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });

  await testAsync('硬链接：跨分区复制仅限允许的文件，且不得覆盖并发创建的目标', async () => {
    const { runHardlink } = require('../app/server/hardlink');
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'anirss-link-copy-'));
    const link = fs.linkSync;
    try {
      const destRoot = path.join(dir, 'dest');
      const files = ['copy.srt', 'race.srt', 'video.mkv'].map((name) => {
        fs.writeFileSync(path.join(dir, name), 'source');
        return { name, size: 6, allowCopy: name.endsWith('.srt') };
      });
      fs.linkSync = (src, target) => {
        if (path.basename(src) === 'race.srt') fs.writeFileSync(target, 'other');
        throw Object.assign(new Error('cross-device'), { code: 'EXDEV' });
      };
      const result = await runHardlink({ mode: 'mirror', savePath: dir, destRoot, files });
      assert.strictEqual(fs.readFileSync(path.join(destRoot, 'race.srt'), 'utf8'), 'other');
      assert.strictEqual(fs.readFileSync(path.join(destRoot, 'copy.srt'), 'utf8'), 'source');
      assert.strictEqual(fs.existsSync(path.join(destRoot, 'video.mkv')), false);
      assert.strictEqual(result.copied, 1);
      assert.strictEqual(result.failed, 1);
      assert.strictEqual(result.conflicts, 1);
      assert.match(result.error, /跨文件系统/);
    } finally {
      fs.linkSync = link;
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  await testAsync('硬链接：季目录真实文件、幂等与冲突', async () => {
    const { runHardlink } = require('../app/server/hardlink');
    const dl = fs.mkdtempSync(path.join(os.tmpdir(), 'anirss-dl-'));
    const dest = fs.mkdtempSync(path.join(os.tmpdir(), 'anirss-hl-'));
    try {
      const show = path.join(dl, 'Show');
      fs.mkdirSync(path.join(show, 'CDs'), { recursive: true });
      fs.mkdirSync(path.join(show, 'subs'), { recursive: true });
      fs.writeFileSync(path.join(show, '[G] Show [01][1080p].mkv'), Buffer.alloc(1024, 1));
      fs.writeFileSync(path.join(show, '[G] Show [01][1080p].ass'), 'ass1');
      fs.writeFileSync(path.join(show, '[G] Show [02][1080p].mkv'), Buffer.alloc(2048, 2));
      fs.writeFileSync(path.join(show, 'subs', '[G] Show [02].ass'), 'ass2');
      fs.writeFileSync(path.join(show, 'CDs', '01.flac'), 'flac');
      const files = [
        { name: 'Show/[G] Show [01][1080p].mkv', size: 1024 },
        { name: 'Show/[G] Show [01][1080p].ass', size: 4 },
        { name: 'Show/[G] Show [02][1080p].mkv', size: 2048 },
        { name: 'Show/subs/[G] Show [02].ass', size: 4 },
        { name: 'Show/CDs/01.flac', size: 4 },
      ];
      const first = await runHardlink({ savePath: dl, destRoot: dest, files });
      assert.strictEqual(first.ok, true, JSON.stringify(first));
      assert.strictEqual(first.videos, 2);
      assert.strictEqual(first.subs, 2);
      assert.strictEqual(first.linked, 4);
      assert.ok(fs.existsSync(path.join(dest, '[G] Show [01][1080p].mkv')));
      assert.ok(fs.existsSync(path.join(dest, '[G] Show [01][1080p].ass')));
      assert.ok(fs.existsSync(path.join(dest, '[G] Show [02][1080p].ass')), 'subs/ 里的字幕应跟随剧集命名');
      assert.ok(!fs.existsSync(path.join(dest, '[G] Show [02].ass')), '不应保留与剧集不一致的旧字幕名');
      assert.ok(!fs.existsSync(path.join(dest, '01.flac')));
      assert.strictEqual(fs.statSync(path.join(dl, 'Show', '[G] Show [01][1080p].mkv')).nlink, 2);

      const second = await runHardlink({ savePath: dl, destRoot: dest, files });
      assert.strictEqual(second.ok, true);
      assert.strictEqual(second.linked, 0);
      assert.strictEqual(second.existed, 4);

      // 目标被别的文件占用时不覆盖（先删掉硬链接，再放一个独立文件）
      const target = path.join(dest, '[G] Show [01][1080p].mkv');
      fs.rmSync(target);
      fs.writeFileSync(target, 'other');
      const third = await runHardlink({ savePath: dl, destRoot: dest, files });
      assert.strictEqual(third.conflicts, 1);
      assert.strictEqual(fs.readFileSync(target, 'utf8'), 'other');

      // 目标目录不存在时自动建多层
      const deep = path.join(dest, 'Lib', 'Show', 'Season 1');
      const fourth = await runHardlink({ savePath: dl, destRoot: deep, files });
      assert.strictEqual(fourth.ok, true, JSON.stringify(fourth));
      assert.ok(fs.existsSync(path.join(deep, '[G] Show [02][1080p].mkv')));

      // 源目录不存在时给出可读错误
      const bad = await runHardlink({ savePath: path.join(dl, 'nope'), destRoot: dest, files });
      assert.strictEqual(bad.ok, false);
      assert.ok(/不存在/.test(bad.error), bad.error);

      // 镜像模式走同一执行器
      const mirror = await runHardlink({
        savePath: dl, destRoot: path.join(dest, 'mirror'), files, mode: 'mirror', extensions: 'mkv,ass', stripRoot: true,
      });
      assert.strictEqual(mirror.ok, true, JSON.stringify(mirror));
      assert.ok(fs.existsSync(path.join(dest, 'mirror', 'subs', '[G] Show [02].ass')));
    } finally {
      fs.rmSync(dl, { recursive: true, force: true });
      fs.rmSync(dest, { recursive: true, force: true });
    }
  });

  // ---------- 字幕压缩包解压 ----------

  test('字幕包：zip（store/deflate/GBK 文件名/目录层级）', () => {
    const utf8Zip = buildZip([
      { name: 'subs/', data: Buffer.alloc(0) },
      { name: 'subs/[G] Show - 01.chs.ass', data: Buffer.from('简体字幕'), utf8Name: true },
      { name: 'subs/[G] Show - 01.cht.ass', data: Buffer.from('繁體字幕'), method: 8, utf8Name: true },
      { name: 'fonts/MSYaHei.ttf', data: Buffer.from('fontdata'), utf8Name: true },
    ]);
    const out = extractArchive('subs.zip', utf8Zip);
    assert.strictEqual(out.kind, 'zip');
    assert.strictEqual(out.entries.length, 3, JSON.stringify(out.entries.map((e) => e.name)));
    assert.strictEqual(out.entries[0].name, 'subs/[G] Show - 01.chs.ass');
    assert.strictEqual(out.entries[0].data.toString(), '简体字幕');
    assert.strictEqual(out.entries[1].data.toString(), '繁體字幕');
    assert.strictEqual(out.entries[2].name, 'fonts/MSYaHei.ttf');
  });

  test('字幕包：zip GBK 文件名按 GBK 解码', () => {
    // "中文.ass" 的 GBK 字节（Buffer 原生不支持 gbk 编码，用已知字节序列）
    const gbkName = Buffer.from([0xd6, 0xd0, 0xce, 0xc4, 0x2e, 0x61, 0x73, 0x73]);
    const zip = buildZip([{ name: gbkName.toString('latin1'), data: Buffer.from('sub') }]);
    const out = extractArchive('a.zip', zip);
    assert.strictEqual(out.entries.length, 1);
    assert.strictEqual(out.entries[0].name, '中文.ass');
  });

  test('字幕包：zip 路径穿越被清洗', () => {
    const zip = buildZip([
      { name: '../evil.ass', data: Buffer.from('x') },
      { name: 'ok/../../ok2.ass', data: Buffer.from('x') },
      { name: 'C:/abs/path.ass', data: Buffer.from('x') },
    ]);
    const out = extractArchive('a.zip', zip);
    // .. 段被直接丢弃（不会越界），其余保持可见层级
    assert.deepStrictEqual(out.entries.map((e) => e.name), ['evil.ass', 'ok/ok2.ass', 'abs/path.ass']);
  });

  await testAsync('字幕包：7z 解码失败释放线程，互斥解压后可再次读取完整内容', async () => {
    const { extractSeven } = require('../app/server/seven');
    // 与 Next 上传测试相同的 bsdtar 样本，01.ass 内容为 6 字节。
    const sevenZip = Buffer.from('N3q8ryccAAOAmn7ZEAAAAAAAAABkAAAAAAAAAJs+56cAOhlKzhwvU+Rbf//+tAAAAQQGAAEJEAAHCwEAASMDAQEFXQAAgAAMBgAICgHkTqoPAAAFAREPADAAMQAuAGEAcwBzAAAAFAoBALR+Sxaqk90BEgoBAPtqSxaqk90BEwoBALR+Sxaqk90BFQYBACCAtoEAAA==', 'base64');
    await assert.rejects(extractSeven(sevenZip.subarray(0, 10)), /7z 文件损坏/);
    await assert.rejects(extractSeven(sevenZip.subarray(0, 32)), /7z 解压失败/);
    const expected = [{ name: '01.ass', data: Buffer.from('test\r\n') }];
    const decoding = extractSeven(sevenZip);
    await assert.rejects(extractSeven(sevenZip), /正在解压其他 7z 文件/);
    assert.deepStrictEqual(await decoding, expected);
    assert.deepStrictEqual(await extractSeven(sevenZip), expected);
  });

  test('字幕包：tar.gz 与 rar/7z 识别', () => {
    const tarBuf = (() => {
      const blocks = [];
      const add = (name, data, type) => {
        const h = Buffer.alloc(512);
        h.write(name.slice(0, 99), 0, 'utf8');
        h.write('0000644\0', 100, 'utf8');
        h.write(`${data.length.toString(8).padStart(11, '0')}\0`, 124, 'utf8');
        h.write(type, 156, 'utf8');
        h.write('ustar\0', 257, 'utf8');
        h.write('00', 263, 'utf8');
        let sum = 0;
        for (const b of h) sum += b;
        h.write(`${sum.toString(8).padStart(6, '0')}\0 `, 148, 'utf8');
        blocks.push(h, data, Buffer.alloc((512 - (data.length % 512)) % 512));
      };
      add('subs/01.ass', Buffer.from('tar sub'), '0');
      add('subs/02.ass', Buffer.from('tar sub2'), '0');
      blocks.push(Buffer.alloc(1024));
      return Buffer.concat(blocks);
    })();
    const tgz = extractArchive('a.tar.gz', zlib.gzipSync(tarBuf));
    assert.strictEqual(tgz.kind, 'tar.gz');
    assert.strictEqual(tgz.entries.length, 2);
    assert.strictEqual(tgz.entries[1].name, 'subs/02.ass');
    assert.strictEqual(tgz.entries[1].data.toString(), 'tar sub2');

    assert.throws(() => extractArchive('a.rar', Buffer.from('Rar!\x1a\x07\x01\x00')), /RAR/);
    assert.throws(() => extractArchive('a.7z', Buffer.from('7z\xbc\xaf\x27\x1c')), /7z/);
    assert.strictEqual(extractArchive('plain.ass', Buffer.from('x')), null);
    assert.strictEqual(archiveKind('a.rar', Buffer.from('Rar!')), 'rar');
    assert.strictEqual(archiveKind('a.7z', Buffer.from('7z\xbc\xaf\x27\x1c')), '7z');
    assert.strictEqual(archiveKind('plain.ass', Buffer.from('x')), '');
  });

  test('字幕包：加密 zip 与超大文件报错', () => {
    const zip = buildZip([{ name: 'a.ass', data: Buffer.from('x') }]);
    // 手工置上加密位（bit 0）
    const encrypted = Buffer.from(zip);
    encrypted.writeUInt16LE(encrypted.readUInt16LE(6) | 0x0001, 6); // local flags
    // central 的 flags 偏移随条目走，直接找 central 签名
    for (let i = 0; i < encrypted.length - 4; i++) {
      if (encrypted.readUInt32LE(i) === 0x02014b50) {
        encrypted.writeUInt16LE(0x0001, i + 8);
        break;
      }
    }
    assert.throws(() => extractArchive('a.zip', encrypted), /加密/);

    const big = Buffer.alloc(65 * 1024 * 1024);
    assert.throws(() => extractArchive('a.zip', buildZip([{ name: 'big.ass', data: big }])), /64MB/);
  });

  await testAsync('偏移迁移：videoOffset/subOffset → offset + 跟随语义', async () => {
    const { Store } = require('../app/server/store');
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'anirss-mig-'));
    try {
      const cfg = {
        qb: { baseUrl: 'http://127.0.0.1:8080', username: 'u', password: '' },
        extras: [
          // 旧记录 A：两个偏移相同（同编号字幕整体平移）→ subOffset 应迁移为跟随（null）
          { id: 'x_a', name: 'A', source: 'magnet', hash: 'a'.repeat(40), createdAt: 1, hardlink: { dest: '/x/${name}', season: 1, videoOffset: 12, subOffset: 12 } },
          // 旧记录 B：字幕本身已是目标编号（偏移 0 与视频不同）→ 显式保留 0
          { id: 'x_b', name: 'B', source: 'magnet', hash: 'b'.repeat(40), createdAt: 1, hardlink: { dest: '/y/${name}', season: 1, videoOffset: 12, subOffset: 0 } },
          // 旧记录 C：无偏移 → 全部跟随/0
          { id: 'x_c', name: 'C', source: 'magnet', hash: 'c'.repeat(40), createdAt: 1, hardlink: { dest: '', videoOffset: 0, subOffset: 0 } },
        ],
      };
      fs.writeFileSync(path.join(dir, 'config.json'), JSON.stringify(cfg), 'utf8');
      const store = new Store(path.join(dir, 'config.json'));
      const [a, b, c] = store.data.extras;
      assert.strictEqual(a.hardlink.offset, 12);
      assert.strictEqual(a.hardlink.subOffset, null, '字幕偏移与视频相同 → 跟随');
      assert.strictEqual(b.hardlink.offset, 12);
      assert.strictEqual(b.hardlink.subOffset, 0, '字幕偏移与视频不同 → 显式保留');
      assert.strictEqual(c.hardlink.offset, 0);
      assert.strictEqual(c.hardlink.subOffset, null);
      assert.ok(!('videoOffset' in a.hardlink), '旧字段应被清除');
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  test('导入配置：本机连接优先 / 新设备仅导入非敏感字段', () => {
    const { Store } = require('../app/server/store');
    const { Engine, sameQbTarget, sameProxyTarget } = require('../app/server/engine');
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'anirss-imp-'));
    const origLog = console.log;
    try {
      const store = new Store(path.join(dir, 'config.json'));
      store.data.qb = {
        baseUrl: 'http://old.local:8080',
        username: 'old',
        password: 'qb-secret',
        skipTlsVerify: false,
        verifiedAt: 1700000000000,
        lastTest: { ok: true, at: 1700000000000, baseUrl: 'http://old.local:8080' },
      };
      store.data.proxy = normalizeProxy({
        enabled: false, type: 'http', host: '10.0.0.1', port: 7890, username: 'u', password: 'proxy-secret',
      });
      store.data.extras = [{
        id: 'x_import',
        name: '补番样本',
        source: 'magnet',
        hash: 'a'.repeat(40),
        createdAt: 1700000000000,
        qb: { hash: 'a'.repeat(40), progress: 1, at: 1700000000000 },
        hardlink: { dest: '/media/${name}', season: 2, done: true, attempts: 3, retryAt: 1700000600000, files: 12, linked: 12, error: 'old' },
      }];
      console.log = () => {};
      const engine = new Engine(store);
      engine.qbClient = { fake: true };
      engine.qbClientKey = 'stale';

      // 目标比较辅助函数：同协议/主机/端口/路径/用户名才一致
      assert.strictEqual(sameQbTarget({ baseUrl: 'http://old.local:8080/', username: 'old' }, store.data.qb), true);
      assert.strictEqual(sameQbTarget({ baseUrl: 'http://old.local:8080/sub', username: 'old' }, store.data.qb), false);
      assert.strictEqual(sameQbTarget({ baseUrl: 'http://old.local:8080', username: 'other' }, store.data.qb), false);
      assert.strictEqual(sameProxyTarget({ type: 'http', host: '10.0.0.1', port: 7890, username: 'u' }, store.data.proxy), true);
      assert.strictEqual(sameProxyTarget({ type: 'socks5', host: '10.0.0.1', port: 7890, username: 'u' }, store.data.proxy), false);

      // 1) 同目标导入：忽略文件密码，保留本机密码
      const sameRes = engine.importConfig({
        qb: { baseUrl: 'http://old.local:8080/', username: 'old', password: 'file-qb-pass', skipTlsVerify: true },
        proxy: { enabled: false, type: 'http', host: '10.0.0.1', port: 7890, username: 'u', password: 'file-proxy-pass' },
      });
      assert.strictEqual(store.data.qb.password, 'qb-secret', '同目标导入应保留本机 qB 密码并忽略文件密码');
      assert.strictEqual(store.data.proxy.password, 'proxy-secret', '同目标导入应保留本机代理密码并忽略文件密码');
      assert.strictEqual(sameRes.passwordsCleared.qb, false);
      assert.strictEqual(sameRes.passwordsCleared.proxy, false);

      // 2) 导出不含密码与运行态
      const exported = engine.exportConfig();
      assert.strictEqual(exported.qb.password, undefined, '导出不应包含 qB 密码');
      assert.strictEqual(exported.proxy.password, undefined, '导出不应包含代理密码');
      assert.strictEqual(exported.proxy.hasPassword, true, '导出只回传 hasPassword');
      assert.strictEqual(exported.auth, undefined, '导出不应包含鉴权配置');
      assert.strictEqual(exported.extras[0].qb, undefined, '导出不应包含 qB 运行快照');
      assert.strictEqual(exported.extras[0].hardlink.done, undefined, '导出不应包含硬链接完成标记');
      assert.strictEqual(exported.extras[0].hardlink.retryAt, undefined, '导出不应包含硬链接重试时间');
      assert.strictEqual(exported.extras[0].hardlink.dest, '/media/${name}', '硬链接目标应保留');
      assert.strictEqual(exported.extras[0].hardlink.season, 2);

      // 3) 备份指向其他设备也不能替换本机连接或复用密码。
      const backup = {
        qb: { baseUrl: 'new.local:9000/', username: 'new', skipTlsVerify: true, password: 'ignored', verifiedAt: 42 },
        proxy: { enabled: false, type: 'http', host: '10.0.0.2', port: 7891, username: 'u', password: 'ignored' },
      };
      const local = JSON.parse(JSON.stringify({ qb: store.data.qb, proxy: store.data.proxy }));
      const client = engine.qbClient;
      const diffRes = engine.importConfig(backup);
      assert.deepStrictEqual(diffRes.imported, {});
      assert.deepStrictEqual(diffRes.passwordsCleared, { qb: false, proxy: false });
      assert.deepStrictEqual(store.data.qb, local.qb);
      assert.deepStrictEqual(store.data.proxy, local.proxy);
      assert.strictEqual(store.data.qb.skipTlsVerify, false);
      assert.strictEqual(store.data.qb.verifiedAt, 1700000000000);
      assert.strictEqual(engine.qbClient, client);
      assert.ok(client);

      const fresh = new Engine(new Store(path.join(dir, 'fresh.json')));
      assert.throws(() => fresh.importConfig({ qb: { baseUrl: 'ftp://bad.local' } }), /http/);
      fresh.qbClient = client;
      assert.deepStrictEqual(fresh.importConfig(backup).imported, { qb: 1, proxy: 1 });
      assert.strictEqual(fresh.data.qb.baseUrl, 'http://new.local:9000');
      assert.strictEqual(fresh.data.qb.username, 'new');
      assert.strictEqual(fresh.data.qb.skipTlsVerify, true);
      assert.strictEqual(fresh.data.qb.password, '');
      assert.strictEqual(fresh.data.qb.verifiedAt, 0);
      assert.strictEqual(fresh.data.qb.lastTest, null);
      assert.strictEqual(fresh.qbClient, null);
      assert.strictEqual(fresh.data.proxy.host, '10.0.0.2');
      assert.strictEqual(fresh.data.proxy.port, 7891);
      assert.strictEqual(fresh.data.proxy.password, '');
      assert.deepStrictEqual(fresh.importConfig(exported).imported.qb, undefined);
      assert.strictEqual(fresh.data.qb.username, 'new');
      const mixed = new Engine(new Store(path.join(dir, 'mixed.json')));
      mixed.saveQb({});
      assert.deepStrictEqual(mixed.importConfig(backup).imported, { proxy: 1 });
      assert.strictEqual(mixed.data.qb.username, 'admin');
      const scopedOnly = new Engine(new Store(path.join(dir, 'scoped-only.json')));
      scopedOnly.saveProxy({ scopes: [] });
      assert.deepStrictEqual(scopedOnly.importConfig(backup).imported, { qb: 1 });
      assert.deepStrictEqual(scopedOnly.data.proxy.scopes, [], '显式本机作用范围也是已配置状态');

      // 4) saveQb / saveProxy 更换目标时不输入新密码同样清除旧密码
      engine.saveQb({ baseUrl: 'http://new.local:9000', username: 'new', password: 'pw1' });
      assert.strictEqual(store.data.qb.password, 'pw1');
      const savedSameQb = engine.saveQb({ baseUrl: 'http://new.local:9000/', username: 'new', skipTlsVerify: false });
      assert.strictEqual(store.data.qb.password, 'pw1', '同目标保存保留密码');
      assert.strictEqual(savedSameQb.passwordCleared, false);
      const savedDiffQb = engine.saveQb({ baseUrl: 'http://other.local:9000', username: 'new' });
      assert.strictEqual(store.data.qb.password, '', '跨目标保存应清除旧密码');
      assert.strictEqual(savedDiffQb.passwordCleared, true);

      engine.saveProxy({ enabled: true, type: 'http', host: '10.0.0.2', port: 7891, username: 'u', password: 'pp1' });
      assert.strictEqual(store.data.proxy.password, 'pp1');
      const savedDiffProxy = engine.saveProxy({ enabled: true, type: 'http', host: '10.0.0.3', port: 7891, username: 'u' });
      assert.strictEqual(store.data.proxy.password, '', '代理跨目标保存应清除旧密码');
      assert.strictEqual(savedDiffProxy.passwordCleared, true);

      // 导入同样丢弃运行态，避免旧备份把「已完成 / 重试时间」带回来
      engine.importConfig({
        extras: [{
          id: 'x_import',
          name: '补番样本',
          source: 'magnet',
          hash: 'a'.repeat(40),
          createdAt: 1700000000000,
          qb: { progress: 1 },
          hardlink: { dest: '/media/${name}', season: 2, done: true, attempts: 3, retryAt: 1700000600000 },
        }],
      });
      const importedExtra = store.data.extras[0];
      assert.strictEqual(importedExtra.qb, null, '导入应丢弃 qB 运行快照');
      assert.strictEqual(importedExtra.hardlink.done, false, '导入应重置硬链接完成标记');
      assert.strictEqual(importedExtra.hardlink.retryAt, 0, '导入应重置硬链接重试时间');
      assert.strictEqual(importedExtra.hardlink.dest, '/media/${name}', '硬链接目标应保留');
      engine.extras.updateExtraHardlink(importedExtra.id, { season: 3 });
      assert.strictEqual(engine.state().extras[0].hardlink.season, 3, '补番服务应读写导入后替换的数据对象');

      assert.strictEqual(engine.importConfig({ qb: { baseUrl: 'ftp://bad.local' } }).imported.qb, undefined);
      assert.strictEqual(store.data.qb.baseUrl, 'http://other.local:9000', '非法地址不应改动现有配置');
    } finally {
      console.log = origLog;
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  test('存储：迁移旧版硬链接扩展名并优先保留显式的新字段', () => {
    const { Store } = require('../app/server/store');
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'anirss-extensions-unit-'));
    try {
      const file = path.join(dir, 'config.json');
      const options = { secret: { env: {} } };
      for (const [videoExts, expected] of [[undefined, 'mkv'], [null, 'mkv'], ['mp4', 'mp4'], ['', '']]) {
        fs.writeFileSync(file, JSON.stringify({ hardlink: { extensions: 'mkv', videoExts } }));
        assert.strictEqual(new Store(file, options).data.hardlink.videoExts, expected);
        const saved = JSON.parse(fs.readFileSync(file, 'utf8')).hardlink;
        assert.strictEqual(Object.hasOwn(saved, 'extensions'), false);
        assert.strictEqual(new Store(file, options).data.hardlink.videoExts, expected);
      }
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  test('存储：同步写入失败保留原配置和修订号，重试成功后再提交', () => {
    const { Store } = require('../app/server/store');
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'anirss-store-unit-'));
    try {
      const file = path.join(dir, 'config.json');
      const store = new Store(file, { secret: { env: {} } });
      const { data, rev } = store;
      const disk = fs.readFileSync(file, 'utf8');
      const candidate = { ...data, updatedAt: 0, qb: { ...data.qb, username: 'retry' } };
      const write = store.writer.write;
      store.writer.write = () => { throw new Error('simulated write failure'); };
      assert.throws(() => store.save(candidate), /simulated write failure/);
      assert.strictEqual(store.data, data);
      assert.strictEqual(store.rev, rev);
      assert.strictEqual(candidate.updatedAt, 0);
      assert.strictEqual(fs.readFileSync(file, 'utf8'), disk);

      store.writer.write = write;
      store.save(candidate);
      assert.strictEqual(store.data, candidate);
      assert.strictEqual(store.rev, rev + 1);
      assert.ok(candidate.updatedAt > 0);
      assert.strictEqual(new Store(file, { secret: { env: {} } }).data.qb.username, 'retry');
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  test('安全：损坏配置和丢失的已初始化配置禁止重新初始化', () => {
    const { Store } = require('../app/server/store');
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'anirss-config-unit-'));
    try {
      const configFile = path.join(dir, 'config.json');
      for (const invalid of ['{"auth":', '[]']) {
        fs.writeFileSync(configFile, invalid);
        assert.throws(() => new Store(configFile), /配置文件损坏/);
        assert.strictEqual(fs.readFileSync(configFile, 'utf8'), invalid);
      }
      fs.unlinkSync(configFile);
      fs.writeFileSync(path.join(dir, 'sessions.json'), JSON.stringify({ sessionVersion: 2, sessions: [] }));
      assert.throws(() => new Store(configFile), /无法读取配置文件/);
      assert.strictEqual(fs.existsSync(configFile), false);

      const { AuthManager } = require('../app/server/auth');
      fs.writeFileSync(configFile, JSON.stringify({ auth: null }));
      assert.strictEqual(new AuthManager(new Store(configFile)).isCorrupt(), true);
      fs.writeFileSync(configFile, '{}');
      assert.strictEqual(new AuthManager(new Store(configFile)).isCorrupt(), true);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  await testAsync('搜索限流：高优先级先行，异常释放并发名额，同级按入队顺序执行', async () => {
    const { createLimiter } = require('../app/server/limiter');
    const limiter = createLimiter(1);
    const order = [];
    let release;
    const gate = new Promise((resolve) => { release = resolve; });
    const first = limiter.run(() => gate);
    const normal = limiter.run(() => { order.push('normal'); return 42; });
    const failure = limiter.run(() => {
      order.push('failure');
      throw new Error('test failure');
    }, { priority: 'high' });
    const high = limiter.run(async () => { order.push('high'); return 'ok'; }, { priority: 'high' });
    assert.deepStrictEqual(limiter.stats(), { active: 1, queued: 3, highQueued: 2, limit: 1 });
    let timer;
    const deadline = new Promise((_, reject) => {
      timer = setTimeout(() => reject(new Error('限流队列未在异常后排空')), 3000);
    });
    try {
      release();
      const results = await Promise.race([
        Promise.all([first, assert.rejects(failure, /test failure/), high, normal]),
        deadline,
      ]);
      assert.strictEqual(results[2], 'ok');
      assert.strictEqual(results[3], 42);
    } finally {
      clearTimeout(timer);
    }
    await new Promise((resolve) => setImmediate(resolve));
    assert.deepStrictEqual(order, ['failure', 'high', 'normal']);
    assert.deepStrictEqual(limiter.stats(), { active: 0, queued: 0, highQueued: 0, limit: 1 });
  });

  await testAsync('存储：同步提交优先于正在写入的后台快照', async () => {
    const { AtomicFile } = require('../app/server/atomic-file');
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'anirss-writer-unit-'));
    const file = path.join(dir, 'config.json');
    const errors = [];
    const writer = new AtomicFile(file, (err) => errors.push(err));
    const open = fs.promises.open;
    let markOpened;
    let releaseWrite;
    const opened = new Promise((resolve) => { markOpened = resolve; });
    const release = new Promise((resolve) => { releaseWrite = resolve; });
    try {
      writer.write('original');
      fs.promises.open = async (...args) => {
        try {
          const handle = await open(...args);
          markOpened();
          await release;
          return handle;
        } catch (err) {
          markOpened();
          throw err;
        }
      };
      writer.schedule(() => ({ contents: 'older snapshot' }));
      clearTimeout(writer.timer);
      const background = writer.writeScheduled();
      await opened;
      try {
        writer.write('confirmed settings');
      } finally {
        releaseWrite();
        await background;
      }
      assert.strictEqual(fs.readFileSync(file, 'utf8'), 'confirmed settings');
      assert.deepStrictEqual(fs.readdirSync(dir), ['config.json']);
      assert.deepStrictEqual(errors, []);
    } finally {
      fs.promises.open = open;
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  await testAsync('安全：会话写入失败时回滚创建和退出，全部吊销仍以已保存版本为准', async () => {
    const { Store } = require('../app/server/store');
    const { AuthManager, COOKIE_SESSION } = require('../app/server/auth');
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'anirss-session-failure-'));
    try {
      const config = path.join(dir, 'config.json');
      const restart = () => new AuthManager(new Store(config, { secret: { env: {} } }));
      const auth = restart();
      const ctx = { clientIp: '127.0.0.1' };
      const password = require('node:crypto').randomBytes(24).toString('hex');
      const { rawToken, record } = await auth.setup({ password }, ctx);
      const request = { headers: { cookie: `${COOKIE_SESSION}=${rawToken}` } };
      const accepted = (manager) => manager.authenticateRequest(request, ctx, { isPoll: true }).ok;
      // 固定最旧记录，满额时创建失败必须恢复被淘汰的原会话。
      record.lastActiveAt -= 1000;
      for (let i = 1; i < 64; i++) auth.createSession();
      const before = fs.readFileSync(auth.sessionsFile, 'utf8');
      auth.sessionWriter.write = () => { throw new Error('simulated session write failure'); };
      assert.throws(() => auth.createSession(), /simulated session write failure/);
      assert.strictEqual(auth.sessions.size, 64);
      assert.ok(auth.sessions.get(record.idHash) === record);
      assert.throws(() => auth.logout(record.idHash, record), /simulated session write failure/);
      assert.strictEqual(accepted(auth), true);
      assert.strictEqual(accepted(restart()), true);
      await assert.rejects(auth.revokeAllSessions({ currentPassword: password }, ctx), /simulated session write failure/);
      assert.ok(fs.readFileSync(auth.sessionsFile, 'utf8') === before);
      assert.strictEqual(accepted(auth), false);
      assert.strictEqual(accepted(restart()), false);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  await testAsync('安全：恢复码免重复验证限当前会话、限时且重启失效', async () => {
    const { Store } = require('../app/server/store');
    const { AuthManager } = require('../app/server/auth');
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'anirss-recovery-grant-'));
    const configPath = path.join(dir, 'config.json');
    const ctx = { clientIp: '127.0.0.1' };
    const password = 'password123';
    try {
      const auth = new AuthManager(new Store(configPath));
      const { record } = await auth.setup({ password }, ctx);
      assert.strictEqual(auth.publicSecurity(ctx, record).canGenerateRecoveryCodeWithoutPassword, true);
      await auth.updateSecuritySettings({ bypassEnabled: true, bypassAllowlist: ctx.clientIp, currentPassword: password }, ctx);
      const bypass = auth.bypassLogin(ctx).record;
      await assert.rejects(auth.generateRecoveryCode({}, ctx, bypass.idHash), { code: 'EMPTY_CURRENT_PASSWORD' });
      await assert.rejects(auth.generateRecoveryCode({ currentPassword: 'wrong-password' }, ctx, record.idHash), { code: 'INVALID_CURRENT_PASSWORD' });

      const restored = new AuthManager(new Store(configPath));
      await assert.rejects(restored.generateRecoveryCode({}, ctx, record.idHash), { code: 'EMPTY_CURRENT_PASSWORD' });

      record.recoveryCodeGrantUntil = Date.now();
      assert.strictEqual(auth.publicSecurity(ctx, record).canGenerateRecoveryCodeWithoutPassword, false);
      await assert.rejects(auth.generateRecoveryCode({}, ctx, record.idHash), { code: 'EMPTY_CURRENT_PASSWORD' });
      assert.match(await auth.generateRecoveryCode({ currentPassword: password }, ctx, record.idHash), /^[a-f0-9]{8}(?:-[a-f0-9]{8}){3}$/);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  await testAsync('安全：scrypt 密码哈希、持久化会话、空闲超时与吊销', async () => {
    const { Store } = require('../app/server/store');
    const { AuthManager, hashPassword, verifyPassword, parsePasswordHash, HashLimiter } = require('../app/server/auth');
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'anirss-auth-unit-'));
    try {
      const h = await hashPassword('secret-pass-123');
      assert.ok(parsePasswordHash(h), '哈希格式应包含算法版本与参数');
      assert.strictEqual(await verifyPassword('secret-pass-123', h), true);
      assert.strictEqual(await verifyPassword('wrong-pass-123', h), false);
      assert.strictEqual(await verifyPassword('secret-pass-123', 'corrupt-hash'), false);

      // 哈希队列并发上限
      const tight = new HashLimiter(1, 0);
      let releaseFirst;
      const p1 = tight.run(() => new Promise((r) => { releaseFirst = r; }));
      await assert.rejects(() => tight.run(async () => 'x'), (e) => e.status === 429 && e.code === 'AUTH_BUSY');
      releaseFirst('ok');
      assert.strictEqual(await p1, 'ok');

      // 持久化会话：重启后仍有效，后台轮询不续命，退出/改密后重启仍被拒绝
      const store = new Store(path.join(dir, 'config.json'));
      const auth = new AuthManager(store);
      const ctx = { clientIp: '192.168.1.50', peerIp: '192.168.1.50', trustedProxy: false, proto: 'http', host: '127.0.0.1:8777', secure: false, cookiePath: '/' };
      const created = await auth.setup({ username: 'admin', password: 'password123', remember: true }, ctx);
      const cookieHeader = `anirss_sid=${created.rawToken}`;

      // 后台轮询不延长 lastActiveAt
      const beforeTouch = created.record.lastActiveAt;
      created.record.lastActiveAt -= 5000;
      const pollAuth = auth.authenticateRequest({ headers: { cookie: cookieHeader } }, ctx, { isPoll: true });
      assert.strictEqual(pollAuth.ok, true);
      assert.strictEqual(pollAuth.session.lastActiveAt, beforeTouch - 5000, '轮询不应延长空闲有效期');

      // 模拟重启加载：会话仍在
      const store2 = new Store(path.join(dir, 'config.json'));
      const auth2 = new AuthManager(store2);
      const afterRestart = auth2.authenticateRequest({ headers: { cookie: cookieHeader } }, ctx);
      assert.strictEqual(afterRestart.ok, true, '持久化会话重启后应保持有效');

      // 空闲超时与绝对过期判定
      afterRestart.session.lastActiveAt = Date.now() - afterRestart.session.idleMs - 1000;
      const idleExpired = auth2.authenticateRequest({ headers: { cookie: cookieHeader } }, ctx);
      assert.strictEqual(idleExpired.ok, false);
      assert.strictEqual(idleExpired.expired, true);

      // 吊销同步落盘：logout 后立即重新加载仍被拒绝
      const logged = await auth2.login({ username: 'admin', password: 'password123' }, ctx);
      const cookie2 = `anirss_sid=${logged.rawToken}`;
      const ok2 = auth2.authenticateRequest({ headers: { cookie: cookie2 } }, ctx);
      assert.strictEqual(ok2.ok, true);
      const sessionsPath = path.join(dir, 'sessions.json');
      const beforeLogout = fs.readFileSync(sessionsPath, 'utf8');
      const syncFile = fs.fsyncSync;
      fs.fsyncSync = () => { throw Object.assign(new Error('session sync failed'), { code: 'EIO' }); };
      try {
        assert.throws(() => auth2.logout(ok2.idHash, ok2.session), { code: 'EIO' });
      } finally {
        fs.fsyncSync = syncFile;
      }
      assert.strictEqual(fs.readFileSync(sessionsPath, 'utf8'), beforeLogout);
      assert.strictEqual(auth2.authenticateRequest({ headers: { cookie: cookie2 } }, ctx, { isPoll: true }).ok, true);
      auth2.logout(ok2.idHash, ok2.session);
      const auth3 = new AuthManager(new Store(path.join(dir, 'config.json')));
      assert.strictEqual(auth3.authenticateRequest({ headers: { cookie: cookie2 } }, ctx).ok, false, '退出后重启会话仍须失效');

      const hashLimiter = new HashLimiter();
      let releaseLogin;
      let markHashComplete;
      const loginMayFinish = new Promise((resolve) => { releaseLogin = resolve; });
      const loginHashComplete = new Promise((resolve) => { markHashComplete = resolve; });
      auth3.hashLimiter = {
        async run(derive) {
          const delayCompletion = !!markHashComplete;
          const markComplete = markHashComplete;
          markHashComplete = null;
          const result = await hashLimiter.run(derive);
          if (delayCompletion) {
            markComplete();
            await loginMayFinish;
          }
          return result;
        },
      };
      const verifyLogin = auth3.login({ username: 'admin', password: 'password123' }, ctx);
      const rejectedLogin = assert.rejects(verifyLogin, (err) => err.code === 'AUTH_CHANGED');
      try {
        await Promise.race([loginHashComplete, verifyLogin]);
        await auth3.changePassword({ currentPassword: 'password123', newPassword: 'new-password123' }, ctx);
      } finally {
        releaseLogin();
      }
      await rejectedLogin;
      const nextLogin = await auth3.login({ username: 'admin', password: 'new-password123' }, ctx);
      assert.ok(nextLogin.rawToken);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  await testAsync('安全：CIDR 白名单、多级可信代理链、限流、Cookie 路径与 Origin/CSRF', async () => {
    const {
      resolveRequestContext, checkOriginPolicy, normalizeCookiePath, AuthRateLimiter, formatCookie,
    } = require('../app/server/auth');
    const { parseIpList, ipMatchesParsed } = require('../app/server/ip');

    const allow = parseIpList('127.0.0.1, 192.168.1.0/24\n100.64.0.0/10\nfd00::/8', { strict: true });
    assert.strictEqual(ipMatchesParsed('127.0.0.1', allow), true);
    assert.strictEqual(ipMatchesParsed('::ffff:192.168.1.25', allow), true, 'IPv4-mapped IPv6 应归一化匹配');
    assert.strictEqual(ipMatchesParsed('100.88.1.2', allow), true);
    assert.strictEqual(ipMatchesParsed('fd12::1', allow), true);
    assert.strictEqual(ipMatchesParsed('8.8.8.8', allow), false);
    assert.throws(() => parseIpList('not-an-ip', { strict: true }), /无效项/);

    // 不可信直连忽略 X-Forwarded-* 头
    const untrustedReq = {
      socket: { remoteAddress: '203.0.113.5', encrypted: false },
      headers: {
        host: 'nas.example.com',
        'x-forwarded-for': '127.0.0.1',
        'x-forwarded-proto': 'https',
        'x-forwarded-host': 'evil.example.com',
      },
    };
    const trustedList = parseIpList('10.0.0.1, 10.0.0.2');
    const ctxUntrusted = resolveRequestContext(untrustedReq, trustedList);
    assert.strictEqual(ctxUntrusted.clientIp, '203.0.113.5', '不可信来源不得信任 X-Forwarded-For');
    assert.strictEqual(ctxUntrusted.proto, 'http');
    assert.strictEqual(ctxUntrusted.secure, false);

    // 多级可信代理从右向左剥离，确认外部 HTTPS 后为预会话与登录 Cookie 设 Secure
    const proxyReq = {
      socket: { remoteAddress: '10.0.0.2', encrypted: false },
      headers: {
        host: '127.0.0.1:8777',
        'x-forwarded-for': '1.2.3.4, 198.51.100.9, 10.0.0.1',
        'x-forwarded-proto': 'https',
        'x-forwarded-host': 'anirss.example.com',
      },
    };
    const ctxTrusted = resolveRequestContext(proxyReq, trustedList, { gatewayPrefix: '/app/anirss' });
    assert.strictEqual(ctxTrusted.trustedProxy, true);
    assert.strictEqual(ctxTrusted.clientIp, '198.51.100.9', '多级代理应取最右非可信 IP');
    for (const forwardedFor of [undefined, 'unknown', '10.0.0.1']) {
      const unresolved = resolveRequestContext({
        ...proxyReq,
        headers: { ...proxyReq.headers, 'x-forwarded-for': forwardedFor },
      }, trustedList);
      assert.strictEqual(unresolved.peerIp, '10.0.0.2');
      assert.strictEqual(unresolved.clientIp, '', '无可确认的客户端时，代理地址不能用作免密来源');
    }
    assert.strictEqual(ctxTrusted.proto, 'https');
    assert.strictEqual(ctxTrusted.host, 'anirss.example.com');
    assert.strictEqual(ctxTrusted.secure, true);
    assert.strictEqual(ctxTrusted.cookiePath, '/app/anirss/');
    assert.match(formatCookie('anirss_csrf', 'abc', { path: ctxTrusted.cookiePath, secure: ctxTrusted.secure }), /Path=\/app\/anirss\/;.*Secure/);
    assert.strictEqual(normalizeCookiePath('/'), '/');
    assert.strictEqual(normalizeCookiePath('/app/anirss'), '/app/anirss/');

    // Origin 与零配置 TLS 终结反代兼容（仅限 CSRF，不提升 ctx.secure）
    const tlsTermReq = {
      headers: { host: 'anirss.home.lan', origin: 'https://anirss.home.lan' },
    };
    const ctxHttpDirect = { trustedProxy: false, proto: 'http', host: 'anirss.home.lan', secure: false };
    const tlsCheck = checkOriginPolicy(tlsTermReq, ctxHttpDirect);
    assert.strictEqual(tlsCheck.ok, true);
    assert.strictEqual(tlsCheck.tlsTerminatedSameHost, true);
    assert.strictEqual(ctxHttpDirect.secure, false, '零配置 TLS 终结兼容不得改变 Cookie Secure 判定');

    // 拒绝 cross-site、Origin: null 与 same-site 不同端口
    assert.strictEqual(checkOriginPolicy({ headers: { 'sec-fetch-site': 'cross-site' } }, ctxHttpDirect).ok, false);
    assert.strictEqual(checkOriginPolicy({ headers: { origin: 'null', host: 'anirss.home.lan' } }, ctxHttpDirect).ok, false);
    assert.strictEqual(checkOriginPolicy({ headers: { origin: 'http://anirss.home.lan:9999', host: 'anirss.home.lan:8777' } }, { ...ctxHttpDirect, host: 'anirss.home.lan:8777' }).ok, false);

    // 限流：5 次失败触发 30s、8 次 2m、11 次 10m 冷却 + 全局限速
    const rl = new AuthRateLimiter({ globalLimit: 20 });
    const t0 = 1_700_000_000_000;
    for (let i = 1; i <= 4; i++) assert.strictEqual(rl.recordFailure('ip1', t0 + i).retryAfter, 0);
    assert.strictEqual(rl.recordFailure('ip1', t0 + 5).retryAfter, 30);
    assert.strictEqual(rl.check('ip1', t0 + 6).allowed, false);
    for (let i = 6; i <= 8; i++) rl.recordFailure('ip1', t0 + 40_000 + i);
    assert.strictEqual(rl.recordFailure('ip1', t0 + 40_020).retryAfter, 120);
    for (let i = 10; i <= 11; i++) rl.recordFailure('ip1', t0 + 200_000 + i);
    assert.strictEqual(rl.recordFailure('ip1', t0 + 200_020).retryAfter, 600);
    rl.recordSuccess('ip1');
    assert.strictEqual(rl.check('ip1', t0 + 200_030).allowed, true);
    const singleRequestBudget = new AuthRateLimiter({ globalLimit: 1 });
    for (let i = 0; i < 5; i++) singleRequestBudget.recordFailure('locked', t0 + i);
    assert.strictEqual(singleRequestBudget.check('locked', t0 + 5).scope, 'ip');
    assert.strictEqual(singleRequestBudget.check('another-source', t0 + 6).allowed, true);
    assert.strictEqual(singleRequestBudget.check('another-source', t0 + 7).scope, 'global');
  });

  await testAsync('安全：出站 SSRF 分层校验与 HTTP 解压大小上限', async () => {
    const zlib = require('zlib');
    const { isPublicUnicastIp, isDisallowedHostname, validateOutboundTarget } = require('../app/server/outbound');
    const { decompress } = require('../app/server/http');
    const { agentFor } = require('../app/server/agents');

    for (const protocol of ['http:', 'https:']) {
      const unrestricted = agentFor(protocol, true);
      const publicAgent = agentFor(protocol, true, true);
      assert.notStrictEqual(publicAgent, unrestricted);
      assert.strictEqual(publicAgent, agentFor(protocol, true, true));
      const firstTarget = { host: 'example.com', port: 443, validatedAddressKey: '1.1.1.1' };
      const secondTarget = { ...firstTarget, validatedAddressKey: '8.8.8.8' };
      assert.notStrictEqual(publicAgent.getName(firstTarget), publicAgent.getName(secondTarget));
    }

    // IP 分类（含 IPv4/IPv6/映射/Fake-IP）
    assert.strictEqual(isPublicUnicastIp('1.1.1.1'), true);
    assert.strictEqual(isPublicUnicastIp('2606:4700:4700::1111'), true);
    assert.strictEqual(isPublicUnicastIp('127.0.0.1'), false);
    assert.strictEqual(isPublicUnicastIp('10.0.0.1'), false);
    assert.strictEqual(isPublicUnicastIp('172.16.0.1'), false);
    assert.strictEqual(isPublicUnicastIp('192.168.1.1'), false);
    assert.strictEqual(isPublicUnicastIp('169.254.169.254'), false);
    assert.strictEqual(isPublicUnicastIp('198.18.0.1'), false, 'Fake-IP 保留段直连应拦截');
    assert.strictEqual(isPublicUnicastIp('::1'), false);
    assert.strictEqual(isPublicUnicastIp('::ffff:127.0.0.1'), false);
    assert.strictEqual(isPublicUnicastIp('fc00::1'), false);
    assert.strictEqual(isDisallowedHostname('localhost'), true);
    assert.strictEqual(isDisallowedHostname('nas.local'), true);
    assert.strictEqual(isDisallowedHostname('qbittorrent'), true);
    assert.strictEqual(isDisallowedHostname('mikanime.tv'), false);

    // 直连 DNS 解析：公网放行并返回 pinned lookup，解析到私网/Fake-IP 拒绝
    const pub = await validateOutboundTarget(new URL('https://mikanime.tv/RSS/Bangumi'), {
      allowLocal: false,
      viaProxy: false,
      dnsLookup: async () => [{ address: '104.21.1.2', family: 4 }],
    });
    assert.strictEqual(typeof pub.lookup, 'function');
    const answers = [{ address: '104.21.1.2', family: 4 }, { address: '2606:4700:4700::1111', family: 6 }];
    const pinned = await validateOutboundTarget('https://feed.example.test/', {
      allowLocal: false, dnsLookup: async () => answers,
    });
    const lookup = (target, ...options) => new Promise((resolve, reject) => {
      target.lookup('feed.example.test', ...options, (error, address, family) => {
        if (error) reject(error);
        else resolve(Array.isArray(address) ? address : { address, family });
      });
    });
    assert.deepStrictEqual(await lookup(pinned), answers[0]);
    const all = await lookup(pinned, { all: true });
    assert.deepStrictEqual(all, answers);
    all[0].address = '127.0.0.1';
    assert.deepStrictEqual(await lookup(pinned, {}), { address: '104.21.1.2', family: 4 });
    const literal = await validateOutboundTarget('https://[2606:4700:4700::1111]/', { allowLocal: false });
    assert.deepStrictEqual(await lookup(literal, { all: true }), [answers[1]]);
    await assert.rejects(() => validateOutboundTarget('https://feed.example.test/', {
      allowLocal: false, dnsLookup: async () => [...answers, { address: '10.0.0.1', family: 4 }],
    }), { code: 'OUTBOUND_PRIVATE_DENIED', status: 403 });
    const failure = new Error('DNS unavailable');
    await assert.rejects(() => validateOutboundTarget('https://feed.example.test/', {
      allowLocal: false, dnsLookup: async () => { throw failure; },
    }), (error) => error.code === 'NETWORK' && error.status === 502 && error.cause === failure);
    await assert.rejects(() => validateOutboundTarget(new URL('https://evil.example.com/a'), {
      allowLocal: false,
      viaProxy: false,
      dnsLookup: async () => [{ address: '127.0.0.1', family: 4 }],
    }), (e) => e.code === 'OUTBOUND_PRIVATE_DENIED');

    // 经代理模式：公网域名免本机 DNS（保障国内代理），但字面内网 IP 和 .local 仍拦截
    const proxied = await validateOutboundTarget(new URL('https://mikanani.me/RSS/Bangumi'), {
      allowLocal: false,
      viaProxy: true,
      dnsLookup: async () => { throw new Error('代理模式不应触发本机 DNS'); },
    });
    assert.strictEqual(proxied.lookup, null);
    await assert.rejects(() => validateOutboundTarget(new URL('http://127.0.0.1:8080/'), {
      allowLocal: false,
      viaProxy: true,
    }), (e) => e.code === 'OUTBOUND_PRIVATE_DENIED');
    await assert.rejects(() => validateOutboundTarget(new URL('http://nas.local/rss'), {
      allowLocal: false,
      viaProxy: true,
    }), (e) => e.code === 'OUTBOUND_PRIVATE_DENIED');

    // HTTP 解压上限（gzip / brotli / deflate，超限不得回退 inflateRawSync）
    const big = Buffer.alloc(64 * 1024, 0x41);
    const gz = zlib.gzipSync(big);
    const br = zlib.brotliCompressSync(big);
    const def = zlib.deflateSync(big);
    const rawDef = zlib.deflateRawSync(big);
    assert.strictEqual(decompress(gz, 'gzip', 128 * 1024).length, big.length);
    assert.throws(() => decompress(gz, 'gzip', 1024), (e) => e.status === 413 && e.code === 'TOO_LARGE');
    assert.throws(() => decompress(br, 'br', 1024), (e) => e.status === 413 && e.code === 'TOO_LARGE');
    assert.throws(() => decompress(def, 'deflate', 1024), (e) => e.status === 413 && e.code === 'TOO_LARGE');
    assert.throws(() => decompress(rawDef, 'deflate', 1024), (e) => e.status === 413 && e.code === 'TOO_LARGE');
  });

  await testAsync('出站：逐跳校验、重定向上限和流式字节边界', async () => {
    const { fetchBuffer, isHtmlResponse } = require('../app/server/http');
    const { once } = require('events');
    const hits = [];
    const server = require('http').createServer((req, res) => {
      hits.push(req.url);
      if (req.url === '/start') return res.writeHead(302, { Location: '/end' }).end();
      res.writeHead(200, { 'Content-Type': 'text/html', 'X-Fixture': 'ok' });
      res.write('123');
      res.end('4');
    });
    server.listen(0, '127.0.0.1');
    await once(server, 'listening');
    try {
      const origin = `http://127.0.0.1:${server.address().port}`;
      const url = `${origin}/start`;
      const opts = { allowLocal: true, proxy: normalizeProxy({ enabled: false }), maxBytes: 4 };
      const checked = [];
      const result = await fetchBuffer(url, { ...opts, validateUrl(u) { checked.push(u.pathname); } });
      assert.deepStrictEqual(checked, ['/start', '/end']);
      assert.strictEqual(result.status, 200);
      assert.strictEqual(result.url, `${origin}/end`);
      assert.strictEqual(result.headers['x-fixture'], 'ok');
      assert.strictEqual(isHtmlResponse(result), true);
      assert.strictEqual(result.buffer.toString(), '1234');
      await assert.rejects(fetchBuffer(url, { ...opts, validateUrl: (u) => u.pathname !== '/end' }),
        { status: 403, code: 'OUTBOUND_DENIED' });
      await assert.rejects(fetchBuffer(url, { ...opts, maxRedirects: 0 }), { code: 'TOO_MANY_REDIRECTS' });
      assert.deepStrictEqual(hits, ['/start', '/end', '/start', '/start']);
      await assert.rejects(fetchBuffer(url, { ...opts, maxBytes: 3 }), { status: 413, code: 'TOO_LARGE' });
    } finally {
      server.closeAllConnections();
      await new Promise((resolve) => server.close(resolve));
    }
  });

  await testAsync('出站：空代理选项沿用全局代理和绕过列表', async () => {
    const { getProxy, setProxy } = require('../app/server/proxy');
    const { fetchBuffer } = require('../app/server/http');
    const { once } = require('events');
    const previous = getProxy();
    const server = require('http').createServer((req, res) => res.end(req.url));
    server.listen(0, '127.0.0.1');
    await once(server, 'listening');
    try {
      const port = server.address().port;
      setProxy(normalizeProxy({ enabled: true, host: '127.0.0.1', port, noProxy: '127.0.0.1' }));
      const opts = { proxy: null, allowLocal: true };
      const url = 'http://remote.invalid/feed';
      assert.strictEqual((await fetchBuffer(url, opts)).buffer.toString(), url);
      assert.strictEqual((await fetchBuffer(`http://127.0.0.1:${port}/local`, opts)).buffer.toString(), '/local');
    } finally {
      setProxy(previous);
      server.closeAllConnections();
      await new Promise((resolve) => server.close(resolve));
    }
  });

  await testAsync('出站：超时后停止解析结果和代理握手的后续操作', async () => {
    const http = require('http');
    const net = require('net');
    const { once } = require('events');
    const { fetchBuffer } = require('../app/server/http');
    const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
    const listener = http.createServer((_req, res) => res.end('local fixture'));
    let requests = 0;
    listener.on('request', () => requests++);
    listener.listen(0, '127.0.0.1');
    await once(listener, 'listening');
    try {
      await assert.rejects(fetchBuffer(`http://127.0.0.1:${listener.address().port}/`, {
        proxy: null, allowLocal: true, timeout: 35, maxRedirects: 0,
        validateUrl: async () => { await wait(90); return true; },
      }), { code: 'TIMEOUT' });
      await wait(100);
      assert.strictEqual(requests, 0);
    } finally {
      await new Promise((resolve) => listener.close(resolve));
    }

    let proxySocket;
    const proxy = net.createServer((socket) => {
      proxySocket = socket;
      socket.resume();
    });
    proxy.listen(0, '127.0.0.1');
    await once(proxy, 'listening');
    try {
      const gotConnection = once(proxy, 'connection');
      const pending = fetchBuffer('https://example.com/', {
        proxy: { ...normalizeProxy({ type: 'http', host: '127.0.0.1', port: proxy.address().port }), enabled: true },
        allowLocal: true, deadline: 160, timeout: 5000,
      });
      const deadline = assert.rejects(pending, { code: 'TIMEOUT' });
      const [socket] = await Promise.race([gotConnection, pending]);
      const closed = once(socket, 'close');
      await deadline;
      const status = await Promise.race([closed.then(() => 'closed'), wait(400).then(() => 'still open')]);
      assert.strictEqual(status, 'closed');
    } finally {
      proxySocket?.destroy();
      await new Promise((resolve) => proxy.close(resolve));
    }
  });

  test('安全(P1)：AES-256-GCM 凭据加密、AAD 字段绑定与密钥解析', () => {
    const crypto = require('crypto');
    const {
      SECRET_MARKER, SECRET_VERSION, SECRET_ALG,
      parseSecretKeyText, parseSecretKeyBuffer,
      isEncryptedRecord, classifyCredentialValue,
      encryptCredential, decryptCredential,
    } = require('../app/server/secret');

    const rawKey = crypto.randomBytes(32);
    const hexKey = rawKey.toString('hex');
    const b64Key = rawKey.toString('base64');
    const b64UrlKey = rawKey.toString('base64url');
    assert.deepStrictEqual(parseSecretKeyText(hexKey), rawKey);
    assert.deepStrictEqual(parseSecretKeyText(`  ${hexKey.toUpperCase()}\n`), rawKey);
    assert.deepStrictEqual(parseSecretKeyText(b64Key), rawKey);
    assert.deepStrictEqual(parseSecretKeyText(b64UrlKey), rawKey);
    assert.deepStrictEqual(parseSecretKeyBuffer(rawKey), rawKey, '密钥文件应支持 32 字节原始二进制');
    assert.deepStrictEqual(parseSecretKeyBuffer(Buffer.from(`${hexKey}\n`, 'utf8')), rawKey);
    assert.strictEqual(parseSecretKeyText(''), null);
    assert.strictEqual(parseSecretKeyText('short-key'), null);
    assert.strictEqual(parseSecretKeyText('0'.repeat(64)), null, '全零密钥必须拒绝');
    assert.strictEqual(parseSecretKeyBuffer(Buffer.alloc(32, 0)), null, '全零二进制密钥必须拒绝');
    assert.strictEqual(parseSecretKeyText(`${b64Key.slice(0, -2)}!!`), null, '非法 Base64 必须拒绝');

    // 空密码保持明文空串，不生成密文对象
    assert.strictEqual(encryptCredential('', 'qb.password', rawKey), '');

    // 同明文两次加密应生成不同随机 IV 与密文
    const enc1 = encryptCredential('my-qb-pass-中文!@#', 'qb.password', rawKey);
    const enc2 = encryptCredential('my-qb-pass-中文!@#', 'qb.password', rawKey);
    assert.strictEqual(isEncryptedRecord(enc1), true);
    assert.strictEqual(enc1[SECRET_MARKER], SECRET_VERSION);
    assert.strictEqual(enc1.alg, SECRET_ALG);
    assert.strictEqual(enc1.field, 'qb.password');
    assert.notStrictEqual(enc1.iv, enc2.iv, '每次加密应使用独立随机 IV');
    assert.notStrictEqual(enc1.ct, enc2.ct);
    assert.strictEqual(decryptCredential(enc1, 'qb.password', rawKey), 'my-qb-pass-中文!@#');
    assert.strictEqual(decryptCredential(enc2, 'qb.password', rawKey), 'my-qb-pass-中文!@#');

    // 与旧版明文无歧义区分：即使明文长得像标记字符串也按明文识别
    assert.strictEqual(classifyCredentialValue('', 'qb.password').kind, 'empty');
    assert.strictEqual(classifyCredentialValue('{"$anirssSecret":1}', 'qb.password').kind, 'plaintext');
    assert.strictEqual(classifyCredentialValue(enc1, 'qb.password').kind, 'encrypted');
    assert.throws(() => classifyCredentialValue(['bad'], 'qb.password'), (e) => e.code === 'SECRET_CORRUPT');

    // 字段绑定与 AAD 校验：跨字段挪用或篡改 field 均必须失败
    assert.throws(
      () => decryptCredential(enc1, 'proxy.password', rawKey),
      (e) => e.code === 'SECRET_CORRUPT',
      '密文跨字段挪用应被 field 检查拦截',
    );
    assert.throws(
      () => decryptCredential({ ...enc1, field: 'proxy.password' }, 'proxy.password', rawKey),
      (e) => e.code === 'SECRET_DECRYPT_FAILED',
      '篡改 field 字段应被 GCM AAD 校验拦截',
    );

    // 密文/标签/IV 篡改、未知版本与错误密钥均必须失败
    const badCtBuf = Buffer.from(enc1.ct, 'base64');
    badCtBuf[0] ^= 0xff;
    assert.throws(() => decryptCredential({ ...enc1, ct: badCtBuf.toString('base64') }, 'qb.password', rawKey), (e) => e.code === 'SECRET_DECRYPT_FAILED');
    const badTagBuf = Buffer.from(enc1.tag, 'base64');
    badTagBuf[0] ^= 0xff;
    assert.throws(() => decryptCredential({ ...enc1, tag: badTagBuf.toString('base64') }, 'qb.password', rawKey), (e) => e.code === 'SECRET_DECRYPT_FAILED');
    assert.throws(() => decryptCredential({ ...enc1, [SECRET_MARKER]: 99 }, 'qb.password', rawKey), (e) => e.code === 'SECRET_CORRUPT');
    assert.throws(() => decryptCredential({ ...enc1, iv: 'not-base64' }, 'qb.password', rawKey), (e) => e.code === 'SECRET_CORRUPT');
    const wrongKey = crypto.randomBytes(32);
    assert.throws(() => decryptCredential(enc1, 'qb.password', wrongKey), (e) => e.code === 'SECRET_DECRYPT_FAILED');
  });

  await testAsync('安全(P1)：明文迁移、故障保护、离线改密独立性、中途写失败与备份恢复/回滚', async () => {
    const crypto = require('crypto');
    const { spawnSync } = require('child_process');
    const { Store } = require('../app/server/store');
    const { AuthManager } = require('../app/server/auth');
    const { SECRET_KEY_FILENAME, isEncryptedRecord } = require('../app/server/secret');

    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'anirss-secret-unit-'));
    try {
      // 1) 中途写入失败：迁移前写入失败必须完整保留原明文 config.json，恢复后能完成原子迁移
      const migDir = path.join(root, 'migrate');
      fs.mkdirSync(migDir, { recursive: true });
      const migCfg = path.join(migDir, 'config.json');
      const legacyPlaintextJson = JSON.stringify({
        version: 1,
        qb: { baseUrl: 'http://127.0.0.1:8080', username: 'qbadmin', password: '{"$anirssSecret":1}-legacy-qb' },
        proxy: { enabled: true, type: 'http', host: '127.0.0.1', port: 7890, username: 'pu', password: 'legacy-proxy-password' },
        subs: [{ id: 's_keep', name: '保留追番', url: 'https://mikanime.tv/RSS/Bangumi?bangumiId=1' }],
      }, null, 2);
      // 保留一份升级前备份（用于验证回滚条件）
      const preUpgradeBackup = legacyPlaintextJson;
      fs.writeFileSync(migCfg, legacyPlaintextJson, 'utf8');

      const startupKey = crypto.randomBytes(32).toString('hex');
      const fsyncSync = fs.fsyncSync;
      fs.fsyncSync = () => { throw Object.assign(new Error('sync failed'), { code: 'EIO' }); };
      try {
        assert.throws(() => new Store(migCfg, { secret: { env: { ANIRSS_SECRET_KEY: startupKey } } }), { code: 'EIO' });
        assert.strictEqual(fs.readFileSync(migCfg, 'utf8'), legacyPlaintextJson);
        assert.deepStrictEqual(fs.readdirSync(migDir), ['config.json']);
      } finally {
        fs.fsyncSync = fsyncSync;
      }

      const linkSync = fs.linkSync;
      fs.linkSync = () => { throw Object.assign(new Error('hard links unsupported'), { code: 'ENOTSUP' }); };
      try {
        assert.throws(() => new Store(migCfg, { secret: { env: {} } }), { code: 'SECRET_KEY_WRITE_FAILED' });
        assert.strictEqual(fs.readFileSync(migCfg, 'utf8'), legacyPlaintextJson);
        assert.deepStrictEqual(fs.readdirSync(migDir), ['config.json']);
      } finally {
        fs.linkSync = linkSync;
      }

      // 恢复正常写盘：自动创建 .secret.key 并完成原子迁移
      const store1 = new Store(migCfg, { secret: { env: {} } });
      assert.deepStrictEqual(store1.secretInfo, { migratedFields: ['qb.password', 'proxy.password'], keySource: 'file' });
      assert.strictEqual(store1.data.qb.password, '{"$anirssSecret":1}-legacy-qb', '内存态应为明文供连接使用');
      assert.strictEqual(store1.data.proxy.password, 'legacy-proxy-password');

      const keyFile = path.join(migDir, SECRET_KEY_FILENAME);
      assert.ok(fs.existsSync(keyFile), '无外部密钥且首次迁移时应生成 .secret.key');
      if (process.platform !== 'win32') {
        assert.strictEqual(fs.statSync(keyFile).mode & 0o777, 0o600, 'POSIX 下 .secret.key 权限必须为 0600');
      } else {
        const acl = spawnSync('icacls', [keyFile], { encoding: 'utf8', windowsHide: true });
        assert.strictEqual(acl.status, 0);
        const aceText = acl.stdout.replace(keyFile, '');
        assert.ok(!/\(I\)|BUILTIN\\Users|Everyone/i.test(aceText), `Windows .secret.key 不应包含宽泛继承权限：${aceText}`);
      }

      const diskText = fs.readFileSync(migCfg, 'utf8');
      assert.ok(!diskText.includes('legacy-qb'), '落盘 config.json 不得残留明文 qB 密码');
      assert.ok(!diskText.includes('legacy-proxy-password'), '落盘 config.json 不得残留明文代理密码');
      const diskObj = JSON.parse(diskText);
      assert.strictEqual(isEncryptedRecord(diskObj.qb.password), true);
      assert.strictEqual(isEncryptedRecord(diskObj.proxy.password), true);

      // 重启加载 + 忘记管理员密码离线重置：凭据仍可正常解密
      const auth1 = new AuthManager(store1);
      const ctx = { clientIp: '127.0.0.1', peerIp: '127.0.0.1', trustedProxy: false, proto: 'http', host: '127.0.0.1:8777', secure: false, cookiePath: '/' };
      await auth1.setup({ username: 'admin', password: 'initial-admin-pass', remember: true }, ctx);
      await auth1.resetPassword('reset-admin-pass-999');

      const storeAfterReset = new Store(migCfg, { secret: { env: {} } });
      assert.strictEqual(storeAfterReset.data.qb.password, '{"$anirssSecret":1}-legacy-qb', '离线重置登录密码后 qB 凭据仍须正常解密');
      assert.strictEqual(storeAfterReset.data.proxy.password, 'legacy-proxy-password', '离线重置登录密码后代理凭据仍须正常解密');
      assert.strictEqual(storeAfterReset.data.subs.length, 1);

      // 运行时保存中途失败：保留磁盘上已加密的原配置
      const { Engine } = require('../app/server/engine');
      const { getProxy, setProxy } = require('../app/server/proxy');
      const priorProxy = getProxy();
      const engine = new Engine(storeAfterReset);
      const snapshotBeforeFail = fs.readFileSync(migCfg, 'utf8');
      const activeData = storeAfterReset.data;
      const activeProxy = getProxy();
      const renameSync = fs.renameSync;
      fs.renameSync = () => { throw Object.assign(new Error('unable to replace config'), { code: 'EXDEV' }); };
      try {
        for (const save of [
          () => engine.saveQb({ username: 'new-user' }),
          () => engine.saveProxy({ host: 'proxy.example', port: 8080 }),
          () => engine.importConfig({ subs: [], qb: { username: 'new-user' }, proxy: { host: 'proxy.example', port: 8080 } }),
        ]) {
          assert.throws(save, { code: 'EXDEV' });
          assert.strictEqual(storeAfterReset.data, activeData);
          assert.strictEqual(getProxy(), activeProxy);
          assert.strictEqual(storeAfterReset.data.qb.username, 'qbadmin');
          assert.strictEqual(storeAfterReset.data.subs[0].id, 's_keep');
          assert.strictEqual(fs.readFileSync(migCfg, 'utf8'), snapshotBeforeFail);
          assert.ok(!fs.readdirSync(migDir).some((name) => name.startsWith('config.json.tmp.')));
        }
      } finally {
        fs.renameSync = renameSync;
        setProxy(priorProxy);
      }

      // 2) 缺钥 / 错钥 / 密文损坏：显式失败、保留原文件、绝不生成替代密钥或降级鉴权
      const encryptedSnapshot = fs.readFileSync(migCfg, 'utf8');
      const originalKeyHex = fs.readFileSync(keyFile, 'utf8').trim();

      // 整目录备份恢复（不含密钥）：显式失败且不生成替代密钥
      const restoreNoKeyDir = path.join(root, 'restore-no-key');
      fs.mkdirSync(restoreNoKeyDir, { recursive: true });
      const restoreNoKeyCfg = path.join(restoreNoKeyDir, 'config.json');
      fs.writeFileSync(restoreNoKeyCfg, encryptedSnapshot, 'utf8');
      assert.throws(() => new Store(restoreNoKeyCfg, { secret: { env: {} } }), (e) => e.code === 'SECRET_KEY_MISSING');
      assert.strictEqual(fs.existsSync(path.join(restoreNoKeyDir, SECRET_KEY_FILENAME)), false, '缺钥失败时绝不得生成替代密钥');
      assert.strictEqual(fs.readFileSync(restoreNoKeyCfg, 'utf8'), encryptedSnapshot, '缺钥失败时必须完整保留原配置');

      // 携带错误外部密钥：显式失败且不改写配置
      const wrongEnvKey = crypto.randomBytes(32).toString('hex');
      assert.throws(
        () => new Store(restoreNoKeyCfg, { secret: { env: { ANIRSS_SECRET_KEY: wrongEnvKey } } }),
        (e) => e.code === 'SECRET_DECRYPT_FAILED',
      );
      assert.strictEqual(fs.readFileSync(restoreNoKeyCfg, 'utf8'), encryptedSnapshot);

      // 外部密钥格式非法 / 密钥文件不存在：直接 fail-fast，不回退本地密钥
      assert.throws(
        () => new Store(migCfg, { secret: { env: { ANIRSS_SECRET_KEY: 'invalid-key' } } }),
        (e) => e.code === 'SECRET_KEY_INVALID',
      );
      assert.throws(
        () => new Store(migCfg, { secret: { env: { ANIRSS_SECRET_KEY_FILE: path.join(root, 'nonexistent.key') } } }),
        (e) => e.code === 'SECRET_KEY_UNREADABLE',
      );

      // 携带正确密钥（ANIRSS_SECRET_KEY / ANIRSS_SECRET_KEY_FILE）恢复成功，且不创建本地 .secret.key
      const restoredByEnv = new Store(restoreNoKeyCfg, { secret: { env: { ANIRSS_SECRET_KEY: originalKeyHex } } });
      assert.strictEqual(restoredByEnv.secretInfo.keySource, 'env');
      assert.strictEqual(fs.existsSync(path.join(restoreNoKeyDir, SECRET_KEY_FILENAME)), false, '使用外部密钥时不应生成本地 .secret.key');
      assert.strictEqual(restoredByEnv.data.qb.password, '{"$anirssSecret":1}-legacy-qb');
      assert.strictEqual(restoredByEnv.data.proxy.password, 'legacy-proxy-password');
      assert.strictEqual(restoredByEnv.data.auth.initialized, true, '恢复后鉴权状态必须保持已初始化');

      const extKeyFile = path.join(root, 'external-raw.key');
      fs.writeFileSync(extKeyFile, Buffer.from(originalKeyHex, 'hex'));
      const restoredByFile = new Store(restoreNoKeyCfg, { secret: { env: { ANIRSS_SECRET_KEY_FILE: extKeyFile } } });
      assert.strictEqual(restoredByFile.secretInfo.keySource, 'env-file');
      assert.strictEqual(restoredByFile.data.qb.password, '{"$anirssSecret":1}-legacy-qb');

      // 密文损坏：显式失败并保留原文件
      const corruptDir = path.join(root, 'corrupt-ct');
      fs.mkdirSync(corruptDir, { recursive: true });
      const corruptCfg = path.join(corruptDir, 'config.json');
      const tampered = JSON.parse(encryptedSnapshot);
      const rawCt = Buffer.from(tampered.qb.password.ct, 'base64');
      rawCt[0] ^= 0x01;
      tampered.qb.password.ct = rawCt.toString('base64');
      const tamperedText = JSON.stringify(tampered, null, 2);
      fs.writeFileSync(corruptCfg, tamperedText, 'utf8');
      assert.throws(
        () => new Store(corruptCfg, { secret: { env: { ANIRSS_SECRET_KEY: originalKeyHex } } }),
        (e) => e.code === 'SECRET_DECRYPT_FAILED',
      );
      assert.strictEqual(fs.readFileSync(corruptCfg, 'utf8'), tamperedText, '密文损坏时必须完整保留原文件');

      // 3) 回滚验证：升级前明文备份仍保持纯字符串结构可供旧版读取；若密钥永久遗失，清空加密字段可无损保留其余数据
      const parsedPreBackup = JSON.parse(preUpgradeBackup);
      assert.strictEqual(typeof parsedPreBackup.qb.password, 'string', '升级前备份保留明文字符串结构可用于旧版回滚');
      assert.strictEqual(typeof parsedPreBackup.proxy.password, 'string');

      const clearedRecoveryDir = path.join(root, 'cleared-recovery');
      fs.mkdirSync(clearedRecoveryDir, { recursive: true });
      const clearedRecoveryCfg = path.join(clearedRecoveryDir, 'config.json');
      const clearedObj = JSON.parse(encryptedSnapshot);
      clearedObj.qb.password = '';
      clearedObj.proxy.password = '';
      fs.writeFileSync(clearedRecoveryCfg, JSON.stringify(clearedObj, null, 2), 'utf8');
      const recoveredWithoutOldKey = new Store(clearedRecoveryCfg, { secret: { env: {} } });
      assert.strictEqual(recoveredWithoutOldKey.data.qb.password, '');
      assert.strictEqual(recoveredWithoutOldKey.data.subs.length, 1, '清空加密字段恢复时应保留追番与鉴权数据');
      assert.strictEqual(recoveredWithoutOldKey.data.auth.initialized, true);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });

  console.log(`\n单元测试全部通过（${passed} 项）`);
})().catch((e) => {
  console.error(e && e.stack ? e.stack : e);
  process.exitCode = 1;
});
