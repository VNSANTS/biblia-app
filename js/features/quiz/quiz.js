// Tela: Quiz Bíblico — 10 perguntas sorteadas de um banco maior a cada
// partida, com placar e tela de resultado final.
import { el } from '../../utils/dom.js';
import { sortearPerguntas } from '../../../data/quiz.js';
import { statsRepository } from '../../data-access/statsRepository.js';
import { quizRepository } from '../../data-access/quizRepository.js';
import { quizRankingRepository } from '../../data-access/quizRankingRepository.js';

function renderFinalScore(container, score, total, restart, competitiveResult, footer = []) {
  container.innerHTML = '';
  const points = [el('p', { className: 'quiz-final-points' }, `Pontuação local: ${score * 10} pontos`)];
  if (competitiveResult) {
    points.push(el('p', { className: 'quiz-final-competitive-points' },
      `Pontuação competitiva confirmada: ${competitiveResult.points} pontos`));
  } else if (competitiveResult === false) {
    points.push(el('p', { className: 'quiz-final-competitive-points', role: 'status' },
      'Pontuação competitiva não confirmada. O resultado local foi preservado.'));
  }
  const card = el('div', { className: 'quiz-card quiz-final' }, [
    el('h3', {}, 'Quiz Finalizado!'),
    el('p', {}, ['Você acertou ', el('strong', {}, String(score)), ' de ', el('strong', {}, String(total)), ' perguntas.']),
    ...points,
    el('button', { className: 'read-btn', style: 'margin-top:16px;', onClick: restart }, 'Jogar Novamente'),
  ]);
  container.replaceChildren(card, ...footer);
}

function createAdminEntry() {
  const icon = el('span', {
    className: 'quiz-admin-entry-icon',
    'aria-hidden': 'true',
    html: '<svg viewBox="0 0 24 24" focusable="false"><path d="M12 8.2a3.8 3.8 0 1 0 0 7.6 3.8 3.8 0 0 0 0-7.6Zm9.1 4.8a8.8 8.8 0 0 0 0-2l1.7-1.3-1.7-3-2 .8a8.3 8.3 0 0 0-1.7-1L17 3.4h-3.5l-.5 2.1a8.3 8.3 0 0 0-1.9.8l-1.9-1-2 2.9 1.6 1.6a8.8 8.8 0 0 0-.2 2.1l-1.8 1.2 1.5 3.1 2.1-.6a8.3 8.3 0 0 0 1.7 1.1l.3 2.2h3.6l.5-2.1a8.3 8.3 0 0 0 1.8-.9l2 1 1.9-3-1.7-1.5Z"/></svg>',
  });
  return el('a', {
    className: 'quiz-admin-entry',
    href: '#/quiz/admin',
    'aria-label': 'Gerenciar perguntas — área administrativa',
  }, [icon, el('span', {}, 'Gerenciar perguntas')]);
}

export const quizPage = {
  async render(container, _params = {}, isCurrent = () => true) {
    if (!isCurrent()) return;
    container.replaceChildren(el('p', { className: 'state-message' }, 'Carregando perguntas…'));
    let rankedSession = null;
    let rankedQuestions = null;
    let practiceSession = null;
    let practiceQuestions = null;
    async function prepareRankedSession() {
      rankedSession = null;
      rankedQuestions = null;
      if (!quizRankingRepository?.beginGame) return false;
      try {
        const session = await quizRankingRepository.beginGame();
        if (!isCurrent()) return false;
        if (session?.sessionId && session.questions?.length === 10 &&
            session.questions.every((question) => typeof question.id === 'string' &&
              typeof question.question === 'string' && Array.isArray(question.options) && question.options.length === 4)) {
          rankedSession = session;
          rankedQuestions = session.questions;
          return true;
        }
      } catch (_error) {
        // O modo local é carregado quando a sessão segura não está disponível.
      }
      return false;
    }
    async function preparePracticeSession() {
      practiceSession = null;
      practiceQuestions = null;
      if (!quizRepository?.beginPracticeGame) return false;

      try {
        const session = await quizRepository.beginPracticeGame();
        if (!isCurrent()) return false;

        if (session?.sessionId && session?.sessionToken &&
            Array.isArray(session.questions) && session.questions.length === 10 &&
            session.questions.every((question) =>
              typeof question.id === 'string' &&
              typeof question.question === 'string' &&
              Array.isArray(question.options) && question.options.length === 4 &&
              !Object.prototype.hasOwnProperty.call(question, 'correct') &&
              !Object.prototype.hasOwnProperty.call(question, 'correct_index'))) {
          practiceSession = session;
          practiceQuestions = session.questions;
          return true;
        }
      } catch (_error) {
        // A experiência offline usa as perguntas locais.
      }
      return false;
    }

    await prepareRankedSession();
    if (!rankedSession) await preparePracticeSession();
    if (!isCurrent()) return;
    // Sem uma sessão competitiva assinada pelo servidor, o quiz usa o conjunto
    // local conhecido. A consulta pública do Supabase nunca precisa revelar chave.
    const draw = () => rankedQuestions || practiceQuestions || sortearPerguntas(10);
    let perguntas = draw();
    let questionIndex = 0;
    let score = 0;
    let advanceTimer = null;
    let adminEntry = null;
    const rankingIcon = el('span', {
      className: 'quiz-ranking-entry-icon',
      'aria-hidden': 'true',
      html: '<svg viewBox="0 0 24 24" focusable="false"><path d="M7 3h10v3h4v3a5 5 0 0 1-5 5 5.5 5.5 0 0 1-3 2v3h4v2H7v-2h4v-3a5.5 5.5 0 0 1-3-2 5 5 0 0 1-5-5V6h4V3Zm0 5H5v1a3 3 0 0 0 2.4 2.94A5.5 5.5 0 0 1 7 10V8Zm10 0v2a5.5 5.5 0 0 1-.4 1.94A3 3 0 0 0 19 9V8h-2Z"/></svg>',
    });
    const rankingEntry = el('a', {
      className: 'quiz-ranking-entry',
      href: '#/quiz/ranking',
      'aria-label': 'Ver ranking e minha pontuação',
    }, [rankingIcon, el('span', {}, 'Ver ranking e minha pontuação')]);
    let resultRecorded = false;

    async function restartQuiz() {
      if (!isCurrent()) return;
      const prepared = await prepareRankedSession();
      if (!isCurrent()) return;
      if (!prepared) await preparePracticeSession();
      if (!isCurrent()) return;
      perguntas = draw();
      questionIndex = 0;
      score = 0;
      resultRecorded = false;
      renderQuestion();
    }

    function renderQuestion() {
      if (!isCurrent()) return;
      if (perguntas.length === 0) {
        container.replaceChildren(el('div', { className: 'quiz-card' }, [
          el('h3', {}, 'Nenhuma pergunta publicada no momento.'),
          el('p', {}, 'O banco local do quiz não contém perguntas.'),
        ]));
        return;
      }
      if (questionIndex >= perguntas.length) {
        if (resultRecorded) return;
        resultRecorded = true;
        void finalizeGame();
        return;
      }

      const q = perguntas[questionIndex];
      container.innerHTML = '';

      const optionButtons = [];
      const resultEl = el('div', { className: 'quiz-result' });

      const optionsEl = el(
        'div',
        { className: 'quiz-options' },
        q.options.map((opt, i) => {
          const btn = el('button', { className: 'quiz-option' }, opt);
          btn.addEventListener('click', () => answer(i));
          optionButtons.push(btn);
          return btn;
        })
      );

      const card = el('div', { className: 'quiz-card' }, [
        el('p', { className: 'quiz-progress' }, `Pergunta ${questionIndex + 1} de ${perguntas.length}`),
        el('div', { className: 'quiz-question' }, q.question),
        optionsEl,
        resultEl,
      ]);
      container.replaceChildren(card, rankingEntry, ...(adminEntry ? [adminEntry] : []));

      async function answer(selectedIndex) {
        if (!isCurrent()) return;
        let isCorrect = false;
        let serverValidated = false;
        if (rankedSession && quizRankingRepository?.submitAnswer) {
          optionButtons.forEach((btn) => { btn.disabled = true; });
          try {
            const verified = await quizRankingRepository.submitAnswer(rankedSession.sessionId, questionIndex + 1, selectedIndex);
            if (!isCurrent()) return;
            isCorrect = verified.isCorrect;
            serverValidated = true;
          } catch (_error) {
            if (!isCurrent()) return;
            resultEl.textContent = 'Não foi possível validar a sessão competitiva. O quiz continuará no modo local.';
            resultEl.classList.add('show');
            rankedSession = null;
            rankedQuestions = null;
            perguntas = sortearPerguntas(10);
            questionIndex = 0;
            score = 0;
            resultRecorded = false;
            clearTimeout(advanceTimer);
            advanceTimer = setTimeout(() => {
              if (isCurrent()) renderQuestion();
            }, 900);
            return;
          }
        } else if (practiceSession && quizRepository?.submitPracticeAnswer) {
          optionButtons.forEach((btn) => { btn.disabled = true; });
          try {
            const verified = await quizRepository.submitPracticeAnswer(
              practiceSession.sessionId,
              practiceSession.sessionToken,
              questionIndex + 1,
              selectedIndex
            );
            if (!isCurrent()) return;
            isCorrect = verified.isCorrect;
            serverValidated = true;
          } catch (_error) {
            if (!isCurrent()) return;
            optionButtons.forEach((btn) => { btn.disabled = false; });
            resultEl.textContent = 'Não foi possível validar esta resposta. Tente novamente.';
            resultEl.classList.add('show');
            return;
          }
        } else {
          isCorrect = selectedIndex === q.correct;
        }
        optionButtons.forEach((btn, i) => {
          btn.disabled = true;
          if (serverValidated) {
            if (i === selectedIndex) btn.classList.add(isCorrect ? 'correct' : 'wrong');
          } else if (i === q.correct) btn.classList.add('correct');
          else if (i === selectedIndex) btn.classList.add('wrong');
        });

        if (isCorrect) {
          score++;
          resultEl.textContent = '✓ Correto!';
          resultEl.style.color = 'var(--success)';
        } else {
          resultEl.textContent = serverValidated
            ? '✗ Incorreto. Esta resposta vale zero pontos.'
            : `✗ Resposta: ${q.options[q.correct]}`;
          resultEl.style.color = 'var(--danger)';
        }
        resultEl.classList.add('show');

        clearTimeout(advanceTimer);
        advanceTimer = setTimeout(() => {
          if (!isCurrent()) return;
          questionIndex++;
          renderQuestion();
        }, 1500);
      }
    }

    async function finalizeGame() {
      const total = perguntas.length;
      const localResult = { correctAnswers: score, totalQuestions: total };
      const localId = rankedSession?.sessionId || practiceSession?.sessionId || `local-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
      if (typeof statsRepository.registerQuizMatch === 'function') {
        statsRepository.registerQuizMatch({ id: localId, ...localResult });
      } else {
        statsRepository.registerQuizResult(localResult.correctAnswers, localResult.totalQuestions);
      }

      let competitiveResult = null;
      if (rankedSession) {
        competitiveResult = false;
        try {
          const confirmed = await quizRankingRepository.finishGame(rankedSession.sessionId);
          if (confirmed && Number.isSafeInteger(confirmed.points) && confirmed.points >= 0 &&
              confirmed.points <= 100 && confirmed.points === confirmed.correctAnswers * 10 &&
              confirmed.totalQuestions === 10) competitiveResult = confirmed;
        } catch (_error) {
          // O resultado local não depende da confirmação competitiva.
        }
      }
      if (!isCurrent()) return;
      renderFinalScore(container, localResult.correctAnswers, localResult.totalQuestions,
        () => { void restartQuiz(); }, competitiveResult,
        [rankingEntry, ...(adminEntry ? [adminEntry] : [])]);
    }

    renderQuestion();
    quizRepository.requireAdmin().then(() => {
      if (!isCurrent() || !container.querySelector('.quiz-card') || adminEntry) return;
      adminEntry = createAdminEntry();
      if (isCurrent()) container.append(adminEntry);
    }).catch(() => {
      // A área administrativa não é anunciada a usuários sem identidade autorizada.
    });

    return () => clearTimeout(advanceTimer);
  },
};
