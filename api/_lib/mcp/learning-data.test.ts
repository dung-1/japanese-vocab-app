import assert from 'node:assert/strict';
import test from 'node:test';
import { getLearningCatalog, getLesson, listLevels, searchLearningData } from './learning-data';

test('catalog lists only levels with actual lesson data', () => {
  const catalog = getLearningCatalog();
  assert.deepEqual(catalog.vocabulary.map((item) => item.level), ['N2', 'N3', 'N4', 'N5', 'N6']);
  assert.deepEqual(catalog.grammar.map((item) => item.level), ['N2', 'N3']);
  assert.deepEqual(catalog.kanji.map((item) => item.level), ['N2', 'N3', 'N4']);
  assert.deepEqual(catalog.adverb.map((item) => item.level), ['N3']);
  assert.equal(listLevels('adverb').includes('N1'), false);
  assert.throws(() => getLesson('adverb', 'N2', 1), /not available/);
});

test('searches vocabulary and nested grammar examples', () => {
  assert.ok(searchLearningData('vocabulary', '節約', 'N3').some((entry) => entry.kanji === '節約'));
  assert.ok(searchLearningData('grammar', 'てからでないと', 'N3').some((entry) => String(entry.pattern).includes('てからでないと')));
  assert.ok(searchLearningData('kanji', '深', 'N3').some((entry) => entry.kanji === '深'));
  assert.ok(searchLearningData('adverb', 'まずまず', 'N3').some((entry) => entry.word === 'まずまず'));
});

test('returns the requested lesson and rejects unavailable lesson numbers', () => {
  const lesson = getLesson('vocabulary', 'N3', 9);
  assert.equal(lesson.level, 'N3');
  assert.equal(lesson.lesson, 9);
  assert.ok(lesson.entries.length > 0);
  assert.throws(() => getLesson('grammar', 'N3', 999), /does not exist/);
});

test('rejects empty search strings and unsupported levels', () => {
  assert.throws(() => searchLearningData('vocabulary', '  '), /must not be empty/);
  assert.throws(() => getLesson('grammar', 'N5', 1), /not available/);
});
