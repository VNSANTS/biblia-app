'use strict';

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { DatabaseSync } = require('node:sqlite');
const { buildCatalog } = require('./generate-audio-catalog.cjs');
const { ROOT } = require('./core.cjs');

const SCHEMA_VERSION = 1;
const EXPECTED_STUDY_COUNT = 2103;
const DEFAULT_WEB_OUTPUT = path.join(
  ROOT, 'www/data/title-study-narration-catalog.sqlite'
);
const DEFAULT_ANDROID_OUTPUT = path.join(
  ROOT, 'android/app/src/main/assets/public/data/title-study-narration-catalog.sqlite'
);
const APPLICATION_ID = 0x42545343; // "BTSC"

function canonicalCatalogHash(catalog) {
  const canonical = JSON.stringify({
    schemaVersion: SCHEMA_VERSION,
    source: catalog.source,
    count: catalog.entries.length,
    entries: catalog.entries,
  });
  return createHash('sha256').update(canonical, 'utf8').digest('hex');
}

function sha256(bytes) {
  return createHash('sha256').update(bytes).digest('hex');
}

function validateCatalog(catalog) {
  if (!catalog || !Array.isArray(catalog.entries) || catalog.count !== catalog.entries.length) {
    throw new Error('Catálogo-fonte inválido: contagem e entradas não correspondem.');
  }
  if (catalog.entries.length !== EXPECTED_STUDY_COUNT) {
    throw new Error(
      `Quantidade inesperada: ${catalog.entries.length}; esperado ${EXPECTED_STUDY_COUNT}.`
    );
  }

  const keys = new Set();
  for (let ordinal = 0; ordinal < catalog.entries.length; ordinal += 1) {
    const entry = catalog.entries[ordinal];
    if (!entry || typeof entry.key !== 'string' || !entry.key || keys.has(entry.key)) {
      throw new Error(`studyKey ausente ou duplicado no ordinal ${ordinal}.`);
    }
    keys.add(entry.key);
    if (!entry.study || typeof entry.study !== 'object' || Array.isArray(entry.study)) {
      throw new Error(`Estudo narrável ausente no ordinal ${ordinal} (${entry.key}).`);
    }
    for (const field of [
      'title', 'reference', 'bookName', 'bookIndex', 'chapterNumber',
      'chapterIndex', 'startVerse', 'endVerse', 'startVerseIndex',
    ]) {
      if (entry[field] === undefined || entry[field] === null || entry[field] === '') {
        throw new Error(`Campo ${field} ausente em ${entry.key}.`);
      }
    }
    for (const field of [
      'identificacao', 'explicacao', 'contexto', 'aplicacao', 'conceitos',
    ]) {
      if (typeof entry.study[field] !== 'string') {
        throw new Error(`Campo editorial ${field} inválido em ${entry.key}.`);
      }
    }
    if (!Array.isArray(entry.study.referencias)) {
      throw new Error(`Referências relacionadas inválidas em ${entry.key}.`);
    }
    for (const [referenceOrdinal, reference] of entry.study.referencias.entries()) {
      if (typeof reference?.ref !== 'string' || typeof reference?.explicacao !== 'string') {
        throw new Error(
          `Referência ${referenceOrdinal} incompleta em ${entry.key}.`
        );
      }
    }
    if (ordinal > 0) {
      const previous = catalog.entries[ordinal - 1];
      const before = [previous.bookIndex, previous.chapterIndex, previous.startVerseIndex];
      const current = [entry.bookIndex, entry.chapterIndex, entry.startVerseIndex];
      const ordered = before[0] < current[0] ||
        (before[0] === current[0] && before[1] < current[1]) ||
        (before[0] === current[0] && before[1] === current[1] && before[2] < current[2]);
      if (!ordered) throw new Error(`Ordem canônica inválida entre ${previous.key} e ${entry.key}.`);
    }
  }
}

function createDatabaseFile(databasePath, catalog, catalogHash) {
  const db = new DatabaseSync(databasePath);
  try {
    db.exec(`
      PRAGMA page_size = 4096;
      PRAGMA encoding = 'UTF-8';
      PRAGMA journal_mode = DELETE;
      PRAGMA synchronous = FULL;
      PRAGMA application_id = ${APPLICATION_ID};
      PRAGMA user_version = ${SCHEMA_VERSION};
      CREATE TABLE catalog_metadata (
        name TEXT PRIMARY KEY NOT NULL,
        value TEXT NOT NULL
      ) WITHOUT ROWID;
      CREATE TABLE studies (
        ordinal INTEGER PRIMARY KEY NOT NULL,
        study_key TEXT NOT NULL UNIQUE,
        title TEXT NOT NULL,
        reference TEXT NOT NULL,
        book_index INTEGER NOT NULL,
        book_name TEXT NOT NULL,
        book_abbrev TEXT NOT NULL,
        chapter_index INTEGER NOT NULL,
        chapter_number INTEGER NOT NULL,
        start_verse_index INTEGER NOT NULL,
        start_verse INTEGER NOT NULL,
        end_verse INTEGER NOT NULL,
        editorial_status TEXT NOT NULL,
        identification TEXT NOT NULL,
        explanation TEXT NOT NULL,
        context TEXT NOT NULL,
        application TEXT NOT NULL,
        concepts TEXT NOT NULL
      );
      CREATE INDEX studies_by_book_position
        ON studies(book_index, chapter_index, start_verse_index);
      CREATE TABLE related_references (
        study_ordinal INTEGER NOT NULL REFERENCES studies(ordinal),
        reference_ordinal INTEGER NOT NULL,
        reference_text TEXT NOT NULL,
        explanation TEXT NOT NULL,
        PRIMARY KEY (study_ordinal, reference_ordinal)
      ) WITHOUT ROWID;
    `);

    const insertMetadata = db.prepare(
      'INSERT INTO catalog_metadata(name, value) VALUES (?, ?)'
    );
    const metadata = [
      ['schema_version', String(SCHEMA_VERSION)],
      ['source', catalog.source],
      ['study_count', String(catalog.entries.length)],
      ['catalog_sha256', catalogHash],
      ['order', 'book_index,chapter_index,start_verse_index'],
    ];

    const insertStudy = db.prepare(`
      INSERT INTO studies (
        ordinal, study_key, title, reference, book_index, book_name,
        book_abbrev, chapter_index, chapter_number, start_verse_index,
        start_verse, end_verse, editorial_status, identification,
        explanation, context, application, concepts
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    const insertReference = db.prepare(`
      INSERT INTO related_references (
        study_ordinal, reference_ordinal, reference_text, explanation
      ) VALUES (?, ?, ?, ?)
    `);

    db.exec('BEGIN IMMEDIATE');
    for (const [name, value] of metadata) insertMetadata.run(name, value);

    catalog.entries.forEach((entry, ordinal) => {
      const study = entry.study;
      insertStudy.run(
        ordinal,
        entry.key,
        entry.title,
        entry.reference,
        entry.bookIndex,
        entry.bookName,
        entry.bookAbbrev || '',
        entry.chapterIndex,
        entry.chapterNumber,
        entry.startVerseIndex,
        entry.startVerse,
        entry.endVerse,
        entry.status || 'unverified',
        study.identificacao,
        study.explicacao,
        study.contexto,
        study.aplicacao,
        study.conceitos,
      );
      study.referencias.forEach((reference, referenceOrdinal) => {
        insertReference.run(
          ordinal,
          referenceOrdinal,
          reference.ref,
          reference.explicacao,
        );
      });
    });
    db.exec('COMMIT; VACUUM;');
  } catch (error) {
    try { db.exec('ROLLBACK'); } catch (_) {}
    throw error;
  } finally {
    db.close();
  }
}

function buildDatabaseBytes(catalog = buildCatalog()) {
  validateCatalog(catalog);
  const catalogHash = canonicalCatalogHash(catalog);
  const workspace = fs.mkdtempSync(path.join(os.tmpdir(), 'native-study-catalog-'));
  const databasePath = path.join(workspace, 'catalog.sqlite');
  try {
    createDatabaseFile(databasePath, catalog, catalogHash);
    return {
      bytes: fs.readFileSync(databasePath),
      catalogHash,
      databaseHash: sha256(fs.readFileSync(databasePath)),
    };
  } finally {
    fs.rmSync(workspace, { recursive: true, force: true });
  }
}

function ensureFileWithoutOverwrite(destination, bytes) {
  if (fs.existsSync(destination)) {
    const existing = fs.readFileSync(destination);
    if (!existing.equals(bytes)) {
      throw new Error(
        `Destino já existe com conteúdo diferente; não foi sobrescrito: ${destination}`
      );
    }
    return 'verified-existing';
  }

  fs.writeFileSync(destination, bytes, { flag: 'wx', mode: 0o644 });
  const written = fs.readFileSync(destination);
  if (!written.equals(bytes)) {
    throw new Error(`Verificação pós-gravação falhou: ${destination}`);
  }
  return 'created';
}

function generateNativeCatalog({
  catalog = buildCatalog(),
  webOutput = DEFAULT_WEB_OUTPUT,
  androidOutput = DEFAULT_ANDROID_OUTPUT,
} = {}) {
  const generated = buildDatabaseBytes(catalog);
  const destinations = [webOutput, androidOutput];
  for (const destination of destinations) {
    if (!fs.existsSync(path.dirname(destination))) {
      throw new Error(`Diretório de destino inexistente: ${path.dirname(destination)}`);
    }
    if (fs.existsSync(destination) &&
        !fs.readFileSync(destination).equals(generated.bytes)) {
      throw new Error(
        `Destino já existe com conteúdo diferente; nenhum destino foi alterado: ${destination}`
      );
    }
  }

  const results = destinations.map((destination) => ({
    path: destination,
    action: ensureFileWithoutOverwrite(destination, generated.bytes),
  }));
  return {
    ...generated,
    count: catalog.entries.length,
    results,
  };
}

function main() {
  const result = generateNativeCatalog();
  console.log(`Catálogo nativo: ${result.count} estudos; schema ${SCHEMA_VERSION}`);
  console.log(`SHA-256 lógico: ${result.catalogHash}`);
  console.log(`SHA-256 SQLite: ${result.databaseHash}`);
  for (const destination of result.results) {
    console.log(`${destination.action}: ${destination.path}`);
  }
}

if (require.main === module) {
  try {
    main();
  } catch (error) {
    console.error(`ERRO: ${error.message}`);
    process.exitCode = 1;
  }
}

module.exports = {
  APPLICATION_ID,
  DEFAULT_ANDROID_OUTPUT,
  DEFAULT_WEB_OUTPUT,
  EXPECTED_STUDY_COUNT,
  SCHEMA_VERSION,
  buildDatabaseBytes,
  canonicalCatalogHash,
  generateNativeCatalog,
  validateCatalog,
};
