// Generated from server/src/ by npm run build:server. Do not edit.
'use strict';
Object.defineProperty(exports, '__esModule', { value: true });
exports.runOfflineResetAuth = runOfflineResetAuth;
const fs = require('node:fs');
const path = require('node:path');
const passwordInput = require('./password-input');
const { readNewPassword } = passwordInput;
async function runOfflineResetAuth(argv, auth) {
  let username = '';
  let passwordFile = '';
  let fromStdin = false;
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--username' && argv[i + 1]) {username = argv[++i];} else if (a === '--password-file' && argv[i + 1]) {passwordFile = argv[++i];} else if (a === '--password-stdin') {fromStdin = true;}
  }
  let newPassword = '';
  if (passwordFile) {
    const resolved = path.resolve(passwordFile);
    if (!fs.existsSync(resolved)) {
      throw new Error(`密码文件不存在：${resolved}`);
    }
    const st = fs.statSync(resolved);
    if (!st.isFile()) {throw new Error(`路径不是普通文件：${resolved}`);}
    if (process.platform !== 'win32' && (st.mode & 0o077) !== 0) {
      throw new Error(`密码文件权限过于宽松，请先执行 chmod 600 ${resolved}`);
    }
    newPassword = fs.readFileSync(resolved, 'utf8').split(/\r?\n/)[0];
  } else {
    newPassword = await readNewPassword({ fromStdin });
  }
  const out = await auth.resetPassword(newPassword, { username, source: '离线命令行' });
  console.log(`[anirss] 管理员密码已重置（用户：${out.username}），已吊销全部旧会话，现有追番、媒体库与已加密凭据保持不变。`);
}
