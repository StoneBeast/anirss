'use strict';

// 在解包目录运行，使用独立数据和 Unix Socket，避免访问真实配置。
const assert = require('node:assert/strict');
const { spawn, execFile } = require('node:child_process');
const { randomBytes } = require('node:crypto');
const { once } = require('node:events');
const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const { setTimeout: delay } = require('node:timers/promises');
const { gunzipSync } = require('node:zlib');

async function verifyStatic(socketPath) {
  const request = (url, method = 'GET', headers = {}) => new Promise((resolve, reject) => {
    const req = http.request({ socketPath, path: url, method, headers, agent: false }, (res) => {
      const chunks = [];
      res.on('data', (chunk) => chunks.push(chunk));
      res.on('error', reject);
      res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body: Buffer.concat(chunks) }));
    });
    req.on('error', reject);
    req.end();
  });
  const index = fs.readFileSync('www/index.html');
  const script = index.toString().match(/src="\.\/(assets\/[^"]+\.js)"/)[1];
  const asset = fs.readFileSync(path.join('www', script));
  for (const prefix of ['', '/app/' + (process.argv[2] || 'anirss-next')]) {
    const home = await request(`${prefix}/`);
    assert.strictEqual(home.status, 200);
    assert.deepStrictEqual(home.body, index);
    assert.strictEqual(home.headers['cache-control'], 'no-store');
    assert.ok(home.headers['content-security-policy']);
    const url = `${prefix}/${script}`;
    const js = await request(url, 'GET', { 'Accept-Encoding': 'gzip' });
    assert.strictEqual(js.status, 200);
    assert.strictEqual(js.headers['content-encoding'], 'gzip');
    assert.deepStrictEqual(gunzipSync(js.body), asset);
    assert.ok(js.headers.etag);
    assert.strictEqual((await request(url, 'GET', { 'If-None-Match': js.headers.etag })).status, 304);
    const head = await request(url, 'HEAD');
    assert.strictEqual(head.status, 200);
    assert.strictEqual(head.body.length, 0);
    assert.strictEqual(Number(head.headers['content-length']), asset.length);
    assert.strictEqual((await request(url, 'POST')).status, 405);
    assert.strictEqual((await request(`${prefix}/assets/missing.js`)).status, 404);
  }
  console.log('PASS gateway static assets, gzip, ETag, HEAD and method restrictions');
}

async function verifyConflicts(env) {
  const gateway = env.ANIRSS_SOCKET;
  const occupied = http.createServer();
  await once(occupied.listen(0, '127.0.0.1'), 'listening');
  const port = String(occupied.address().port);
  const fail = async (socket = gateway) => {
    const child = spawn(process.execPath, ['server/index.js'], {
      env: { ...env, ANIRSS_SOCKET: socket, ANIRSS_PORT: port, ANIRSS_HOST: '127.0.0.1' },
      stdio: 'ignore', timeout: 8000, killSignal: 'SIGKILL',
    });
    assert.deepStrictEqual(await once(child, 'exit'), [1, null]);
    assert.ok(!fs.existsSync(env.ANIRSS_PASSWORD_SOCKET));
  };
  try {
    await fail();
    assert.ok(!fs.existsSync(gateway));
  } finally {
    await new Promise((resolve) => occupied.close(resolve));
  }
  // TCP 已就绪，网关父目录不存在时仍须释放端口和管理套接字。
  await fail(path.join(gateway, 'missing.sock'));
  await once(occupied.listen(Number(port), '127.0.0.1'), 'listening');
  await new Promise((resolve) => occupied.close(resolve));
  fs.writeFileSync(gateway, 'keep');
  await fail();
  assert.strictEqual(fs.readFileSync(gateway, 'utf8'), 'keep');
  fs.unlinkSync(gateway);
  await once(occupied.listen(gateway), 'listening');
  try {
    const inode = fs.statSync(gateway).ino;
    await fail();
    assert.strictEqual(fs.statSync(gateway).ino, inode);
  } finally {
    await new Promise((resolve) => occupied.close(resolve));
  }
  console.log('PASS occupied TCP port, regular file and live gateway socket');
}

async function verifyShutdown() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'anirss-stop-'));
  fs.writeFileSync(path.join(dir, 'config.json'), '{}');
  const socketPath = path.join(dir, 'reset.sock');
  const gateway = path.join(dir, 'app.sock');
  const env = { ANIRSS_DATA: dir, ANIRSS_SOCKET: gateway, ANIRSS_PORT: '0', ANIRSS_PASSWORD_SOCKET: socketPath };
  const child = spawn(process.execPath, ['server/index.js'], { env, stdio: 'ignore' });
  const exited = once(child, 'exit');
  const deadline = setTimeout(() => child.kill('SIGKILL'), 15000);
  try {
    for (let i = 0; i < 100; i++) {
      const socket = fs.statSync(gateway, { throwIfNoEntry: false });
      if (socket && (socket.mode & 0o777) === 0o660) break;
      await delay(50);
    }
    assert.strictEqual(fs.statSync(socketPath).mode & 0o777, 0o600);
    assert.strictEqual(fs.statSync(gateway).mode & 0o777, 0o660);
    await verifyStatic(gateway);
    const password = randomBytes(24).toString('hex');
    await new Promise((resolve, reject) => {
      const cli = execFile(process.execPath, ['server/cli.js', 'reset-password', '--password-stdin'],
        { env, timeout: 5000 }, (err, stdout, stderr) => {
          if (err || stderr || stdout.includes(password) || !stdout.includes('已吊销旧会话')) {
            return reject(new Error('CLI 密码重置失败或输出异常'));
          }
          resolve();
        });
      cli.stdin.on('error', reject);
      cli.stdin.end(`${password}\n`);
    });

    // 等待服务接受请求头，收到退出信号后才发完正文。
    const body = JSON.stringify({ password: randomBytes(24).toString('hex') });
    const req = http.request({
      socketPath, path: '/reset-password', method: 'POST', agent: false,
      headers: { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(body), Expect: '100-continue' },
    });
    const response = new Promise((resolve, reject) => {
      req.on('error', reject);
      req.on('response', (res) => {
        res.on('error', reject);
        res.on('end', () => resolve(res.statusCode));
        res.resume();
      });
      req.on('continue', () => {
        child.kill('SIGTERM');
        setTimeout(() => req.end(body), 600);
      });
      req.flushHeaders();
    });
    assert.strictEqual(await response, 200);
    assert.deepStrictEqual(await exited, [0, null]);
    assert.ok(!fs.existsSync(socketPath) && !fs.existsSync(gateway));
    await verifyConflicts(env);
    console.log('PASS CLI, in-flight password reset, SIGTERM and socket cleanup');
  } finally {
    clearTimeout(deadline);
    if (child.exitCode === null && !child.signalCode) child.kill('SIGKILL');
    await exited;
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

verifyShutdown().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
