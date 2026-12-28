'use strict';

const { spawnSync } = require('node:child_process');

function pythonCommand(env = process.env, probe = spawnSync) {
  const candidates = env.ANIRSS_PYTHON ? [env.ANIRSS_PYTHON] : ['python3', 'python'];
  for (const candidate of candidates) {
    const result = probe(candidate, ['-c', 'import sys; sys.exit(0 if sys.version_info >= (3, 12) else 1)'], {
      env, stdio: 'ignore', timeout: 5000, windowsHide: true,
    });
    if (result.status === 0) return candidate;
  }
  throw new Error('找不到 Python 3.12 或更新版本；请安装 python3 / python，或设置 ANIRSS_PYTHON 指定解释器。');
}

module.exports = { pythonCommand };
