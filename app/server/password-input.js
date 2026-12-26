// Generated from server/src/ by npm run build:server. Do not edit.
'use strict';
const string_decoder_1 = require('string_decoder');
function readPasswordFromTty(promptText) {
  return new Promise((resolve, reject) => {
    const stdin = process.stdin;
    const stdout = process.stdout;
    stdout.write(promptText);
    const wasRaw = !!stdin.isRaw;
    stdin.setRawMode(true);
    stdin.resume();
    const decoder = new string_decoder_1.StringDecoder('utf8');
    const value = [];
    const finish = (err) => {
      stdin.setRawMode(wasRaw);
      stdin.pause();
      stdin.removeListener('data', onData);
      stdin.removeListener('error', finish);
      stdin.removeListener('end', onEnd);
      stdout.write('\n');
      if (err) {reject(err);} else {resolve(value.join(''));}
    };
    const onEnd = () => finish(new Error('已取消输入'));
    const onData = (buf) => {
      for (const ch of decoder.write(buf)) {
        if (ch === '\u0003' || ch === '\u0004') {
          return onEnd();
        }
        if (ch === '\r' || ch === '\n') {
          return finish();
        }
        if (ch === '\u007f' || ch === '\b') {
          value.pop();
          continue;
        }
        if (value.length >= 4096) {return finish(new Error('密码输入过长'));}
        value.push(ch);
      }
    };
    stdin.on('data', onData);
    stdin.once('error', finish);
    stdin.once('end', onEnd);
  });
}
async function readNewPassword({ fromStdin = false } = {}) {
  if (fromStdin) {
    const chunks = [];
    let size = 0;
    for await (const chunk of process.stdin) {
      size += chunk.length;
      if (size > 4096) {throw new Error('密码输入过长');}
      chunks.push(chunk);
    }
    return Buffer.concat(chunks).toString('utf8').split(/\r?\n/)[0];
  }
  if (!process.stdin.isTTY) {throw new Error('请在交互式终端运行，或使用 --password-stdin');}
  const first = await readPasswordFromTty('请输入新的管理员密码（至少 8 位）：');
  const second = await readPasswordFromTty('请再次输入以确认：');
  if (first !== second) {throw new Error('两次输入的密码不一致');}
  return first;
}
module.exports = { readNewPassword };
