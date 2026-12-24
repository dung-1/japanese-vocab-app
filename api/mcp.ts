import { createMcpHandler } from 'mcp-handler';
import { z } from 'zod4';
import {
  getLearningCatalog,
  getLesson,
  searchLearningData,
  type LearningDataset,
} from './_lib/mcp/learning-data';

const levelSchema = z.enum(['N2', 'N3', 'N4', 'N5', 'N6']);
const datasetDescriptions: Record<LearningDataset, string> = {
  vocabulary: 'Từ vựng tiếng Nhật, gồm kanji, hiragana, Hán Việt và nghĩa tiếng Việt.',
  grammar: 'Ngữ pháp tiếng Nhật, gồm mẫu câu, ý nghĩa, cách kết hợp, sắc thái và ví dụ.',
  kanji: 'Kanji và từ ví dụ, gồm âm Hán, nghĩa, onyomi, kunyomi, mẹo nhớ và từ ghép.',
  adverb: 'Phó từ tiếng Nhật, gồm cách đọc, nghĩa tiếng Việt và câu ví dụ.',
};

function textResult(value: unknown) {
  return { content: [{ type: 'text' as const, text: JSON.stringify(value, null, 2) }] };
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
      inputSchema: z.object({ query: z.string().trim().min(1).max(100), level: z.enum(['N2', 'N3']).optional(), limit: z.number().int().min(1).max(50).default(20) }),
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    async ({ query, level, limit }) => textResult(searchLearningData('grammar', query, level, limit)),
  );

  server.registerTool(
    'get_grammar_lesson',
    {
      title: 'Lấy bài ngữ pháp',
      description: 'Lấy toàn bộ mẫu ngữ pháp trong một bài N2 hoặc N3.',
      inputSchema: z.object({ level: z.enum(['N2', 'N3']), lesson: z.number().int().min(1) }),
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    async ({ level, lesson }) => textResult(getLesson('grammar', level, lesson)),
  );

  server.registerTool(
    'search_kanji',
    {
      title: 'Tìm kanji',
      description: `${datasetDescriptions.kanji} Tìm theo chữ kanji, âm Hán, nghĩa, onyomi, kunyomi hoặc từ ví dụ.`,
      inputSchema: z.object({ query: z.string().trim().min(1).max(100), level: z.enum(['N2', 'N3', 'N4']).optional(), limit: z.number().int().min(1).max(50).default(20) }),
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    async ({ query, level, limit }) => textResult(searchLearningData('kanji', query, level, limit)),
  );

  server.registerTool(
    'get_kanji_lesson',
    {
      title: 'Lấy bài kanji',
      description: 'Lấy toàn bộ kanji và từ ví dụ trong một bài N2, N3 hoặc N4.',
      inputSchema: z.object({ level: z.enum(['N2', 'N3', 'N4']), lesson: z.number().int().min(1) }),
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    async ({ level, lesson }) => textResult(getLesson('kanji', level, lesson)),
  );

  server.registerTool(
    'search_adverb',
    {
      title: 'Tìm phó từ',
      description: `${datasetDescriptions.adverb} Tìm theo từ, cách đọc hoặc nghĩa. Dữ liệu hiện có ở N3.`,
      inputSchema: z.object({ query: z.string().trim().min(1).max(100), level: z.literal('N3').optional(), limit: z.number().int().min(1).max(50).default(20) }),
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    async ({ query, level, limit }) => textResult(searchLearningData('adverb', query, level, limit)),
  );

  server.registerTool(
    'get_adverb_lesson',
    {
      title: 'Lấy bài phó từ',
      description: 'Lấy toàn bộ phó từ trong một bài N3.',
      inputSchema: z.object({ level: z.literal('N3'), lesson: z.number().int().min(1) }),
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    async ({ level, lesson }) => textResult(getLesson('adverb', level, lesson)),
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

export default { fetch: handler };
