'use strict';

const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');
const { ESLint } = require('eslint');

const header = '// Generated from server/src/ by npm run build:server. Do not edit.\n';
const target = path.resolve('app/server');

// 容器直接执行 CLI，生成标记只能放在解释器声明之后。
function headerOffset(text) {
  return text.startsWith('#!') ? text.indexOf('\n') + 1 : 0;
}

function isGenerated(text) {
  return text.startsWith(header, headerOffset(text));
}

async function main() {
  const args = process.argv.slice(2);
  if (args.length > 1 || (args.length && !['--write', '--list'].includes(args[0]))) {
    throw new Error('Usage: node dev/build-server.js [--write|--list]');
  }
  const config = ts.getParsedCommandLineOfConfigFile(path.resolve('server/tsconfig.json'), {}, {
    ...ts.sys,
    onUnRecoverableConfigFileDiagnostic(error) {
      throw new Error(ts.flattenDiagnosticMessageText(error.messageText, '\n'));
    },
  });
  const program = ts.createProgram(config.fileNames, config.options);
  const outputs = new Map();
  const result = program.emit(undefined, (file, text) => {
    const relative = path.relative(config.options.outDir, file);
    if (relative.startsWith('..') || path.isAbsolute(relative) || !relative.endsWith('.js')) {
      throw new Error(`Unexpected server output: ${file}`);
    }
    const offset = headerOffset(text);
    outputs.set(path.join(target, relative), text.slice(0, offset) + header + text.slice(offset));
  });
  const errors = [...config.errors, ...result.diagnostics];
  if (errors.length || result.emitSkipped) {
    throw new Error(ts.formatDiagnostics(errors, {
      getCurrentDirectory: process.cwd,
      getCanonicalFileName: (name) => name,
      getNewLine: () => '\n',
    }));
  }

  const eslint = new ESLint({ fix: true });
  const changes = new Map();
  for (const [filePath, text] of outputs) {
    const [report] = await eslint.lintText(text, { filePath });
    if (report.errorCount) throw new Error(`${filePath}: ${JSON.stringify(report.messages)}`);
    const current = fs.existsSync(filePath) ? fs.readFileSync(filePath, 'utf8') : null;
    if (current !== null && !isGenerated(current)) {
      throw new Error(`Refusing to overwrite handwritten file: ${filePath}`);
    }
    const code = report.output ?? text;
    if (current !== code) changes.set(filePath, code);
  }
  for (const file of fs.readdirSync(target, { recursive: true })) {
    const full = path.join(target, file);
    if (file.endsWith('.js') && !outputs.has(full) && isGenerated(fs.readFileSync(full, 'utf8'))) {
      throw new Error(`Generated file has no TypeScript source: ${file}`);
    }
  }
  if (changes.size && args[0] !== '--write') {
    throw new Error(`Run npm run build:server to update: ${[...changes.keys()].join(', ')}`);
  }
  if (args[0] === '--list') {
    // 仅在仓库产物与编译结果一致时提供清单，打包不得顺带改写工作区。
    const files = [...outputs.keys()].map((file) => path.relative(target, file).split(path.sep).join('/'));
    console.log(JSON.stringify(files.sort()));
    return;
  }
  for (const [file, code] of changes) {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, code);
  }
}

main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
