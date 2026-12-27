'use strict';

const fs = require('node:fs');
const { createHash } = require('node:crypto');
const ts = require('typescript');
const { default: openapiTS, astToString } = require('openapi-typescript');
const { openapi } = require('./openapi');

const target = 'web/src/api.generated.d.ts';

async function generate() {
  const document = await openapi();
  // 约束变动不一定改变 TS 类型，也需要触发清单复核。
  const digest = createHash('sha256').update(JSON.stringify(document)).digest('hex');
  const nodes = await openapiTS(document, {
    transform(schema) {
      if (schema.format === 'binary') return ts.factory.createTypeReferenceNode('Blob');
    },
  });
  return [
    '// 由 npm run generate:api 生成，请勿手改。',
    `// OpenAPI SHA-256: ${digest}`,
    astToString(nodes).trimEnd(),
    '',
  ].join('\n');
}

async function main() {
  const expected = await generate();
  if (process.argv[2] === '--check') {
    const actual = fs.existsSync(target) ? fs.readFileSync(target, 'utf8').replaceAll('\r\n', '\n') : '';
    if (actual !== expected) throw new Error(`${target} 与接口定义不一致，请运行 npm run generate:api 并检查差异`);
  } else if (process.argv[2] === '--write') {
    fs.writeFileSync(target, expected);
  } else {
    throw new Error('请选择 --check 或 --write');
  }
}

main();
