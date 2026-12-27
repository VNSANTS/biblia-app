'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const dataRoot = path.join(root, 'www/data/bible');
const expectedIds = ['acf', 'alm1911', 'blivre', 'onbv'];
let importId = 0;

async function importSource(file) {
  const source = fs.readFileSync(path.join(root, file), 'utf8');
  return import(`data:text/javascript;base64,${Buffer.from(source).toString('base64')}#${++importId}`);
}

async function loadRepository(catalog) {
  let source = fs.readFileSync(path.join(root, 'www/js/data-access/bibleRepository.js'), 'utf8');
  source = source.replace(
    "import { getBibleVersionMeta } from '../state/bibleVersion.js';",
    "const getBibleVersionMeta = () => ({ id: 'acf', name: 'Almeida Corrigida Fiel', available: true });"
  );
  source = source.replace(
    "import { getVersionMeta } from '../../data/bibleVersions.js';",
    `const versions = ${JSON.stringify(catalog)};\nconst getVersionMeta = (id) => versions.find((version) => version.id === id) || versions.find((version) => version.id === 'acf');`
  );
  for (const [before, after] of [
    ['new URL(`../../data/bible/${versionId}/index.json`, import.meta.url)', '`mock://bible/${versionId}/index.json`'],
    ['new URL(`../../data/bible/${versionId}/${bookIndex}.json`, import.meta.url)', '`mock://bible/${versionId}/${bookIndex}.json`'],
    ['new URL(`../../data/bible/${versionId}/extras.json`, import.meta.url)', '`mock://bible/${versionId}/extras.json`'],
  ]) {
    assert.ok(source.includes(before), `URL de asset esperado não encontrado: ${before}`);
    source = source.replace(before, after);
  }
  return import(`data:text/javascript;base64,${Buffer.from(source).toString('base64')}#${++importId}`);
}

test('catálogos principal e servido têm as mesmas quatro versões e ACF é o padrão', async () => {
  const mainCatalog = await importSource('data/bibleVersions.js');
  const servedCatalog = await importSource('www/data/bibleVersions.js');
  const project = catalog => catalog.BIBLE_VERSIONS.map(({ id, label, name, available, license, attribution }) => ({
    id, label, name, available, ...(license ? { license } : {}), ...(attribution ? { attribution } : {}),
  }));
  assert.deepEqual(project(mainCatalog), project(servedCatalog));
  assert.deepEqual(servedCatalog.BIBLE_VERSIONS.map(version => version.id), expectedIds);
  assert.ok(servedCatalog.BIBLE_VERSIONS.every(version => version.available === true));
  assert.equal(mainCatalog.DEFAULT_BIBLE_VERSION, 'acf');
  assert.equal(servedCatalog.DEFAULT_BIBLE_VERSION, 'acf');
});

test('assets Android preparados para o próximo build estão sincronizados com os módulos web', () => {
  const mirroredFiles = [
    'data/bibleVersions.js',
    'js/state/bibleVersion.js',
    'js/data-access/bibleRepository.js',
    'js/features/settings/settings.js',
    'js/features/bible/bookList.js',
    'js/features/bible/verseExplanation.js',
    'js/features/bible/studyCorner.js',
  ];
  for (const file of mirroredFiles) {
    assert.equal(
      fs.readFileSync(path.join(root, 'android/app/src/main/assets/public', file), 'utf8'),
      fs.readFileSync(path.join(root, 'www', file), 'utf8'),
      `${file}: asset Android precisa corresponder à fonte web`
    );
  }
});

test('índices e arquivos das quatro versões contêm 66 livros e todos os capítulos válidos', () => {
  let canonicalNames;
  for (const version of expectedIds) {
    const directory = path.join(dataRoot, version);
    const index = JSON.parse(fs.readFileSync(path.join(directory, 'index.json'), 'utf8'));
    assert.equal(index.length, 66, `${version}: quantidade de livros`);
    assert.equal(new Set(index.map(book => book.name)).size, 66, `${version}: nomes únicos`);
    if (canonicalNames) assert.deepEqual(index.map(book => book.name), canonicalNames, `${version}: ordem canônica`);
    else canonicalNames = index.map(book => book.name);
    assert.equal(index.reduce((sum, book) => sum + book.chapterCount, 0), 1189, `${version}: total de capítulos`);

    for (const [bookIndex, metadata] of index.entries()) {
      const file = path.join(directory, `${bookIndex}.json`);
      assert.ok(fs.existsSync(file), `${version}: arquivo do livro ${bookIndex}`);
      const book = JSON.parse(fs.readFileSync(file, 'utf8'));
      assert.equal(book.name, metadata.name, `${version}/${bookIndex}: nome`);
      assert.equal(book.abbrev, metadata.abbrev, `${version}/${bookIndex}: abreviação`);
      assert.equal(book.chapters.length, metadata.chapterCount, `${version}/${bookIndex}: capítulos`);
      for (const [chapterIndex, chapter] of book.chapters.entries()) {
        assert.ok(Array.isArray(chapter) && chapter.length > 0, `${version}/${bookIndex}/${chapterIndex + 1}: capítulo vazio`);
        assert.ok(chapter.every(verse => typeof verse === 'string' && verse.trim()), `${version}/${bookIndex}/${chapterIndex + 1}: versículo vazio/inválido`);
      }
    }
  }
});

test('repositório lê capítulos e versículos reais nas quatro versões sem mudar a seleção', async () => {
  const catalogModule = await importSource('www/data/bibleVersions.js');
  const repository = await loadRepository(catalogModule.BIBLE_VERSIONS);
  const originalFetch = globalThis.fetch;
  const requested = [];
  globalThis.fetch = async url => {
    const match = String(url).match(/^mock:\/\/bible\/([^/]+)\/(index|\d+)\.json$/);
    assert.ok(match, `URL inesperada do asset: ${url}`);
    const [, version, file] = match;
    requested.push(`${version}/${file}`);
    const contents = fs.readFileSync(path.join(dataRoot, version, `${file}.json`), 'utf8');
    return { ok: true, status: 200, json: async () => JSON.parse(contents) };
  };
  try {
    for (const version of expectedIds) {
      const books = await repository.getAllBooksFromVersion(version);
      assert.equal(books.length, 66, `${version}: lista de livros`);
      assert.equal(books[0].name, 'Gênesis');
      assert.equal(books[42].name, 'João');
      assert.deepEqual(await repository.getChapterFromVersion(version, 0, 0),
        JSON.parse(fs.readFileSync(path.join(dataRoot, version, '0.json'), 'utf8')).chapters[0]);
      const john3 = await repository.getChapterFromVersion(version, 42, 2);
      assert.ok(john3[15]?.trim(), `${version}: João 3:16`);
      assert.equal(await repository.getVerseFromVersion(version, 42, 2, 15), john3[15]);
    }
    assert.ok(requested.includes('alm1911/index'));
    assert.ok(requested.includes('blivre/42'));
    assert.ok(requested.includes('onbv/0'));
    assert.equal(await repository.getVerseFromVersion('versao-inexistente', 0, 0, 0).then(() => 'resolved', () => 'rejected'), 'rejected');
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('estado padrão continua ACF, seleção das demais versões persiste e chave inválida volta ao padrão', async () => {
  const catalog = await importSource('www/data/bibleVersions.js');
  const storage = new Map();
  const loadState = async () => {
    let source = fs.readFileSync(path.join(root, 'www/js/state/bibleVersion.js'), 'utf8');
    source = source.replace(
      "import { getItem, setItem, STORAGE_KEYS } from '../utils/storage.js';",
      `const STORAGE_KEYS = { bibleVersion: 'biblia:bible-version' };\nconst getItem = (key, fallback) => storage.has(key) ? storage.get(key) : fallback;\nconst setItem = (key, value) => storage.set(key, value);`
    );
    source = source.replace(
      "import { BIBLE_VERSIONS, DEFAULT_BIBLE_VERSION } from '../../data/bibleVersions.js';",
      `const BIBLE_VERSIONS = ${JSON.stringify(catalog.BIBLE_VERSIONS)};\nconst DEFAULT_BIBLE_VERSION = 'acf';`
    );
    return import(`data:text/javascript;base64,${Buffer.from(`const storage = globalThis.__bibleVersionStorage;\n${source}`).toString('base64')}#${++importId}`);
  };
  globalThis.__bibleVersionStorage = storage;
  try {
    let state = await loadState();
    assert.equal(state.getBibleVersion(), 'acf');
    for (const id of ['alm1911', 'blivre', 'onbv']) {
      state.setBibleVersion(id);
      assert.equal(storage.get('biblia:bible-version'), id);
      state = await loadState();
      assert.equal(state.getBibleVersion(), id, `${id}: seleção após recarregar`);
    }
    assert.throws(() => state.setBibleVersion('desconhecida'), /Versão bíblica indisponível/);
    storage.set('biblia:bible-version', 'desconhecida');
    state = await loadState();
    assert.equal(state.getBibleVersion(), 'acf');
    assert.equal(storage.get('biblia:bible-version'), 'acf');
  } finally {
    delete globalThis.__bibleVersionStorage;
  }
});

test('seletores e comparações usam catálogo disponível e mostram contagem dinâmica de versões', () => {
  const read = file => fs.readFileSync(path.join(root, file), 'utf8');
  const bookList = read('www/js/features/bible/bookList.js');
  const settings = read('www/js/features/settings/settings.js');
  const verseExplanation = read('www/js/features/bible/verseExplanation.js');
  const studyCorner = read('www/js/features/bible/studyCorner.js');
  assert.match(bookList, /BIBLE_VERSIONS\.filter\(\(v\) => v\.available !== false\)/);
  assert.match(bookList, /setBibleVersion\(id\)/);
  assert.match(settings, /BIBLE_VERSIONS\.filter\(\(v\) => v\.available !== false\)/);
  assert.match(settings, /setBibleVersion\(e\.target\.value\)/);
  assert.match(verseExplanation, /Comparar nas \$\{BIBLE_VERSIONS\.filter\(\(v\) => v\.available !== false\)\.length\} versões/);
  assert.match(verseExplanation, /BIBLE_VERSIONS\.filter\(\(v\) => v\.available !== false\)/);
  assert.match(studyCorner, /BIBLE_VERSIONS\.filter\(\(v\) => v\.available !== false\)/);
});
