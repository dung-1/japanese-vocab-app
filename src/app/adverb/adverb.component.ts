import { Component, OnDestroy, OnInit } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { LearningAdditionsService } from '../services/learning-additions.service';

export interface AdverbExample { sentence: string; reading: string; meaning: string; }
export interface AdverbEntry extends Record<string, unknown> {
  word: string; hiragana: string; hanViet?: string; meaning: string; level: string;
  examples: AdverbExample[]; note?: string;
}
interface LevelManifest { lessons: number[]; }

@Component({ selector: 'app-adverb', standalone: false, templateUrl: './adverb.component.html', styleUrl: './adverb.component.css' })
export class AdverbComponent implements OnInit, OnDestroy {
  readonly levels = ['N5', 'N4', 'N3', 'N2', 'N1'];
  selectedLevel = 'N5';
  lessons: number[] = [];
  selectedLesson: number | null = null;
  entries: AdverbEntry[] = [];
  mode: 'flashcard' | 'quiz' = 'flashcard';
  loading = false;
  error = '';
  index = 0;
  flipped = false;
  quizQuestions: { entry: AdverbEntry; options: string[] }[] = [];
  questionIndex = 0;
  selectedAnswer: string | null = null;
  answers: { word: string; selected: string; correct: string; ok: boolean }[] = [];
  quizFinished = false;
  private unsubscribeAdditions: (() => void) | null = null;

  constructor(
    private http: HttpClient,
    private learningAdditions: LearningAdditionsService,
  ) {}

  ngOnInit(): void { this.loadManifest(); }

  ngOnDestroy(): void {
    this.unsubscribeAdditions?.();
    this.unsubscribeAdditions = null;
  }

  loadManifest(): void {
    this.unsubscribeAdditions?.();
    this.unsubscribeAdditions = null;
    this.http.get<LevelManifest>(`assets/adverb-data/${this.selectedLevel}/manifest.json`).subscribe({
      next: data => { this.lessons = data.lessons || []; this.selectedLesson = null; this.entries = []; },
      error: () => { this.lessons = []; this.selectedLesson = null; this.entries = []; }
    });
  }

  changeLevel(level: string): void {
    this.selectedLevel = level;
    this.error = '';
    this.loadManifest();
  }

  selectLesson(value: string): void {
    this.unsubscribeAdditions?.();
    this.unsubscribeAdditions = null;
    if (!value) { this.selectedLesson = null; this.entries = []; return; }

    const lesson = Number(value);
    this.selectedLesson = lesson;
    this.loading = true;
    this.error = '';

    // Subscribe first so inserts occurring while the initial SELECT is in flight are not missed.
    this.unsubscribeAdditions = this.learningAdditions.subscribeToLesson(
      'adverb', this.selectedLevel, lesson,
      addition => {
        this.entries = this.learningAdditions.mergeEntries(
          this.entries, [addition], 'word'
        ) as unknown as AdverbEntry[];
        this.updateLessonCountWarning();
      },
    );

    this.http.get<AdverbEntry[]>(`assets/adverb-data/${this.selectedLevel}/lesson${lesson}.json`).subscribe({
      next: async baseline => {
        const additions = await this.learningAdditions.getLessonAdditions('adverb', this.selectedLevel, lesson);
        // Merge with any Realtime inserts that arrived while the SELECT was running.
        const currentLiveEntries = this.entries.filter(entry => (entry as AdverbEntry & { _source?: string })._source === 'supabase');
        const merged = this.learningAdditions.mergeEntries(
          baseline,
          [...additions, ...currentLiveEntries],
          'word',
        ) as AdverbEntry[];
        this.entries = merged;
        this.index = 0;
        this.flipped = false;
        this.loading = false;
        this.resetQuiz();
        this.updateLessonCountWarning();
      },
      error: () => {
        this.entries = [];
        this.loading = false;
        this.error = 'Không tải được dữ liệu bài học. Hãy kiểm tra file JSON.';
      }
    });
  }

  private updateLessonCountWarning(): void {
    if (this.entries.length !== 10) {
      this.error = `Bài này hiện có ${this.entries.length} từ (bao gồm dữ liệu bổ sung từ Supabase); quy tắc hiện tại yêu cầu đúng 10 từ.`;
    } else {
      this.error = '';
    }
  }

  get current(): AdverbEntry | null { return this.entries[this.index] || null; }
  next(): void { if (this.entries.length) { this.index = (this.index + 1) % this.entries.length; this.flipped = false; } }
  previous(): void { if (this.entries.length) { this.index = (this.index - 1 + this.entries.length) % this.entries.length; this.flipped = false; } }
  shuffle(): void { this.entries = [...this.entries].sort(() => Math.random() - .5); this.index = 0; this.flipped = false; }
  setMode(mode: 'flashcard' | 'quiz'): void { this.mode = mode; if (mode === 'quiz') this.startQuiz(); }
  startQuiz(): void {
    if (!this.entries.length) return;
    const pool = [...this.entries].sort(() => Math.random() - .5);
    this.quizQuestions = pool.slice(0, Math.min(10, pool.length)).map(entry => {
      const distractors = [...new Set(this.entries.filter(x => x.word !== entry.word).map(x => x.meaning))].sort(() => Math.random() - .5).slice(0, 3);
      return { entry, options: [...distractors, entry.meaning].sort(() => Math.random() - .5) };
    });
    this.questionIndex = 0; this.selectedAnswer = null; this.answers = []; this.quizFinished = false;
  }
  choose(answer: string): void {
    if (this.selectedAnswer !== null || !this.quizQuestions[this.questionIndex]) return;
    this.selectedAnswer = answer;
    const q = this.quizQuestions[this.questionIndex];
    this.answers.push({ word: q.entry.word, selected: answer, correct: q.entry.meaning, ok: answer === q.entry.meaning });
  }
  nextQuestion(): void {
    if (this.selectedAnswer === null) return;
    if (this.questionIndex + 1 >= this.quizQuestions.length) this.quizFinished = true;
    else { this.questionIndex++; this.selectedAnswer = null; }
  }
  resetQuiz(): void { this.quizQuestions = []; this.questionIndex = 0; this.selectedAnswer = null; this.answers = []; this.quizFinished = false; }
  get score(): number { return this.answers.filter(x => x.ok).length; }
}
