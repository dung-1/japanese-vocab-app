import { Component, Inject, OnInit, PLATFORM_ID } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { isPlatformBrowser } from '@angular/common';
import { forkJoin } from 'rxjs';
import { KanjiSprintService, SprintProgress, SprintReviewStat } from './kanji-sprint.service';

interface KanjiEntry {
  kanji: string;
  amHan: string;
  nghia: string;
  onyomi: string;
  kunyomi: string;
  examples?: { word: string; reading: string; meaning: string }[];
  mnemonic?: { text: string };
}

interface SprintQuestion {
  kanji: KanjiEntry;
  prompt: string;
  answer: string;
  options: string[];
}

@Component({
  selector: 'app-kanji-sprint',
  standalone: false,
  templateUrl: './kanji-sprint.component.html',
  styleUrl: './kanji-sprint.component.css',
})
export class KanjiSprintComponent implements OnInit {
  readonly totalDays = 15;
  readonly questionsPerDay = 40;
  readonly lessonCount = 48;
  readonly days = Array.from({ length: 15 }, (_, i) => i + 1);
  allKanji: KanjiEntry[] = [];
  dailyKanji: KanjiEntry[][] = [];
  progress: SprintProgress | null = null;
  reviewStats: SprintReviewStat[] = [];
  loading = true;
  saving = false;
  error = '';
  selectedDay = 1;
  quizStarted = false;
  quizFinished = false;
  questions: SprintQuestion[] = [];
  questionIndex = 0;
  selectedAnswer = '';
  correctCount = 0;
  answered = false;

  constructor(
    private readonly http: HttpClient,
    private readonly sprint: KanjiSprintService,
    @Inject(PLATFORM_ID) private readonly platformId: Object,
  ) {}

  async ngOnInit(): Promise<void> {
    if (!isPlatformBrowser(this.platformId)) return;
    try {
      await this.sprint.ensureAnonymousUser();
      this.progress = await this.sprint.getProgress();
      this.reviewStats = await this.sprint.getReviewStats();
      await this.loadKanji();
    } catch (e: any) {
      this.error = this.describeError(e);
    } finally {
      this.loading = false;
    }
  }

  private async loadKanji(): Promise<void> {
    const requests = Array.from({ length: this.lessonCount }, (_, i) =>
      this.http.get<KanjiEntry[]>(`assets/kanji-words-data/N2/lesson${i + 1}.json`),
    );
    const lessons = await new Promise<KanjiEntry[][]>((resolve, reject) => {
      forkJoin(requests).subscribe({ next: resolve, error: reject });
    });
    this.allKanji = lessons.flat().filter(item => !!item?.kanji).slice(0, 768);
    if (this.allKanji.length !== 768) {
      throw new Error(`Dữ liệu N2 hiện có ${this.allKanji.length}/768 Kanji. Sprint chưa thể bắt đầu để tránh chia sai lịch học.`);
    }
    const base = Math.floor(this.allKanji.length / this.totalDays);
    const remainder = this.allKanji.length % this.totalDays;
    let cursor = 0;
    this.dailyKanji = Array.from({ length: this.totalDays }, (_, i) => {
      const count = base + (i < remainder ? 1 : 0);
      const day = this.allKanji.slice(cursor, cursor + count);
      cursor += count;
      return day;
    });
  }

  get completedCount(): number {
    return this.progress?.completed_days?.length ?? 0;
  }

  get currentQuestion(): SprintQuestion | null {
    return this.questions[this.questionIndex] ?? null;
  }

  get dueReviewCount(): number {
    return this.reviewStats.filter(stat => stat.next_review_day <= this.selectedDay).length;
  }

  get selectedDayKanjiCount(): number {
    return this.dailyKanji[this.selectedDay - 1]?.length ?? 0;
  }

  selectDay(day: number): void {
    if (this.quizStarted || day < 1 || day > this.totalDays) return;
    this.selectedDay = day;
  }

  startQuiz(): void {
    const source = this.dailyKanji[this.selectedDay - 1] ?? [];
    if (source.length < 4) return;
    const dueReviews = this.reviewStats
      .filter(stat => stat.next_review_day <= this.selectedDay)
      .sort((a, b) => Number(b.review_priority) - Number(a.review_priority))
      .map(stat => this.allKanji.find(k => k.kanji === stat.kanji))
      .filter((item): item is KanjiEntry => !!item);
    const reviewSet = dueReviews.slice(0, 10);
    const reviewKeys = new Set(reviewSet.map(item => item.kanji));
    const freshSet = this.shuffle(source.filter(item => !reviewKeys.has(item.kanji)))
      .slice(0, this.questionsPerDay - reviewSet.length);
    const selectedKeys = new Set([...reviewSet, ...freshSet].map(item => item.kanji));
    const fallbackSet = this.shuffle(this.allKanji.filter(item => !selectedKeys.has(item.kanji)))
      .slice(0, this.questionsPerDay - reviewSet.length - freshSet.length);
    const questionPool = this.shuffle([...reviewSet, ...freshSet, ...fallbackSet]);
    const types: (keyof KanjiEntry)[] = ['nghia', 'amHan', 'onyomi', 'kunyomi'];
    this.questions = questionPool.slice(0, this.questionsPerDay).map((kanji, index) => {
      const type = types[index % types.length];
      const answer = String(kanji[type] ?? '').trim() || kanji.nghia;
      const optionPool = [...new Set(this.allKanji.map(item => String(item[type] ?? '').trim()).filter(value => !!value && value !== answer))];
      const options = this.shuffle(optionPool).slice(0, 3);
      while (options.length < 3) options.push(this.allKanji.find(item => item.kanji !== kanji.kanji)?.nghia ?? 'Không có dữ liệu');
      options.push(answer);
      const finalOptions = this.shuffle([...new Set(options)]).slice(0, 4);
      return {
        kanji,
        prompt: this.promptFor(type, kanji),
        answer,
        options: finalOptions,
      };
    });
    this.quizStarted = true;
    this.quizFinished = false;
    this.questionIndex = 0;
    this.correctCount = 0;
    this.selectedAnswer = '';
    this.answered = false;
  }

  private promptFor(type: keyof KanjiEntry, kanji: KanjiEntry): string {
    switch (type) {
      case 'amHan': return `Chữ 「${kanji.kanji}」 có âm Hán-Việt là gì?`;
      case 'onyomi': return `On’yomi của 「${kanji.kanji}」 là gì?`;
      case 'kunyomi': return `Kun’yomi của 「${kanji.kanji}」 là gì?`;
      default: return `Chữ 「${kanji.kanji}」 có nghĩa là gì?`;
    }
  }

  async chooseAnswer(option: string): Promise<void> {
    if (this.answered || !this.currentQuestion) return;
    this.selectedAnswer = option;
    this.answered = true;
    const isCorrect = option === this.currentQuestion.answer;
    if (isCorrect) this.correctCount++;
    this.saving = true;
    try {
      await this.sprint.recordAnswer({
        dayNumber: this.selectedDay,
        questionNumber: this.questionIndex + 1,
        kanji: this.currentQuestion.kanji.kanji,
        selectedAnswer: option,
        correctAnswer: this.currentQuestion.answer,
        isCorrect,
      });
      this.reviewStats = await this.sprint.getReviewStats();
    } catch (e: any) {
      this.error = `Không lưu được câu trả lời: ${this.describeError(e)}`;
    } finally {
      this.saving = false;
    }
  }

  async nextQuestion(): Promise<void> {
    if (!this.answered || this.saving) return;
    if (this.questionIndex < this.questions.length - 1) {
      this.questionIndex++;
      this.selectedAnswer = '';
      this.answered = false;
      return;
    }
    const completed = [...new Set([...(this.progress?.completed_days ?? []), this.selectedDay])].sort((a, b) => a - b);
    const nextDay = Math.min(this.totalDays, Math.max(this.progress?.current_day ?? 1, this.selectedDay + 1));
    try {
      this.saving = true;
      await this.sprint.saveProgress({ current_day: nextDay, completed_days: completed });
      this.progress = { ...(this.progress as SprintProgress), current_day: nextDay, completed_days: completed };
      this.quizFinished = true;
    } catch (e: any) {
      this.error = `Đã làm xong bài nhưng chưa lưu được tiến độ: ${this.describeError(e)}`;
    } finally {
      this.saving = false;
    }
  }

  restartDay(): void {
    this.quizStarted = false;
    this.quizFinished = false;
    this.questions = [];
    this.selectedAnswer = '';
    this.answered = false;
  }

  private shuffle<T>(items: T[]): T[] {
    const copy = [...items];
    for (let i = copy.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [copy[i], copy[j]] = [copy[j], copy[i]];
    }
    return copy;
  }

  private describeError(error: any): string {
    const message = String(error?.message ?? error ?? 'Lỗi không xác định');
    if (/anonymous|captcha|disabled/i.test(message)) {
      return message + ' — hãy kiểm tra Anonymous Sign-ins và giới hạn Auth trong Supabase.';
    }
    if (/row-level security|permission denied|401|403/i.test(message)) {
      return message + ' — cần kiểm tra RLS, quyền truy cập và session Anonymous Auth.';
    }
    return message;
  }
}
