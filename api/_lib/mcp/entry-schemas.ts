import { z } from 'zod4';

const text = z.string().trim().min(1).max(5000);
const optionalText = z.string().max(5000).optional();

const vocabularyEntrySchema = z.object({
  kanji: text.max(200),
  hiragana: text.max(200),
  hanViet: z.string().max(300),
  meaning: text.max(1000),
}).passthrough();

const kanjiExampleSchema = z.object({
  word: text.max(200),
  reading: text.max(200),
  meaning: text.max(1000),
}).passthrough();

const kanjiEntrySchema = z.object({
  kanji: text.max(20),
  amHan: text.max(100),
  nghia: text.max(1000),
  onyomi: z.string().max(200),
  kunyomi: z.string().max(200),
  mnemonic: z.object({ text: optionalText }).passthrough().optional(),
  examples: z.array(kanjiExampleSchema).min(1).max(30),
}).passthrough();

const grammarExampleSchema = z.object({
  japanese: text.max(1000),
  reading: text.max(1000),
  romaji: z.string().max(1000),
  vietnamese: text.max(2000),
  highlight_keyword: text.max(300),
}).passthrough();

const grammarEntrySchema = z.object({
  domain: z.literal('grammar'),
  pattern: text.max(300),
  meaning: text.max(1000),
  connection: z.object({
    formula: text.max(2000),
    note: text.max(5000),
  }).passthrough(),
  core_nuance: text.max(5000),
  mnemonic: z.object({
    concept: optionalText,
    kanji_link: optionalText,
    story: optionalText,
  }).passthrough().optional(),
  examples: z.array(grammarExampleSchema).min(1).max(20),
  ai_ollama_prompt_hint: optionalText,
}).passthrough();

const adverbExampleSchema = z.object({
  sentence: text.max(1000),
  reading: z.string().max(1000),
  meaning: text.max(2000),
}).passthrough();

const adverbEntrySchema = z.object({
  word: text.max(200),
  hiragana: text.max(200),
  meaning: text.max(1000),
  level: z.literal('N3'),
  examples: z.array(adverbExampleSchema).min(1).max(20),
}).passthrough();

export const learningEntrySchemas = {
  vocabulary: vocabularyEntrySchema,
  kanji: kanjiEntrySchema,
  grammar: grammarEntrySchema,
  adverb: adverbEntrySchema,
} as const;

export type WritableLearningDataset = keyof typeof learningEntrySchemas;

export function validateLearningEntry(dataset: WritableLearningDataset, input: unknown) {
  return learningEntrySchemas[dataset].parse(input);
}

export function normalizeEntryKey(dataset: WritableLearningDataset, input: unknown): string {
  const entry = validateLearningEntry(dataset, input) as Record<string, unknown>;
  const identity = dataset === 'vocabulary'
    ? entry.kanji
    : dataset === 'kanji'
      ? entry.kanji
      : dataset === 'grammar'
        ? entry.pattern
        : entry.word;

  return String(identity).normalize('NFKC').trim().toLocaleLowerCase();
}
