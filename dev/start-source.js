'use strict';

const fs = require('node:fs');
const path = require('node:path');

if (Number(process.versions.node.split('.')[0]) < 24) {
  console.error('[anirss] 新版运行目录需要 Node.js 24 或更新版本。');
  process.exit(1);
}
const ROOT = path.resolve(__dirname, '..');
const runtime = path.join(ROOT, 'dist', 'source-runtime');
const required = ['.anirss-source-runtime', 'app/server/index.js', 'app/server/api.bundle.js', 'app/www/index.html'];
if (required.some((name) => !fs.existsSync(path.join(runtime, name))) ||
    fs.readFileSync(path.join(runtime, required[0]), 'utf8') !== 'AniRSS source runtime\n' ||
    fs.existsSync(path.join(runtime, 'app/server/native-api.js'))) {
  console.error('[anirss] 本机运行文件尚未构建，请先运行 npm run build:runtime。');
  process.exit(1);
}

// The staging directory is not a new data directory. Preserve the source
// deployment defaults and the original sibling-QBRSS migration candidate.
process.env.ANIRSS_DATA = process.env.ANIRSS_DATA || process.env.QBRSS_DATA || process.env.TRIM_PKGVAR || path.join(ROOT, 'data');
process.env.ANIRSS_LEGACY_SIBLING_DATA = path.join(ROOT, '..', 'qbrss', 'data');
require(path.join(runtime, 'app', 'server', 'index.js'));
