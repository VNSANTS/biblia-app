'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
const service = read('android/app/src/main/java/com/biblia/deestudo/MediaNotificationService.java');
const plugin = read('android/app/src/main/java/com/biblia/deestudo/MediaNotificationPlugin.java');
const engine = read('www/js/features/audio/audioEngines.mjs');
const controller = read('www/js/features/audio/audioPlaybackController.mjs');

test('estudo seguinte é consultado e montado sob demanda pelo catálogo Android', () => {
  assert.match(service, /nativeStudyRepository\.loadByOrdinal\(versionId, ordinal\)/);
  assert.match(service, /carregarEstudoNativo\(studyOrdinal \+ 1, "", 0, true\)/);
  assert.match(service, /NativeStudyAudioItem loaded/);
  assert.match(plugin, /EXTRA_STUDY_ORDINAL/);
  assert.match(plugin, /EXTRA_VERSION_ID/);
  assert.doesNotMatch(engine, /segments:\s*item\.segments\.map/);
});

test('transição mantém o serviço foreground e WakeLock sem passar o controle ao WebView', () => {
  const transition = service.match(/private void avancarEstudoNativo\(\) \{([\s\S]*?)\n    \}/);
  assert.ok(transition);
  assert.match(transition[1], /carregarEstudoNativo\(studyOrdinal \+ 1/);
  const progressiveBranch = transition[1].match(/\n\s*carregarEstudoNativo\(studyOrdinal \+ 1[^;]*;/);
  assert.ok(progressiveBranch, 'a sequência seguinte é carregada sem encerrar o serviço');
  assert.doesNotMatch(progressiveBranch[0], /stopForeground|stopSelf|updateWakeLock/);
  assert.match(service, /private void atualizarNotificacao\(\)\s*\{\s*startForeground\(/);
  assert.match(service, /if \(playing && !wakeLock\.isHeld\(\)\)\s*\{\s*wakeLock\.acquire\(\)/);
  assert.match(service, /if \(nativeStudyQueue\) \{\s*persistirFilaDeEstudos\(\);\s*avancarEstudoNativo\(\);/);
  assert.match(controller, /selectedEngine\.nativeQueueProgression/);
});

test('checkpoint nativo restaura versão, sessão, studyKey, ordinal e segmento atual', () => {
  for (const key of ['sessionId', 'versionId', 'studyKey', 'studyOrdinal', 'segmentIndex', 'playing']) {
    assert.match(service, new RegExp(`put(?:String|Int|Boolean|Float)\\("${key}"`));
    assert.match(service, new RegExp(`get(?:String|Int|Boolean|Float)\\("${key}"`));
  }
  assert.match(service, /if \(intent == null\)[\s\S]*?restaurarFilaPersistida\(\)/);
  assert.match(service, /incomingAction[\s\S]*?restaurarFilaPersistida\(\)/);
  assert.match(service, /ACTION_CYCLE_SPEED\.equals\(action\)[\s\S]*?carregarEstudoNativo\(studyOrdinal, studyKey/);
  assert.match(service, /ACTION_SET_SLEEP_TIMER\.equals\(action\)[\s\S]*?carregarEstudoNativo\(studyOrdinal, studyKey/);
  assert.match(service, /persistirFilaDeEstudos\(\)/);
});

test('a interface recebe o estudo, segmento, target e sessão nativos com identidade global', () => {
  assert.match(service, /EVENT_STUDY_ITEM_CHANGED/);
  assert.match(service, /EXTRA_STUDY_ORDINAL, studyOrdinal/);
  assert.match(service, /EXTRA_SEGMENT_TARGET/);
  assert.match(engine, /media-notification-study-item-changed/);
  assert.match(engine, /options\.onStudyChanged/);
  assert.match(engine, /nativeQueueProgression: true/);
  assert.match(controller, /index: detail\.itemIndex/);
});

test('erros de leitura e TTS preservam posição e permitem tentar novamente', () => {
  assert.match(service, /Falha ao carregar estudo nativo ordinal=/);
  assert.match(service, /private void falhaNaFala/);
  assert.match(service, /if \(nativeStudyQueue && \(verses\.isEmpty\(\)/);
  assert.match(service, /currentIndex = Math\.max\(0, p\.getInt\("segmentIndex"/);
});

test('último estudo encerra a fila nativa somente após a fala de conclusão', () => {
  const finish = service.match(/private void avancarEstudoNativo\(\) \{([\s\S]*?)\n    \}/);
  assert.ok(finish);
  assert.match(finish[1], /studyOrdinal >= StudyCatalogRepository\.EXPECTED_STUDY_COUNT - 1/);
  assert.match(finish[1], /EVENT_STUDY_QUEUE_COMPLETE/);
  assert.match(finish[1], /limparFilaPersistida\(\)/);
});
