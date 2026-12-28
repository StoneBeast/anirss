'use strict';

const { spawnSync } = require('node:child_process');
const { pythonCommand } = require('./python-command');

try {
  const result = spawnSync(pythonCommand(), process.argv.slice(2), { stdio: 'inherit' });
  if (result.error) throw result.error;
  process.exitCode = result.status ?? 1;
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
