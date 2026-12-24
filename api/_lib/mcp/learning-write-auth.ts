import { timingSafeEqual } from 'node:crypto';
import type { AuthInfo } from '@modelcontextprotocol/server';

export function hasLearningWriteScope(ctx: { http?: { authInfo?: AuthInfo } }): boolean {
  return ctx.http?.authInfo?.scopes.includes('learning:write') ?? false;
}

export function requireLearningWriteScope(ctx: { http?: { authInfo?: AuthInfo } }): void {
  if (!hasLearningWriteScope(ctx)) {
    throw new Error('Forbidden: this tool requires the learning:write scope.');
  }
}

export async function verifyLearningWriteToken(
  _request: Request,
  bearerToken?: string,
  expectedToken = process.env.MCP_LEARNING_WRITE_TOKEN,
): Promise<AuthInfo | undefined> {
  if (!expectedToken || !bearerToken) return undefined;

  const supplied = Buffer.from(bearerToken, 'utf8');
  const expected = Buffer.from(expectedToken, 'utf8');
  if (supplied.length !== expected.length || !timingSafeEqual(supplied, expected)) {
    return undefined;
  }

  return {
    token: bearerToken,
    scopes: ['learning:write'],
    clientId: 'japanese-vocab-learning-writer',
    extra: { authMethod: 'static-bearer-token' },
  };
}
