'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { DatabaseSync } = require('node:sqlite');
const core = require('../scripts/title-studies/core.cjs');
const { buildCatalog } = require('../scripts/title-studies/generate-audio-catalog.cjs');
const nativeCatalog = require('../scripts/title-studies/generate-native-catalog.cjs');

const catalog = buildCatalog();
const webPath = nativeCatalog.DEFAULT_WEB_OUTPUT;
const androidPath = nativeCatalog.DEFAULT_ANDROID_OUTPUT;
const expectedKeys = catalog.entries.map(entry => entry.key);

function openDatabase(databasePath = webPath) {
  return new DatabaseSync(databasePath, { readOnly: true });
}

function hash(bytes) {
  return createHash('sha256').update(bytes).digest('hex');
}

test('catálogo SQLite empacotado contém 2.103 estudos narráveis e metadados verificáveis', () => {
  assert.ok(fs.existsSync(webPath), 'catálogo web deve existir');
  assert.ok(fs.existsSync(androidPath), 'catálogo deve estar nos assets Android');
  assert.deepEqual(fs.readFileSync(androidPath), fs.readFileSync(webPath));

  const db = openDatabase();
  try {
    assert.equal(db.prepare('PRAGMA integrity_check').get().integrity_check, 'ok');
    assert.equal(db.prepare('PRAGMA user_version').get().user_version, nativeCatalog.SCHEMA_VERSION);
    assert.equal(db.prepare('PRAGMA application_id').get().application_id, nativeCatalog.APPLICATION_ID);

    const metadata = Object.fromEntries(
      db.prepare('SELECT name, value FROM catalog_metadata ORDER BY name')
        .all().map(row => [row.name, row.value])
    );
    assert.equal(metadata.schema_version, String(nativeCatalog.SCHEMA_VERSION));
    assert.equal(metadata.study_count, '2103');
    assert.equal(metadata.source, 'www/data/titleStudies.js');
    assert.match(metadata.catalog_sha256, /^[a-f0-9]{64}$/);
    assert.equal(metadata.order, 'book_index,chapter_index,start_verse_index');
    assert.equal(db.prepare('SELECT count(*) AS n FROM studies').get().n, 2103);
    assert.equal(db.prepare('SELECT count(DISTINCT study_key) AS n FROM studies').get().n, 2103);
    assert.equal(db.prepare('SELECT count(*) AS n FROM related_references').get().n,
      catalog.entries.reduce((count, entry) => count + entry.study.referencias.length, 0));
  } finally {
    db.close();
  }
});

test('ordinal, studyKey, títulos, referências e conteúdo editorial correspondem à fonte canônica', () => {
  const official = core.readModule(core.OFFICIAL);
  const officialKeys = Object.keys(official).sort((a, b) => {
    const pa = a.split('-').map(Number);
    const pb = b.split('-').map(Number);
    return pa[0] - pb[0] || pa[1] - pb[1] || pa[2] - pb[2];
  });
  assert.deepEqual(expectedKeys, officialKeys);

  const db = openDatabase();
  try {
    const rows = db.prepare(`
      SELECT ordinal, study_key, title, reference, book_index, book_name,
        book_abbrev, chapter_index, chapter_number, start_verse_index,
        start_verse, end_verse, editorial_status, identification,
        explanation, context, application, concepts
      FROM studies ORDER BY ordinal
    `).all();
    assert.equal(rows.length, catalog.entries.length);

    for (const [ordinal, row] of rows.entries()) {
      const entry = catalog.entries[ordinal];
      assert.equal(row.ordinal, ordinal);
      assert.equal(row.study_key, entry.key);
      assert.equal(row.title, entry.title);
      assert.equal(row.reference, entry.reference);
      assert.equal(row.book_index, entry.bookIndex);
      assert.equal(row.book_name, entry.bookName);
      assert.equal(row.book_abbrev, entry.bookAbbrev || '');
      assert.equal(row.chapter_index, entry.chapterIndex);
      assert.equal(row.chapter_number, entry.chapterNumber);
      assert.equal(row.start_verse_index, entry.startVerseIndex);
      assert.equal(row.start_verse, entry.startVerse);
      assert.equal(row.end_verse, entry.endVerse);
      assert.equal(row.editorial_status, entry.status);
      assert.deepEqual(
        [row.identification, row.explanation, row.context, row.application, row.concepts],
        [entry.study.identificacao, entry.study.explicacao, entry.study.contexto,
          entry.study.aplicacao, entry.study.conceitos]
      );

      const references = db.prepare(`
        SELECT reference_ordinal, reference_text, explanation
        FROM related_references WHERE study_ordinal = ? ORDER BY reference_ordinal
      `).all(ordinal);
      assert.deepEqual(references.map(reference => ({
        ref: reference.reference_text,
        explicacao: reference.explanation,
      })), entry.study.referencias);
    }
  } finally {
    db.close();
  }
});

test('studyKey e ordinal têm consultas indexadas e consultas pelo studyKey retornam o ordinal canônico', () => {
  const db = openDatabase();
  try {
    const byOrdinal = db.prepare(
      'SELECT ordinal, study_key FROM studies WHERE ordinal = ?'
    );
    const byKey = db.prepare(
      'SELECT ordinal, study_key FROM studies WHERE study_key = ?'
    );
    for (const ordinal of [0, 1, 100, 1051, 2102]) {
      const expectedKey = expectedKeys[ordinal];
      assert.deepEqual({ ...byOrdinal.get(ordinal) }, { ordinal, study_key: expectedKey });
      assert.deepEqual({ ...byKey.get(expectedKey) }, { ordinal, study_key: expectedKey });
    }
    assert.equal(byKey.get('inexistente'), undefined);
    const keyPlan = db.prepare(
      'EXPLAIN QUERY PLAN SELECT ordinal FROM studies WHERE study_key = ?'
    ).all('0-0-0').map(row => row.detail).join(' ');
    assert.match(keyPlan, /study_key/);
  } finally {
    db.close();
  }
});

test('hash lógico e arquivo SQLite são determinísticos em gerações repetidas', () => {
  const first = nativeCatalog.buildDatabaseBytes(catalog);
  const second = nativeCatalog.buildDatabaseBytes(catalog);
  assert.equal(first.catalogHash, second.catalogHash);
  assert.equal(first.databaseHash, second.databaseHash);
  assert.deepEqual(first.bytes, second.bytes);
  assert.equal(first.databaseHash, hash(fs.readFileSync(webPath)));

  const db = openDatabase();
  try {
    const storedHash = db.prepare(
      "SELECT value FROM catalog_metadata WHERE name = 'catalog_sha256'"
    ).get().value;
    assert.equal(storedHash, nativeCatalog.canonicalCatalogHash(catalog));
  } finally {
    db.close();
  }
});

test('banco empacotado pode ser aberto em modo somente leitura', () => {
  const db = openDatabase(androidPath);
  try {
    assert.throws(() => db.exec(
      "INSERT INTO catalog_metadata(name, value) VALUES ('unexpected', 'write')"
    ));
  } finally {
    db.close();
  }
});

test('destino existente divergente é recusado sem sobrescrita', () => {
  const temporaryDirectory = fs.mkdtempSync(
    path.join(os.tmpdir(), 'native-catalog-no-overwrite-')
  );
  const webOutput = path.join(temporaryDirectory, 'web.sqlite');
  const androidOutput = path.join(temporaryDirectory, 'android.sqlite');
  const sentinel = Buffer.from('preservar conteúdo preexistente');
  fs.writeFileSync(androidOutput, sentinel, { flag: 'wx' });

  try {
    assert.throws(() => nativeCatalog.generateNativeCatalog({
      catalog,
      webOutput,
      androidOutput,
    }), /nenhum destino foi alterado/);
    assert.equal(fs.existsSync(webOutput), false);
    assert.deepEqual(fs.readFileSync(androidOutput), sentinel);
  } finally {
    fs.rmSync(temporaryDirectory, { recursive: true, force: true });
  }
});
