import { timingSafeEqual } from 'node:crypto';
import type { AuthInfo } from '@modelcontextprotocol/server';
import { createMcpHandler, withMcpAuth } from 'mcp-handler';
import { z } from 'zod4';
import {
  getLearningCatalog,
  getLesson,
  searchLearningData,
  type LearningDataset,
} from './_lib/mcp/learning-data';
import { insertLearningEntry } from './_lib/mcp/insert-learning-entry';

const levelSchema = z.enum(['N2', 'N3', 'N4', 'N5', 'N6']);
const datasetDescriptions: Record<LearningDataset, string> = {
  vocabulary: 'Từ vựng tiếng Nhật, gồm kanji, hiragana, Hán Việt và nghĩa tiếng Việt.',
  grammar: 'Ngữ pháp tiếng Nhật, gồm mẫu câu, ý nghĩa, cách kết hợp, sắc thái và ví dụ.',
  kanji: 'Kanji và từ ví dụ, gồm âm Hán, nghĩa, onyomi, kunyomi, mẹo nhớ và từ ghép.',
  adverb: 'Phó từ tiếng Nhật, gồm cách đọc, nghĩa tiếng Việt và câu ví dụ.',
};

const vocabularyLevelSchema = z.enum(['N2', 'N3', 'N4', 'N5', 'N6']);
const grammarLevelSchema = z.enum(['N2', 'N3']);
const kanjiLevelSchema = z.enum(['N2', 'N3', 'N4']);
const adverbLevelSchema = z.literal('N3');

function textResult(value: unknown) {
  return { content: [{ type: 'text' as const, text: JSON.stringify(value, null, 2) }] };
}

function errorResult(error: unknown) {
  const message = error instanceof Error ? error.message : 'Unknown learning write error.';
  return {
    isError: true as const,
    content: [{ type: 'text' as const, text: JSON.stringify({ success: false, error: message }) }],
  };
}

function hasLearningWriteScope(ctx: { http?: { authInfo?: AuthInfo } }): boolean {
  return ctx.http?.authInfo?.scopes.includes('learning:write') ?? false;
}

function requireLearningWriteScope(ctx: { http?: { authInfo?: AuthInfo } }) {
  if (!hasLearningWriteScope(ctx)) {
    throw new Error('Forbidden: this tool requires the learning:write scope.');
  }
}

async function runInsert(
  ctx: { http?: { authInfo?: AuthInfo } },
  input: Parameters<typeof insertLearningEntry>[0],
) {
  try {
    requireLearningWriteScope(ctx);
    const result = await insertLearningEntry({
      ...input,
      source: ctx.http?.authInfo?.clientId
        ? `mcp:${ctx.http.authInfo.clientId}`
        : 'mcp',
    });
    return textResult({ success: true, action: 'inserted', ...result });
  } catch (error) {
    return errorResult(error);
  }
}

const handler = createMcpHandler((server) => {
  server.registerTool(
    'get_learning_catalog',
    {
      title: 'Danh mục học tiếng Nhật',
      description: 'Liệt kê cấp độ, số bài và số mục dữ liệu hiện có trong ứng dụng Japanese Vocab.',
      inputSchema: z.object({}),
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    async () => textResult(getLearningCatalog()),
  );

  server.registerTool(
    'search_vocabulary',
    {
      title: 'Tìm từ vựng',
      description: `${datasetDescriptions.vocabulary} Tìm theo kanji, hiragana, Hán Việt hoặc nghĩa tiếng Việt.`,
      inputSchema: z.object({ query: z.string().trim().min(1).max(100), level: levelSchema.optional(), limit: z.number().int().min(1).max(50).default(20) }),
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    async ({ query, level, limit }) => textResult(searchLearningData('vocabulary', query, level, limit)),
  );

  server.registerTool(
    'get_vocabulary_lesson',
    {
      title: 'Lấy bài từ vựng',
      description: 'Lấy toàn bộ từ vựng trong một bài học theo cấp độ N2–N6.',
      inputSchema: z.object({ level: levelSchema, lesson: z.number().int().min(1) }),
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    async ({ level, lesson }) => textResult(getLesson('vocabulary', level, lesson)),
  );

  server.registerTool(
    'search_grammar',
    {
      title: 'Tìm ngữ pháp',
      description: `${datasetDescriptions.grammar} Tìm theo mẫu ngữ pháp, ý nghĩa, công thức hoặc ví dụ. Dữ liệu hiện có ở N2 và N3.`,
      inputSchema: z.object({ query: z.string().trim().min(1).max(100), level: grammarLevelSchema.optional(), limit: z.number().int().min(1).max(50).default(20) }),
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    async ({ query, level, limit }) => textResult(searchLearningData('grammar', query, level, limit)),
  );

  server.registerTool(
    'get_grammar_lesson',
    {
      title: 'Lấy bài ngữ pháp',
      description: 'Lấy toàn bộ mẫu ngữ pháp trong một bài N2 hoặc N3.',
      inputSchema: z.object({ level: grammarLevelSchema, lesson: z.number().int().min(1) }),
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    async ({ level, lesson }) => textResult(getLesson('grammar', level, lesson)),
  );

  server.registerTool(
    'search_kanji',
    {
      title: 'Tìm kanji',
      description: `${datasetDescriptions.kanji} Tìm theo chữ kanji, âm Hán, nghĩa, onyomi, kunyomi hoặc từ ví dụ.`,
      inputSchema: z.object({ query: z.string().trim().min(1).max(100), level: kanjiLevelSchema.optional(), limit: z.number().int().min(1).max(50).default(20) }),
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    async ({ query, level, limit }) => textResult(searchLearningData('kanji', query, level, limit)),
  );

  server.registerTool(
    'get_kanji_lesson',
    {
      title: 'Lấy bài kanji',
      description: 'Lấy toàn bộ kanji và từ ví dụ trong một bài N2, N3 hoặc N4.',
      inputSchema: z.object({ level: kanjiLevelSchema, lesson: z.number().int().min(1) }),
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    async ({ level, lesson }) => textResult(getLesson('kanji', level, lesson)),
  );

  server.registerTool(
    'search_adverb',
    {
      title: 'Tìm phó từ',
      description: `${datasetDescriptions.adverb} Tìm theo từ, cách đọc hoặc nghĩa. Dữ liệu hiện có ở N3.`,
      inputSchema: z.object({ query: z.string().trim().min(1).max(100), level: adverbLevelSchema.optional(), limit: z.number().int().min(1).max(50).default(20) }),
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    async ({ query, level, limit }) => textResult(searchLearningData('adverb', query, level, limit)),
  );

  server.registerTool(
    'get_adverb_lesson',
    {
      title: 'Lấy bài phó từ',
      description: 'Lấy toàn bộ phó từ trong một bài N3.',
      inputSchema: z.object({ level: adverbLevelSchema, lesson: z.number().int().min(1) }),
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    async ({ level, lesson }) => textResult(getLesson('adverb', level, lesson)),
  );

  // Write tools are individually protected by learning:write. The outer
  // authorization wrapper is optional so anonymous read-only MCP calls remain
  // available and existing integrations are not forced to authenticate.
  server.registerTool(
    'add_vocabulary_entry',
    {
      title: 'Thêm từ vựng vào bài',
      description: 'Thêm một từ vựng mới vào đúng bài từ vựng. Chỉ thêm mới; không sửa hoặc xóa dữ liệu hiện có. Yêu cầu scope learning:write.',
      inputSchema: z.object({ level: vocabularyLevelSchema, lesson: z.number().int().min(1), entry: z.unknown() }),
      annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: false },
    },
    async ({ level, lesson, entry }, ctx) => runInsert(ctx, { dataset: 'vocabulary', level, lesson, entry }),
  );

  server.registerTool(
    'add_grammar_entry',
    {
      title: 'Thêm ngữ pháp vào bài',
      description: 'Thêm một mẫu ngữ pháp mới vào đúng bài N2 hoặc N3. Chỉ thêm mới; không sửa hoặc xóa dữ liệu hiện có. Yêu cầu scope learning:write.',
      inputSchema: z.object({ level: grammarLevelSchema, lesson: z.number().int().min(1), entry: z.unknown() }),
      annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: false },
    },
    async ({ level, lesson, entry }, ctx) => runInsert(ctx, { dataset: 'grammar', level, lesson, entry }),
  );

  server.registerTool(
    'add_kanji_entry',
    {
      title: 'Thêm kanji vào bài',
      description: 'Thêm một kanji mới vào đúng bài N2, N3 hoặc N4. Chỉ thêm mới; không sửa hoặc xóa dữ liệu hiện có. Yêu cầu scope learning:write.',
      inputSchema: z.object({ level: kanjiLevelSchema, lesson: z.number().int().min(1), entry: z.unknown() }),
      annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: false },
    },
    async ({ level, lesson, entry }, ctx) => runInsert(ctx, { dataset: 'kanji', level, lesson, entry }),
  );

  server.registerTool(
    'add_adverb_entry',
    {
      title: 'Thêm phó từ vào bài',
      description: 'Thêm một phó từ mới vào đúng bài N3. Chỉ thêm mới; không sửa hoặc xóa dữ liệu hiện có. Yêu cầu scope learning:write.',
      inputSchema: z.object({ level: adverbLevelSchema, lesson: z.number().int().min(1), entry: z.unknown() }),
      annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: false },
    },
    async ({ level, lesson, entry }, ctx) => runInsert(ctx, { dataset: 'adverb', level, lesson, entry }),
  );

  server.registerResource(
    'learning-catalog',
    'jvocab://catalog',
    { title: 'Danh mục dữ liệu học tiếng Nhật', description: 'Các cấp độ và số bài của từ vựng, ngữ pháp, kanji và phó từ.', mimeType: 'application/json' },
    async (uri) => ({ contents: [{ uri: uri.href, mimeType: 'application/json', text: JSON.stringify(getLearningCatalog(), null, 2) }] }),
  );

  server.registerPrompt(
    'n2_daily_review',
    {
      title: 'Ôn tập N2 hằng ngày',
      description: 'Tạo một phiên ôn tập JLPT N2 dựa trên dữ liệu từ vựng, ngữ pháp và kanji của ứng dụng.',
      argsSchema: z.object({ focus: z.string().max(100).optional() }),
    },
    async ({ focus }) => ({
      messages: [{
        role: 'user',
        content: {
          type: 'text',
          text: `Hãy tạo phiên ôn tập JLPT N2 bằng tiếng Việt. Ưu tiên dữ liệu có trong Japanese Vocab; giải thích rõ đáp án và lỗi sai. ${focus ? `Trọng tâm hôm nay: ${focus}.` : 'Phân bổ từ vựng, ngữ pháp và kanji cân đối.'}`,
        },
      }],
    }),
  );
}, { serverInfo: { name: 'japanese-vocab-public', version: '1.0.0' } });

async function verifyLearningWriteToken(
  _request: Request,
  bearerToken?: string,
): Promise<AuthInfo | undefined> {
  const expectedToken = process.env.MCP_LEARNING_WRITE_TOKEN;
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

// Authentication is optional at the endpoint level to preserve public reads.
// A verified bearer token receives learning:write; write handlers enforce it.
const authHandler = withMcpAuth(handler, verifyLearningWriteToken, {
  required: false,
});

export default { fetch: authHandler };
