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

async function verifyShutdown() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'anirss-stop-'));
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
