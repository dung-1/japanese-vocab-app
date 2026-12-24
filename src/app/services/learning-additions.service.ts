import { Injectable, PLATFORM_ID, inject } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { createClient, SupabaseClient } from '@supabase/supabase-js';
import { environment } from '../../environments/environment';

export type LearningAdditionDomain = 'vocabulary' | 'grammar' | 'kanji' | 'adverb';

interface LearningAdditionRow {
  entry_id: string;
  payload: Record<string, unknown>;
  created_at: string;
}

@Injectable({ providedIn: 'root' })
export class LearningAdditionsService {
  private readonly platformId = inject(PLATFORM_ID);
  private client: SupabaseClient | null = null;

  private getClient(): SupabaseClient | null {
    if (!isPlatformBrowser(this.platformId)) return null;
    if (!this.client) {
      this.client = createClient(environment.supabase.url, environment.supabase.anonKey, {
        auth: { persistSession: false, autoRefreshToken: false },
      });
    }
    return this.client;
  }

  async getLessonAdditions(
    domain: LearningAdditionDomain,
    level: string,
    lesson: number,
  ): Promise<Record<string, unknown>[]> {
    const client = this.getClient();
    if (!client) return [];

    const { data, error } = await client
      .from('learning_entry_additions')
      .select('entry_id, payload, created_at')
      .eq('domain', domain)
      .eq('level', level)
      .eq('lesson', lesson)
      .order('created_at', { ascending: true });

    if (error) {
      // The JSON baseline remains usable if the migration is not deployed yet
      // or the public SELECT policy is not configured.
      console.warn('[LearningAdditionsService] Could not load additions:', error.message);
      return [];
    }

    return ((data ?? []) as LearningAdditionRow[])
      .filter(row => row.payload && typeof row.payload === 'object')
      .map(row => ({ ...row.payload, id: row.entry_id, _source: 'supabase' }));
  }

  subscribeToLesson(
    domain: LearningAdditionDomain,
    level: string,
    lesson: number,
    onInsert: (entry: Record<string, unknown>) => void,
  ): () => void {
    const client = this.getClient();
    if (!client) return () => undefined;

    const channel = client
      .channel(`learning-additions:${domain}:${level}:${lesson}`)
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'learning_entry_additions',
          filter: `domain=eq.${domain}`,
        },
        (payload) => {
          const row = payload.new as LearningAdditionRow & { domain?: string; level?: string; lesson?: number };
          if (row.domain !== domain || row.level !== level || Number(row.lesson) !== lesson) return;
          if (!row?.payload || typeof row.payload !== 'object') return;
          onInsert({ ...row.payload, id: row.entry_id, _source: 'supabase' });
        },
      )
      .subscribe((status) => {
        if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
          console.warn('[LearningAdditionsService] Realtime subscription status:', status);
        }
      });

    return () => {
      void client.removeChannel(channel);
    };
  }

  mergeEntries<T extends Record<string, unknown>>(
    baseline: T[],
    additions: Record<string, unknown>[],
    identityField: 'kanji' | 'pattern' | 'word',
  ): T[] {
    const seen = new Set(
      baseline.map(item => this.normalizeKey(item[identityField])).filter(Boolean),
    );
    const merged = [...baseline];

    for (const addition of additions) {
      const key = this.normalizeKey(addition[identityField]);
      if (!key || seen.has(key)) continue;
      seen.add(key);
      merged.push(addition as T);
    }
    return merged;
  }

  private normalizeKey(value: unknown): string {
    return typeof value === 'string'
      ? value.normalize('NFKC').trim().toLocaleLowerCase()
      : '';
  }
}
