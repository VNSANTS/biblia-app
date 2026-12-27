const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const engineSource = fs.readFileSync(
  path.join(__dirname, '../www/js/features/audio/audioEngines.mjs'), 'utf8'
);
const controllerSource = fs.readFileSync(
  path.join(__dirname, '../www/js/features/audio/audioPlaybackController.mjs'), 'utf8'
);
const detailSource = fs.readFileSync(
  path.join(__dirname, '../www/js/features/bible/titleStudyDetail.js'), 'utf8'
);
const readerSource = fs.readFileSync(
  path.join(__dirname, '../www/js/features/bible/reader.js'), 'utf8'
);
const componentCss = fs.readFileSync(
  path.join(__dirname, '../www/css/components.css'), 'utf8'
);
const detailAudioSource = fs.readFileSync(
  path.join(__dirname, '../www/js/features/audio/titleStudyAudioSource.mjs'), 'utf8'
);

function createEngineHarness(options = {}) {
  const { resumeWorks = true } = options;
  const utterances = [];
  const synth = { paused: false };
  let activeUtterance = null;
  let maxConcurrent = 0;
  let confirmStarts = options.confirmStarts !== false;
  const deps = {
    speak(text, handlers) {
      let utterance;
      const wrappedHandlers = {
        ...handlers,
        onEnd() { if (activeUtterance === utterance) activeUtterance = null; handlers.onEnd?.(); },
        onError(error) { if (activeUtterance === utterance) activeUtterance = null; handlers.onError?.(error); },
      };
      utterance = { text, handlers: wrappedHandlers };
      maxConcurrent = Math.max(maxConcurrent, activeUtterance ? 2 : 1);
      activeUtterance = utterance;
      utterances.push(utterance);
      synth.paused = false;
      if (confirmStarts) handlers.onStart?.();
      return Promise.resolve(true);
    },
    async stopSpeech() { activeUtterance = null; synth.paused = false; },
    pauseSpeech() { synth.paused = true; },
    async resumeSpeech() {
      if (!resumeWorks) return false;
      synth.paused = false;
      return true;
    },
    isSpeaking() { return Boolean(activeUtterance); },
    getVoiceSettings: () => ({ rate: 1, voiceURI: 'test' }),
    VOZ_MASCULINA_PADRAO: 'test',
  };
  let source = engineSource
    .replace(/^import\s+\{[\s\S]*?\}\s+from\s+['"][^'"]+['"];\s*/gm, '')
    .replace(/^export /gm, '');
  source += '\nglobalThis.__engines = { createWebAudioEngine, createAndroidAudioEngine };';
  const context = vm.createContext({
    ...deps,
    window: { Capacitor: null },
    setTimeout: (callback, delay, ...args) => setTimeout(callback, Math.min(delay, 10), ...args),
    clearTimeout,
    console,
  });
  vm.runInContext(source, context, { filename: 'audioEngines.mjs' });
  return {
    engine: context.__engines.createWebAudioEngine(),
    utterances,
    synth,
    get activeUtterance() { return activeUtterance; },
    silence() { activeUtterance = null; },
    get maxConcurrent() { return maxConcurrent; },
    setConfirmStarts(value) { confirmStarts = value; },
  };
}

async function loadController() {
  return import('../www/js/features/audio/audioPlaybackController.mjs');
}

function loadTitleStudyAudioHelpers() {
  const source = detailAudioSource
    .replace(/^import\s+\{[\s\S]*?\}\s+from\s+['"][^'"]+['"];\s*/gm, '')
    .replace(/^export /gm, '');
  const context = vm.createContext({
    getTitleIndex() {}, getChapter() {},
    referenciaParaFala(value) { return value; },
    normalizarReferenciasBiblicasParaFala(value) {
      return String(value || '').replace(
        /(^|[^\\p{L}\\p{N}])(Gênesis|Êxodo|João|Marcos|Apocalipse|1 Coríntios|2 Coríntios|1 João)\\s+(\\d+)(?::(\\d+)(?:[–—-](\\d+))?)?/giu,
        (match, prefix, book, chapter, verse, end) =>
          `${prefix}${book}, capítulo ${chapter}` +
          (verse ? `, ${end ? 'versículos' : 'versículo'} ${verse}${end ? ` a ${end}` : ''}` : '')
      );
    },
  });
  vm.runInContext(`${source}\nglobalThis.__audioHelpers = { splitStudyParagraphs, studyParagraphTarget, buildTitleStudyAudioSegments, getEffectiveStudyEndVerse, getEffectiveStudyReference };`, context);
  return context.__audioHelpers;
}

function tick() {
  return new Promise(resolve => setImmediate(resolve));
}

test('controlador publica texto, índice e target antes de cada segmento e preserva target na pausa', async () => {
  const { createAudioPlaybackController } = await loadController();
  const controller = createAudioPlaybackController();
  const { engine, utterances } = createEngineHarness();
  const segments = [
    { text: 'Título', target: 'study-title' },
    { text: 'Versículo um', target: 'verse-1' },
    { text: 'Explicação', target: 'study-explicacao' },
    { text: 'Referências', target: 'references' },
  ];
  await controller.claim({
    queueType: 'title-study',
    items: [{ title: 'Exemplo', subtitle: 'Gênesis 1:1', segments }],
    playbackEngine: engine,
  });
  await controller.play();
  await tick();

  assert.equal(controller.getState().target, 'study-title');
  assert.deepEqual(controller.getState().segment, { text: 'Título', target: 'study-title' });
  assert.equal(controller.getState().segmentIndex, 0);
  assert.equal(utterances[0].text, 'Título');
  await controller.pause();
  assert.equal(controller.getState().status, 'paused');
  assert.equal(controller.getState().target, 'study-title');
});

test('motor publica target de título, versículos e todas as seções antes da fala correspondente', async () => {
  const { engine, utterances } = createEngineHarness();
  const expectedTargets = [
    'study-title', 'verse-1', 'verse-2', 'study-explicacao',
    'study-contexto', 'study-aplicacao', 'study-conceitos', 'references',
  ];
  const observedTargets = [];
  let ended = 0;
  await engine.start({
    segments: expectedTargets.map(target => ({ target, text: `Texto ${target}` })),
  }, {
    onSegment(segment) { observedTargets.push(segment.target); },
    onEnded() { ended++; },
  });
  await tick();
  for (let index = 0; index < expectedTargets.length; index++) {
    assert.equal(utterances[index].text, `Texto ${expectedTargets[index]}`);
    utterances[index].handlers.onEnd();
    await tick();
  }
  assert.deepEqual(observedTargets, expectedTargets);
  assert.equal(ended, 1);
});

test('retomada Web reinicia o mesmo segmento se resume não for efetivo, sem avanço ou duplicidade', async () => {
  const { createAudioPlaybackController } = await loadController();
  const controller = createAudioPlaybackController();
  const harness = createEngineHarness({ resumeWorks: false });
  const { engine, utterances } = harness;
  const ended = [];
  await controller.claim({
    queueType: 'title-study',
    items: [{
      title: 'Estudo',
      subtitle: 'Salmos 23:1',
      segments: [
        { text: 'Versículo atual', target: 'verse-1' },
        { text: 'Explicação', target: 'study-explicacao' },
      ],
    }],
    playbackEngine: engine,
  });
  await controller.play();
  await tick();
  const pausedUtterance = utterances[0];
  await controller.pause();
  assert.equal(await controller.resume(), true);
  assert.equal(controller.getState().status, 'playing');
  assert.equal(utterances.length, 2);
  assert.deepEqual(utterances.map(item => item.text), ['Versículo atual', 'Versículo atual']);
  assert.equal(controller.getState().target, 'verse-1');

  pausedUtterance.handlers.onEnd(); // callback atrasado da fala cancelada
  utterances[1].handlers.onEnd();
  utterances[1].handlers.onEnd(); // evento terminal duplicado do navegador
  await tick();
  await tick();
  assert.equal(utterances.length, 3);
  assert.equal(utterances[2].text, 'Explicação');
  assert.equal(controller.getState().target, 'study-explicacao');

  utterances[2].handlers.onEnd();
  await tick();
  await tick();
  assert.deepEqual(ended, []);
  assert.equal(controller.getState().status, 'completed');
  assert.equal(controller.getState().target, null);
  assert.equal(harness.maxConcurrent, 1);
});

test('retomada normal exige boundary de progresso e mantém uma única utterance', async () => {
  const { createAudioPlaybackController } = await loadController();
  const controller = createAudioPlaybackController();
  const harness = createEngineHarness({ resumeWorks: true });
  await controller.claim({
    queueType: 'title-study',
    items: [{ title: 'Estudo', subtitle: 'Salmos 23:1', segments: [
      { text: 'Versículo', target: 'verse-1' },
    ] }],
    playbackEngine: harness.engine,
  });
  await controller.play();
  await tick();
  await controller.pause();
  assert.equal(await controller.resume(), true);
  assert.equal(controller.getState().status, 'playing');
  assert.equal(harness.utterances.length, 1);
  assert.equal(harness.maxConcurrent, 1);
});

test('estado só volta a playing após onStart e uma nova pausa durante a retomada é aplicada', async () => {
  const { createAudioPlaybackController } = await loadController();
  const controller = createAudioPlaybackController();
  const harness = createEngineHarness({ resumeWorks: false });
  await controller.claim({
    queueType: 'title-study',
    items: [{ title: 'Estudo', subtitle: 'Salmos 23:1', segments: [
      { text: 'Segmento atual', target: 'verse-1' },
    ] }],
    playbackEngine: harness.engine,
  });
  await controller.play();
  await tick();
  await controller.pause();
  harness.setConfirmStarts(false);

  const resume = controller.resume();
  for (let attempt = 0; attempt < 5 && harness.utterances.length < 2; attempt++) await tick();
  assert.equal(harness.utterances.length, 2);
  assert.equal(controller.getState().status, 'paused');
  assert.equal(harness.utterances[1].text, 'Segmento atual');

  const pauseDuringResume = controller.pause();
  harness.utterances[1].handlers.onStart();
  assert.equal(await resume, false);
  assert.equal(await pauseDuringResume, true);
  assert.equal(controller.getState().status, 'paused');
  assert.equal(controller.getState().target, 'verse-1');
  assert.equal(harness.maxConcurrent, 1);
  await controller.stop();
});

test('se o navegador não iniciar a utterance substituta, mantém a fila pausada no mesmo target', async () => {
  const { createAudioPlaybackController } = await loadController();
  const controller = createAudioPlaybackController();
  const harness = createEngineHarness({ resumeWorks: false });
  const { engine, utterances } = harness;
  await controller.claim({
    queueType: 'title-study',
    items: [{ title: 'Estudo', subtitle: 'Salmos 23:1', segments: [
      { text: 'Passagem atual', target: 'verse-1' },
      { text: 'Seção seguinte', target: 'study-explicacao' },
    ] }],
    playbackEngine: engine,
  });
  await controller.play();
  await tick();
  await controller.pause();
  harness.setConfirmStarts(false);
  assert.equal(await controller.resume(), false);
  assert.equal(controller.getState().status, 'paused');
  assert.equal(controller.getState().target, 'verse-1');
  assert.deepEqual(utterances.map(item => item.text), ['Passagem atual', 'Passagem atual']);
  await controller.stop();
});

test('interrupção recuperável conserva checkpoint e retoma o mesmo segmento sem duplicar voz', async () => {
  const { createAudioPlaybackController } = await loadController();
  const controller = createAudioPlaybackController();
  const harness = createEngineHarness();
  const engine = harness.engine;
  await controller.claim({
    queueType: 'title-study',
    items: [{ title: 'Estudo', subtitle: 'Salmos 23:1', segments: [
      { text: 'Primeiro segmento', target: 'verse-1' },
      { text: 'Próximo segmento', target: 'study-explicacao' },
    ] }],
    playbackEngine: engine,
  });
  await controller.play();
  await tick();
  harness.utterances[0].handlers.onInterruption(Object.assign(
    new Error('Suspenso pelo navegador'), { name: 'SpeechInterruptionError', code: 'interrupted' }
  ));
  await tick();
  await tick();
  assert.equal(controller.getState().status, 'paused');
  assert.equal(controller.getState().interrupted, true);
  assert.equal(controller.getState().segmentIndex, 0);
  assert.equal(controller.getState().target, 'verse-1');

  assert.equal(await controller.resume(), true);
  assert.equal(controller.getState().status, 'playing');
  assert.deepEqual(harness.utterances.map(item => item.text), ['Primeiro segmento', 'Primeiro segmento']);
  assert.equal(harness.maxConcurrent, 1);
  harness.utterances[0].handlers.onEnd(); // callback atrasado da utterance interrompida
  assert.equal(controller.getState().segmentIndex, 0);
  harness.utterances[1].handlers.onEnd();
  await tick();
  assert.equal(controller.getState().target, 'study-explicacao');
  assert.equal(harness.utterances.length, 3);
});

test('visibilidade interrompida não reproduz automaticamente e a retomada começa no checkpoint', async () => {
  const { createAudioPlaybackController } = await loadController();
  const controller = createAudioPlaybackController();
  const harness = createEngineHarness();
  await controller.claim({
    queueType: 'title-study',
    items: [{ title: 'Estudo', subtitle: 'Salmos 23:1', segments: [
      { text: 'Segmento salvo', target: 'verse-1' },
    ] }],
    playbackEngine: harness.engine,
  });
  await controller.play();
  await tick();
  harness.silence();
  await controller.checkAfterVisibility();
  await tick();
  await tick();
  assert.equal(controller.getState().status, 'paused');
  assert.equal(controller.getState().target, 'verse-1');
  assert.equal(harness.utterances.length, 1);
  await controller.resume();
  assert.equal(harness.utterances.length, 2);
  assert.equal(harness.utterances[1].text, 'Segmento salvo');
});

test('checkpoint após segmentos concluídos aponta para o segmento interrompido seguinte', async () => {
  const { createAudioPlaybackController } = await loadController();
  const controller = createAudioPlaybackController();
  const harness = createEngineHarness();
  await controller.claim({
    queueType: 'title-study',
    items: [{ title: 'Estudo', subtitle: 'Salmos 23:1-2', segments: [
      { text: 'Concluído', target: 'verse-1' },
      { text: 'Interrompido', target: 'verse-2' },
      { text: 'Futuro', target: 'study-explicacao' },
    ] }],
    playbackEngine: harness.engine,
  });
  await controller.play();
  await tick();
  harness.utterances[0].handlers.onEnd();
  await tick();
  assert.equal(controller.getState().target, 'verse-2');
  harness.utterances[1].handlers.onInterruption(Object.assign(
    new Error('Tela bloqueada'), { name: 'SpeechInterruptionError', code: 'interrupted' }
  ));
  await tick();
  await tick();
  assert.equal(controller.getState().segmentIndex, 1);
  assert.equal(controller.getState().target, 'verse-2');
  await controller.resume();
  assert.equal(harness.utterances[2].text, 'Interrompido');
  harness.utterances[2].handlers.onEnd();
  await tick();
  assert.equal(controller.getState().target, 'study-explicacao');
});

test('target é limpo ao parar e callbacks de uma fila antiga não afetam a fila nova', async () => {
  const { createAudioPlaybackController } = await loadController();
  const controller = createAudioPlaybackController();
  const oldEngine = {
    async start(_item, callbacks) { this.callbacks = callbacks; },
    async stop() {},
  };
  await controller.claim({
    queueType: 'title-study',
    items: [{ title: 'Antigo', subtitle: 'João 1', segments: [{ text: 'A', target: 'verse-1' }] }],
    playbackEngine: oldEngine,
  });
  await controller.play();
  await tick();
  const oldCallbacks = oldEngine.callbacks;

  const newEngine = {
    async start(_item, callbacks) { this.callbacks = callbacks; },
    async stop() {},
  };
  await controller.claim({
    queueType: 'title-study',
    items: [{ title: 'Novo', subtitle: 'João 2', segments: [{ text: 'B', target: 'study-title' }] }],
    playbackEngine: newEngine,
  });
  await controller.play();
  newEngine.callbacks.onSegment({ text: 'B', target: 'study-title' }, 0);
  assert.equal(controller.getState().target, 'study-title');
  await controller.stop();
  assert.equal(controller.getState().target, null);
  assert.equal(controller.getState().segmentIndex, -1);
  oldCallbacks.onSegment({ text: 'antigo', target: 'verse-2' }, 1);
  assert.equal(controller.getState().target, null);
});

test('tela destaca alvos data-audio-target, rola suavemente e limpa em erro/fim/troca', () => {
  assert.match(detailSource, /function highlightTarget\(target\)/);
  assert.match(detailSource, /setAudioTargetHighlight\(article, target, highlightedTarget\)/);
  assert.match(fs.readFileSync(path.join(__dirname, '../www/js/features/audio/audioTargetHighlight.mjs'), 'utf8'), /element\.dataset\.audioTarget === target/);
  assert.match(detailSource, /paused[\s\S]*state\.target/);
  assert.match(detailSource, /\['idle', 'completed', 'error'\]\.includes\(state\.status\)/);
  assert.match(detailSource, /if \(!sameStudy[\s\S]*clearHighlights\(\)/);
  assert.match(detailSource, /activeAudioSource = source/);
  assert.match(detailSource, /let resumePending = false/);
  assert.match(detailSource, /writeTitleStudyAudioCheckpoint/);
  assert.match(detailSource, /readTitleStudyAudioCheckpoint/);
  assert.match(detailSource, /validateTitleStudyAudioCheckpoint/);
  assert.match(detailSource, /studyKey: displayedEntry\.key/);
  assert.match(detailSource, /dataset: \{ audioTarget: referenceAudioTarget\(referenceIndex\) \}/);
  assert.doesNotMatch(detailSource.match(/function renderReferences\(references\) \{([\s\S]*?)\n\}/)?.[1] || '', /dataset: \{ audioTarget: 'references' \}/);
  assert.match(detailSource, /document\.addEventListener\('visibilitychange'/);
  assert.match(detailSource, /window\.addEventListener\('pagehide'/);
  assert.match(detailSource, /window\.addEventListener\('pageshow'/);
  assert.match(detailSource, /segmentIndex: restoredCheckpoint\.segmentIndex/);
  assert.match(detailSource, /Narração interrompida\. Toque em continuar/);
  assert.match(detailSource, /state\.status === 'playing' \|\| resumePending/);
  assert.doesNotMatch(readerSource, /audioPlaybackController\.onSegment|data-audio-target/);
  assert.match(componentCss, /\.title-detail-page \.audio-reading-current\s*\{[^}]*border-color: var\(--gold\)[^}]*background: var\(--gold-soft\)/s);
  assert.match(componentCss, /\.title-detail-page \.title-detail-text\.audio-reading-current\s*\{[^}]*padding: 7px[^}]*border-radius: 9px/s);
});


test('intervalos efetivos respeitam o limite de cada versão bíblica', () => {
  const {
    buildTitleStudyAudioSegments,
    getEffectiveStudyEndVerse,
    getEffectiveStudyReference,
  } = loadTitleStudyAudioHelpers();

  const cases = [
    { key: '6-4-0', bookName: 'Juízes', chapterNumber: 5, startVerse: 1, endVerse: 32, available: 31 },
    { key: '8-19-0', bookName: '1 Samuel', chapterNumber: 20, startVerse: 1, endVerse: 43, available: 42 },
    { key: '10-21-50', bookName: '1 Reis', chapterNumber: 22, startVerse: 51, endVerse: 54, available: 53 },
    { key: '18-45-0', bookName: 'Salmos', chapterNumber: 46, startVerse: 1, endVerse: 11, available: 10 },
    { key: '63-0-12', bookName: '3 João', chapterNumber: 1, startVerse: 13, endVerse: 15, available: 14 },
  ];

  for (const item of cases) {
    const verses = Array.from({ length: item.available }, (_, index) => `Texto ${index + 1}`);
    const entry = {
      ...item,
      startVerseIndex: item.startVerse - 1,
      title: `Estudo ${item.key}`,
      study: { explicacao: '', contexto: '', aplicacao: '', conceitos: '', referencias: [] },
    };

    assert.equal(getEffectiveStudyEndVerse(entry, verses), item.available);
    assert.equal(
      getEffectiveStudyReference(entry, verses),
      `${item.bookName} ${item.chapterNumber}:${item.startVerse}–${item.available}`
    );

    const segments = buildTitleStudyAudioSegments(entry, verses);
    const passage = segments.find(segment => segment.text.startsWith('Passagem bíblica:'));
    const verseSegments = segments.filter(segment => segment.target?.startsWith('verse-'));

    assert.ok(passage);
    assert.ok(passage.text.endsWith(`a ${item.available}.`));
    assert.equal(verseSegments.length, item.available - item.startVerse + 1);
    assert.equal(verseSegments.at(-1).target, `verse-${item.available}`);
    assert.ok(!verseSegments.some(segment => segment.target === `verse-${item.endVerse}`));
  }

  const normalEntry = {
    title: 'O Cântico de Débora',
    bookName: 'Juízes',
    chapterNumber: 5,
    startVerse: 1,
    endVerse: 32,
    startVerseIndex: 0,
    study: { explicacao: '', contexto: '', aplicacao: '', conceitos: '', referencias: [] },
  };
  const normalVerses = Array.from({ length: 32 }, (_, index) => `Texto ${index + 1}`);
  const normalSegments = buildTitleStudyAudioSegments(normalEntry, normalVerses);

  assert.equal(getEffectiveStudyEndVerse(normalEntry, normalVerses), 32);
  assert.equal(getEffectiveStudyReference(normalEntry, normalVerses), 'Juízes 5:1–32');
  assert.ok(
    normalSegments.find(segment => segment.text.startsWith('Passagem bíblica:')).text.endsWith('versículos 1 a 32.')
  );
});

test('cada parágrafo de estudo tem target próprio e o alvo visual troca entre parágrafos', async () => {
  const { buildTitleStudyAudioSegments, splitStudyParagraphs, studyParagraphTarget } = loadTitleStudyAudioHelpers();
  const { setAudioTargetHighlight } = await import('../www/js/features/audio/audioTargetHighlight.mjs');
  const paragraphs = Array.from(splitStudyParagraphs('Primeiro parágrafo.\n\nSegundo parágrafo.'));
  assert.deepEqual(paragraphs, ['Primeiro parágrafo.', 'Segundo parágrafo.']);

  const segments = JSON.parse(JSON.stringify(buildTitleStudyAudioSegments({
    title: 'Título', startVerse: 1, endVerse: 2, bookName: 'Salmos', chapterNumber: 23,
    startVerseIndex: 0,
    study: {
      explicacao: 'Explicação um.\n\nExplicação dois.',
      contexto: 'Contexto um.\n\nContexto dois.',
      aplicacao: 'Aplicação simples.',
      conceitos: '', referencias: [
        { ref: 'João 1:1', explicacao: 'Referência primeira.' },
        { ref: 'Salmo 23', explicacao: 'Referência segunda.' },
      ],
    },
  }, ['Versículo um', 'Versículo dois'])));
  assert.deepEqual(segments.filter(item => item.target?.startsWith('study-contexto')).map(item => item.target),
    ['study-contexto-1', 'study-contexto-2']);
  assert.deepEqual(segments.filter(item => item.target?.startsWith('study-explicacao')).map(item => item.target),
    ['study-explicacao-1', 'study-explicacao-2']);
  assert.equal(segments.find(item => item.target === 'study-aplicacao').target,
    studyParagraphTarget('study-aplicacao', 0, 1));
  assert.ok(segments.some(item => item.target === 'study-title'));
  assert.ok(segments.some(item => item.target === 'verse-1'));
  assert.ok(segments.some(item => item.target === 'verse-2'));
  const referenceSegments = segments.filter(item => item.target === 'references' || item.target?.startsWith('references-'));
  assert.deepEqual(referenceSegments.map(item => item.target), ['references', 'references-2']);
  assert.match(referenceSegments[0].text, /Referências bíblicas relacionadas/);
  assert.match(referenceSegments[0].text, /João 1:1/);
  assert.match(referenceSegments[1].text, /Salmo 23/);

  const nodes = ['study-contexto-1', 'study-contexto-2'].map(target => ({
    dataset: { audioTarget: target },
    classes: new Set(),
    scrolls: [],
    classList: {
      add(name) { this.node.classes.add(name); },
      remove(name) { this.node.classes.delete(name); },
      contains(name) { return this.node.classes.has(name); },
    },
    scrollIntoView(options) { this.scrolls.push(options); },
  }));
  nodes.forEach(node => { node.classList.node = node; });
  const article = {
    querySelectorAll(selector) {
      if (selector === '[data-audio-target]') return nodes;
      return nodes.filter(node => node.classList.contains('audio-reading-current'));
    },
  };

  let current = setAudioTargetHighlight(article, 'study-contexto-1');
  assert.equal(current, 'study-contexto-1');
  assert.equal(nodes[0].classList.contains('audio-reading-current'), true);
  assert.deepEqual(nodes[0].scrolls, [{ behavior: 'smooth', block: 'nearest' }]);
  current = setAudioTargetHighlight(article, 'study-contexto-2', current);
  assert.equal(nodes[0].classList.contains('audio-reading-current'), false);
  assert.equal(nodes[1].classList.contains('audio-reading-current'), true);
  assert.deepEqual(nodes[1].scrolls, [{ behavior: 'smooth', block: 'nearest' }]);
  assert.equal(current, 'study-contexto-2');
  const referenceNodes = ['references', 'references-2'].map(target => ({
    dataset: { audioTarget: target }, classes: new Set(), scrolls: [],
    classList: {
      add(name) { this.node.classes.add(name); },
      remove(name) { this.node.classes.delete(name); },
      contains(name) { return this.node.classes.has(name); },
    },
    scrollIntoView(options) { this.scrolls.push(options); },
  }));
  referenceNodes.forEach(node => { node.classList.node = node; });
  const referenceArticle = {
    querySelectorAll(selector) {
      return selector === '[data-audio-target]'
        ? referenceNodes
        : referenceNodes.filter(node => node.classList.contains('audio-reading-current'));
    },
  };
  let activeReference = setAudioTargetHighlight(referenceArticle, 'references');
  activeReference = setAudioTargetHighlight(referenceArticle, 'references-2', activeReference);
  assert.equal(referenceNodes[0].classList.contains('audio-reading-current'), false);
  assert.equal(referenceNodes[1].classList.contains('audio-reading-current'), true);
  assert.deepEqual(referenceNodes[1].scrolls, [{ behavior: 'smooth', block: 'nearest' }]);
  assert.match(detailSource, /className: 'title-detail-section',[\s\S]*?paragraphs\.map\(\(paragraph, index\)/);
  assert.match(detailSource, /className: 'title-detail-text',[\s\S]*?audioTarget: studyParagraphTarget\(target, index, paragraphs\.length\)/);
  assert.doesNotMatch(detailSource, /dataset: \{ audioTarget: target \}/);
  assert.match(engineSource, /callbacks\.onSegment\?\.\(segment, index\)/);
});

test('tela acompanha a fila pelos studyKey canônicos sem reivindicar ou reiniciar o motor', async () => {
  const { createAudioPlaybackController } = await loadController();
  const controller = createAudioPlaybackController();
  const items = [
    { title: 'Nome repetido', subtitle: 'Salmos 1:1', entry: { key: '0-0-0' }, segments: [{ text: 'A', target: 'verse-1' }] },
    { title: 'Nome repetido', subtitle: 'Salmos 1:2', entry: { key: '0-0-1' }, segments: [{ text: 'B', target: 'study-contexto-1' }] },
    { title: 'Nome repetido', subtitle: 'Salmos 1:3', entry: { key: '0-0-2' }, segments: [{ text: 'C', target: 'references-2' }] },
  ];
  const engine = {
    starts: [],
    async start(item, callbacks) {
      this.starts.push(item.entry.key);
      this.callbacks = callbacks;
      callbacks.onSegment(item.segments[0], 0);
      return true;
    },
    async stop() {},
  };
  const observed = [];
  controller.subscribe(state => observed.push(state));
  await controller.claim({ queueType: 'title-study', items, index: 0, playbackEngine: engine });
  await controller.play();
  assert.equal(controller.getState().studyKey, '0-0-0');
  assert.equal(controller.getState().target, 'verse-1');

  engine.callbacks.onEnded();
  await new Promise(resolve => setImmediate(resolve));
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(controller.getState().studyKey, '0-0-1');
  assert.equal(controller.getState().target, 'study-contexto-1');
  engine.callbacks.onEnded();
  await new Promise(resolve => setImmediate(resolve));
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(controller.getState().studyKey, '0-0-2');
  assert.equal(controller.getState().target, 'references-2');
  engine.callbacks.onEnded();
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(controller.getState().status, 'completed');
  assert.equal(controller.getState().studyKey, '0-0-2');
  assert.deepEqual(engine.starts, ['0-0-0', '0-0-1', '0-0-2']);
  assert.ok(observed.some(state => state.studyKey === '0-0-1' && state.status === 'loading'));

  const sync = detailSource.match(/async function syncDisplayedStudy\(state\) \{([\s\S]*?)\n    \}/);
  assert.ok(sync);
  assert.match(sync[1], /activeAudioSource\.get\(state\.index\)/);
  assert.match(sync[1], /item\?\.entry\?\.key !== requestedKey/);
  assert.match(sync[1], /current\.studyKey !== requestedKey/);
  assert.match(sync[1], /titleHeading\.textContent = displayedEntry\.title/);
  assert.match(sync[1], /renderEntryContent\(displayedEntry, item\.verses\)/);
  assert.doesNotMatch(sync[1], /audioPlaybackController\.(claim|play|stop|next|previous)\(/);
});

test('o motor Android envia identidade e versão; o serviço nativo monta segmentos progressivamente', () => {
  assert.match(engineSource, /plugin\.startTitleStudyNarration\(\{[\s\S]*studyOrdinal: options\.index[\s\S]*studyKey: item\.entry\?\.key[\s\S]*versionId: item\.versionId/);
  assert.doesNotMatch(engineSource, /segments: item\.segments\.map\(segment => segment\.text\)/);
  assert.match(engineSource, /nativeQueueProgression: true/);
  assert.match(engineSource, /media-notification-study-item-changed/);
  assert.match(engineSource, /listen\('media-notification-study-next'/);
  assert.match(engineSource, /listen\('media-notification-study-previous'/);
  assert.match(engineSource, /listen\('media-notification-playback-state'/);
  assert.match(engineSource, /pauseDuringResume: true/);
  assert.match(engineSource.match(/export function createAndroidAudioEngine\(\) \{([\s\S]*)/)?.[1] || '', /options\.onSegment/);
});
