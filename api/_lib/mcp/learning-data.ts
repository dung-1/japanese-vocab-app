import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

export type LearningDataset = 'vocabulary' | 'grammar' | 'kanji' | 'adverb';
export type LearningLevel = 'N1' | 'N2' | 'N3' | 'N4' | 'N5' | 'N6';

const DATASET_DIRECTORIES: Record<LearningDataset, string> = {
  vocabulary: 'vocab-data',
  grammar: 'grammar',
  kanji: 'kanji-words-data',
  adverb: 'adverb-data',
};

const ALLOWED_LEVELS: Record<LearningDataset, readonly LearningLevel[]> = {
  vocabulary: ['N2', 'N3', 'N4', 'N5', 'N6'],
  grammar: ['N2', 'N3'],
  kanji: ['N2', 'N3', 'N4'],
  adverb: ['N1', 'N2', 'N3', 'N4', 'N5'],
};

export interface LearningEntry {
  [key: string]: unknown;
}

export interface LessonResult {
  dataset: LearningDataset;
  level: LearningLevel;
  lesson: number;
  entries: LearningEntry[];
}

const projectRoot = process.cwd();
const lessonCache = new Map<string, LearningEntry[]>();

function assertLevel(dataset: LearningDataset, level: string): asserts level is LearningLevel {
  if (!ALLOWED_LEVELS[dataset].includes(level as LearningLevel)) {
    throw new Error(`Level ${level} is not available for ${dataset}. Available levels: ${ALLOWED_LEVELS[dataset].join(', ')}.`);
  }
}

function datasetPath(dataset: LearningDataset, level: LearningLevel): string {
  return join(projectRoot, 'src', 'assets', DATASET_DIRECTORIES[dataset], level);
}

export function listLevels(dataset: LearningDataset): LearningLevel[] {
  const basePath = join(projectRoot, 'src', 'assets', DATASET_DIRECTORIES[dataset]);
  return ALLOWED_LEVELS[dataset].filter((level) => {
    const levelPath = join(basePath, level);
    return existsSync(levelPath) && readdirSync(levelPath).some((fileName) => /^lesson\d+\.json$/i.test(fileName));
  });
}

export function listLessonNumbers(dataset: LearningDataset, level: string): number[] {
  assertLevel(dataset, level);
  const directory = datasetPath(dataset, level);
  if (!existsSync(directory)) return [];

  return readdirSync(directory)
    .map((fileName) => /^lesson(\d+)\.json$/i.exec(fileName))
    .filter((match): match is RegExpExecArray => match !== null)
    .map((match) => Number(match[1]))
    .sort((a, b) => a - b);
}

export function getLesson(dataset: LearningDataset, level: string, lesson: number): LessonResult {
  assertLevel(dataset, level);
  if (!Number.isSafeInteger(lesson) || lesson < 1) {
    throw new Error('Lesson number must be a positive integer.');
  }

  const cacheKey = `${dataset}:${level}:${lesson}`;
  let entries = lessonCache.get(cacheKey);
  if (!entries) {
    const filePath = join(datasetPath(dataset, level), `lesson${lesson}.json`);
    if (!existsSync(filePath)) {
      throw new Error(`Lesson ${lesson} does not exist for ${dataset} ${level}.`);
    }

    const parsed: unknown = JSON.parse(readFileSync(filePath, 'utf8'));
    if (!Array.isArray(parsed)) {
      throw new Error(`Invalid learning data in ${dataset} ${level} lesson ${lesson}: expected an array.`);
    }
    entries = parsed.filter((item): item is LearningEntry => item !== null && typeof item === 'object' && !Array.isArray(item));
    lessonCache.set(cacheKey, entries);
  }

  return { dataset, level: level as LearningLevel, lesson, entries };
}

function normalizeForSearch(value: string): string {
  return value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase();
}

function searchableText(value: unknown): string {
  if (value === null || value === undefined) return '';
  if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') return String(value);
  if (Array.isArray(value)) return value.map(searchableText).join(' ');
  if (typeof value === 'object') return Object.values(value as Record<string, unknown>).map(searchableText).join(' ');
  return '';
}

export function searchLearningData(
  dataset: LearningDataset,
  query: string,
  level?: string,
  limit = 20,
): Array<LearningEntry & { _source: { level: LearningLevel; lesson: number } }> {
  const normalizedQuery = normalizeForSearch(query.trim());
  if (!normalizedQuery) throw new Error('Search query must not be empty.');

  const levels = level ? [level as LearningLevel] : listLevels(dataset);
  if (level) assertLevel(dataset, level);

  const matches: Array<LearningEntry & { _source: { level: LearningLevel; lesson: number } }> = [];
  for (const currentLevel of levels) {
    for (const lessonNumber of listLessonNumbers(dataset, currentLevel)) {
      const lesson = getLesson(dataset, currentLevel, lessonNumber);
      for (const entry of lesson.entries) {
        if (normalizeForSearch(searchableText(entry)).includes(normalizedQuery)) {
          matches.push({ ...entry, _source: { level: currentLevel, lesson: lessonNumber } });
          if (matches.length >= limit) return matches;
        }
      }
    }
  }
  return matches;
}

export function getLearningCatalog(): Record<string, Array<{ level: LearningLevel; lessons: number; entries: number }>> {
  const catalog: Record<string, Array<{ level: LearningLevel; lessons: number; entries: number }>> = {};
  for (const dataset of Object.keys(DATASET_DIRECTORIES) as LearningDataset[]) {
    catalog[dataset] = listLevels(dataset).map((level) => {
      const lessonNumbers = listLessonNumbers(dataset, level);
      const entryCount = lessonNumbers.reduce((total, lessonNumber) => total + getLesson(dataset, level, lessonNumber).entries.length, 0);
      return { level, lessons: lessonNumbers.length, entries: entryCount };
    });
  }
  return catalog;
}
