import { supabase } from '../supabaseClient.js';
import { QUIZ_QUESTIONS } from '../../data/quiz.js';

export const QUIZ_ADMIN_EMAILS = Object.freeze([
  'lusilvafs@gmail.com',
  'lu_silvafsa@hotmail.com',
]);

const PUBLIC_QUESTION_COLUMNS = 'id,question,options,category,difficulty,reference';
const VALID_STATUSES = new Set(['draft', 'published', 'inactive']);
const VALID_DIFFICULTIES = new Set(['easy', 'medium', 'hard']);
const ADMIN_RPC_NAMES = Object.freeze([
  'quiz_admin_list_questions',
  'quiz_admin_get_question',
  'quiz_admin_create_question',
  'quiz_admin_update_question',
  'quiz_admin_set_question_status',
]);
const REMOTE_PUBLIC_COLUMNS = new Set([
  'id', 'legacy_id', 'question', 'options', 'explanation', 'reference',
  'category', 'difficulty', 'status', 'created_at', 'updated_at', 'published_at',
]);
const REMOTE_ADMIN_COLUMNS = new Set([...REMOTE_PUBLIC_COLUMNS, 'correct_index']);
const REMOTE_PLAY_COLUMNS = new Set(['id', 'question', 'options', 'category', 'difficulty', 'reference']);
export const QUIZ_TABLE_NOT_CONFIGURED_TITLE = 'Gerenciador aguardando configuração';
export const QUIZ_TABLE_NOT_CONFIGURED_MESSAGE = 'O banco de perguntas administrativas ainda não foi configurado. As perguntas locais do quiz continuam funcionando normalmente.';

const hasOwn = (value, key) => Object.prototype.hasOwnProperty.call(value || {}, key);

export class QuizValidationError extends Error {
  constructor(message, field = null) {
    super(message);
    this.name = 'QuizValidationError';
    this.field = field;
  }
}

export class QuizAuthorizationError extends Error {
  constructor(message = 'Acesso administrativo não autorizado.') {
    super(message);
    this.name = 'QuizAuthorizationError';
  }
}

export class QuizTableNotConfiguredError extends Error {
  constructor() {
    super(QUIZ_TABLE_NOT_CONFIGURED_MESSAGE);
    this.name = 'QuizTableNotConfiguredError';
  }
}

export function isQuizQuestionsTableMissing(error) {
  const text = [error?.message, error?.details, error?.hint]
    .filter((part) => typeof part === 'string')
    .join(' ');
  if (error?.code === 'PGRST205') {
    const namedTable = /(?:table|relation)\s+["']?([a-z0-9_.]+)/i.exec(text)?.[1]?.toLowerCase();
    return !namedTable || namedTable === 'quiz_questions' || namedTable === 'public.quiz_questions';
  }
  if (!text) return false;
  const missingRelation = /relation\s+["']?(?:public\.)?quiz_questions["']?\s+does not exist/i.test(text);
  const missingSchemaTable = /could not find (?:the )?table\s+["']?(?:public\.)?quiz_questions["']?\s+in the schema cache/i.test(text);
  return missingRelation || missingSchemaTable;
}

export function isQuizManagerApiMissing(error) {
  if (isQuizQuestionsTableMissing(error)) return true;
  if (error?.code !== 'PGRST202') return false;
  const text = [error?.message, error?.details, error?.hint]
    .filter((part) => typeof part === 'string')
    .join(' ');
  return ADMIN_RPC_NAMES.some((name) =>
    new RegExp(`(?:public\\.)?${name}(?:\\s*\\(|\\b)`, 'i').test(text));
}

function normalizeQuestionTableError(error) {
  return isQuizManagerApiMissing(error) ? new QuizTableNotConfiguredError() : error;
}

export function validateQuizQuestion(input) {
  const question = String(input?.question ?? '').trim();
  const options = Array.isArray(input?.options)
    ? input.options.map((option) => String(option ?? '').trim())
    : [];
  const correct = Number(input?.correct);
  const category = String(input?.category ?? '').trim();
  const difficulty = String(input?.difficulty ?? 'medium').trim();

  if (!question || question.length > 1000) {
    throw new QuizValidationError('Informe um enunciado com até 1000 caracteres.', 'question');
  }
  if (options.length !== 4 || options.some((option) => !option || option.length > 500)) {
    throw new QuizValidationError('Informe exatamente quatro alternativas, cada uma com até 500 caracteres.', 'options');
  }
  if (!Number.isInteger(correct) || correct < 0 || correct > 3) {
    throw new QuizValidationError('Selecione uma das quatro alternativas corretas.', 'correct');
  }
  if (!category || category.length > 100) {
    throw new QuizValidationError('Informe uma categoria com até 100 caracteres.', 'category');
  }
  if (!VALID_DIFFICULTIES.has(difficulty)) {
    throw new QuizValidationError('Dificuldade inválida.', 'difficulty');
  }
  const explanation = String(input?.explanation ?? '').trim();
  const reference = String(input?.reference ?? '').trim();
  if (explanation.length > 4000) throw new QuizValidationError('A explicação deve ter até 4000 caracteres.', 'explanation');
  if (reference.length > 200) throw new QuizValidationError('A referência deve ter até 200 caracteres.', 'reference');

  return {
    question,
    options,
    correct,
    explanation,
    reference,
    category,
    difficulty,
  };
}

function mapQuestion(row) {
  const mapped = {
    ...row,
    options: Array.isArray(row.options) ? row.options : [],
  };
  if (Number.isInteger(row.correct_index)) mapped.correct = row.correct_index;
  return mapped;
}

function validateStatus(status) {
  if (typeof status !== 'string' || !VALID_STATUSES.has(status)) {
    throw new QuizValidationError('Situação inválida.', 'status');
  }
  return status;
}

export function validateRemoteQuestion(row, { includeAnswerKey = true, publicContentOnly = false } = {}) {
  if (!row || typeof row !== 'object' || Array.isArray(row)) {
    throw new QuizValidationError('Registro remoto de pergunta inválido.');
  }
  if (
    typeof row.question !== 'string' || !Array.isArray(row.options) ||
    row.options.some((option) => typeof option !== 'string') ||
    (includeAnswerKey && (typeof row.correct_index !== 'number' || !Number.isInteger(row.correct_index))) ||
    (!includeAnswerKey && hasOwn(row, 'correct_index')) ||
    typeof row.category !== 'string' || typeof row.difficulty !== 'string' ||
    !(row.reference === null || typeof row.reference === 'string') ||
    (!publicContentOnly && (
      typeof row.status !== 'string' ||
      !(row.explanation === null || typeof row.explanation === 'string') ||
      !(row.legacy_id === null || (typeof row.legacy_id === 'string' && row.legacy_id.trim().length > 0 && row.legacy_id.length <= 100)) ||
      typeof row.created_at !== 'string' || Number.isNaN(Date.parse(row.created_at)) ||
      typeof row.updated_at !== 'string' || Number.isNaN(Date.parse(row.updated_at)) ||
      !(row.published_at === null || (typeof row.published_at === 'string' && !Number.isNaN(Date.parse(row.published_at))))
    ))
  ) {
    throw new QuizValidationError('Registro remoto contém campos com tipos inválidos.');
  }
  const requiredColumns = publicContentOnly ? REMOTE_PLAY_COLUMNS : (includeAnswerKey ? REMOTE_ADMIN_COLUMNS : REMOTE_PUBLIC_COLUMNS);
  for (const key of requiredColumns) {
    if (!hasOwn(row, key)) throw new QuizValidationError(`Registro remoto sem o campo ${key}.`);
  }
  const valid = validateQuizQuestion({
    question: row.question,
    options: row.options,
    correct: includeAnswerKey ? row.correct_index : 0,
    explanation: row.explanation || '',
    reference: row.reference || '',
    category: row.category,
    difficulty: row.difficulty,
  });
  const status = publicContentOnly ? 'published' : validateStatus(row.status);
  if (!publicContentOnly && status === 'published' && row.published_at === null) {
    throw new QuizValidationError('Pergunta publicada sem timestamp de publicação.');
  }
  if (typeof row.id !== 'string' || !row.id.trim()) {
    throw new QuizValidationError('Registro remoto sem identificador válido.');
  }
  if (publicContentOnly) return { ...row };
  return includeAnswerKey
    ? { ...row, correct: valid.correct, status }
    : { ...row, status };
}

function safeLocalFallback(localQuestions) {
  return {
    questions: localQuestions.map((item) => ({ ...item, options: [...item.options] })),
    source: 'local-fallback',
  };
}

function toDatabaseQuestion(input, status = 'draft') {
  const valid = validateQuizQuestion(input);
  if (!VALID_STATUSES.has(status)) throw new QuizValidationError('Situação inválida.', 'status');
  return {
    question: valid.question,
    options: valid.options,
    correct_index: valid.correct,
    explanation: valid.explanation || null,
    reference: valid.reference || null,
    category: valid.category,
    difficulty: valid.difficulty,
    status,
  };
}

export function createQuizRepository(client = supabase, localQuestions = QUIZ_QUESTIONS) {
  async function requireAdmin() {
    if (!client?.auth || typeof client.auth.getUser !== 'function') {
      throw new QuizAuthorizationError('Não foi possível validar a sessão autenticada.');
    }
    let result;
    try {
      result = await client.auth.getUser();
    } catch {
      throw new QuizAuthorizationError('Falha ao validar a sessão autenticada.');
    }
    if (result?.error || !result?.data?.user?.id) {
      throw new QuizAuthorizationError('Entre com uma conta autorizada para administrar o quiz.');
    }
    const email = String(result.data.user.email || '').trim().toLowerCase();
    if (!QUIZ_ADMIN_EMAILS.includes(email)) throw new QuizAuthorizationError();
    return result.data.user;
  }

  async function loadPublishedQuestions() {
    try {
      const result = await client.from('quiz_questions')
        .select(PUBLIC_QUESTION_COLUMNS);
      if (result?.error || !Array.isArray(result?.data)) return safeLocalFallback(localQuestions);
      const questions = result.data.map((row) => validateRemoteQuestion(row, { includeAnswerKey: false, publicContentOnly: true }));
      return { questions: questions.map(mapQuestion), source: 'supabase' };
    } catch {
      // Resposta malformada é tratada como indisponibilidade: nenhum item remoto
      // parcial chega à interface, e a experiência offline conhecida é mantida.
      return safeLocalFallback(localQuestions);
    }
  }

  async function beginPracticeGame() {
    if (!client || typeof client.rpc !== 'function') {
      throw new QuizValidationError('Serviço de prática indisponível.');
    }

    const { data, error } = await client.rpc('quiz_begin_practice_game');
    if (error) throw error;

    const row = Array.isArray(data) ? data[0] : data;
    if (!row || typeof row.session_id !== 'string' ||
        typeof row.session_token !== 'string' ||
        !Array.isArray(row.questions) || row.questions.length !== 10) {
      throw new QuizValidationError('Resposta inválida ao iniciar a prática.');
    }

    const ids = new Set();
    const questions = row.questions.map((question) => {
      if (!question || typeof question.id !== 'string' ||
          !question.id.trim() || ids.has(question.id) ||
          typeof question.question !== 'string' ||
          !question.question.trim() ||
          !Array.isArray(question.options) || question.options.length !== 4 ||
          question.options.some((option) => typeof option !== 'string' || !option.trim()) ||
          Object.prototype.hasOwnProperty.call(question, 'correct_index') ||
          Object.prototype.hasOwnProperty.call(question, 'correct')) {
        throw new QuizValidationError('Pergunta inválida ou com dados privados.');
      }
      ids.add(question.id);
      return {
        id: question.id,
        question: question.question,
        options: [...question.options],
        category: question.category ?? 'Geral',
        difficulty: question.difficulty ?? 'medium',
        reference: question.reference ?? '',
      };
    });

    return {
      sessionId: row.session_id,
      sessionToken: row.session_token,
      questions,
    };
  }

  async function submitPracticeAnswer(sessionId, sessionToken, ordinal, selectedIndex) {
    if (typeof sessionId !== 'string' || typeof sessionToken !== 'string' ||
        !Number.isInteger(ordinal) || ordinal < 1 || ordinal > 10 ||
        !Number.isInteger(selectedIndex) || selectedIndex < 0 || selectedIndex > 3) {
      throw new QuizValidationError('Resposta de prática inválida.');
    }

    const { data, error } = await client.rpc('quiz_submit_practice_answer', {
      p_session_id: sessionId,
      p_session_token: sessionToken,
      p_ordinal: ordinal,
      p_selected_index: selectedIndex,
    });
    if (error) throw error;

    const row = Array.isArray(data) ? data[0] : data;
    if (!row || typeof row.is_correct !== 'boolean' ||
        typeof row.completed !== 'boolean') {
      throw new QuizValidationError('Resposta inválida da validação de prática.');
    }
    return { isCorrect: row.is_correct, completed: row.completed };
  }

  async function ensureAdminTableAvailable() {
    await requireAdmin();
    try {
      const result = await client.from('quiz_questions').select('id').limit(1);
      if (result?.error) throw normalizeQuestionTableError(result.error);
      if (!Array.isArray(result?.data)) throw new QuizValidationError('Resposta remota de configuração inválida.');
      return true;
    } catch (error) {
      throw normalizeQuestionTableError(error);
    }
  }

  async function listAdminQuestions({ search = '', category = '', status = '' } = {}) {
    await requireAdmin();
    const result = await client.rpc('quiz_admin_list_questions', {
      p_search: search.trim(),
      p_category: category || null,
      p_status: status || null,
    });
    if (result?.error) throw normalizeQuestionTableError(result.error);
    if (!Array.isArray(result.data)) throw new QuizValidationError('Resposta remota da listagem inválida.');
    return result.data.map((row) => validateRemoteQuestion(row, { includeAnswerKey: false })).map(mapQuestion);
  }

  async function getAdminQuestion(id) {
    await requireAdmin();
    const { data, error } = await client.rpc('quiz_admin_get_question', { p_question_id: id });
    const result = { data, error };
    if (result?.error) throw normalizeQuestionTableError(result.error);
    return result.data ? mapQuestion(validateRemoteQuestion(result.data)) : null;
  }

  async function createQuestion(input) {
    await requireAdmin();
    const status = hasOwn(input, 'status') ? validateStatus(input.status) : 'draft';
    const record = toDatabaseQuestion(input, status);
    const { data, error } = await client.rpc('quiz_admin_create_question', {
      p_question: record.question,
      p_options: record.options,
      p_correct_index: record.correct_index,
      p_explanation: record.explanation,
      p_reference: record.reference,
      p_category: record.category,
      p_difficulty: record.difficulty,
      p_status: record.status,
    });
    const result = { data, error };
    if (result?.error) throw normalizeQuestionTableError(result.error);
    return mapQuestion(validateRemoteQuestion(result.data));
  }

  async function updateQuestion(id, input) {
    await requireAdmin();
    const includesStatus = hasOwn(input, 'status');
    const valid = validateQuizQuestion(input);
    const { data, error } = await client.rpc('quiz_admin_update_question', {
      p_question_id: id,
      p_question: valid.question,
      p_options: valid.options,
      p_correct_index: valid.correct,
      p_explanation: valid.explanation || null,
      p_reference: valid.reference || null,
      p_category: valid.category,
      p_difficulty: valid.difficulty,
      p_status: includesStatus ? validateStatus(input.status) : null,
    });
    const result = { data, error };
    if (result?.error) throw normalizeQuestionTableError(result.error);
    return mapQuestion(validateRemoteQuestion(result.data));
  }

  async function setStatus(id, status) {
    await requireAdmin();
    validateStatus(status);
    const { data, error } = await client.rpc('quiz_admin_set_question_status', {
      p_question_id: id,
      p_status: status,
    });
    const result = { data, error };
    if (result?.error) throw normalizeQuestionTableError(result.error);
    return mapQuestion(validateRemoteQuestion(result.data));
  }

  async function listHistory(questionId) {
    await requireAdmin();
    const result = await client.from('quiz_question_history')
      .select('id,question_id,operation,before_data,after_data,actor_id,changed_at')
      .eq('question_id', questionId)
      .order('changed_at', { ascending: false });
    if (result?.error) throw result.error;
    return result.data || [];
  }

  return Object.freeze({
    requireAdmin,
    ensureAdminTableAvailable,
    loadPublishedQuestions,
    beginPracticeGame,
    submitPracticeAnswer,
    listAdminQuestions,
    getAdminQuestion,
    createQuestion,
    updateQuestion,
    setStatus,
    listHistory,
  });
}

export const quizRepository = createQuizRepository();
