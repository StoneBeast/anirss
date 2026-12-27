'use strict';

const assert = require('node:assert/strict');
const { openapi } = require('./openapi');

async function verify() {
  const { paths } = await openapi();
  const counts = {};
  for (const [url, operations] of Object.entries(paths)) {
    assert.ok(url.startsWith('/api/') && !url.includes(':'), url);
    for (const [verb, operation] of Object.entries(operations)) {
      counts[verb] = (counts[verb] ?? 0) + 1;
      const names = [...url.matchAll(/\{([^}]+)\}/g)].map((match) => match[1]);
      assert.deepEqual(operation.parameters ?? [], names.map((name) => ({
        name, in: 'path', required: true, schema: { type: 'string' },
      })));
      for (const [code, response] of Object.entries(operation.responses)) {
        assert.ok(response.description);
        if (code === '304') assert.equal(response.content, undefined);
        else assert.ok(Object.values(response.content).every((entry) => entry.schema.type || entry.schema.anyOf));
      }
    }
  }
  assert.deepEqual(counts, { get: 17, post: 42, put: 11, delete: 6 });
  assert.deepEqual(Object.keys(paths['/api/state'].get.responses), ['200', '304']);
  assert.deepEqual(Object.keys(paths['/api/subs/{id}']).sort(), ['delete', 'put']);
  for (const url of ['/api/cover/{id}', '/api/image']) {
    const { content } = paths[url].get.responses[200];
    assert.equal(content['image/*'].schema.format, 'binary');
    assert.equal(content['application/octet-stream'].schema.format, 'binary');
  }
  assert.ok(paths['/api/auth/setup'].post.responses[201]);
  assert.ok(paths['/api/check-all'].post.responses[202]);
  assert.ok(paths['/api/updates/check'].post.responses[502]);
}

verify();
