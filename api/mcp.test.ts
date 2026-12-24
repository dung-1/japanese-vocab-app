import assert from 'node:assert/strict';
import test from 'node:test';
import route from './mcp';

async function rpc(id: number, method: string, params: Record<string, unknown> = {}) {
  const response = await route.fetch(new Request('https://example.test/api/mcp', {
    method: 'POST',
    headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream' },
    body: JSON.stringify({ jsonrpc: '2.0', id, method, params }),
  }));
  const body = await response.text();
  const message = body.match(/data: (.+)/)?.[1];
  assert.ok(message, `${method} should return an MCP message; received: ${body}`);
  return { response, payload: JSON.parse(message) as { result?: Record<string, unknown> } };
}

test('MCP endpoint initializes and lists only public read-only tools', async () => {
  const initialized = await rpc(1, 'initialize', {
    protocolVersion: '2025-03-26', capabilities: {}, clientInfo: { name: 'test-client', version: '1.0.0' },
  });
  assert.equal(initialized.response.status, 200);
const serverInfo = initialized.payload.result?.["serverInfo"] as
  | Record<string, unknown>
  | undefined;

assert.equal(serverInfo?.["name"], "japanese-vocab-public");
  const listed = await rpc(2, 'tools/list');
  const tools = listed.payload.result?.["tools"] as Array<{ name: string; annotations?: { readOnlyHint?: boolean } }>;
  assert.equal(tools.length, 9);
  assert.ok(tools.every((tool) => tool.annotations?.readOnlyHint === true));
  assert.equal(tools.some((tool) => /save|update|delete|progress/i.test(tool.name)), false);
});
  
test('MCP search tool returns a vocabulary result', async () => {
  const called = await rpc(3, 'tools/call', {
    name: 'search_vocabulary', arguments: { query: '節約', level: 'N3', limit: 5 },
  });
  const content = called.payload.result?.["content"] as Array<{ text?: string }>;
  assert.ok(content[0]?.text?.includes('節約'));
});

test('MCP publishes catalog resource and N2 review prompt', async () => {
  const resources = await rpc(4, 'resources/list');
  const resourceList = resources.payload.result?.["resources"] as Array<{ uri: string }>;
  assert.ok(resourceList.some((resource) => resource.uri === 'jvocab://catalog'));

  const prompts = await rpc(5, 'prompts/list');
  const promptList = prompts.payload.result?.["prompts"]     as Array<{ name: string }>;
  assert.ok(promptList.some((prompt) => prompt.name === 'n2_daily_review'));
});
