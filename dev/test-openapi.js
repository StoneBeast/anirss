'use strict';

const assert = require('node:assert/strict');
const { openapi } = require('./openapi');

async function verify() {
  const { paths, components } = await openapi();
  const counts = {};
  const bodyModes = {};
  for (const [url, operations] of Object.entries(paths)) {
    assert.ok(url.startsWith('/api/') && !url.includes(':'), url);
    for (const [verb, operation] of Object.entries(operations)) {
      counts[verb] = (counts[verb] ?? 0) + 1;
      const names = [...url.matchAll(/\{([^}]+)\}/g)].map((match) => match[1]);
      assert.deepEqual((operation.parameters ?? []).filter((p) => p.in === 'path'), names.map((name) => ({
        name, in: 'path', required: true, schema: { type: 'string' },
      })));
      const params = operation.parameters ?? [];
      assert.equal(new Set(params.map((p) => `${p.in} ${p.name}`)).size, params.length);
      assert.ok(Array.isArray(operation.security));
      const pathKey = `${verb.toUpperCase()} ${url}`;
      const publicWrites = ['POST /api/auth/setup', 'POST /api/auth/login', 'POST /api/auth/recover', 'POST /api/auth/bypass'];
      if (pathKey === 'GET /api/health') assert.deepEqual(operation.security, []);
      else if (pathKey === 'GET /api/auth/status') assert.deepEqual(operation.security, [{}, { sessionCookie: [] }]);
      else if (publicWrites.includes(pathKey)) assert.deepEqual(operation.security, [{ preCsrfCookie: [], csrfHeader: [] }]);
      else {
        assert.deepEqual(operation.security, [verb === 'get' ? { sessionCookie: [] } : { sessionCookie: [], csrfHeader: [] }]);
        assert.ok(operation.responses[401] && operation.responses[503]);
        if (verb !== 'get') assert.ok(operation.responses[403]);
      }

      assert.ok(operation.responses.default);
      const mode = operation['x-body-mode'];
      assert.ok(['json', 'ignored', 'none'].includes(mode), `${verb} ${url}`);
      const countKey = mode === 'json' ? operation['x-max-body-bytes'] : mode;
      bodyModes[countKey] = (bodyModes[countKey] || 0) + 1;
      if (operation['x-body-mode'] === 'json') {
        assert.ok(operation['x-max-body-bytes'] > 0);
        assert.equal(operation.requestBody.content['application/json'].schema.type, 'object');
        assert.ok(operation.responses[400] && operation.responses[413]);
      } else assert.equal(operation.requestBody, undefined);
      for (const [code, response] of Object.entries(operation.responses)) {
        assert.ok(response.description);
        if (code === '304') assert.equal(response.content, undefined);
        else assert.ok(Object.values(response.content).every((entry) => entry.schema.type || entry.schema.anyOf || entry.schema.$ref === '#/components/schemas/ApiError'));
      }
    }
  }
  assert.deepEqual(counts, { get: 17, post: 42, put: 11, delete: 6 });
  assert.deepEqual(bodyModes, { 4096: 6, 16384: 1, 2097152: 29, 12582912: 4, 67108864: 1, none: 17, ignored: 18 });
  for (const url of ['/api/extras/upload', '/api/import', '/api/media-library/subtitles/preview', '/api/media-library/subtitles/apply']) {
    assert.equal(paths[url].post['x-max-body-bytes'], 12 * 1024 * 1024);
  }
  assert.equal(paths['/api/extras/{id}/subs/upload'].post['x-max-body-bytes'], 64 * 1024 * 1024);
  for (const url of ['/api/media-library/apply', '/api/media-library/rename/apply', '/api/media-library/subtitles/apply']) {
    const schema = paths[url].post.requestBody.content['application/json'].schema;
    assert.ok(schema.required.includes('token'));
    assert.ok(paths[url].post.responses[409]);
  }
  const imported = paths['/api/import'].post.requestBody.content['application/json'].schema;
  assert.ok(imported.properties.data.properties.subs);
  for (const fields of [imported.properties, imported.properties.data.properties]) {
    assert.equal(fields.hardlink.properties.renamePattern.deprecated, true);
    assert.match(fields.hardlink.properties.renamePattern.description, /忽略.*默认/);
  }
  assert.equal(paths['/api/hardlink'].put.requestBody.content['application/json'].schema.properties.renamePattern.deprecated, undefined);
  assert.match(paths['/api/search'].get.responses[404].description, /SEARCH_EMPTY/);
  assert.match(paths['/api/preview'].post.requestBody.content['application/json'].schema.properties.ignoreCase.description, /仅布尔 false/);

  assert.equal(paths['/api/export'].get.responses[200].headers['Content-Disposition'].schema.type, 'string');
  assert.ok(paths['/api/image'].get.responses[200].headers['Content-Security-Policy']);

  assert.deepEqual(Object.keys(paths['/api/state'].get.responses).filter((code) => /^(?:2\d\d|304)$/.test(code)), ['200', '304']);
  assert.equal(components.securitySchemes.sessionCookie.name, 'anirss_next_sid');
  assert.equal(components.securitySchemes.preCsrfCookie.name, 'anirss_next_csrf');
  assert.deepEqual(components.schemas.ApiError.required, ['error', 'code']);
  assert.deepEqual(paths['/api/health'].get.security, []);
  assert.deepEqual(paths['/api/auth/status'].get.security, [{}, { sessionCookie: [] }]);
  assert.deepEqual(paths['/api/auth/login'].post.security, [{ preCsrfCookie: [], csrfHeader: [] }]);
  assert.deepEqual(paths['/api/qb/status'].get.security, [{ sessionCookie: [] }]);
  assert.deepEqual(paths['/api/auth/password'].put.security, [{ sessionCookie: [], csrfHeader: [] }]);
  assert.equal(paths['/api/auth/security'].put['x-max-body-bytes'], 16384);
  assert.equal(paths['/api/auth/login'].post['x-max-body-bytes'], 4096);
  assert.equal(paths['/api/auth/bypass'].post['x-body-mode'], 'ignored');
  assert.equal(paths['/api/auth/logout'].post['x-body-mode'], 'ignored');
  assert.ok(paths['/api/auth/login'].post.responses[200].headers['Set-Cookie']);
  assert.ok(paths['/api/auth/login'].post.responses[429].headers['Retry-After']);
  assert.ok(paths['/api/state'].get.responses[304].headers.ETag);
  assert.deepEqual(paths['/api/search'].get.parameters.filter((p) => p.in === 'query').map((p) => p.name), ['q', 'baseId', 'limit', 'phase']);
  assert.deepEqual(Object.keys(paths['/api/subs/{id}']).sort(), ['delete', 'put']);
  for (const url of ['/api/cover/{id}', '/api/image']) {
    const { content } = paths[url].get.responses[200];
    assert.equal(content['image/*'].schema.format, 'binary');
    assert.equal(content['application/octet-stream'].schema.format, 'binary');
  }
  const toggle = paths['/api/subs/{id}/toggle'].post;
  assert.equal(toggle['x-max-body-bytes'], 2 * 1024 * 1024);
  assert.ok(toggle.requestBody.content['application/json'].schema.properties.enabled);
  assert.equal(toggle.requestBody.content['application/json'].schema.required, undefined);
  assert.equal(paths['/api/subs/{id}/skip-item'].put.requestBody.required, true);
  assert.deepEqual(paths['/api/subs/{id}/skip-item'].put.requestBody.content['application/json'].schema.required, ['key', 'skipped']);
  const extraDelete = paths['/api/extras/{id}'].delete;
  assert.equal(extraDelete['x-body-mode'], 'ignored');
  assert.deepEqual(extraDelete.parameters.filter((p) => p.in === 'query').map((p) => p.name), ['deleteTorrent', 'deleteFiles']);
  assert.equal(extraDelete.requestBody, undefined);
  assert.equal(paths['/api/updates/check'].post['x-body-mode'], 'ignored');
  assert.ok(paths['/api/bases/{id}'].delete.responses[409]);
  assert.ok(paths['/api/qb/config'].put.requestBody.content['application/json'].schema.properties.password.writeOnly);
  assert.ok(paths['/api/proxy/test'].post.requestBody.content['application/json'].schema.properties.proxy.properties.password.writeOnly);
  assert.ok(paths['/api/auth/setup'].post.responses[201]);
  assert.ok(paths['/api/check-all'].post.responses[202]);
  assert.ok(paths['/api/updates/check'].post.responses[502]);
}

verify();
