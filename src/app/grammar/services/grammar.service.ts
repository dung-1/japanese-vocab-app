import { HttpClient } from '@angular/common/http';
import { Inject, Injectable, PLATFORM_ID } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { GrammarItem, GrammarQuizQuestion, GrammarQuizResult } from '../models/grammar.model';
import { LearningAdditionsService } from '../../services/learning-additions.service';

export interface GrammarSectionConfig {
  id: string;
  title: string;
  description: string;
  startLesson: number;
  endLesson: number;
}

export interface GrammarReviewGroup {
  id: string;
  title: string;
}

export interface GrammarLevelConfig {
  level: string;
  lessons: number;
  startLesson: number;
  sections?: GrammarSectionConfig[];
  reviewGroups?: GrammarReviewGroup[];
}

const N2_SECTIONS: GrammarSectionConfig[] = [
  {
    id: 'part1',
    title: '第1部 文の文法1',
    description: 'ことがらを説明する・主観を含めて説明する・主観を述べる',
    startLesson: 1,
    endLesson: 26,
  },
  {
    id: 'part2',
    title: '第2部 文の文法2',
    description: '文の組み立て',
    startLesson: 27,
    endLesson: 29,
  },
  {
    id: 'part3',
    title: '第3部 文章の文法',
    description: '文章の中で使う文法',
    startLesson: 30,
    endLesson: 41,
  },
];

const N2_REVIEW_GROUPS: GrammarReviewGroup[] = [
  { id: 'A', title: '元の言葉に着目' },
  { id: 'B', title: '「言う・する」を使った言い方' },
  { id: 'C', title: '古い言葉を使った言い方' },
  { id: 'D', title: '「もの・こと」を使った言い方' },
  { id: 'E', title: '「わけ・ところ」を使った言い方' },
  { id: 'F', title: '二つの言葉を組にする言い方・助詞' },
  { id: 'G', title: '文法的性質の整理' },
];

const LEVEL_CONFIG: GrammarLevelConfig[] = [
  { level: 'N5', lessons: 5, startLesson: 1 },
  { level: 'N4', lessons: 8, startLesson: 1 },
  { level: 'N3', lessons: 30, startLesson: 1 },
  {
    level: 'N2',
    lessons: 41,
    startLesson: 1,
    sections: N2_SECTIONS,
    reviewGroups: N2_REVIEW_GROUPS,
  },
];

@Injectable({ providedIn: 'root' })
export class GrammarService {
  readonly levels: GrammarLevelConfig[] = LEVEL_CONFIG;

  private statsKey = 'grammar-stats';

  constructor(
    private http: HttpClient,
    @Inject(PLATFORM_ID) private platformId: object,
    private additions: LearningAdditionsService
  ) {}

  // ─── Data Loading ─────────────────────────────────────────────────────────

  preloadAll(): void {
    if (!isPlatformBrowser(this.platformId)) return;
    this.levels.forEach(({ level, lessons, startLesson }) => {
      for (let i = startLesson; i < startLesson + lessons; i++) {
        const key = this.cacheKey(level, i);
        if (!localStorage.getItem(key)) {
          this.http
            .get<GrammarItem[]>(`assets/grammar/${level}/lesson${i}.json`)
            .subscribe({
              next: (data) => localStorage.setItem(key, JSON.stringify(data)),
              error: () => { /* file chưa có — bỏ qua */ },
            });
        }
      }
    });
  }

  loadLesson(level: string, lesson: number): Promise<GrammarItem[]> {
    return new Promise((resolve) => {
      if (!isPlatformBrowser(this.platformId)) { resolve([]); return; }

      const key = this.cacheKey(level, lesson);
      const cached = localStorage.getItem(key);
      if (cached) {
        void this.mergeGrammarAdditions(JSON.parse(cached), level, lesson).then(items => resolve(this.shuffle(items)));
        return;
      }

      this.http
        .get<GrammarItem[]>(`assets/grammar/${level}/lesson${lesson}.json`)
        .subscribe({
          next: (data) => {
            localStorage.setItem(key, JSON.stringify(data));
            void this.mergeGrammarAdditions(data, level, lesson).then(items => resolve(this.shuffle(items)));
          },
          error: () => resolve([]),
        });
    });
  }

  subscribeToLessonAdditions(level: string, lesson: number, onInsert: (entry: GrammarItem) => void): () => void {
    return this.additions.subscribeToLesson('grammar', level, lesson, entry => onInsert(entry as unknown as GrammarItem));
  }

  private async mergeGrammarAdditions(data: GrammarItem[], level: string, lesson: number): Promise<GrammarItem[]> {
    const additions = await this.additions.getLessonAdditions('grammar', level, lesson);
    return this.additions.mergeEntries(data as unknown as Record<string, unknown>[], additions, 'pattern') as unknown as GrammarItem[];
  }

  // ─── Quiz Generation ──────────────────────────────────────────────────────

  generateQuiz(items: GrammarItem[], count: number): GrammarQuizQuestion[] {
    const pool = this.shuffle([...items]).slice(0, count);
    const types: GrammarQuizQuestion['type'][] = [
      'meaning-to-pattern',
      'pattern-to-meaning',
      'formula-check',
      'example-match',
      'fill-blank',
    ];

    return pool.map((item, i) => {
      const type = types[i % types.length];
      return this.buildQuestion(item, type, items);
    });
  }

  private buildQuestion(
    item: GrammarItem,
    type: GrammarQuizQuestion['type'],
    allItems: GrammarItem[]
  ): GrammarQuizQuestion {
    switch (type) {
      case 'meaning-to-pattern': {
        const options = this.getOptions(item.pattern, item, allItems, i => i.pattern);
        return {
          id: `${item.id ?? item.pattern}-mp`,
          type,
          question: `"${item.meaning}" tương ứng với mẫu ngữ pháp nào?`,
          correctAnswer: item.pattern,
          options,
          grammarItem: item,
        };
      }
      case 'pattern-to-meaning': {
        const options = this.getOptions(item.meaning, item, allItems, i => i.meaning);
        return {
          id: `${item.id ?? item.pattern}-pm`,
          type,
          question: `Mẫu ngữ pháp "${item.pattern}" có nghĩa là gì?`,
          correctAnswer: item.meaning,
          options,
          grammarItem: item,
        };
      }
      case 'formula-check': {
        const options = this.getOptions(item.connection.formula, item, allItems, i => i.connection.formula);
        return {
          id: `${item.id ?? item.pattern}-fc`,
          type,
          question: `Cách nối "${item.pattern}" vào câu là gì?`,
          correctAnswer: item.connection.formula,
          options,
          grammarItem: item,
        };
      }
      case 'example-match': {
        const example = item.examples[0];
        const options = this.getOptions(item.pattern, item, allItems, i => i.pattern);
        return {
          id: `${item.id ?? item.pattern}-em`,
          type,
          question: `Câu "${example.vietnamese}" dùng mẫu ngữ pháp nào?`,
          correctAnswer: item.pattern,
          options,
          grammarItem: item,
        };
      }
      case 'fill-blank': {
        const example = item.examples[0] ?? { japanese: item.pattern, romaji: '', vietnamese: '' };
        const blankTarget = example.highlight_keyword || item.pattern;
        const blanked = example.japanese.includes(blankTarget)
          ? example.japanese.replace(blankTarget, '___')
          : example.japanese;
        const options = this.getOptions(item.pattern, item, allItems, i => i.pattern);
        return {
          id: `${item.id ?? item.pattern}-fb`,
          type,
          question: `Điền vào chỗ trống: "${blanked}"`,
          correctAnswer: item.pattern,
          options,
          grammarItem: item,
        };
      }
    }
  }

  private getOptions(
    correctValue: string,
    currentItem: GrammarItem,
    allItems: GrammarItem[],
    selector: (item: GrammarItem) => string
  ): string[] {
    const uniqueOptions = new Set<string>([correctValue]);
    const distractorValues = this.shuffle(
      allItems
        .filter(item => !this.isSameItem(item, currentItem))
        .map(selector)
        .filter(value => value && value !== correctValue)
    );

    for (const value of distractorValues) {
      if (uniqueOptions.size >= 4) break;
      uniqueOptions.add(value);
    }

    const result = Array.from(uniqueOptions);
    return this.shuffle(result);
  }

  private isSameItem(a: GrammarItem, b: GrammarItem): boolean {
    if (a.id && b.id) return a.id === b.id;
    return a.pattern === b.pattern && a.meaning === b.meaning;
  }

  // ─── Stats ────────────────────────────────────────────────────────────────

  saveQuizResult(level: string, lesson: number, results: GrammarQuizResult[]): void {
    if (!isPlatformBrowser(this.platformId)) return;
    const correct = results.filter(r => r.isCorrect).length;
    const score = Math.round((correct / results.length) * 100);
    const stats = this.loadStats();
    const key = `${level}-${lesson}`;
    const prev = stats[key];
    stats[key] = {
      level,
      lesson,
      lastScore: score,
      bestScore: prev ? Math.max(prev.bestScore, score) : score,
      attempts: prev ? prev.attempts + 1 : 1,
      lastDate: new Date().toISOString(),
    };
    localStorage.setItem(this.statsKey, JSON.stringify(stats));
  }

  loadStats(): Record<string, any> {
    if (!isPlatformBrowser(this.platformId)) return {};
    try {
      return JSON.parse(localStorage.getItem(this.statsKey) ?? '{}');
    } catch { return {}; }
  }

  getOverallStats(): { totalLessons: number; avgScore: number; totalAttempts: number } {
    const stats = this.loadStats();
    const entries = Object.values(stats) as any[];
    if (!entries.length) return { totalLessons: 0, avgScore: 0, totalAttempts: 0 };
    const avgScore = Math.round(entries.reduce((s, e) => s + e.lastScore, 0) / entries.length);
    return {
      totalLessons: entries.length,
      avgScore,
      totalAttempts: entries.reduce((s, e) => s + e.attempts, 0),
    };
  }

  // ─── Util ─────────────────────────────────────────────────────────────────

  shuffle<T>(arr: T[]): T[] {
    const a = [...arr];
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }

  private cacheKey(level: string, lesson: number): string {
    return `grammar-${level}-lesson${lesson}`;
  }
}
