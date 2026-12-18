'use strict';

const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');
const { ESLint } = require('eslint');

const header = '// Generated from server/src/ by npm run build:server. Do not edit.\n';
const target = path.resolve('app/server');

async function main() {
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
    outputs.set(path.join(target, relative), header + text);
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
    if (current !== null && !current.startsWith(header)) {
      throw new Error(`Refusing to overwrite handwritten file: ${filePath}`);
    }
    const code = report.output ?? text;
    if (current !== code) changes.set(filePath, code);
  }
  for (const file of fs.readdirSync(target, { recursive: true })) {
    const full = path.join(target, file);
    if (file.endsWith('.js') && !outputs.has(full) && fs.readFileSync(full, 'utf8').startsWith(header)) {
      throw new Error(`Generated file has no TypeScript source: ${file}`);
    }
  }
  if (changes.size && !process.argv.includes('--write')) {
    throw new Error(`Run npm run build:server to update: ${[...changes.keys()].join(', ')}`);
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
