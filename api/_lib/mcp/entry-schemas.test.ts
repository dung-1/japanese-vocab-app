import assert from 'node:assert/strict';
import test from 'node:test';
import { normalizeEntryKey, validateLearningEntry } from './entry-schemas';

test('validates vocabulary entries and creates normalized identity keys', () => {
  const entry = { kanji: ' 求職 ', hiragana: 'きゅうしょく', hanViet: 'CẦU CHỨC', meaning: 'tìm việc' };
  assert.equal(normalizeEntryKey('vocabulary', entry), '求職');
  assert.equal((validateLearningEntry('vocabulary', entry) as { kanji: string }).kanji, '求職');
});

test('rejects incomplete vocabulary entries', () => {
  assert.throws(() => validateLearningEntry('vocabulary', { kanji: '求職' }));
});

test('validates kanji entries with nested examples', () => {
  assert.doesNotThrow(() => validateLearningEntry('kanji', {
    kanji: '雇', amHan: 'Cố', nghia: 'Thuê', onyomi: 'コ', kunyomi: 'やと.う',
    mnemonic: { text: 'Gợi nhớ' },
    examples: [{ word: '雇う', reading: 'やとう', meaning: 'thuê' }],
  }));
});

test('validates grammar structure and rejects an incorrect domain', () => {
  const grammar = {
    domain: 'grammar', pattern: '～際（に）', meaning: 'khi',
    connection: { formula: 'V + 際', note: 'Cách dùng' },
    core_nuance: 'Trang trọng',
    examples: [{ japanese: '利用の際', reading: 'りようのさい', romaji: 'riyou no sai', vietnamese: 'khi sử dụng', highlight_keyword: '際' }],
  };
  assert.equal(normalizeEntryKey('grammar', grammar), '～際（に）');
  assert.throws(() => validateLearningEntry('grammar', { ...grammar, domain: 'kanji' }));
});

test('adverb entries are restricted to N3 and require examples', () => {
  const adverb = {
    word: 'まずまず', hiragana: 'まずまず', meaning: 'tạm ổn', level: 'N3',
    examples: [{ sentence: '結果はまずまずだった。', reading: '', meaning: 'Kết quả khá ổn.' }],
  };
  assert.equal(normalizeEntryKey('adverb', adverb), 'まずまず');
  assert.throws(() => validateLearningEntry('adverb', { ...adverb, level: 'N2' }));
  assert.throws(() => validateLearningEntry('adverb', { ...adverb, examples: [] }));
});
