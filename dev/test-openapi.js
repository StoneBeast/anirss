'use strict';

const assert = require('node:assert/strict');
const { openapi } = require('./openapi');

async function verify() {
  const { paths, components } = await openapi();
  const counts = {};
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
      assert.ok(operation.responses.default);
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
  assert.deepEqual(Object.keys(paths['/api/state'].get.responses).filter((code) => /^(?:2\d\d|304)$/.test(code)), ['200', '304']);
  assert.equal(components.securitySchemes.sessionCookie.name, 'anirss_next_sid');
  assert.equal(components.securitySchemes.preCsrfCookie.name, 'anirss_next_csrf');
  assert.deepEqual(components.schemas.ApiError.required, ['error', 'code']);
  assert.deepEqual(paths['/api/health'].get.security, []);
  assert.deepEqual(paths['/api/auth/status'].get.security, []);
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
