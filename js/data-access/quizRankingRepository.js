import { supabase } from '../supabaseClient.js';
import { isValidLeaderboardEntry } from './quizRankingRules.mjs';

function validQuestion(question) {
  return question && typeof question.id === 'string' && question.id &&
    typeof question.question === 'string' && question.question.trim() &&
    Array.isArray(question.options) && question.options.length === 4 &&
    question.options.every((option) => typeof option === 'string' && option.trim());
}

export function createQuizRankingRepository(client = supabase) {
  return {
    async beginGame() {
      const { data, error } = await client.rpc('quiz_begin_ranked_game');
      if (error || !data || typeof data.session_id !== 'string' || !Array.isArray(data.questions) ||
          data.questions.length !== 10 || !data.questions.every(validQuestion) ||
          new Set(data.questions.map((question) => question.id)).size !== 10) return null;
      return { sessionId: data.session_id, questions: data.questions };
    },

    async finishGame(sessionId) {
      if (typeof sessionId !== 'string') throw new TypeError('Partida inválida.');
      const { data, error } = await client.rpc('quiz_finish_ranked_game', { p_session_id: sessionId });
      if (error) throw error;
      if (!data || !Number.isSafeInteger(data.points) || data.points < 0 || data.points > 100 ||
          !Number.isSafeInteger(data.correct_answers) || data.correct_answers < 0 || data.correct_answers > 10 ||
          data.points !== data.correct_answers * 10 || data.total_questions !== 10) {
        throw new TypeError('Resposta de pontuação remota inválida.');
      }
      return {
        id: sessionId,
        points: data.points,
        correctAnswers: data.correct_answers,
        totalQuestions: data.total_questions,
      };
    },

    async submitAnswer(sessionId, ordinal, selectedIndex) {
      if (typeof sessionId !== 'string' || !Number.isInteger(ordinal) || ordinal < 1 || ordinal > 10 ||
          !Number.isInteger(selectedIndex) || selectedIndex < 0 || selectedIndex > 3) {
        throw new TypeError('Resposta inválida.');
      }
      const { data, error } = await client.rpc('quiz_submit_ranked_answer', {
        p_session_id: sessionId,
        p_ordinal: ordinal,
        p_selected_index: selectedIndex,
      });
      if (error) throw error;
      if (!data || typeof data.is_correct !== 'boolean') {
        throw new TypeError('Resposta de validação remota inválida.');
      }
      return { isCorrect: data.is_correct };
    },

    async getLeaderboard(period = 'general') {
      if (!['general', 'monthly'].includes(period)) throw new TypeError('Período de ranking inválido.');
      const { data, error } = await client.rpc('quiz_get_leaderboard', { p_period: period });
      if (error) throw error;
      if (!Array.isArray(data)) throw new TypeError('Ranking remoto inválido.');
      return data.filter(isValidLeaderboardEntry).slice(0, 100).map((row) => ({
        position: Number(row.position),
        publicName: row.public_name.trim(),
        points: Number(row.total_points),
        correctAnswers: Number(row.correct_answers),
        gamesPlayed: Number(row.games_played),
        perfectGames: Number(row.perfect_games),
      }));
    },

    async getMyStats() {
      const { data, error } = await client.rpc('quiz_get_my_stats');
      if (error) throw error;
      if (!data || typeof data !== 'object' || Array.isArray(data)) throw new TypeError('Estatísticas remotas inválidas.');
      return data;
    },
  };
}

export const quizRankingRepository = createQuizRankingRepository();
