'use strict';

/**
 * 性能相关行为的端到端验证：
 * 1. 静态资源 gzip + ETag/304
 * 2. /api/state 的 ETag/304 与变更后失效
 * 3. /api/state gzip 体积对比
 * 用法：node dev/perf-check.js [--legacy | --runtime | --entry <server/index.js>]
 */

const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { AuthClient } = require('./auth-helper');
const { testTarget, withTestWorkspace, freePort, launch, waitHealthy, stopService } = require('./runtime-test-helper');

function fail(msg) {
  console.error(`✗ ${msg}`);
  process.exitCode = 1;
  throw new Error(msg);
}

// ANIRSS_PERF_DATA is an optional parent, never a directory to clear.
async function withPerfData(parent, run) {
  return withTestWorkspace(parent, 'anirss-perf-', run);
}

async function runPerf(DATA_DIR, target) {
  const port = process.env.ANIRSS_PERF_PORT === undefined ? await freePort() : Number(process.env.ANIRSS_PERF_PORT);
  assert.ok(Number.isInteger(port) && port > 0 && port < 65536);
  const APP = `http://127.0.0.1:${port}`;
  const index = target.bundled ? fs.readFileSync(path.join(target.www, 'index.html')) : null;
  const script = target.bundled ? `/${index.toString().match(/src="\.\/(assets\/[^"/]+\.js)"/)[1]}` : '/app.js';
  const css = target.bundled ? `/${index.toString().match(/href="\.\/(assets\/[^"/]+\.css)"/)[1]}` : null;

  // 预置一个追番，避免空状态
  fs.writeFileSync(path.join(DATA_DIR, 'config.json'), JSON.stringify({
    qb: { baseUrl: '', username: '', password: '' },
    subs: [{
      id: 's_perf1', name: '性能验证番', url: 'http://127.0.0.1:1/rss.xml', enabled: true,
      seen: {}, createdAt: Date.now(), updatedAt: Date.now(), lastRunAt: Date.now(), intervalMin: 10,
    }],
  }));

  const service = launch(target, {
    env: {
      ANIRSS_DATA: DATA_DIR,
      ANIRSS_PORT: String(port),
      ANIRSS_HOST: '127.0.0.1',
      TRIM_APPNAME: 'anirss-perf',
      ANIRSS_AUTH_USER: 'admin',
      ANIRSS_AUTH_PASS: 'perf-secret-123',
    },
  });
  try {
    await waitHealthy(service, APP, target);
    const prefix = '/app/anirss-perf';
    const redirect = await fetch(APP + prefix, { redirect: 'manual' });
    if (redirect.status !== 302 || redirect.headers.get('location') !== `${prefix}/`) fail('网关入口缺少尾斜杠跳转');
    for (const [suffix, method, expected] of [
      ['/api/health', 'GET', 200],
      ['/api/state', 'GET', 401],
      [script, 'HEAD', 200],
      [script, 'POST', 405],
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
    const home = Buffer.from(await res.arrayBuffer());
    if (index) {
      assert.deepStrictEqual(home, index, '首页必须与构建的 Vue 资源一致');
      assert.strictEqual((await fetch(`${APP}/app.js`)).status, 404);
    }
    res = await fetch(`${APP}/`, { headers: { 'If-None-Match': htmlEtag } });
    if (res.status !== 304) fail(`index.html If-None-Match 应返回 304，实际 ${res.status}`);

    for (const asset of [script, css].filter(Boolean)) {
      res = await fetch(APP + asset);
      if (res.headers.get('content-encoding') !== 'gzip') fail(`${asset} 应该 gzip 传输`);
      const etag = res.headers.get('etag');
      if (!etag) fail(`${asset} 缺少 ETag`);
      const gzLen = Number(res.headers.get('content-length'));
      const decoded = Buffer.from(await res.arrayBuffer()); // fetch 自动解压
      const plain = await fetch(APP + asset, { headers: { 'Accept-Encoding': 'identity' } });
      const plainLen = Number(plain.headers.get('content-length'));
      if (plain.headers.get('cache-control') !== 'no-cache' || plain.headers.has('content-encoding')
        || plain.headers.get('etag') !== etag) fail('未压缩资源缓存头异常');
      assert.deepStrictEqual(Buffer.from(await plain.arrayBuffer()), decoded);
      if (target.bundled) assert.deepStrictEqual(decoded, fs.readFileSync(path.join(target.www, asset.slice(1))));
      if (!(gzLen > 0 && gzLen < plainLen)) fail(`gzip 体积异常：${gzLen} >= ${plainLen}`);
      console.log(`✓ ${asset} 压缩传输：${plainLen} -> ${gzLen} 字节（${Math.round(gzLen * 100 / plainLen)}%）`);
      res = await fetch(APP + asset, { headers: { 'If-None-Match': etag } });
      if (res.status !== 304) fail(`${asset} If-None-Match 应返回 304，实际 ${res.status}`);
      const head = await fetch(APP + asset, { method: 'HEAD', headers: { 'Accept-Encoding': 'identity' } });
      if (head.status !== 200 || Number(head.headers.get('content-length')) !== plainLen
        || (await head.arrayBuffer()).byteLength !== 0) fail('HEAD 应返回原始长度和空正文');
      const hit = await fetch(APP + asset, { headers: { 'If-None-Match': `"other", ${etag}` } });
      if (hit.status !== 304 || hit.headers.get('vary') !== 'Accept-Encoding') fail('多个 ETag 应匹配资源缓存');
    }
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
    assert.ok(state.subs[0].nextCheckAt > Date.now(), '性能测试追番不应在测试期间联系外部服务');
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
    await stopService(service);
  }
}

if (require.main === module) {
  const target = testTarget(process.argv.slice(2));
  console.log(`性能回归：${target.bundled ? 'Fastify' : 'legacy'} ${target.app} ${target.version}`);
  withPerfData(process.env.ANIRSS_PERF_DATA || os.tmpdir(), (dir) => runPerf(dir, target)).catch((e) => {
    console.error(e.message);
    process.exitCode = 1;
  });
}

module.exports = { withPerfData };
