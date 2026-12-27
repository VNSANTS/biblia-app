'use strict';

const fs = require('node:fs');
const path = require('node:path');
const core = require('./core.cjs');

function readStatusSets(root) {
  const source = fs.readFileSync(
    path.join(root, 'www/data/titleStudyStatus.js'), 'utf8'
  );

  function readKeys(name) {
    const pattern = new RegExp(
      `export const ${name} = Object\\.freeze\\((\\[[\\s\\S]*?\\])\\);`
    );
    const match = source.match(pattern);
    if (!match) throw new Error(`Lista editorial não encontrada: ${name}`);
    return JSON.parse(match[1]);
  }

  return {
    approved: new Set(readKeys('APPROVED_TITLE_STUDY_KEYS')),
    provisional: new Set(readKeys('PROVISIONAL_TITLE_STUDY_KEYS')),
  };
}

function buildCatalog(root = core.ROOT) {
  const studies = core.readModule(path.join(root, 'www/data/titleStudies.js'));
  const bible = core.bible('acf');

  const validation = core.validate(studies, bible);
  if (validation.errors.length) {
    throw new Error(
      `Estudos inválidos:\n${validation.errors.slice(0, 20).join('\n')}`
    );
  }

  const status = readStatusSets(root);
  const entries = [];

  for (const [key, study] of Object.entries(studies)) {
    const match = /^(\d+)-(\d+)-(\d+)$/.exec(key);
    if (!match) throw new Error(`Chave inválida: ${key}`);

    const bookIndex = Number(match[1]);
    const chapterIndex = Number(match[2]);
    const startVerseIndex = Number(match[3]);
    const book = bible.index[bookIndex];

    if (!book) throw new Error(`Livro inexistente na chave ${key}`);

    const chapterNumber = chapterIndex + 1;
    const startVerse = startVerseIndex + 1;
    const chapter = bible.book(bookIndex).chapters[chapterIndex];

    if (!chapter) throw new Error(`Capítulo inexistente: ${key}`);

    const titlesFile = path.join(
      root, `www/data/titles/${bookIndex}.json`
    );
    const titles = JSON.parse(fs.readFileSync(titlesFile, 'utf8'));
    const chapterTitles = titles[String(chapterNumber)] || {};
    const title = chapterTitles[String(startVerse)];

    if (typeof title !== 'string' || !title.trim()) {
      throw new Error(`Título correspondente não encontrado: ${key}`);
    }

    const starts = Object.keys(chapterTitles)
      .map(Number)
      .filter((value) => Number.isInteger(value) && value > 0)
      .sort((a, b) => a - b);

    const nextStart = starts.find((value) => value > startVerse);
    let endVerse;

    if (nextStart) {
      endVerse = nextStart - 1;
    } else {
      const escapedBook = book.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const identification = study.identificacao.match(
        new RegExp(
          '^' + escapedBook + '\\s+\\d+:(\\d+)(?:\\s*[–-]\\s*(\\d+))?',
          'i'
        )
      );

      endVerse = identification
        ? Number(identification[2] || identification[1])
        : chapter.length;
    }

    if (
      !Number.isSafeInteger(endVerse) ||
      endVerse < startVerse ||
      endVerse > chapter.length
    ) {
      throw new Error(`Limite de passagem inválido: ${key}`);
    }

    const editorialStatus = status.approved.has(key)
      ? 'approved'
      : status.provisional.has(key)
        ? 'provisional'
        : 'unverified';

    entries.push({
      key,
      bookIndex,
      bookName: book.name,
      bookAbbrev: book.abbrev || '',
      chapterIndex,
      chapterNumber,
      startVerseIndex,
      startVerse,
      endVerse,
      title,
      reference: `${book.name} ${chapterNumber}:${startVerse}` +
        (endVerse > startVerse ? `–${endVerse}` : ''),
      status: editorialStatus,
      study,
    });
  }

  entries.sort((a, b) =>
    a.bookIndex - b.bookIndex ||
    a.chapterIndex - b.chapterIndex ||
    a.startVerseIndex - b.startVerseIndex
  );

  const keys = entries.map((entry) => entry.key);
  if (new Set(keys).size !== keys.length) {
    throw new Error('O catálogo contém chaves duplicadas.');
  }

  return {
    schemaVersion: 1,
    source: 'www/data/titleStudies.js',
    count: entries.length,
    entries,
  };
}

function main() {
  const args = core.options(process.argv.slice(2), ['saida']);
  const catalog = buildCatalog();
  const workspace = core.createWorkspace();
  const output = args.saida || path.join(
    workspace, 'title-study-audio-catalog.candidate.json'
  );

  const file = core.writeTemporary(
    output,
    JSON.stringify(catalog, null, 2) + '\n'
  );

  const counts = catalog.entries.reduce((result, entry) => {
    result[entry.status] = (result[entry.status] || 0) + 1;
    return result;
  }, {});

  console.log('CATÁLOGO GERADO COMO CANDIDATO');
  console.log(`Estudos: ${catalog.count}`);
  console.log(`Aprovados: ${counts.approved || 0}`);
  console.log(`Provisórios: ${counts.provisional || 0}`);
  console.log(`Não verificados: ${counts.unverified || 0}`);
  console.log(`Arquivo: ${file}`);
}

if (require.main === module) {
  try {
    main();
  } catch (error) {
    console.error(`ERRO: ${error.message}`);
    process.exitCode = 1;
  }
}

module.exports = { buildCatalog };
