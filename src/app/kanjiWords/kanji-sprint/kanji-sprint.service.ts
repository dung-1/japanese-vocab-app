import { Injectable, PLATFORM_ID, inject } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { createClient, SupabaseClient, User } from '@supabase/supabase-js';
import { environment } from '../../../environments/environment';

export interface SprintProgress {
  user_id: string;
  plan_version: string;
  started_at: string;
  current_day: number;
  completed_days: number[];
  created_at: string;
  updated_at: string;
}

export interface SprintReviewStat {
  user_id: string;
  kanji: string;
  wrong_count: number;
  correct_streak: number;
  review_priority: number;
  next_review_day: number;
  last_answered_at: string | null;
  updated_at: string;
}

@Injectable({ providedIn: 'root' })
export class KanjiSprintService {
  private readonly platformId = inject(PLATFORM_ID);
  private client?: SupabaseClient;
  private user?: User;
  private readonly storageKey = 'jv_kanji_sprint_auth';

  private getClient(): SupabaseClient {
    if (!isPlatformBrowser(this.platformId)) {
      throw new Error('Kanji Sprint chỉ hoạt động trên trình duyệt.');
    }
    if (!this.client) {
      this.client = createClient(environment.supabase.url, environment.supabase.anonKey, {
        auth: {
          persistSession: true,
          autoRefreshToken: true,
          detectSessionInUrl: false,
          storageKey: this.storageKey,
        },
      });
    }
    return this.client;
  }

  async ensureAnonymousUser(): Promise<User> {
    const client = this.getClient();
    const { data: sessionData, error: sessionError } = await client.auth.getSession();
    if (sessionError) throw sessionError;

    if (sessionData.session?.user) {
      this.user = sessionData.session.user;
      return this.user;
    }

    const { data, error } = await client.auth.signInAnonymously();
    if (error) throw error;
    if (!data.user || !data.user.is_anonymous) {
      throw new Error('Không tạo được tài khoản ẩn danh cho Kanji Sprint.');
    }
    this.user = data.user;
    return this.user;
  }

  private async getUserId(): Promise<string> {
    const user = this.user ?? await this.ensureAnonymousUser();
    return user.id;
  }

  async getProgress(): Promise<SprintProgress | null> {
    const client = this.getClient();
    const userId = await this.getUserId();
    const { data, error } = await client.from('kanji_sprint_progress')
      .select('*').eq('user_id', userId).maybeSingle();
    if (error) throw error;
    if (data) return data as SprintProgress;

    const { data: created, error: createError } = await client.from('kanji_sprint_progress')
      .insert({ user_id: userId, current_day: 1, completed_days: [] })
      .select('*').single();
    if (createError) throw createError;
    return created as SprintProgress;
  }

  async saveProgress(progress: Pick<SprintProgress, 'current_day' | 'completed_days'>): Promise<void> {
    const client = this.getClient();
    const userId = await this.getUserId();
    const { error } = await client.from('kanji_sprint_progress')
      .update({ current_day: progress.current_day, completed_days: progress.completed_days, updated_at: new Date().toISOString() })
      .eq('user_id', userId);
    if (error) throw error;
  }

  async getReviewStats(): Promise<SprintReviewStat[]> {
    const client = this.getClient();
    const userId = await this.getUserId();
    const { data, error } = await client.from('kanji_sprint_review_stats')
      .select('*').eq('user_id', userId);
    if (error) throw error;
    return (data ?? []) as SprintReviewStat[];
  }

  async recordAnswer(answer: {
    dayNumber: number;
    questionNumber: number;
    kanji: string;
    selectedAnswer: string;
    correctAnswer: string;
    isCorrect: boolean;
  }): Promise<void> {
    const client = this.getClient();
    const userId = await this.getUserId();
    const now = new Date().toISOString();

    const { error: attemptError } = await client.from('kanji_sprint_attempts').insert({
      user_id: userId,
      day_number: answer.dayNumber,
      question_number: answer.questionNumber,
      kanji: answer.kanji,
      selected_answer: answer.selectedAnswer,
      correct_answer: answer.correctAnswer,
      is_correct: answer.isCorrect,
      attempted_at: now,
    });
    if (attemptError) throw attemptError;

    const { data: previous, error: readError } = await client.from('kanji_sprint_review_stats')
      .select('*').eq('user_id', userId).eq('kanji', answer.kanji).maybeSingle();
    if (readError) throw readError;

    const wrongCount = (previous?.wrong_count ?? 0) + (answer.isCorrect ? 0 : 1);
    const correctStreak = answer.isCorrect ? (previous?.correct_streak ?? 0) + 1 : 0;
    const priority = answer.isCorrect
      ? Math.max(0.25, (previous?.review_priority ?? 1) * (correctStreak >= 2 ? 0.5 : 0.8))
      : Math.min(8, (previous?.review_priority ?? 1) * 1.8);
    const nextReviewDay = answer.isCorrect
      ? Math.min(15, answer.dayNumber + (correctStreak >= 3 ? 4 : 2))
      : Math.min(15, answer.dayNumber + 1);

    const { error: statsError } = await client.from('kanji_sprint_review_stats').upsert({
      user_id: userId,
      kanji: answer.kanji,
      wrong_count: wrongCount,
      correct_streak: correctStreak,
      review_priority: priority,
      next_review_day: nextReviewDay,
      last_answered_at: now,
      updated_at: now,
    }, { onConflict: 'user_id,kanji' });
    if (statsError) throw statsError;
  }
}
