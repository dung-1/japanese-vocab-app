import assert from 'node:assert/strict';
import test from 'node:test';
import type { AuthInfo } from '@modelcontextprotocol/server';
import {
  hasLearningWriteScope,
  requireLearningWriteScope,
  verifyLearningWriteToken,
} from './learning-write-auth';

test('does not authenticate when the token is missing', async () => {
  assert.equal(await verifyLearningWriteToken(new Request('https://example.test/mcp'), undefined, 'secret'), undefined);
});

test('does not authenticate when the configured secret is missing', async () => {
  assert.equal(await verifyLearningWriteToken(new Request('https://example.test/mcp'), 'secret', undefined), undefined);
});

test('rejects an incorrect token, including a different-length token', async () => {
  const request = new Request('https://example.test/mcp');
  assert.equal(await verifyLearningWriteToken(request, 'wrong', 'secret'), undefined);
  assert.equal(await verifyLearningWriteToken(request, 'secret-longer', 'secret'), undefined);
});

test('grants only the learning:write scope to the exact configured token', async () => {
  const result = await verifyLearningWriteToken(
    new Request('https://example.test/mcp'),
    'secret',
    'secret',
  );
  assert.deepEqual(result?.scopes, ['learning:write']);
  assert.equal(result?.clientId, 'japanese-vocab-learning-writer');
});

test('scope guard rejects anonymous and read-only contexts', () => {
  assert.equal(hasLearningWriteScope({}), false);
  assert.throws(() => requireLearningWriteScope({}), /Forbidden/);
});

test('scope guard accepts a context with learning:write', () => {
  const ctx = { http: { authInfo: { token: 'secret', scopes: ['learning:write'] } as AuthInfo } };
  assert.equal(hasLearningWriteScope(ctx), true);
  assert.doesNotThrow(() => requireLearningWriteScope(ctx));
});

test('scope guard does not accept an unrelated scope', () => {
  const ctx = { http: { authInfo: { token: 'secret', scopes: ['profile:read'] } as AuthInfo } };
  assert.equal(hasLearningWriteScope(ctx), false);
  assert.throws(() => requireLearningWriteScope(ctx), /Forbidden/);
});
