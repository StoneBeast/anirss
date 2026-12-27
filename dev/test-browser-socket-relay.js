'use strict';

// Test-only JSON-lines relay for explicit SSH command transport; never listens on a network.
const assert = require('node:assert/strict');
const http = require('node:http');
const readline = require('node:readline');
const [socketPath] = process.argv.slice(2);
assert(/^\/tmp\/anirss-browser\.[a-zA-Z0-9]{8}\/data\/app\.sock$/.test(socketPath));
const send = (value) => process.stdout.write(`${JSON.stringify(value)}\n`);

async function forward(request) {
  assert(Number.isSafeInteger(request.id));
  assert(['GET', 'HEAD', 'POST'].includes(request.method));
  assert(typeof request.path === 'string' && request.path.startsWith('/app/anirss-next/'));
  assert(typeof request.body === 'string' && request.body.length <= 2 * 1024 * 1024);
  const body = Buffer.from(request.body, 'base64');
  assert(body.length <= 1024 * 1024);
  return new Promise((resolve, reject) => {
    const req = http.request({ socketPath, method: request.method, path: request.path, headers: request.headers, agent: false }, (res) => {
      const chunks = [];
      let size = 0;
      res.on('data', (chunk) => {
        size += chunk.length;
        if (size > 16 * 1024 * 1024) res.destroy(new Error('response limit exceeded'));
        else chunks.push(chunk);
      });
      res.on('error', reject);
      res.on('end', () => resolve({ id: request.id, status: res.statusCode, headers: res.headers, body: Buffer.concat(chunks).toString('base64') }));
    });
    req.on('error', reject);
    req.setTimeout(120000, () => req.destroy(new Error('socket timeout')));
    req.end(body);
  });
}

const input = readline.createInterface({ input: process.stdin });
input.on('line', (line) => {
  let request;
  try {
    assert(line.length < 3 * 1024 * 1024);
    request = JSON.parse(line);
    forward(request).then(send, () => send({ id: request.id, error: 'isolated socket request failed' }));
  } catch { send({ id: request?.id, error: 'invalid isolated relay request' }); }
});
send({ ready: true });
