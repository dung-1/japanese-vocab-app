import { createClient } from '@supabase/supabase-js';
import {
  getLesson,
  type LearningDataset,
  type LearningLevel,
} from './learning-data';
import {
  normalizeEntryKey,
  validateLearningEntry,
  type WritableLearningDataset,
} from './entry-schemas';

export interface InsertLearningEntryInput {
  dataset: WritableLearningDataset;
  level: LearningLevel;
  lesson: number;
  entry: unknown;
  source?: string;
}

export interface InsertLearningEntryResult {
  id: string;
  dataset: LearningDataset;
  level: LearningLevel;
  lesson: number;
  entry_id: string;
  normalized_key: string;
  created_at: string;
}

function getServerSupabaseClient() {
  const url = process.env.SUPABASE_URL;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!url || !serviceRoleKey) {
    throw new Error(
      'Learning write service is not configured. Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in the server environment.',
    );
  }

  return createClient(url, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

/**
 * Append one AI-generated learning entry.
 *
 * This module must only be imported by server-side code. Never expose the
 * service-role key or call this function from an Angular/browser bundle.
 */
export async function insertLearningEntry(
  input: InsertLearningEntryInput,
): Promise<InsertLearningEntryResult> {
  const { dataset, level, lesson } = input;

  // Validate against the real, version-controlled catalog and lesson files.
  const baselineLesson = getLesson(dataset, level, lesson);
  const entry = validateLearningEntry(dataset, input.entry);
  const normalizedKey = normalizeEntryKey(dataset, entry);

  if (!normalizedKey) {
    throw new Error('The learning entry identity must not be empty.');
  }

  // Prevent additions that duplicate an entry already shipped in the JSON.
  const baselineDuplicate = baselineLesson.entries.some((existing) => {
    try {
      return normalizeEntryKey(dataset, existing) === normalizedKey;
    } catch {
      // Existing legacy rows may not satisfy today's write schema. They are
      // still compared when their identity field is available.
      const identity = dataset === 'vocabulary' || dataset === 'kanji'
        ? existing.kanji
        : dataset === 'grammar'
          ? existing.pattern
          : existing.word;
      return typeof identity === 'string'
        && identity.normalize('NFKC').trim().toLocaleLowerCase() === normalizedKey;
    }
  });

  if (baselineDuplicate) {
    throw new Error(
      `Duplicate learning entry: "${normalizedKey}" already exists in ${dataset} ${level} lesson ${lesson} JSON.`,
    );
  }

  const supabase = getServerSupabaseClient();

  // The database unique constraints remain the final protection against
  // concurrent writes and duplicates already inserted by another request.
  const { data: existing, error: lookupError } = await supabase
    .from('learning_entry_additions')
    .select('id')
    .eq('domain', dataset)
    .eq('level', level)
    .eq('lesson', lesson)
    .eq('normalized_key', normalizedKey)
    .limit(1);

  if (lookupError) {
    throw new Error(`Unable to check existing learning additions: ${lookupError.message}`);
  }
  if (existing && existing.length > 0) {
    throw new Error(
      `Duplicate learning entry: "${normalizedKey}" already exists in Supabase for ${dataset} ${level} lesson ${lesson}.`,
    );
  }

  const { data, error } = await supabase
    .from('learning_entry_additions')
    .insert({
      domain: dataset,
      level,
      lesson,
      entry_id: `ai_${crypto.randomUUID()}`,
      normalized_key: normalizedKey,
      payload: entry,
      source: input.source?.trim() || 'mcp',
      schema_version: 1,
    })
    .select('id, domain, level, lesson, entry_id, normalized_key, created_at')
    .single();

  if (error) {
    if (error.code === '23505') {
      throw new Error(
        `Duplicate learning entry: "${normalizedKey}" was added concurrently to ${dataset} ${level} lesson ${lesson}.`,
      );
    }
    throw new Error(`Unable to insert learning entry: ${error.message}`);
  }

  return {
    id: data.id,
    dataset: data.domain as LearningDataset,
    level: data.level as LearningLevel,
    lesson: data.lesson,
    entry_id: data.entry_id,
    normalized_key: data.normalized_key,
    created_at: data.created_at,
  };
}
