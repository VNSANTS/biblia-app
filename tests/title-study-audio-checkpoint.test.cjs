const test = require('node:test');
const assert = require('node:assert/strict');

async function loadCheckpoint() {
  return import('../www/js/features/audio/titleStudyAudioCheckpoint.mjs');
}

function memoryStorage() {
  const values = new Map();
  return {
    getItem(key) { return values.get(key) ?? null; },
    setItem(key, value) { values.set(key, String(value)); },
    removeItem(key) { values.delete(key); },
  };
}

test('checkpoint persiste somente campos válidos da fila de estudos na sessão', async () => {
  const api = await loadCheckpoint();
  const storage = memoryStorage();
  const checkpoint = {
    studyKey: '43-2-5', queueType: 'title-study', itemIndex: 7,
    segmentIndex: 4, target: 'study-explicacao', status: 'interrupted', timestamp: 12345,
  };
  assert.equal(api.writeTitleStudyAudioCheckpoint(checkpoint, storage), true);
  assert.deepEqual(api.readTitleStudyAudioCheckpoint(storage), checkpoint);
  assert.equal(api.clearTitleStudyAudioCheckpoint('another-study', storage), false);
  assert.deepEqual(api.readTitleStudyAudioCheckpoint(storage), checkpoint);
  assert.equal(api.clearTitleStudyAudioCheckpoint('43-2-5', storage), true);
  assert.equal(api.readTitleStudyAudioCheckpoint(storage), null);
});

test('checkpoint restaura somente para o mesmo estudo, posição canônica e target existente', async () => {
  const api = await loadCheckpoint();
  const checkpoint = {
    studyKey: '43-2-5', queueType: 'title-study', itemIndex: 1,
    segmentIndex: 1, target: 'verse-2', status: 'interrupted', timestamp: Date.now(),
  };
  const source = {
    indexOf(key) { return key === '43-2-5' ? 1 : -1; },
    async get() { return { segments: [
      { text: 'um', target: 'verse-1' }, { text: 'dois', target: 'verse-2' },
    ] }; },
  };
  assert.deepEqual(await api.validateTitleStudyAudioCheckpoint(checkpoint, '43-2-5', source), checkpoint);
  assert.equal(await api.validateTitleStudyAudioCheckpoint(checkpoint, '43-2-6', source), null);
  assert.equal(await api.validateTitleStudyAudioCheckpoint({ ...checkpoint, itemIndex: 0 }, '43-2-5', source), null);
  assert.equal(await api.validateTitleStudyAudioCheckpoint({ ...checkpoint, target: 'verse-1' }, '43-2-5', source), null);
});

test('checkpoint ausente, corrompido ou com estado inválido não é reproduzido', async () => {
  const api = await loadCheckpoint();
  const storage = memoryStorage();
  assert.equal(api.readTitleStudyAudioCheckpoint(storage), null);
  storage.setItem(api.TITLE_STUDY_AUDIO_CHECKPOINT_KEY, '{bad json');
  assert.equal(api.readTitleStudyAudioCheckpoint(storage), null);
  assert.equal(api.writeTitleStudyAudioCheckpoint({ queueType: 'bible', status: 'playing' }, storage), false);
  storage.setItem(api.TITLE_STUDY_AUDIO_CHECKPOINT_KEY, JSON.stringify({
    studyKey: '43-2-5', queueType: 'title-study', itemIndex: 0,
    segmentIndex: 0, target: 'verse-1', status: 'error', timestamp: Date.now(),
  }));
  assert.equal(api.readTitleStudyAudioCheckpoint(storage), null);
});

test('posição restaurada fica pronta sem autoplay e começa no segmento salvo após ação explícita', async () => {
  const { createAudioPlaybackController } = await import('../www/js/features/audio/audioPlaybackController.mjs');
  const controller = createAudioPlaybackController();
  const starts = [];
  const source = {
    length: 1,
    async get() { return { title: 'Estudo', subtitle: 'Salmos 23', segments: [
      { text: 'anterior', target: 'verse-1' }, { text: 'salvo', target: 'study-explicacao' },
    ] }; },
  };
  const engine = {
    async start(item, options) {
      starts.push(options.startSegmentIndex);
      options.onSegment(item.segments[options.startSegmentIndex], options.startSegmentIndex);
      return true;
    },
    async stop() {},
  };
  await controller.claim({ queueType: 'title-study', source, index: 0, segmentIndex: 1, playbackEngine: engine });
  assert.equal(controller.getState().status, 'ready');
  assert.equal(controller.getState().segmentIndex, 1);
  assert.deepEqual(starts, []);
  await controller.play();
  assert.deepEqual(starts, [1]);
  assert.equal(controller.getState().target, 'study-explicacao');
});
