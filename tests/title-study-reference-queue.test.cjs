const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const referenceSource = fs.readFileSync(
  path.join(__dirname, '../www/js/utils/bibleReferenceSpeech.js'), 'utf8'
).replace(/^export /gm, '');

const audioSource = fs.readFileSync(
  path.join(__dirname, '../www/js/features/audio/titleStudyAudioSource.mjs'), 'utf8'
)
  .replace(/^import\s+\{[\s\S]*?\}\s+from\s+['"][^'"]+['"];\s*/gm, '')
  .replace(/^export /gm, '');

function loadRealAudioQueueBuilder() {
  const context = vm.createContext({
    getTitleIndex() {},
    getChapterFromVersion() {},
    getBibleVersionMeta() { return { id: 'ACF' }; },
  });

  vm.runInContext(referenceSource, context, { filename: 'bibleReferenceSpeech.js' });
  vm.runInContext(
    `${audioSource}\nglobalThis.__queue = { buildTitleStudyAudioQueueSegments };`,
    context,
    { filename: 'titleStudyAudioSource.mjs' }
  );
  return context.__queue.buildTitleStudyAudioQueueSegments;
}

test('fila completa pronuncia referências nos anúncios, passagem, versículos e referências relacionadas', () => {
  const buildQueue = loadRealAudioQueueBuilder();
  const entry = {
    title: 'A promessa e o cumprimento',
    bookName: 'Gênesis',
    chapterNumber: 2,
    startVerse: 1,
    endVerse: 3,
    startVerseIndex: 0,
    study: {
      explicacao: 'A criação é apresentada em Gênesis 1:1.',
      contexto: 'Compare com Êxodo 20:8–11.',
      aplicacao: 'A esperança é reafirmada em Apocalipse 22:1–3.',
      conceitos: 'Veja também 1 Coríntios 15:45.',
      referencias: [
        { ref: 'João 1:1', explicacao: 'Leia também 1 João 4:8.' },
        { ref: 'Salmo 23', explicacao: 'Compare com Romanos 8:1.' },
      ],
    },
  };
  const nextEntry = {
    bookName: '1 Coríntios', chapterNumber: 15, startVerse: 45, endVerse: 45,
  };

  const segments = buildQueue(
    entry,
    ['Texto do primeiro versículo.', 'Texto do segundo versículo.', 'Texto do terceiro versículo.'],
    nextEntry
  );
  const texts = segments.map(segment => segment.text);

  assert.match(texts[0], /Vamos iniciar o estudo/);
  assert.match(texts[0], /Gênesis/);
  assert.doesNotMatch(texts[0], /2:1/);

  for (const expected of [
    /Gênesis, capítulo 2, versículos 1 a 3/,
    /Gênesis, capítulo 1, versículo 1/,
    /Êxodo, capítulo 20, versículos 8 a 11/,
    /Apocalipse, capítulo 22, versículos 1 a 3/,
    /Primeira aos Coríntios, capítulo 15, versículo 45/,
    /João/,
    /Primeira Carta de João, capítulo 4, versículo 8/,
    /Salmos/,
    /Romanos, capítulo 8, versículo 1/,
  ]) {
    assert.ok(texts.some(text => expected.test(text)), `Referência não encontrada na fila: ${expected}`);
  }

  const completion = texts.at(-1);
  assert.match(completion, /Você concluiu o estudo/);
  assert.match(completion, /Primeira aos Coríntios/);
  assert.doesNotMatch(completion, /15:45/);
});

test('anúncio final sem próximo estudo permanece correto', () => {
  const buildQueue = loadRealAudioQueueBuilder();
  const entry = {
    title: 'Estudo final', bookName: 'Apocalipse', chapterNumber: 22,
    startVerse: 1, endVerse: 3, startVerseIndex: 0,
    study: { explicacao: '', contexto: '', aplicacao: '', conceitos: '', referencias: [] },
  };
  const segments = buildQueue(entry, ['Um', 'Dois', 'Três'], null);
  assert.equal(segments.at(-1).text, 'Você concluiu todos os estudos bíblicos da fila.');
});
