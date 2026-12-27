'use strict';

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { isBuiltin } = require('node:module');
const { execFileSync } = require('node:child_process');
const { build } = require('esbuild');

function notices(inputs) {
  const packages = new Set();
  for (const file of Object.keys(inputs)) {
    const dir = file.match(/^.*node_modules\/(?:@[^/]+\/)?[^/]+/)?.[0];
    if (dir) packages.add(dir);
    else if (!file.startsWith('server/pilot/') && file !== 'anirss:responses') throw new Error(`Unexpected bundle input: ${file}`);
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

const options = {
  write: false,
  bundle: true,
  platform: 'node',
  target: 'node24',
  format: 'cjs',
};

// 只注册路由，不监听端口。按实际交给 Fastify 的 schema 去重，内联联合类型的校验器。
async function compileResponses() {
  // 生成器有模块级 schema 编号。每次随临时入口独立加载，避免同进程构建串号。
  const source = await build({
    ...options,
    stdin: {
      contents: "export { createApp } from './server/pilot/api'; export { default as stringify } from 'fast-json-stringify';",
      resolveDir: process.cwd(),
    },
  });
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'anirss-responses-'));
  const entry = path.join(dir, 'api.cjs');
  const factories = new Map();
  let api;
  try {
    fs.writeFileSync(entry, source.outputFiles[0].contents, { flag: 'wx' });
    const { createApp, stringify } = require(entry);
    api = createApp({});
    api.setSerializerCompiler(({ schema }) => {
      const key = JSON.stringify(schema);
      if (!factories.has(key)) {
        const code = stringify(schema, { mode: 'standalone', inlineValidators: true });
        factories.set(key, `function () { const module = {};\n${code}\nreturn module.exports; }`);
      }
      return () => { throw new Error('Build-only route'); };
    });
    await api.ready();
  } finally {
    delete require.cache[entry];
    fs.rmSync(dir, { recursive: true, force: true });
    await api?.close();
  }
  const entries = [...factories].map(([key, factory]) => `[${JSON.stringify(key)}, ${factory}]`);
  return `export const compiledResponses = new Map([\n${entries.join(',\n')}\n]);`;
}

async function bundleServer(directory) {
  const contents = await compileResponses();
  const result = await build({
    ...options,
    entryPoints: ['server/pilot/api.ts'],
    metafile: true,
    minifyWhitespace: true,
    inject: ['anirss:responses'],
    plugins: [{
      name: 'responses',
      setup(builder) {
        builder.onResolve({ filter: /^anirss:responses$/ }, () => ({ namespace: 'anirss', path: 'responses' }));
        builder.onLoad({ filter: /.*/, namespace: 'anirss' }, () => ({ contents, resolveDir: process.cwd() }));
      },
    }],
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
  bundleServer(process.argv[2]).catch((error) => { console.error(error); process.exitCode = 1; });
}

module.exports = { bundleServer };
