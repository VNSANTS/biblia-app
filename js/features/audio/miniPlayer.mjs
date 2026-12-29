import { audioPlaybackController } from './audioPlaybackController.mjs';

function makeButton(label, symbol, action) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'audio-mini-player__button';
  button.dataset.audioPlayerControl = '';
  button.setAttribute('aria-label', label);
  button.title = label;
  button.textContent = symbol;
  button.addEventListener('click', action);
  return button;
}

export function initMiniPlayer() {
  const host = document.querySelector('#audioMiniPlayer');
  if (!host || host.dataset.initialized === 'true') return;
  host.dataset.initialized = 'true';

  const info = document.createElement('div');
  info.className = 'audio-mini-player__info';

  const heading = document.createElement('strong');
  heading.className = 'audio-mini-player__title';

  const detail = document.createElement('span');
  detail.className = 'audio-mini-player__subtitle';

  const progress = document.createElement('span');
  progress.className = 'audio-mini-player__progress';

  info.append(heading, detail, progress);

  const controls = document.createElement('div');
  controls.className = 'audio-mini-player__controls';

  const previous = makeButton('Anterior', '⏮', () => audioPlaybackController.previous());
  const playPause = makeButton('Reproduzir', '▶', () => {
    const status = audioPlaybackController.getState().status;
    if (status === 'playing') audioPlaybackController.pause();
    else if (status === 'paused') audioPlaybackController.resume();
    else audioPlaybackController.play();
  });
  const next = makeButton('Próximo', '⏭', () => audioPlaybackController.next());
  const stop = makeButton('Parar áudio', '■', () => audioPlaybackController.stop());

  controls.append(previous, playPause, next, stop);
  host.replaceChildren(info, controls);

  audioPlaybackController.subscribe((state) => {
    const active = state.status !== 'idle';
    host.hidden = !active;
    host.dataset.status = state.status;
    host.dataset.queueType = state.queueType || '';

    heading.textContent = state.title || (
      state.queueType === 'title-study' ? 'Estudo por título' : 'Bíblia em áudio'
    );
    detail.textContent = state.subtitle || (
      state.queueType === 'title-study' ? 'Estudo bíblico' : 'Narração bíblica'
    );
    progress.textContent = state.total
      ? `${state.index + 1} de ${state.total}`
      : '';

    previous.disabled = !state.canPrevious && state.index !== 0;
    next.disabled = !state.canNext;
    playPause.textContent = state.status === 'playing' ? 'Ⅱ' : '▶';
    playPause.setAttribute(
      'aria-label',
      state.status === 'playing' ? 'Pausar' : 'Reproduzir'
    );
    playPause.disabled = state.status === 'loading' || state.status === 'error';
  });
}
