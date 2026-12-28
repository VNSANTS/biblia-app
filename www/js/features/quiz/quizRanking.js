import { el } from '../../utils/dom.js';
import { statsRepository } from '../../data-access/statsRepository.js';
import { quizRankingRepository } from '../../data-access/quizRankingRepository.js';

const TABS = [
  { id: 'general', label: 'Geral' },
  { id: 'monthly', label: 'Mensal' },
  { id: 'mine', label: 'Minha pontuação' },
];

function text(tag, className, value) {
  return el(tag, { className }, String(value ?? ''));
}

function formatDate(value) {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? 'Data indisponível' :
    new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeStyle: 'short' }).format(date);
}

function renderLeaderboard(rows) {
  if (!rows.length) return text('p', 'quiz-ranking-empty', 'Ainda não há partidas registradas neste ranking.');
  const list = el('ol', { className: 'quiz-ranking-list' });
  rows.forEach((row) => {
    list.appendChild(el('li', { className: 'quiz-ranking-row' }, [
      text('span', 'quiz-ranking-position', `${row.position}º`),
      el('span', { className: 'quiz-ranking-player' }, [
        text('strong', 'quiz-ranking-name', row.publicName),
        text('small', 'quiz-ranking-meta', `${row.correctAnswers} acertos · ${row.gamesPlayed} partidas · ${row.perfectGames} perfeitas`),
      ]),
      text('strong', 'quiz-ranking-points', `${row.points} pts`),
    ]));
  });
  return list;
}

function renderSummary(summary, local) {
  const values = summary ? [
    ['Pontuação no ranking', `${Number(summary.total_points ?? 0)} pts`],
    ['Partidas no ranking', Number(summary.games_played ?? 0)],
    ['Respostas corretas no ranking', Number(summary.correct_answers ?? 0)],
    ['Percentual no ranking', `${Number(summary.accuracy_percent ?? 0)}%`],
    ['Perfeitas no ranking', Number(summary.perfect_games ?? 0)],
    ['Posição geral', summary.overall_rank ? `${summary.overall_rank}º` : '—'],
    ['Posição mensal', summary.monthly_rank ? `${summary.monthly_rank}º` : '—'],
    ['Pontos registrados neste aparelho', `${local.totalPoints} pts`],
    ['Partidas registradas neste aparelho', local.gamesPlayed],
    ['Perfeitas neste aparelho (inclui histórico anterior)', local.perfectGames],
  ] : [
    ['Pontuação acumulada neste aparelho', `${local.totalPoints} pts`],
    ['Partidas realizadas neste aparelho', local.gamesPlayed],
    ['Respostas corretas neste aparelho', local.correctAnswers],
    ['Percentual neste aparelho', `${local.accuracyPercent}%`],
    ['Partidas perfeitas (inclui histórico anterior)', local.perfectGames],
    ['Posição geral', '—'],
    ['Posição mensal', '—'],
  ];
  const grid = el('dl', { className: 'quiz-ranking-summary' });
  values.forEach(([label, value]) => grid.appendChild(el('div', { className: 'quiz-ranking-stat' }, [
    text('dt', '', label), text('dd', '', value),
  ])));
  return grid;
}

function renderHistory(remoteHistory = [], localHistory = []) {
  const byId = new Map();
  [...remoteHistory, ...localHistory].forEach((game) => {
    if (!game || typeof game.id !== 'string') return;
    if (!byId.has(game.id)) byId.set(game.id, game);
  });
  const games = [...byId.values()].sort((a, b) => Date.parse(b.played_at || b.playedAt || '') - Date.parse(a.played_at || a.playedAt || ''));
  if (!games.length) return text('p', 'quiz-ranking-empty', 'Você ainda não tem partidas registradas neste aparelho.');
  const list = el('ol', { className: 'quiz-ranking-history' });
  games.slice(0, 100).forEach((game) => {
    const points = Number(game.points ?? 0);
    const correct = Number(game.correct_answers ?? game.correctAnswers ?? 0);
    const total = Number(game.total_questions ?? game.totalQuestions ?? 10);
    list.appendChild(el('li', { className: 'quiz-ranking-history-item' }, [
      text('time', '', formatDate(game.completed_at || game.played_at || game.playedAt)),
      text('span', '', `${correct}/${total} acertos`),
      text('strong', '', `${points} pts`),
    ]));
  });
  return list;
}

export const quizRankingPage = {
  render(container, _params = {}, isCurrent = () => true) {
    let selected = 'general';
    let requestId = 0;
    const page = el('section', { className: 'quiz-ranking-page', 'aria-label': 'Rankings e pontuação do Quiz Bíblico' });
    const tabs = el('div', { className: 'quiz-ranking-tabs', role: 'tablist', 'aria-label': 'Visualização do ranking' });
    const panel = el('section', { className: 'quiz-ranking-panel', role: 'tabpanel', 'aria-live': 'polite' });
    const tabButtons = new Map();

    async function showTab(id) {
      if (!isCurrent()) return;
      selected = id;
      const ownRequest = ++requestId;
      tabButtons.forEach((button, buttonId) => {
        button.classList.toggle('is-active', buttonId === id);
        button.setAttribute('aria-selected', buttonId === id ? 'true' : 'false');
        button.tabIndex = buttonId === id ? 0 : -1;
      });
      panel.replaceChildren(text('p', 'quiz-ranking-loading', 'Carregando…'));

      if (id === 'mine') {
        const local = statsRepository.getQuizStats() || {
          totalPoints: 0, gamesPlayed: 0, correctAnswers: 0, accuracyPercent: 0,
          perfectGames: statsRepository.getPerfectQuizCount() || 0, history: [],
        };
        let remote = null;
        try { remote = await quizRankingRepository.getMyStats(); } catch (_error) { /* mantém dados locais */ }
        if (!isCurrent() || ownRequest !== requestId) return;
        panel.replaceChildren(
          renderSummary(remote, local),
          text('h3', 'quiz-ranking-section-title', 'Histórico das partidas'),
          renderHistory(remote?.history || [], local.history || []),
          remote ? null : text('p', 'quiz-ranking-note', 'Exibindo as estatísticas locais. A sincronização do ranking ainda não está disponível.'),
        );
        return;
      }

      try {
        const rows = await quizRankingRepository.getLeaderboard(id);
        if (!isCurrent() || ownRequest !== requestId) return;
        panel.replaceChildren(renderLeaderboard(rows));
      } catch (_error) {
        if (!isCurrent() || ownRequest !== requestId) return;
        panel.replaceChildren(text('p', 'quiz-ranking-note', 'O ranking online ainda não está disponível. Suas partidas locais continuam funcionando.'));
      }
    }

    TABS.forEach(({ id, label }) => {
      const button = el('button', {
        className: 'quiz-ranking-tab',
        type: 'button',
        role: 'tab',
        'aria-selected': id === selected ? 'true' : 'false',
        onClick: () => { void showTab(id); },
      }, label);
      button.tabIndex = id === selected ? 0 : -1;
      tabButtons.set(id, button);
      tabs.appendChild(button);
    });
    page.append(tabs, panel);
    container.replaceChildren(page);
    void showTab(selected);
    return () => { requestId++; };
  },
};
