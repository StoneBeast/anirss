'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { isBuiltin } = require('node:module');
const { execFileSync } = require('node:child_process');

function notices(inputs) {
  const packages = new Set();
  for (const file of Object.keys(inputs)) {
    const dir = file.match(/^.*node_modules\/(?:@[^/]+\/)?[^/]+/)?.[0];
    if (dir) packages.add(dir);
    else if (!file.startsWith('server/pilot/')) throw new Error(`Unexpected bundle input: ${file}`);
  }
  return [...packages].sort().map((dir) => {
    const pkg = JSON.parse(fs.readFileSync(path.join(dir, 'package.json'), 'utf8'));
    const files = fs.readdirSync(dir).filter((name) => /^(licen[cs]e|notice)/i.test(name));
    const texts = files.map((name) => fs.readFileSync(path.join(dir, name), 'utf8'));
    if (!texts.length && pkg.name === 'abstract-logging' && pkg.license === 'MIT') {
      const mit = fs.readFileSync('LICENSE', 'utf8').split('Permission is hereby granted')[1];
      if (!mit) throw new Error('Missing MIT license text');
      texts.push(`Copyright (c) ${pkg.author}\n\nPermission is hereby granted${mit}`);
    }
    if (!texts.length) throw new Error(`Missing license: ${dir}`);
    return [`${pkg.name}@${pkg.version} (${pkg.license})`, ...texts].join('\n');
  }).join('\n\n');
}

function bundleServer(directory) {
  const result = require('esbuild').buildSync({
    entryPoints: ['server/pilot/api.ts'],
    write: false,
    bundle: true,
    metafile: true,
    platform: 'node',
    target: 'node24',
    format: 'cjs',
  });
  for (const output of Object.values(result.metafile.outputs)) {
    for (const item of output.imports) {
      if (!isBuiltin(item.path)) throw new Error(`External dependency: ${item.path}`);
    }
  }
  fs.writeFileSync(path.join(directory, 'THIRD-PARTY.txt'), notices(result.metafile.inputs), { flag: 'wx' });
  fs.writeFileSync(path.join(directory, 'api.bundle.js'), result.outputFiles[0].contents, { flag: 'wx' });
}

if (require.main === module) {
  execFileSync(process.execPath, [require.resolve('typescript/bin/tsc'), '-p', 'server/pilot'], { stdio: 'inherit' });
  bundleServer(process.argv[2]);
}

module.exports = { bundleServer };
