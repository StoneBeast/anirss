#!/usr/bin/env node
// Generated from server/src/ by npm run build:server. Do not edit.
'use strict';
Object.defineProperty(exports, '__esModule', { value: true });
const control = require('./control');
const passwordInput = require('./password-input');
const { requestPasswordReset } = control;
const { readNewPassword } = passwordInput;
async function main() {
  const [command, ...flags] = process.argv.slice(2);
  if (command !== 'reset-password' || (flags.length && (flags.length !== 1 || flags[0] !== '--password-stdin'))) {
    throw new Error('用法：anirss reset-password [--password-stdin]');
  }
  const socketPath = process.env.ANIRSS_PASSWORD_SOCKET;
  if (!socketPath) {throw new Error('此实例未启用容器终端重置，请使用离线重置');}
  const password = await readNewPassword({ fromStdin: flags[0] === '--password-stdin' });
  try {
    const { username } = await requestPasswordReset(socketPath, password);
    console.log(`管理员密码已重置（用户：${username}），已吊销旧会话。`);
  } catch (err) {
    if (err instanceof Error && 'code' in err && (err.code === 'ENOENT' || err.code === 'ECONNREFUSED')) {
      throw new Error('无法连接运行中的 AniRSS，请确认服务已启动，或使用离线重置');
    }
    throw err;
  }
}
main().catch((err) => {
  console.error(err.message);
  process.exitCode = 1;
});
