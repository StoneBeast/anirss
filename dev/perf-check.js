'use strict';

/**
 * 性能相关行为的端到端验证：
 * 1. 静态资源 gzip + ETag/304
 * 2. /api/state 的 ETag/304 与变更后失效
 * 3. /api/state gzip 体积对比
 * 用法：node dev/perf-check.js
 */

const { spawn } = require('child_process');
const path = require('path');
const fs = require('fs');
const os = require('os');
const { AuthClient } = require('./auth-helper');

const ROOT = path.join(__dirname, '..');
const PORT = 18777;
const APP = `http://127.0.0.1:${PORT}`;

function fail(msg) {
  console.error(`✗ ${msg}`);
  process.exitCode = 1;
  throw new Error(msg);
}

// ANIRSS_PERF_DATA is an optional parent, never a directory to clear.
async function withPerfData(parent, run) {
  fs.mkdirSync(parent, { recursive: true });
  const base = fs.realpathSync(parent);
  const dataDir = fs.mkdtempSync(path.join(base, 'anirss-perf-'));
  try {
    return await run(dataDir);
  } finally {
    if (path.dirname(dataDir) !== base || !path.basename(dataDir).startsWith('anirss-perf-')) {
      throw new Error(`Refusing to clean unexpected performance test directory: ${dataDir}`);
    }
    fs.rmSync(dataDir, { recursive: true, force: true, maxRetries: 3, retryDelay: 100 });
  }
}

async function runPerf(DATA_DIR) {

  // 预置一个追番，避免空状态
  fs.writeFileSync(path.join(DATA_DIR, 'config.json'), JSON.stringify({
    qb: { baseUrl: 'http://127.0.0.1:18999', username: 'u', password: 'p' },
    subs: [{
      id: 's_perf1', name: '性能验证番', url: 'http://127.0.0.1:18999/rss.xml',
      seen: {}, createdAt: Date.now(), updatedAt: Date.now(), intervalMin: 10,
    }],
  }));

  const env = { ...process.env };
  for (const key of Object.keys(env)) {
    if (/^(ANIRSS_|QBRSS_|TRIM_)/.test(key)) delete env[key];
  }
  const child = spawn(process.execPath, [path.join(ROOT, 'dev', 'start-legacy.js')], {
    env: {
      ...env,
      ANIRSS_DATA: DATA_DIR,
      ANIRSS_PORT: String(PORT),
      ANIRSS_HOST: '127.0.0.1',
      TRIM_APPNAME: 'anirss-perf',
      ANIRSS_AUTH_USER: 'admin',
      ANIRSS_AUTH_PASS: 'perf-secret-123',
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let closed = false;
  let spawnError;
  const finished = new Promise((resolve) => child.once('close', () => { closed = true; resolve(); }));
  child.once('error', (error) => { spawnError = error; });
  child.stderr.on('data', (d) => process.stderr.write(d));
  let announced = false;
  let pending = '';
  child.stdout.on('data', (chunk) => {
    pending += chunk.toString();
    const lines = pending.split(/\r?\n/);
    pending = lines.pop();
    if (lines.includes(`[anirss] listening on ${APP}`)) announced = true;
  });

  const waitHealth = async () => {
    for (let i = 0; i < 50; i++) {
      if (spawnError) throw spawnError;
      if (closed) fail('服务启动前退出');
      // Never contact a foreign service if the fixed test port is occupied.
      if (announced) {
        try {
          const r = await fetch(`${APP}/api/health`, { signal: AbortSignal.timeout(1000) });
          if (r.ok) return;
        } catch { /* not up yet */ }
      }
      await new Promise((r) => setTimeout(r, 200));
    }
    fail('服务未启动');
  };
  try {
    await waitHealth();
    const prefix = '/app/anirss-perf';
    const redirect = await fetch(APP + prefix, { redirect: 'manual' });
    if (redirect.status !== 302 || redirect.headers.get('location') !== `${prefix}/`) fail('网关入口缺少尾斜杠跳转');
    for (const [suffix, method, expected] of [
      ['/api/health', 'GET', 200],
      ['/api/state', 'GET', 401],
      ['/app.js', 'HEAD', 200],
      ['/app.js', 'POST', 405],
      ['/%ZZ', 'GET', 400],
      ['-other/api/health', 'GET', 404],
    ]) {
      const response = await fetch(APP + prefix + suffix, { method });
      if (response.status !== expected) fail(`${method} ${suffix} 期望 ${expected}，实际 ${response.status}`);
      await response.arrayBuffer();
    }
    console.log('✓ 网关前缀边界、鉴权、静态方法限制和无效编码');

    // --- 静态资源：gzip + ETag + 304 ---
    let res = await fetch(`${APP}/`);
    const htmlEtag = res.headers.get('etag');
    if (!htmlEtag) fail('index.html 缺少 ETag');
    if (res.headers.get('cache-control') !== 'no-store'
      || res.headers.get('x-frame-options') !== 'DENY'
      || !res.headers.get('content-security-policy')?.includes("frame-ancestors 'none'")) fail('首页缓存或嵌入限制异常');
    await res.arrayBuffer();
    res = await fetch(`${APP}/`, { headers: { 'If-None-Match': htmlEtag } });
    if (res.status !== 304) fail(`index.html If-None-Match 应返回 304，实际 ${res.status}`);

    res = await fetch(`${APP}/app.js`);
    if (res.headers.get('content-encoding') !== 'gzip') fail('app.js 应该 gzip 传输');
    if (!res.headers.get('etag')) fail('app.js 缺少 ETag');
    const gzLen = Number(res.headers.get('content-length'));
    const jsEtag = res.headers.get('etag');
    await res.arrayBuffer(); // Node fetch 会自动解压，体积用 Content-Length 比较
    const plain = await fetch(`${APP}/app.js`, { headers: { 'Accept-Encoding': 'identity' } });
    const plainLen = Number(plain.headers.get('content-length'));
    if (plain.headers.get('cache-control') !== 'no-cache' || plain.headers.has('content-encoding')
      || plain.headers.get('etag') !== jsEtag) fail('未压缩脚本缓存头异常');
    await plain.arrayBuffer();
    if (!(gzLen > 0 && gzLen < plainLen)) fail(`gzip 体积异常：${gzLen} >= ${plainLen}`);
    console.log(`✓ app.js 压缩传输：${plainLen} -> ${gzLen} 字节（${Math.round(gzLen * 100 / plainLen)}%）`);

    res = await fetch(`${APP}/app.js`, { headers: { 'If-None-Match': jsEtag } });
    if (res.status !== 304) fail(`app.js If-None-Match 应返回 304，实际 ${res.status}`);
    const head = await fetch(`${APP}/app.js`, { method: 'HEAD', headers: { 'Accept-Encoding': 'identity' } });
    if (head.status !== 200 || Number(head.headers.get('content-length')) !== plainLen
      || (await head.arrayBuffer()).byteLength !== 0) fail('HEAD 应返回原始长度和空正文');
    const hit = await fetch(`${APP}/app.js`, { headers: { 'If-None-Match': `"other", ${jsEtag}` } });
    if (hit.status !== 304 || hit.headers.get('vary') !== 'Accept-Encoding') fail('多个 ETag 应匹配脚本缓存');
    console.log('✓ 静态资源 ETag/304');

    // 登录获取会话 Cookie 与 CSRF 令牌
    const client = new AuthClient(APP);
    await client.ensureAuthenticated({ username: 'admin', password: 'perf-secret-123' });

    // --- /api/state：ETag + 304 + gzip ---
    res = await client.raw('/api/state');
    if (res.headers.get('content-encoding') !== 'gzip') fail('/api/state 应该 gzip 传输');
    const stateGzLen = Number(res.headers.get('content-length'));
    const stateEtag = res.headers.get('etag');
    if (!stateEtag) fail('/api/state 缺少 ETag');
    const stateBuf = Buffer.from(await res.arrayBuffer()); // fetch 已解压
    const state = JSON.parse(stateBuf.toString('utf8'));
    if (!Array.isArray(state.subs) || state.subs.length !== 1) fail('/api/state 数据异常');
    const plainState = await client.raw('/api/state', { headers: { 'Accept-Encoding': 'identity' } });
    const plainStateLen = Number(plainState.headers.get('content-length'));
    await plainState.arrayBuffer();
    console.log(`✓ /api/state 压缩传输：${plainStateLen} -> ${stateGzLen} 字节（${Math.round(stateGzLen * 100 / plainStateLen)}%）`);

    res = await client.raw('/api/state', { headers: { 'If-None-Match': stateEtag, 'X-AniRSS-Poll': '1' } });
    if (res.status !== 304) fail(`/api/state If-None-Match 应返回 304，实际 ${res.status}`);
    console.log('✓ /api/state 轮询命中 304');

    // --- 变更后 ETag 失效 ---
    const toggle = await client.raw('/api/subs/s_perf1/toggle', {
      method: 'POST',
      headers: { Origin: APP, 'Sec-Fetch-Site': 'same-origin' },
      body: { enabled: false },
    });
    if (!toggle.ok) fail('toggle 请求失败');
    res = await client.raw('/api/state', { headers: { 'If-None-Match': stateEtag } });
    if (res.status !== 200) fail(`变更后 /api/state 应返回 200，实际 ${res.status}`);
    const state2 = await res.json();
    if (state2.subs[0].enabled !== false) fail('变更后的数据不对');
    console.log('✓ 变更后 ETag 失效，返回新数据');

    // --- /api/downloads 轻量化仍可用 ---
    res = await client.raw('/api/downloads?limit=5');
    const dl = await res.json();
    if (!Array.isArray(dl.downloads)) fail('/api/downloads 结构异常');
    console.log('✓ /api/downloads 轻量接口');

    console.log('\nperf-check 全部通过');
  } finally {
    if (!closed) {
      child.kill('SIGTERM');
      const timeout = setTimeout(() => child.kill('SIGKILL'), 5000);
      try { await finished; } finally { clearTimeout(timeout); }
    }
  }
}

if (require.main === module) {
  withPerfData(process.env.ANIRSS_PERF_DATA || os.tmpdir(), runPerf).catch((e) => {
    console.error(e.message);
    process.exitCode = 1;
  });
}

module.exports = { withPerfData };
