'use strict';

const assert = require('node:assert/strict');
const diagnostics = require('node:diagnostics_channel');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { STATUS_CODES } = require('node:http');
const { bundleServer } = require('./bundle-server');
const { contracts, describeContract, securitySchemes, errorSchema } = require('./openapi-contracts');

// 只在离线构建进程中观察 Fastify 注册，不监听端口，不加载应用数据。
async function collectRoutes() {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'anirss-openapi-'));
  const routes = [];
  const channel = diagnostics.channel('fastify.initialization');
  const observe = ({ fastify }) => {
    fastify.addHook('onRoute', ({ method, url, schema }) => {
      assert.deepEqual(Object.keys(schema || {}), ['response'], 'Runtime schema must remain response-only');
      routes.push({ method, url, response: schema?.response });
    });
  };
  let api;
  try {
    await bundleServer(directory);
    const { createApp } = require(path.join(directory, 'api.bundle.js'));
    channel.subscribe(observe);
    try {
      api = createApp({});
    } finally {
      channel.unsubscribe(observe);
    }
    await api.ready();
    return routes;
  } finally {
    try {
      await api?.close();
    } finally {
      fs.rmSync(directory, { recursive: true, force: true });
    }
  }
}

function describeResponse(code, schema) {
  const description = STATUS_CODES[code];
  if (code === '304') return { description };
  const content = schema.format === 'binary'
    ? { 'image/*': { schema }, 'application/octet-stream': { schema } }
    : { 'application/json': { schema } };
  return { description, content };
}

async function openapi() {
  const routes = await collectRoutes();
  assert.equal(routes.length, 76, '请核对 Next 接口数量和响应清单');
  assert.equal(Object.keys(contracts).length, routes.length, '离线请求契约数与实际注册不一致');
  const paths = {};
  for (const { method, url, response } of routes) {
    const parameters = [];
    const key = url.replace(/:([a-zA-Z0-9_]+)/g, (_, name) => {
      parameters.push({ name, in: 'path', required: true, schema: { type: 'string' } });
      return `{${name}}`;
    });
    const item = paths[key] ??= {};
    const verb = method.toLowerCase();
    assert.ok(!item[verb], `重复路由 ${method} ${url}`);
    assert.ok(Object.keys(response ?? {}).some((code) => /^2\d\d$/.test(code)), `缺少成功响应 ${method} ${url}`);
    const responses = {};
    for (const [code, schema] of Object.entries(response)) responses[code] = describeResponse(code, schema);
    item[verb] = parameters.length ? { parameters, responses } : { responses };
    describeContract(method, key, item[verb]);
  }
  return {
    openapi: '3.1.0',
    info: {
      title: 'AniRSS Next API', version: '2.0.0',
      description: '离线描述全部 Next 路由的输入、响应、鉴权、字节上限和通用错误；常用输入类型不限制旧业务的兼容转换，不启用 Fastify 请求 Schema 校验。',
    },
    components: { securitySchemes, schemas: { ApiError: errorSchema } },
    paths: Object.fromEntries(Object.keys(paths).sort().map((key) => [key, paths[key]])),
  };
}

if (require.main === module) {
  openapi().then((document) => {
    fs.mkdirSync('dist', { recursive: true });
    fs.writeFileSync('dist/openapi.json', `${JSON.stringify(document, null, 2)}\n`);
  });
}

module.exports = { openapi };
