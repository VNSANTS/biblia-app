'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const core = require('../scripts/title-studies/core.cjs');
const { buildCatalog } = require(
  '../scripts/title-studies/generate-audio-catalog.cjs'
);

const original = core.readModule(core.OFFICIAL);
const catalog = buildCatalog();

test('catálogo contém todos os 2.103 estudos oficiais', () => {
  assert.equal(catalog.schemaVersion, 1);
  assert.equal(catalog.count, 2103);
  assert.equal(catalog.entries.length, 2103);
});

test('não existem chaves duplicadas ou estudos ausentes', () => {
  const expected = Object.keys(original).sort();
  const actual = catalog.entries.map((entry) => entry.key).sort();

  assert.deepStrictEqual(actual, expected);
  assert.equal(new Set(actual).size, actual.length);
});

test('ordem segue livro, capítulo e versículo inicial', () => {
  for (let i = 1; i < catalog.entries.length; i += 1) {
    const previous = catalog.entries[i - 1];
    const current = catalog.entries[i];

    const previousPosition = [
      previous.bookIndex,
      previous.chapterIndex,
      previous.startVerseIndex,
    ];
    const currentPosition = [
      current.bookIndex,
      current.chapterIndex,
      current.startVerseIndex,
    ];

    assert.ok(
      previousPosition[0] < currentPosition[0] ||
      (previousPosition[0] === currentPosition[0] &&
        previousPosition[1] < currentPosition[1]) ||
      (previousPosition[0] === currentPosition[0] &&
        previousPosition[1] === currentPosition[1] &&
        previousPosition[2] < currentPosition[2]),
      `Ordem incorreta entre ${previous.key} e ${current.key}`
    );
  }
});

test('conteúdo editorial permanece idêntico ao arquivo oficial', () => {
  for (const entry of catalog.entries) {
    assert.deepStrictEqual(entry.study, original[entry.key]);
  }
});

test('metadados e limites de passagem são válidos', () => {
  const bible = core.bible('acf');

  for (const entry of catalog.entries) {
    assert.equal(entry.bookIndex, Number(entry.key.split('-')[0]));
    assert.equal(entry.chapterIndex, Number(entry.key.split('-')[1]));
    assert.equal(entry.startVerseIndex, Number(entry.key.split('-')[2]));
    assert.equal(entry.startVerse, entry.startVerseIndex + 1);
    assert.ok(entry.title.trim().length > 0);
    assert.ok(entry.reference.includes(entry.bookName));
    assert.ok(entry.endVerse >= entry.startVerse);

    const verses = bible.book(entry.bookIndex).chapters[entry.chapterIndex];
    assert.ok(entry.endVerse <= verses.length);
  }
});

test('classificação editorial preserva os totais conhecidos', () => {
  const counts = catalog.entries.reduce((result, entry) => {
    result[entry.status] = (result[entry.status] || 0) + 1;
    return result;
  }, {});

  assert.equal(counts.approved, 12);
  assert.equal(counts.provisional, 2016);
  assert.equal(counts.unverified, 75);
});

test('primeira e última posições seguem a ordem canônica', () => {
  assert.equal(catalog.entries[0].bookIndex, 0);
  assert.equal(catalog.entries[0].chapterIndex, 0);
  assert.equal(catalog.entries[0].startVerseIndex, 0);

  const last = catalog.entries[catalog.entries.length - 1];
  for (let i = 1; i < catalog.entries.length; i += 1) {
    assert.ok(
      catalog.entries[i].bookIndex >= catalog.entries[i - 1].bookIndex
    );
  }
  assert.ok(last.bookIndex <= 65);
});
