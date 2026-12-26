import fs = require('node:fs');
import http = require('node:http');
import net = require('node:net');
import path = require('node:path');

type ResetResult = { username: string };
type ResetPassword = (password: string) => ResetResult | Promise<ResetResult>;
type Reply = ResetResult | { error: string };

const RESET_PATH = '/reset-password';
const MAX_BODY_BYTES = 4096;

function createResetServer(resetPassword: ResetPassword) {
  let resetting = false;
  return http.createServer({ headersTimeout: 5000, requestTimeout: 5000, connectionsCheckingInterval: 1000 }, async (req, res) => {
    const reply = (status: number, body: Reply) => {
      res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', Connection: 'close' });
      res.end(JSON.stringify(body));
    };
    if (req.method !== 'POST' || req.url !== RESET_PATH) return reply(404, { error: '命令不存在' });
    if (req.headers['content-type'] !== 'application/json') return reply(415, { error: '无效的命令格式' });
    if (resetting) return reply(409, { error: '已有密码重置正在进行' });

    resetting = true;
    try {
      let size = 0;
      const chunks: Buffer[] = [];
      for await (const chunk of req) {
        size += chunk.length;
        if (size > MAX_BODY_BYTES) return reply(413, { error: '请求过大' });
        chunks.push(chunk);
      }
      let input: unknown;
      try { input = JSON.parse(Buffer.concat(chunks).toString('utf8')); } catch { /* invalid input */ }
      if (!input || typeof input !== 'object' || !('password' in input) || typeof input.password !== 'string') {
        return reply(400, { error: '请输入新密码' });
      }
      const { username } = await resetPassword(input.password);
      return reply(200, { username });
    } catch (error) {
      const err = (error ?? new Error()) as NodeJS.ErrnoException & { status?: number };
      const status = Number(err.status);
      if (!res.destroyed) {
        if (status >= 400 && status < 500) return reply(status, { error: err.message });
        console.error(`[anirss] 容器终端密码重置失败：${err.code || 'INTERNAL_ERROR'}`);
        return reply(500, { error: '无法提交密码重置，请检查服务日志或重新登录确认状态' });
      }
    } finally {
      resetting = false;
    }
  });
}

function socketIsActive(socketPath: string): Promise<boolean> {
  return new Promise((resolve, reject) => {
    const socket = net.createConnection(socketPath);
    socket.setTimeout(1000);
    socket.once('connect', () => {
      socket.destroy();
      resolve(true);
    });
    socket.once('timeout', () => {
      socket.destroy();
      reject(new Error('无法确认管理套接字状态'));
    });
    socket.once('error', (err: NodeJS.ErrnoException) => {
      if (err.code === 'ECONNREFUSED' || err.code === 'ENOENT') resolve(false);
      else reject(err);
    });
  });
}

async function prepareSocket(socketPath: string, label: string) {
  const stale = fs.lstatSync(socketPath, { throwIfNoEntry: false });
  if (!stale) return;
  if (!stale.isSocket() || await socketIsActive(socketPath)) throw new Error(`${label}地址已被占用`);
  const current = fs.lstatSync(socketPath, { throwIfNoEntry: false });
  if (!current) return;
  if (!current.isSocket() || current.dev !== stale.dev || current.ino !== stale.ino) {
    throw new Error(`${label}地址已变更`);
  }
  fs.unlinkSync(socketPath);
}

async function startResetServer(socketPath: string, resetPassword: ResetPassword) {
  const parent = path.dirname(socketPath);
  fs.mkdirSync(parent, { recursive: true, mode: 0o700 });
  const directory = fs.lstatSync(parent);
  if (!directory.isDirectory() || directory.uid !== process.getuid?.() || (directory.mode & 0o077)) {
    throw new Error('管理套接字目录必须归运行账户所有，且仅该账户可访问');
  }

  await prepareSocket(socketPath, '管理套接字');
  const server = createResetServer(resetPassword);
  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(socketPath, () => {
      server.removeListener('error', reject);
      try {
        fs.chmodSync(socketPath, 0o600);
        resolve();
      } catch (err) {
        server.close();
        reject(err);
      }
    });
  });
  return server;
}

function requestPasswordReset(socketPath: string, password: string): Promise<ResetResult> {
  return new Promise((resolve, reject) => {
    const body = JSON.stringify({ password });
    const req = http.request({
      socketPath,
      method: 'POST',
      path: RESET_PATH,
      headers: { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(body) },
      timeout: 10000,
    }, (res) => {
      res.setEncoding('utf8');
      let body = '';
      res.on('data', (chunk) => { body += chunk; });
      res.on('error', reject);
      res.on('end', () => {
        let reply: unknown;
        try { reply = JSON.parse(body); } catch { return reject(new Error('服务返回了无法解析的响应')); }
        if (res.statusCode !== 200) {
          const message = reply && typeof reply === 'object' && 'error' in reply && reply.error;
          return reject(new Error(typeof message === 'string' && message ? message : '密码重置失败'));
        }
        if (!reply || typeof reply !== 'object' || !('username' in reply) || typeof reply.username !== 'string') {
          return reject(new Error('服务返回了无法解析的响应'));
        }
        resolve({ username: reply.username });
      });
    });
    req.on('error', reject);
    req.on('timeout', () => req.destroy(new Error('等待密码重置响应超时')));
    req.end(body);
  });
}

export = { prepareSocket, createResetServer, startResetServer, requestPasswordReset };
