const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');

const localQuizSource = fs.readFileSync('www/data/quiz.js', 'utf8');
const localQuizUrl = `data:text/javascript;base64,${Buffer.from(localQuizSource).toString('base64')}`;

async function loadRepository(client, questions = []) {
  global.__quizMockSupabase = client;
  global.__quizMockQuestions = questions;
  let source = fs.readFileSync('www/js/data-access/quizRepository.js', 'utf8');
  source = source.replace("import { supabase } from '../supabaseClient.js';", 'const supabase = global.__quizMockSupabase;');
  source = source.replace("import { QUIZ_QUESTIONS } from '../../data/quiz.js';", 'const QUIZ_QUESTIONS = global.__quizMockQuestions;');
  return import(`data:text/javascript;base64,${Buffer.from(source).toString('base64')}`);
}

async function loadQuizPage(repository, options = {}) {
  global.__quizPageRepository = repository;
  global.__quizPageStats = options.stats || { registerQuizResult() {} };
  global.__quizPageRanking = options.ranking || { async beginGame() { return null; }, async finishGame() {} };
  global.__quizPageEl = (tag, props = {}, children = []) => ({
    tag,
    ...props,
    children: Array.isArray(children) ? children : [children],
    classList: { add() {} },
    addEventListener(name, handler) { this.listeners ||= {}; this.listeners[name] = handler; },
    style: {},
  });
  global.__quizPageSort = () => options.questions || [];
  let source = fs.readFileSync('www/js/features/quiz/quiz.js', 'utf8');
  source = source.replace("import { el } from '../../utils/dom.js';", 'const el = global.__quizPageEl;');
  source = source.replace("import { sortearPerguntas } from '../../../data/quiz.js';", 'const sortearPerguntas = global.__quizPageSort;');
  source = source.replace("import { statsRepository } from '../../data-access/statsRepository.js';", 'const statsRepository = global.__quizPageStats;');
  source = source.replace("import { quizRepository } from '../../data-access/quizRepository.js';", 'const quizRepository = global.__quizPageRepository;');
  source = source.replace("import { quizRankingRepository } from '../../data-access/quizRankingRepository.js';", 'const quizRankingRepository = global.__quizPageRanking;');
  source = source.replace("import { calculateQuizResult } from '../../data-access/quizRankingRules.mjs';", `const calculateQuizResult = (selected, correct) => { const correctAnswers = selected.reduce((sum, answer, index) => sum + Number(answer === correct[index]), 0); return { correctAnswers, totalQuestions: selected.length, points: correctAnswers * 10, perfect: correctAnswers === selected.length }; };`);
  source += `\n// fixture ${Math.random()}\n`;
  return import(`data:text/javascript;base64,${Buffer.from(source).toString('base64')}`);
}

async function loadStatsRepository(initial = {}) {
  const values = new Map([['bibliaAppStats', JSON.stringify(initial)]]);
  global.window = { localStorage: {
    getItem(key) { return values.has(key) ? values.get(key) : null; },
    setItem(key, value) { values.set(key, String(value)); },
    removeItem(key) { values.delete(key); },
  } };
  const storageSource = fs.readFileSync('www/js/utils/storage.js', 'utf8');
  const storageUrl = `data:text/javascript;base64,${Buffer.from(storageSource).toString('base64')}`;
  let source = fs.readFileSync('www/js/data-access/statsRepository.js', 'utf8');
  source = source.replace("'../utils/storage.js'", `'${storageUrl}'`);
  return { ...(await import(`data:text/javascript;base64,${Buffer.from(source).toString('base64')}`)), values };
}

async function loadRankingRules() {
  const source = fs.readFileSync('www/js/data-access/quizRankingRules.mjs', 'utf8');
  return import(`data:text/javascript;base64,${Buffer.from(source).toString('base64')}`);
}

async function loadAdminList(repository = {}) {
  global.__quizAdminImportPanel = () => ({
    tag: 'quiz-import-panel-stub',
    children: [],
  });
  global.__quizAdminListRepository = repository;
  const repositoryModule = await loadRepository(makeClient());
  global.__quizAdminListTableError = repositoryModule.QuizTableNotConfiguredError;
  global.__quizAdminListMissingDetector = repositoryModule.isQuizManagerApiMissing;
  global.__quizAdminListTitle = repositoryModule.QUIZ_TABLE_NOT_CONFIGURED_TITLE;
  global.__quizAdminListMessage = repositoryModule.QUIZ_TABLE_NOT_CONFIGURED_MESSAGE;
  let source = fs.readFileSync('www/js/features/quiz/quizAdminList.js', 'utf8');
  source = source.replace("import { el } from '../../utils/dom.js';", 'const el = global.__quizAdminListEl;');
  source = source.replace("import { createQuizImportPanel } from './quizAdminImport.js';", 'const createQuizImportPanel = global.__quizAdminImportPanel;');
  source = source.replace(/import \{[\s\S]*?\} from '\.\.\/\.\.\/data-access\/quizRepository\.js';/, "const { quizRepository, QuizTableNotConfiguredError, isQuizManagerApiMissing, QUIZ_TABLE_NOT_CONFIGURED_TITLE, QUIZ_TABLE_NOT_CONFIGURED_MESSAGE } = global.__quizAdminListBindings;");
  global.__quizAdminListBindings = {
    quizRepository: repository,
    QuizTableNotConfiguredError: global.__quizAdminListTableError,
    isQuizManagerApiMissing: global.__quizAdminListMissingDetector,
    QUIZ_TABLE_NOT_CONFIGURED_TITLE: global.__quizAdminListTitle,
    QUIZ_TABLE_NOT_CONFIGURED_MESSAGE: global.__quizAdminListMessage,
  };
  source += `\n// list fixture ${Math.random()}\n`;
  return import(`data:text/javascript;base64,${Buffer.from(source).toString('base64')}`);
}

function createFakeQuizDom() {
  function makeNode(tag, props = {}, children = []) {
    const node = {
      tag,
      className: props.className || '',
      attributes: { ...props },
      children: [],
      textContent: '',
      value: props.value || '',
      listeners: {},
      classList: {
        add(name) { if (!node.className.split(/\s+/).includes(name)) node.className = `${node.className} ${name}`.trim(); },
        remove(name) { node.className = node.className.split(/\s+/).filter((part) => part && part !== name).join(' '); },
      },
      append(...items) { for (const item of items) this.appendChild(item); },
      appendChild(item) { this.children.push(item); if (this.tag === 'select' && item.selected) this.value = item.value; return item; },
      replaceChildren(...items) { this.children = []; this.textContent = ''; for (const item of items) this.appendChild(item); },
      setAttribute(name, value) { this.attributes[name] = String(value); },
      removeAttribute(name) { delete this.attributes[name]; },
      addEventListener(name, handler) { this.listeners[name] = handler; },
    };
    Object.assign(node.attributes, props);
    for (const child of (Array.isArray(children) ? children : [children])) {
      if (child === null || child === undefined || child === false) continue;
      if (typeof child === 'string') node.textContent += child;
      else node.appendChild(child);
    }
    Object.defineProperty(node, 'childNodes', { get: () => node.children });
    return node;
  }
  global.__quizAdminListEl = makeNode;
  return {
    container: {
      children: [],
      replaceChildren(...items) { this.children = items; },
    },
    makeNode,
  };
}

function flattenQuizDom(node) {
  return [node, ...(node.children || []).flatMap(flattenQuizDom)];
}

function makeClient({ user = { id: 'admin-1', email: 'lusilvafs@gmail.com' }, authError = null, rows = [] } = {}) {
  const table = [...rows];
  const calls = [];
  const client = {
    table,
    calls,
    auth: { async getUser() { return { data: { user }, error: authError }; } },
    async rpc(name, args) {
      calls.push({ rpc: name, args });
      if (name === 'quiz_admin_list_questions') {
        return { data: table.map(({ id, legacy_id, question, options, explanation, reference, category, difficulty, status, created_at, updated_at, published_at }) => ({
          id, legacy_id, question, options, explanation, reference, category, difficulty, status, created_at, updated_at, published_at,
        })), error: null };
      }
      if (name === 'quiz_admin_get_question') {
        return { data: table.find((row) => row.id === args.p_question_id) || null, error: null };
      }
      if (name === 'quiz_admin_create_question') {
        const row = {
          id: `q-${table.length + 1}`, legacy_id: null,
          question: args.p_question, options: args.p_options, correct_index: args.p_correct_index,
          explanation: args.p_explanation, reference: args.p_reference, category: args.p_category,
          difficulty: args.p_difficulty, status: args.p_status,
          created_at: '2026-12-27T00:00:00.000Z', updated_at: '2026-12-27T00:00:00.000Z',
          published_at: args.p_status === 'published' ? '2026-12-27T00:00:00.000Z' : null,
        };
        table.push(row);
        return { data: row, error: null };
      }
      if (name === 'quiz_admin_update_question' || name === 'quiz_admin_set_question_status') {
        const row = table.find((item) => item.id === args.p_question_id);
        if (!row) return { data: null, error: new Error('not found') };
        if (name === 'quiz_admin_update_question') {
          Object.assign(row, {
            question: args.p_question, options: args.p_options, correct_index: args.p_correct_index,
            explanation: args.p_explanation, reference: args.p_reference, category: args.p_category,
            difficulty: args.p_difficulty, ...(args.p_status === null ? {} : { status: args.p_status }),
          });
        } else row.status = args.p_status;
        row.updated_at = '2026-12-27T00:01:00.000Z';
        row.published_at = row.status === 'published' ? '2026-12-27T00:01:00.000Z' : null;
        return { data: row, error: null };
      }
      return { data: null, error: new Error(`unexpected rpc ${name}`) };
    },
    from(name) {
      assert.equal(name, 'quiz_questions');
      const query = { action: 'select', filters: [], body: null };
      query.select = (columns) => { query.columns = columns; calls.push({ table: name, action: query.action, columns }); return query; };
      query.eq = (key, value) => { query.filters.push([key, value]); return query; };
      query.order = () => query;
      query.ilike = () => query;
      query.insert = (body) => { query.action = 'insert'; query.body = body; return query; };
      query.update = (body) => { query.action = 'update'; query.body = body; return query; };
      const project = (row) => row && query.columns && query.columns !== '*'
        ? Object.fromEntries(query.columns.split(',').map((key) => [key, row[key]]))
        : row;
      query.maybeSingle = async () => ({ data: project(table.find((row) => query.filters.every(([key, value]) => row[key] === value)) || null), error: null });
      query.single = async () => {
        if (query.action === 'insert') {
          const row = { id: `q-${table.length + 1}`, legacy_id: null, ...query.body, created_at: '2026-12-27T00:00:00.000Z', updated_at: '2026-12-27T00:00:00.000Z', published_at: query.body.status === 'published' ? '2026-12-27T00:00:00.000Z' : null };
          table.push(row);
          return { data: row, error: null };
        }
        const index = table.findIndex((row) => query.filters.every(([key, value]) => row[key] === value));
        if (index < 0) return { data: null, error: new Error('not found') };
        table[index] = {
          ...table[index],
          ...query.body,
          updated_at: '2026-12-27T00:01:00.000Z',
          ...(query.body.status === 'published'
            ? { published_at: '2026-12-27T00:01:00.000Z' }
            : query.body.status ? { published_at: null } : {}),
        };
        return { data: table[index], error: null };
      };
      query.then = (resolve, reject) => {
        const rowsFound = table.filter((row) => query.filters.every(([key, value]) => row[key] === value));
        return Promise.resolve({ data: rowsFound.map(project), error: null }).then(resolve, reject);
      };
      return query;
    },
  };
  return client;
}

const validQuestion = {
  question: 'Quem construiu a arca?',
  options: ['Moisés', 'Noé', 'Abraão', 'Davi'],
  correct: 1,
  explanation: 'Noé construiu a arca.',
  reference: 'Gênesis 6',
  category: 'Gênesis',
  difficulty: 'easy',
};

test('valida cadastro: quatro alternativas e índice correto', async () => {
  const { validateQuizQuestion } = await loadRepository(makeClient());
  assert.equal(validateQuizQuestion(validQuestion).correct, 1);
  assert.throws(() => validateQuizQuestion({ ...validQuestion, options: ['uma'] }), /exatamente quatro/);
  assert.throws(() => validateQuizQuestion({ ...validQuestion, correct: 4 }), /alternativas corretas/);
});

test('admin cadastra, edita, publica e desativa usando cliente mockado', async () => {
  const client = makeClient();
  const { createQuizRepository } = await loadRepository(client);
  const repo = createQuizRepository(client, []);
  const created = await repo.createQuestion(validQuestion);
  assert.equal(created.status, 'draft');
  assert.equal(created.correct, 1);
  const edited = await repo.updateQuestion(created.id, { ...validQuestion, question: 'Quem fez a arca?', status: 'draft' });
  assert.equal(edited.question, 'Quem fez a arca?');
  assert.equal((await repo.setStatus(created.id, 'published')).status, 'published');
  assert.equal((await repo.setStatus(created.id, 'inactive')).status, 'inactive');
  assert.deepEqual(client.calls.filter((call) => call.rpc).map((call) => call.rpc), [
    'quiz_admin_create_question', 'quiz_admin_update_question',
    'quiz_admin_set_question_status', 'quiz_admin_set_question_status',
  ]);
});

test('editar publicada sem status mantém o status sem leitura prévia', async () => {
  const published = {
    id: 'q-published', legacy_id: null, ...validQuestion, correct_index: 1,
    status: 'published', created_at: '2026-12-27T00:00:00.000Z', updated_at: '2026-12-27T00:00:00.000Z', published_at: '2026-12-27T00:00:00.000Z',
  };
  delete published.correct;
  const client = makeClient({ rows: [published] });
  const { createQuizRepository } = await loadRepository(client);
  const saved = await createQuizRepository(client, []).updateQuestion(published.id, {
    ...validQuestion,
    question: 'Enunciado editado',
  });
  assert.equal(saved.question, 'Enunciado editado');
  assert.equal(saved.status, 'published');
  assert.equal(client.calls.find((call) => call.rpc === 'quiz_admin_update_question').args.p_status, null);
});

test('cadastro publicado usa uma única inserção com status validado', async () => {
  const client = makeClient();
  const { createQuizRepository } = await loadRepository(client);
  const saved = await createQuizRepository(client, []).createQuestion({ ...validQuestion, status: 'published' });
  assert.equal(saved.status, 'published');
  assert.equal(client.table.length, 1);
  assert.equal(client.table[0].status, 'published');
  assert.equal(client.calls.filter((call) => call.rpc === 'quiz_admin_create_question').length, 1);
  assert.equal(client.calls.find((call) => call.rpc === 'quiz_admin_create_question').args.p_status, 'published');
});

test('formulário lê gabarito por RPC e listagem usa colunas sem resposta correta', async () => {
  const row = { id: 'q-1', legacy_id: null, ...validQuestion, correct_index: 1, status: 'draft',
    created_at: '2026-12-27T00:00:00.000Z', updated_at: '2026-12-27T00:00:00.000Z', published_at: null };
  delete row.correct;
  const client = makeClient({ rows: [row] });
  const repo = (await loadRepository(client)).createQuizRepository(client, []);
  assert.equal((await repo.getAdminQuestion('q-1')).correct, 1);
  await repo.listAdminQuestions();
  assert.deepEqual(client.calls.filter((call) => call.rpc).map((call) => call.rpc), [
    'quiz_admin_get_question', 'quiz_admin_list_questions',
  ]);
  const listArgs = client.calls.find((call) => call.rpc === 'quiz_admin_list_questions').args;
  assert.deepEqual(listArgs, { p_search: '', p_category: null, p_status: null });
});

test('conta não autorizada não chama a RPC administrativa de gabarito', async () => {
  const client = makeClient({ user: { id: 'ordinary', email: 'pessoa@example.com' } });
  const repo = (await loadRepository(client)).createQuizRepository(client, []);
  await assert.rejects(repo.getAdminQuestion('q-1'), /não autorizado/);
  assert.equal(client.calls.filter((call) => call.rpc).length, 0);
});

test('conta fora da allowlist e sessão ausente não acessam administração', async () => {
  for (const client of [
    makeClient({ user: { id: 'ordinary', email: 'pessoa@example.com' } }),
    makeClient({ user: null }),
    makeClient({ authError: new Error('offline') }),
  ]) {
    const { createQuizRepository } = await loadRepository(client);
    await assert.rejects(createQuizRepository(client, []).createQuestion(validQuestion), /autorizad|sessão/i);
  }
});

test('falha de conexão e erro da tabela usam as perguntas locais', async () => {
  const local = [{ ...validQuestion, correct: validQuestion.correct }];
  const client = makeClient();
  client.from = () => { throw new Error('sem rede'); };
  const { createQuizRepository } = await loadRepository(client, local);
  const result = await createQuizRepository(client, local).loadPublishedQuestions();
  assert.equal(result.source, 'local-fallback');
  assert.deepEqual(result.questions, local);
});

test('consulta pública seleciona colunas seguras e rejeita gabarito no payload', async () => {
  const row = { id: 'q1', legacy_id: null, question: validQuestion.question, options: validQuestion.options,
    explanation: validQuestion.explanation, reference: validQuestion.reference, category: validQuestion.category,
    difficulty: validQuestion.difficulty, status: 'published', created_at: '2026-12-27T00:00:00.000Z',
    updated_at: '2026-12-27T00:00:00.000Z', published_at: '2026-12-27T00:00:00.000Z' };
  const client = makeClient({ rows: [row] });
  const { createQuizRepository } = await loadRepository(client, []);
  const result = await createQuizRepository(client, []).loadPublishedQuestions();
  assert.equal(result.source, 'supabase');
  assert.equal(Object.hasOwn(result.questions[0], 'correct_index'), false);
  assert.equal(Object.hasOwn(result.questions[0], 'correct'), false);
  assert.doesNotMatch(client.calls[0].columns, /correct_index/);
});

test('registros remotos inválidos são rejeitados e provocam fallback local integral', async () => {
  const local = [{ ...validQuestion }];
  const valid = {
    id: 'remote-ok', legacy_id: null, ...validQuestion, correct_index: 1,
    status: 'published', created_at: '2026-12-27T00:00:00.000Z', updated_at: '2026-12-27T00:00:00.000Z', published_at: '2026-12-27T00:00:00.000Z',
  };
  delete valid.correct;
  const invalidRecords = [
    { ...valid, question: '   ' },
    { ...valid, options: ['uma', 'duas', 'três'] },
    { ...valid, options: ['uma', '', 'três', 'quatro'] },
    { ...valid, category: '' },
    { ...valid, difficulty: 'expert' },
    { ...valid, reference: 'x'.repeat(201) },
  ];
  for (const bad of invalidRecords) {
    const client = makeClient({ rows: [valid, bad] });
    const { createQuizRepository } = await loadRepository(client, local);
    const loaded = await createQuizRepository(client, local).loadPublishedQuestions();
    assert.equal(loaded.source, 'local-fallback', JSON.stringify(bad));
    assert.deepEqual(loaded.questions, local);
  }
});

test('validador remoto rejeita tipos inválidos e nunca corrige alternativas', async () => {
  const row = {
    id: 'q1', legacy_id: null, question: 'Pergunta?', options: ['A', 'B', 'C', 'D'],
    correct_index: 7, explanation: null, reference: null, category: 'Geral',
    difficulty: 'medium', status: 'published', created_at: '2026-12-27T00:00:00.000Z', updated_at: '2026-12-27T00:00:00.000Z', published_at: '2026-12-27T00:00:00.000Z',
  };
  const { validateRemoteQuestion } = await loadRepository(makeClient());
  assert.throws(() => validateRemoteQuestion(row), /alternativas corretas/);
  assert.throws(() => validateRemoteQuestion({ ...row, correct_index: 1, status: 'unknown' }), /Situação inválida/);
  assert.equal(validateRemoteQuestion({ ...row, correct_index: 1, status: 'draft' }).status, 'draft');
  assert.deepEqual(row.options, ['A', 'B', 'C', 'D']);
  const padded = validateRemoteQuestion({ ...row, question: ' Pergunta? ', options: [' A ', ' B ', ' C ', ' D '], correct_index: 1 });
  assert.equal(padded.question, ' Pergunta? ');
  assert.equal(padded.options[1], ' B ');
});

test('importação SQL corresponde exatamente às 40 perguntas locais e usa IDs sem duplicação', async () => {
  const seed = fs.readFileSync('supabase/seed/quiz_questions_legacy.sql', 'utf8');
  const { QUIZ_QUESTIONS } = await import(localQuizUrl);
  const rows = seed.split('\n').map((line) => {
    const match = line.match(/^\s+\('legacy-(\d{4})', '((?:''|[^'])*)', '(.*)'::jsonb, ([0-3]), 'Geral', 'medium', 'published'\),?$/);
    if (!match) return null;
    return {
      legacyId: `legacy-${match[1]}`,
      question: match[2].replaceAll("''", "'"),
      options: JSON.parse(match[3].replaceAll("''", "'")),
      correct: Number(match[4]),
    };
  }).filter(Boolean);
  assert.equal(rows.length, 40);
  assert.equal(new Set(rows.map((row) => row.legacyId)).size, 40);
  assert.equal(rows[0].legacyId, 'legacy-0001');
  assert.equal(rows.at(-1).legacyId, 'legacy-0040');
  assert.deepEqual(rows.map(({ question, options, correct }) => ({ question, options, correct })),
    QUIZ_QUESTIONS.map(({ question, options, correct }) => ({ question, options, correct })));
  assert.match(seed, /ON CONFLICT \(legacy_id\) DO NOTHING/);
});

test('quiz ignora resultado de carregamento após o roteador invalidar a rota', async () => {
  let resolveBegin;
  let isCurrent = true;
  let adminCalls = 0;
  const repository = {
    requireAdmin: async () => { adminCalls++; },
  };
  const { quizPage } = await loadQuizPage(repository, {
    ranking: { beginGame: () => new Promise((resolve) => { resolveBegin = resolve; }) },
  });
  const nodes = [];
  const container = {
    writes: 0,
    replaceChildren(...items) { this.writes++; nodes.splice(0, nodes.length, ...items); },
    querySelector() { return nodes.find((node) => String(node.className || '').includes('quiz-card')) || null; },
    append() { this.appends = (this.appends || 0) + 1; },
  };
  const pending = quizPage.render(container, {}, () => isCurrent);
  await new Promise((resolve) => setImmediate(resolve));
  isCurrent = false;
  resolveBegin(null);
  await pending;
  assert.equal(container.writes, 1);
  assert.equal(adminCalls, 0);
  assert.equal(container.appends || 0, 0);
});

test('quiz não inicia fallback se a rota for invalidada enquanto inicia sessão de ranking', async () => {
  let resolveBegin;
  let isCurrent = true;
  const nodes = [];
  const repository = {
    requireAdmin: async () => { throw new Error('not admin'); },
  };
  const { quizPage } = await loadQuizPage(repository, {
    ranking: { beginGame: () => new Promise((resolve) => { resolveBegin = resolve; }) },
  });
  const container = {
    replaceChildren(...items) { nodes.splice(0, nodes.length, ...items); },
  };
  const pending = quizPage.render(container, {}, () => isCurrent);
  isCurrent = false;
  resolveBegin(null);
  await pending;
  assert.equal(nodes.length, 1);
});

test('link administrativo atrasado não é inserido depois da saída da rota', async () => {
  let resolveAdmin;
  let isCurrent = true;
  const repository = {
    requireAdmin: () => new Promise((resolve) => { resolveAdmin = resolve; }),
  };
  const { quizPage } = await loadQuizPage(repository);
  const nodes = [];
  const container = {
    writes: 0,
    replaceChildren(...items) { this.writes++; nodes.splice(0, nodes.length, ...items); },
    querySelector() { return nodes.find((node) => String(node.className || '').includes('quiz-card')) || null; },
    append() { this.appends = (this.appends || 0) + 1; },
  };
  const cleanup = await quizPage.render(container, {}, () => isCurrent);
  isCurrent = false;
  cleanup();
  resolveAdmin();
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(container.appends || 0, 0);
});

test('botão administrativo aparece uma única vez, com rota correta, apenas para administrador', async () => {
  const question = { question: 'Pergunta de teste?', options: ['A', 'B', 'C', 'D'], correct: 1 };
  const nodes = [];
  const container = {
    replaceChildren(...items) { nodes.splice(0, nodes.length, ...items); },
    append(item) { nodes.push(item); },
    querySelector(selector) {
      return selector === '.quiz-card'
        ? nodes.find((node) => String(node.className || '').split(/\s+/).includes('quiz-card')) || null
        : null;
    },
  };
  const adminRepository = {
    requireAdmin: async () => ({ id: 'admin-1' }),
  };
  const { quizPage } = await loadQuizPage(adminRepository, { questions: [question] });
  await quizPage.render(container);
  await new Promise((resolve) => setImmediate(resolve));

  const entries = nodes.filter((node) => String(node.className || '').split(/\s+/).includes('quiz-admin-entry'));
  assert.equal(entries.length, 1);
  assert.equal(entries[0].href, '#/quiz/admin');
  assert.match(entries[0].children.map((child) => child.children?.[0] || '').join(' '), /Gerenciar perguntas/);
  assert.equal(nodes.filter((node) => String(node.className || '').split(/\s+/).includes('quiz-card')).length, 1);
  assert.equal(nodes.find((node) => String(node.className || '').includes('quiz-card')).children[0].children[0], 'Pergunta 1 de 1');

  const ordinaryRepository = {
    requireAdmin: async () => { throw new Error('not authorized'); },
  };
  const ordinaryNodes = [];
  const ordinaryContainer = {
    replaceChildren(...items) { ordinaryNodes.splice(0, ordinaryNodes.length, ...items); },
    append(item) { ordinaryNodes.push(item); },
    querySelector: container.querySelector,
  };
  const ordinaryPage = await loadQuizPage(ordinaryRepository, { questions: [question] });
  await ordinaryPage.quizPage.render(ordinaryContainer);
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(ordinaryNodes.some((node) => String(node.className || '').includes('quiz-admin-entry')), false);
});

test('botão do quiz tem estados acessíveis e dimensões responsivas', () => {
  const source = fs.readFileSync('www/js/features/quiz/quiz.js', 'utf8');
  const css = fs.readFileSync('www/css/quiz-admin.css', 'utf8');
  assert.match(source, /href: '#\/quiz\/admin'/);
  assert.match(source, /'aria-label': 'Gerenciar perguntas/);
  assert.match(source, /quiz-admin-entry-icon/);
  assert.match(css, /\.quiz-admin-entry:focus-visible/);
  assert.match(css, /@media \(max-width: 560px\)[\s\S]*?\.quiz-admin-entry/);
  assert.match(css, /background: var\(--navy/);
  assert.match(css, /border: 1px solid var\(--gold\)/);
});

test('botão administrativo fica após o cartão, centralizado e sem duplicação', async () => {
  const question = { question: 'Pergunta de teste?', options: ['A', 'B', 'C', 'D'], correct: 1 };
  const nodes = [];
  const container = {
    replaceChildren(...items) { nodes.splice(0, nodes.length, ...items); },
    append(item) { nodes.push(item); },
    querySelector() { return nodes.find((node) => String(node.className || '').includes('quiz-card')) || null; },
  };
  const { quizPage } = await loadQuizPage({
    requireAdmin: async () => ({ id: 'admin' }),
  }, { questions: [question] });
  await quizPage.render(container);
  await new Promise((resolve) => setImmediate(resolve));
  const cardIndex = nodes.findIndex((node) => String(node.className || '').includes('quiz-card'));
  const adminIndex = nodes.findIndex((node) => String(node.className || '').includes('quiz-admin-entry'));
  assert.ok(cardIndex >= 0 && adminIndex > cardIndex);
  assert.equal(nodes.filter((node) => String(node.className || '').includes('quiz-admin-entry')).length, 1);
  const css = fs.readFileSync('www/css/quiz-admin.css', 'utf8');
  assert.match(css, /\.quiz-admin-entry \{[^}]*align-self: center/s);
});

test('resultado local calcula pontos, mantém histórico e deduplica partidas perfeitas', async () => {
  const { statsRepository } = await loadStatsRepository({
    readVerses: ['1-2-3'], perfectQuizCount: 3,
  });
  const result = { id: 'match-1', correctAnswers: 10, totalQuestions: 10, playedAt: '2026-12-27T12:00:00.000Z' };
  assert.equal(statsRepository.registerQuizMatch(result), true);
  assert.equal(statsRepository.registerQuizMatch(result), true);
  const stats = statsRepository.getQuizStats();
  assert.equal(stats.totalPoints, 100);
  assert.equal(stats.gamesPlayed, 1);
  assert.equal(stats.correctAnswers, 10);
  assert.equal(stats.accuracyPercent, 100);
  assert.equal(stats.perfectGames, 4);
  assert.equal(stats.history.length, 1);
  assert.deepEqual(statsRepository.getStats().readVerses, ['1-2-3']);
});

test('partida parcial concede dez pontos por acerto e percentual correto', async () => {
  const { statsRepository } = await loadStatsRepository({ perfectQuizCount: 2 });
  assert.equal(statsRepository.registerQuizMatch({ id: 'match-2', correctAnswers: 7, totalQuestions: 10 }), true);
  const stats = statsRepository.getQuizStats();
  assert.equal(stats.totalPoints, 70);
  assert.equal(stats.accuracyPercent, 70);
  assert.equal(stats.perfectGames, 2);
  assert.equal(stats.history[0].points, 70);
});

test('quiz ranqueado usa sessão segura e só grava respostas verificadas pelo servidor', async () => {
  const previousSetTimeout = global.setTimeout;
  const previousClearTimeout = global.clearTimeout;
  let timerCallback = null;
  global.setTimeout = (callback) => { timerCallback = callback; return 1; };
  global.clearTimeout = () => {};
  const calls = [];
  const stats = { matches: [], registerQuizMatch(match) { this.matches.push(match); }, registerQuizResult() {} };
  const ranking = {
    async beginGame() {
      return { sessionId: 'server-session-1', questions: Array.from({ length: 10 }, (_, i) => ({
        id: `q-${i + 1}`, question: `Pergunta ${i + 1}`, options: ['A', 'B', 'C', 'D'],
      })) };
    },
    async submitAnswer(sessionId, ordinal, selectedIndex) {
      calls.push(['answer', sessionId, ordinal, selectedIndex]);
      const correctIndex = ordinal % 4;
      return { correctIndex, isCorrect: selectedIndex === correctIndex };
    },
    async finishGame(sessionId) { calls.push(['finish', sessionId]); return { id: sessionId, points: 90, correctAnswers: 9, totalQuestions: 10 }; },
  };
  const nodes = [];
  const container = {
    replaceChildren(...items) { nodes.splice(0, nodes.length, ...items); },
    append(item) { nodes.push(item); },
    querySelector() { return nodes.find((node) => String(node.className || '').includes('quiz-card')) || null; },
  };
  try {
    const { quizPage } = await loadQuizPage({
      loadPublishedQuestions: async () => { throw new Error('ranked session must not fetch answer keys'); },
      requireAdmin: async () => { throw new Error('not administrator'); },
    }, { ranking, stats });
    await quizPage.render(container);
    for (let ordinal = 1; ordinal <= 10; ordinal++) {
      const card = nodes.find((node) => String(node.className || '').includes('quiz-card'));
      const buttons = card.children[2].children;
      const selected = ordinal === 4 ? 1 : ordinal % 4;
      await buttons[selected].listeners.click();
      timerCallback();
    }
    await new Promise((resolve) => setImmediate(resolve));
    assert.equal(calls.filter(([kind]) => kind === 'answer').length, 10);
    assert.deepEqual(calls.at(-1), ['finish', 'server-session-1']);
    assert.equal(stats.matches[0].id, 'server-session-1');
    assert.deepEqual({ correctAnswers: stats.matches[0].correctAnswers, totalQuestions: stats.matches[0].totalQuestions },
      { correctAnswers: 9, totalQuestions: 10 });
    const finalCard = nodes.find((node) => String(node.className || '').includes('quiz-final'));
    assert.ok(finalCard.children.some((node) => node.className === 'quiz-final-points'));
    assert.ok(finalCard.children.some((node) => node.className === 'quiz-final-competitive-points'));
    assert.equal(nodes.some((node) => String(node.className || '').includes('quiz-admin-entry')), false);
  } finally {
    global.setTimeout = previousSetTimeout;
    global.clearTimeout = previousClearTimeout;
  }
});

test('falha ao finalizar mantém resultado local e não confirma pontuação competitiva', async () => {
  const oldSetTimeout = global.setTimeout;
  const oldClearTimeout = global.clearTimeout;
  let timerCallback;
  global.setTimeout = (callback) => { timerCallback = callback; return 1; };
  global.clearTimeout = () => {};
  const matches = [];
  const ranking = {
    async beginGame() { return { sessionId: 'session-finish-fails', questions: Array.from({ length: 10 }, (_, i) => ({
      id: `q-${i}`, question: `Pergunta ${i}`, options: ['A', 'B', 'C', 'D'],
    })) }; },
    async submitAnswer() { return { isCorrect: true }; },
    async finishGame() { throw new Error('network unavailable'); },
  };
  const nodes = [];
  const container = { replaceChildren(...items) { nodes.splice(0, nodes.length, ...items); }, querySelector() { return null; } };
  try {
    const { quizPage } = await loadQuizPage({ requireAdmin: async () => { throw new Error('not admin'); } }, {
      ranking,
      stats: { registerQuizMatch(match) { matches.push(match); }, registerQuizResult() {} },
    });
    await quizPage.render(container);
    for (let index = 0; index < 10; index++) {
      const card = nodes.find((node) => String(node.className || '').includes('quiz-card'));
      await card.children[2].children[0].listeners.click();
      timerCallback();
    }
    await new Promise((resolve) => setImmediate(resolve));
    const finalCard = nodes.find((node) => String(node.className || '').includes('quiz-final'));
    const status = finalCard.children.find((node) => node.className === 'quiz-final-competitive-points');
    assert.equal(matches.length, 1);
    assert.equal(matches[0].correctAnswers, 10);
    assert.match(status.children[0], /Pontuação competitiva não confirmada/);
  } finally {
    global.setTimeout = oldSetTimeout;
    global.clearTimeout = oldClearTimeout;
  }
});

test('validação de resultado local rejeita totais e acertos inválidos', async () => {
  const { statsRepository } = await loadStatsRepository();
  assert.equal(statsRepository.registerQuizMatch({ id: 'bad', correctAnswers: 11, totalQuestions: 10 }), false);
  assert.equal(statsRepository.registerQuizMatch({ id: '', correctAnswers: 1, totalQuestions: 10 }), false);
  assert.equal(statsRepository.getQuizStats().gamesPlayed, 0);
});

test('regra de pontuação atribui dez pontos e desempata por acertos e perfeitas', async () => {
  const { calculateQuizResult, rankLeaderboardEntries } = await loadRankingRules();
  assert.deepEqual(calculateQuizResult([0, 1, 3], [0, 2, 3]), {
    correctAnswers: 2, totalQuestions: 3, points: 20, perfect: false,
  });
  const ranked = rankLeaderboardEntries([
    { publicName: 'Alfa', points: 80, correctAnswers: 8, perfectGames: 0 },
    { publicName: 'Beta', points: 80, correctAnswers: 9, perfectGames: 0 },
    { publicName: 'Gama', points: 80, correctAnswers: 9, perfectGames: 1 },
  ]);
  assert.deepEqual(ranked.map((row) => row.publicName), ['Gama', 'Beta', 'Alfa']);
  assert.deepEqual(ranked.map((row) => row.position), [1, 2, 3]);
});

test('repositório de ranking retorna somente campos públicos do placar', async () => {
  const calls = [];
  global.__quizRankingClient = { async rpc(name, args) {
    calls.push([name, args]);
    return { data: [{ position: 1, public_name: 'Jogador-X', total_points: 90,
      correct_answers: 9, games_played: 1, perfect_games: 0, email: 'private@example.com', user_id: 'internal' }], error: null };
  } };
  let source = fs.readFileSync('www/js/data-access/quizRankingRepository.js', 'utf8');
  source = source.replace("import { supabase } from '../supabaseClient.js';", 'const supabase = global.__quizRankingClient;');
  source = source.replace("import { isValidLeaderboardEntry } from './quizRankingRules.mjs';", `const isValidLeaderboardEntry = (row) => typeof row.public_name === 'string' && Number(row.position) > 0 && ['total_points','correct_answers','games_played','perfect_games'].every((key) => Number.isSafeInteger(Number(row[key])) && Number(row[key]) >= 0);`);
  const module = await import(`data:text/javascript;base64,${Buffer.from(source).toString('base64')}`);
  const rows = await module.quizRankingRepository.getLeaderboard('monthly');
  assert.deepEqual(calls[0], ['quiz_get_leaderboard', { p_period: 'monthly' }]);
  assert.deepEqual(rows, [{ position: 1, publicName: 'Jogador-X', points: 90,
    correctAnswers: 9, gamesPlayed: 1, perfectGames: 0 }]);
  assert.equal(Object.hasOwn(rows[0], 'email'), false);
  assert.equal(Object.hasOwn(rows[0], 'user_id'), false);
});

test('interface de ranking oferece as três abas e a rota está registrada', () => {
  const page = fs.readFileSync('www/js/features/quiz/quizRanking.js', 'utf8');
  const main = fs.readFileSync('www/js/main.js', 'utf8');
  assert.match(page, /label: 'Geral'/);
  assert.match(page, /label: 'Mensal'/);
  assert.match(page, /label: 'Minha pontuação'/);
  assert.match(main, /registerRoute\('\/quiz\/ranking', quizRankingPage/);
  assert.doesNotMatch(page, /email|user_id|user\.id/i);
});

test('sessões do ranking calculam a pontuação no RPC e validam respostas sequenciais', async () => {
  const calls = [];
  const questions = Array.from({ length: 10 }, (_, index) => ({
    id: `q-${index + 1}`, question: `Pergunta ${index + 1}`, options: ['A', 'B', 'C', 'D'],
  }));
  global.__quizRankingClient = { async rpc(name, args) {
    calls.push([name, args]);
    if (name === 'quiz_begin_ranked_game') return { data: { session_id: 'session-1', questions }, error: null };
    if (name === 'quiz_submit_ranked_answer') return { data: { is_correct: args.p_selected_index === 2, correct_index: 2 }, error: null };
    return { data: { points: 90, correct_answers: 9, total_questions: 10 }, error: null };
  } };
  let source = fs.readFileSync('www/js/data-access/quizRankingRepository.js', 'utf8');
  source = source.replace("import { supabase } from '../supabaseClient.js';", 'const supabase = global.__quizRankingClient;');
  source = source.replace("import { isValidLeaderboardEntry } from './quizRankingRules.mjs';", `const isValidLeaderboardEntry = () => true;`);
  const { quizRankingRepository } = await import(`data:text/javascript;base64,${Buffer.from(source).toString('base64')}`);
  const session = await quizRankingRepository.beginGame();
  assert.equal(session.questions.length, 10);
  assert.equal(Object.hasOwn(session.questions[0], 'correct_index'), false);
  const answer = await quizRankingRepository.submitAnswer(session.sessionId, 1, 2);
  assert.deepEqual(answer, { isCorrect: true });
  const result = await quizRankingRepository.finishGame(session.sessionId);
  assert.deepEqual(result, { id: 'session-1', points: 90, correctAnswers: 9, totalQuestions: 10 });
  assert.deepEqual(calls.map(([name]) => name), [
    'quiz_begin_ranked_game', 'quiz_submit_ranked_answer', 'quiz_finish_ranked_game',
  ]);
  assert.equal(calls[2][1].p_session_id, 'session-1');
  assert.equal(Object.hasOwn(calls[2][1], 'p_points'), false);
});

test('migration calcula resultado no banco, limita sessão ao dono e esconde ids no ranking', () => {
  const sql = fs.readFileSync('supabase/migrations/20261227000000_create_quiz_rankings.sql', 'utf8');
  assert.match(sql, /FOR UPDATE/);
  assert.match(sql, /v_correct \* 10/);
  assert.match(sql, /quiz_submit_ranked_answer/);
  assert.match(sql, /answers must be submitted exactly once and in order/);
  assert.match(sql, /an answered question cannot be changed/);
  assert.match(sql, /auth\.uid\(\)/);
  assert.match(sql, /ENABLE ROW LEVEL SECURITY/);
  assert.match(sql, /USING \(\(SELECT auth\.uid\(\)\) = user_id\)/);
  assert.match(sql, /date_trunc\('month'/);
  assert.match(sql, /perfect_sum DESC/);
  assert.match(sql, /REVOKE ALL ON FUNCTION public\.quiz_finish_ranked_game/);
  assert.doesNotMatch(sql, /service_role.{0,30}(?:secret|key)/i);
  const publicFunction = sql.slice(sql.indexOf('CREATE OR REPLACE FUNCTION public.quiz_get_leaderboard'), sql.indexOf('CREATE OR REPLACE FUNCTION public.quiz_get_my_stats'));
  const publicReturnShape = publicFunction.slice(0, publicFunction.indexOf('LANGUAGE'));
  assert.doesNotMatch(publicReturnShape, /user_id|email/i);
  const answerFunction = sql.slice(sql.indexOf('CREATE OR REPLACE FUNCTION public.quiz_submit_ranked_answer'), sql.indexOf('CREATE OR REPLACE FUNCTION public.quiz_get_leaderboard'));
  assert.doesNotMatch(answerFunction, /'correct_index'/);
});

test('migrations restringem gabarito, sessões privadas e leitura direta de resultados', () => {
  const manager = fs.readFileSync('supabase/migrations/20261226000000_create_quiz_manager.sql', 'utf8');
  const rankings = fs.readFileSync('supabase/migrations/20261227000000_create_quiz_rankings.sql', 'utf8');
  assert.match(manager, /GRANT SELECT \(id, question, options, category, difficulty, reference\)/);
  assert.doesNotMatch(manager, /GRANT SELECT ON public\.quiz_questions TO anon, authenticated/);
  assert.match(manager, /quiz_question_history_actor_id_fkey/);
  for (const fn of ['quiz_admin_list_questions', 'quiz_admin_get_question', 'quiz_admin_create_question', 'quiz_admin_update_question', 'quiz_admin_set_question_status']) {
    const start = manager.indexOf(`CREATE OR REPLACE FUNCTION public.${fn}`);
    assert.ok(start >= 0, `${fn} exists`);
    const end = manager.indexOf('$function$;', start) + '$function$;'.length;
    const body = manager.slice(start, end);
    assert.match(body, /SECURITY DEFINER/);
    assert.match(body, /SET search_path = ''/);
    assert.match(body, /public\.is_quiz_admin\(\)/);
  }
  assert.doesNotMatch(rankings, /GRANT SELECT ON public\.quiz_players, public\.quiz_match_results TO authenticated/);
  assert.match(rankings, /REVOKE ALL ON ALL TABLES IN SCHEMA quiz_private FROM PUBLIC, anon, authenticated/);
  assert.match(rankings, /ranked game session already completed/);
});

test('quiz diferencia pontuação local e competitiva e não fabrica gabarito remoto', () => {
  const source = fs.readFileSync('www/js/features/quiz/quiz.js', 'utf8');
  assert.match(source, /Pontuação local:/);
  assert.match(source, /Pontuação competitiva confirmada:/);
  assert.match(source, /Pontuação competitiva não confirmada/);
  assert.doesNotMatch(source, /selectedIndex === 0 \? 1 : 0/);
  assert.match(source, /await quizRankingRepository\.finishGame/);
});

test('gate da listagem descarta consultas e erros antigos', async () => {
  createFakeQuizDom();
  const { createLatestRequestGate } = await loadAdminList();
  const source = fs.readFileSync('www/js/features/quiz/quizAdminList.js', 'utf8');
  const gate = createLatestRequestGate();
  const oldRequest = gate.begin();
  const latestRequest = gate.begin();
  assert.equal(gate.isCurrent(oldRequest), false);
  assert.equal(gate.isCurrent(latestRequest), true);
  gate.invalidate();
  assert.equal(gate.isCurrent(latestRequest), false);
  assert.match(source, /requestGate\.isCurrent\(request\)/);
  assert.match(source, /clearTimeout\(timer\)/);
});

test('PGRST205 mostra estado aguardando configuração e bloqueia cadastro', async () => {
  const { container } = createFakeQuizDom();
  let adminListCalls = 0;
  const repository = {
    requireAdmin: async () => ({ id: 'admin-1' }),
    listAdminQuestions: async () => {
      adminListCalls++;
      throw { code: 'PGRST205', message: "Could not find the table 'public.quiz_questions' in the schema cache" };
    },
  };
  const { quizAdminListPage } = await loadAdminList(repository);
  const cleanup = await quizAdminListPage.render(container);
  const nodes = flattenQuizDom(container);
  const text = nodes.map((node) => node.textContent).join(' ');
  const createLink = nodes.find((node) => node.tag === 'a' && node.textContent === 'Nova pergunta');
  assert.equal(adminListCalls, 1);
  assert.match(text, /Gerenciador aguardando configuração/);
  assert.match(text, /O banco de perguntas administrativas ainda não foi configurado\. As perguntas locais do quiz continuam funcionando normalmente\./);
  assert.doesNotMatch(text, /PGRST205|schema cache/i);
  assert.equal(createLink.attributes.href, undefined);
  assert.equal(createLink.attributes['aria-disabled'], 'true');
  assert.ok(nodes.some((node) => node.tag === 'form' && node.className === 'quiz-admin-filters'));
  cleanup();
});

test('checagem do repositório converte somente os erros específicos de tabela ausente', async () => {
  const tableError = { code: 'PGRST205', message: "Could not find the table 'public.quiz_questions' in the schema cache" };
  const client = makeClient();
  client.from = () => ({
    select() { return this; },
    async limit() { return { data: null, error: tableError }; },
  });
  const repositoryModule = await loadRepository(client);
  const repo = repositoryModule.createQuizRepository(client, []);
  await assert.rejects(repo.ensureAdminTableAvailable(), (error) => error instanceof repositoryModule.QuizTableNotConfiguredError);
  assert.equal(repositoryModule.isQuizQuestionsTableMissing(tableError), true);
  assert.equal(repositoryModule.isQuizQuestionsTableMissing({ code: 'PGRST204', message: 'column not found' }), false);
  assert.equal(repositoryModule.isQuizQuestionsTableMissing(new Error('Failed to fetch')), false);
  assert.equal(repositoryModule.isQuizQuestionsTableMissing({ code: 'PGRST205', message: "Could not find the table 'public.other_table' in the schema cache" }), false);
});

test('falha de autenticação não é classificada como tabela ausente', async () => {
  const { container } = createFakeQuizDom();
  let listCalls = 0;
  const repository = {
    requireAdmin: async () => { throw new Error('Sessão expirada.'); },
    listAdminQuestions: async () => { listCalls++; return []; },
  };
  const { quizAdminListPage } = await loadAdminList(repository);
  await quizAdminListPage.render(container);
  const text = flattenQuizDom(container).map((node) => node.textContent).join(' ');
  assert.match(text, /Sessão expirada/);
  assert.doesNotMatch(text, /Gerenciador aguardando configuração/);
  assert.equal(listCalls, 0);
});

test('falha de rede permanece distinta da ausência de tabela', async () => {
  const { container } = createFakeQuizDom();
  const repository = {
    requireAdmin: async () => ({ id: 'admin-1' }),
    listAdminQuestions: async () => { throw new Error('Failed to fetch'); },
  };
  const { quizAdminListPage } = await loadAdminList(repository);
  const cleanup = await quizAdminListPage.render(container);
  const text = flattenQuizDom(container).map((node) => node.textContent).join(' ');
  assert.match(text, /Failed to fetch/);
  assert.doesNotMatch(text, /Gerenciador aguardando configuração/);
  cleanup();
});

test('formulário bloqueia submissões repetidas e não grava estado em segunda operação', () => {
  const form = fs.readFileSync('www/js/features/quiz/quizAdminForm.js', 'utf8');
  assert.match(form, /let saving = false/);
  assert.match(form, /if \(!isCurrent\(\) \|\| saving\) return/);
  assert.doesNotMatch(form, /quizRepository\.setStatus/);
});

test('RPC administrativa ausente mostra configuração pendente, sem mascarar PGRST202 alheio', async () => {
  const missingAdminRpc = {
    code: 'PGRST202',
    message: 'Could not find the function public.quiz_admin_list_questions(p_category, p_search, p_status) in the schema cache',
  };
  const { container } = createFakeQuizDom();
  const repository = {
    requireAdmin: async () => ({ id: 'admin-1' }),
    listAdminQuestions: async () => { throw missingAdminRpc; },
  };
  const { quizAdminListPage } = await loadAdminList(repository);
  const cleanup = await quizAdminListPage.render(container);
  const nodes = flattenQuizDom(container);
  const text = nodes.map((node) => node.textContent).join(' ');
  const createLink = nodes.find((node) => node.tag === 'a' && node.textContent === 'Nova pergunta');
  assert.match(text, /Gerenciador aguardando configuração/);
  assert.doesNotMatch(text, /PGRST202|schema cache/);
  assert.equal(createLink.attributes.href, undefined);
  cleanup();

  const repositoryModule = await loadRepository(makeClient());
  assert.equal(repositoryModule.isQuizManagerApiMissing(missingAdminRpc), true);
  assert.equal(repositoryModule.isQuizManagerApiMissing({
    code: 'PGRST202', message: 'Could not find function public.unrelated_rpc() in schema cache',
  }), false);
  assert.equal(repositoryModule.isQuizManagerApiMissing({ code: '42501', message: 'permission denied' }), false);
  assert.equal(repositoryModule.isQuizManagerApiMissing(new Error('Failed to fetch')), false);
});

test('formulário abandona resposta de configuração quando o roteador já mudou de rota', async () => {
  let completeAvailability;
  let availabilityCalled = false;
  const pendingAvailability = new Promise((resolve) => { completeAvailability = resolve; });
  let elementCalls = 0;
  let replaceCalls = 0;
  global.__quizAdminFormEl = () => { elementCalls++; return {}; };
  class TableNotConfiguredError extends Error {}
  global.__quizAdminFormRepository = {
    quizRepository: {
      ensureAdminTableAvailable: () => { availabilityCalled = true; return pendingAvailability; },
    },
    QuizTableNotConfiguredError: TableNotConfiguredError,
    QUIZ_TABLE_NOT_CONFIGURED_TITLE: 'Gerenciador aguardando configuração',
    QUIZ_TABLE_NOT_CONFIGURED_MESSAGE: 'Banco ainda não configurado.',
  };
  let source = fs.readFileSync('www/js/features/quiz/quizAdminForm.js', 'utf8');
  source = source.replace("import { el } from '../../utils/dom.js';", 'const el = global.__quizAdminFormEl;');
  source = source.replace(/import \{[\s\S]*?\} from '\.\.\/\.\.\/data-access\/quizRepository\.js';/, 'const { quizRepository, QuizTableNotConfiguredError, QUIZ_TABLE_NOT_CONFIGURED_TITLE, QUIZ_TABLE_NOT_CONFIGURED_MESSAGE } = global.__quizAdminFormRepository;');
  source += `\n// form lifecycle fixture ${Math.random()}\n`;
  const module = await import(`data:text/javascript;base64,${Buffer.from(source).toString('base64')}`);
  const container = { replaceChildren() { replaceCalls++; } };
  let active = true;
  const rendering = module.quizAdminFormPage.render(container, {}, () => active);
  assert.equal(availabilityCalled, true);
  active = false;
  completeAvailability();
  await rendering;
  assert.equal(elementCalls, 0);
  assert.equal(replaceCalls, 0);
  assert.match(source, /if \(!isCurrent\(\)\) return;/);
});

test('migration incremental retorna resultado persistido ao repetir a finalização competitiva', () => {
  const migration = fs.readFileSync('supabase/migrations/20261228000001_make_quiz_ranked_finish_idempotent.sql', 'utf8');
  assert.match(migration, /CREATE OR REPLACE FUNCTION public\.quiz_finish_ranked_game/);
  assert.match(migration, /FOR UPDATE/);
  assert.match(migration, /completed_at IS NOT NULL/);
  assert.match(migration, /FROM public\.quiz_match_results/);
  assert.match(migration, /RETURN jsonb_build_object/);
  assert.match(migration, /SET search_path = ''/);
  assert.match(migration, /GRANT EXECUTE ON FUNCTION public\.quiz_finish_ranked_game\(uuid\) TO authenticated/);
  assert.doesNotMatch(migration, /GRANT EXECUTE[^;]*TO anon/i);
});

test('migration restringe escrita administrativa e protege histórico por trigger', () => {
  const sql = fs.readFileSync('supabase/migrations/20261226000000_create_quiz_manager.sql', 'utf8');
  assert.match(sql, /ENABLE ROW LEVEL SECURITY/);
  assert.match(sql, /public\.is_quiz_admin\(\)/);
  assert.match(sql, /FOR SELECT TO anon, authenticated/);
  assert.match(sql, /quiz_questions_audit/);
  assert.match(sql, /quiz_question_history_no_client_write/);
  assert.match(sql, /REVOKE ALL ON public\.quiz_questions, public\.quiz_question_history FROM anon, authenticated/);
  assert.match(sql, /quiz_preflight/);
  assert.match(sql, /policies não gerenciadas/);
  assert.match(sql, /OWNER TO postgres/);
  assert.match(sql, /actor uuid := \(SELECT auth\.uid\(\)\)/);
  assert.match(sql, /actor_id\)\s+VALUES \(NEW\.id, 'insert', new_data, actor\)/);
});

test('banco legado preserva 40 perguntas e sorteio de 10 sem duplicação', async () => {
  const { QUIZ_QUESTIONS, sortearPerguntas } = await import(localQuizUrl);
  assert.equal(QUIZ_QUESTIONS.length, 40);
  const snapshot = JSON.stringify(QUIZ_QUESTIONS);
  const round = sortearPerguntas(10);
  assert.equal(round.length, 10);
  assert.equal(new Set(round).size, 10);
  assert.equal(JSON.stringify(QUIZ_QUESTIONS), snapshot);
});


async function loadQuizImportModule(options = {}) {
  const repositoryModule = await loadRepository(makeClient());
  global.__quizImportBindings = {
    quizRepository: options.repository || {
      async ensureAdminTableAvailable() {},
      async createQuestion(question) { return question; },
    },
    validateQuizQuestion: repositoryModule.validateQuizQuestion,
  };

  global.__quizImportEl = (tag, props = {}, children = []) => {
    const node = {
      tag,
      ...props,
      attributes: { ...props },
      children: [],
      textContent: '',
      listeners: {},
      classList: {
        add() {},
        remove() {},
        toggle() {},
      },
      append(...items) {
        for (const item of items) {
          if (Array.isArray(item)) {
            this.append(...item);
          } else if (typeof item === 'string' || typeof item === 'number') {
            this.textContent += String(item);
          } else if (item !== null && item !== undefined && item !== false) {
            this.appendChild(item);
          }
        }
      },
      appendChild(item) {
        this.children.push(item);
        return item;
      },
      replaceChildren(...items) {
        this.children = [];
        this.textContent = '';
        this.append(...items);
      },
      addEventListener(name, handler) {
        this.listeners[name] = handler;
      },
    };

    node.append(...(Array.isArray(children) ? children : [children]));
    return node;
  };

  let moduleSource = fs.readFileSync(
    'www/js/features/quiz/quizAdminImport.js',
    'utf8'
  );

  moduleSource = moduleSource.replace(
    "import { el } from '../../utils/dom.js';",
    'const el = global.__quizImportEl;'
  );

  moduleSource = moduleSource.replace(
    /import \{[\s\S]*?\} from '\.\.\/\.\.\/data-access\/quizRepository\.js';/,
    'const { quizRepository, validateQuizQuestion } = global.__quizImportBindings;'
  );

  moduleSource += `\n// import fixture ${Math.random()}\n`;

  const module = await import(
    `data:text/javascript;base64,${Buffer.from(moduleSource).toString('base64')}`
  );

  const panel = module.createQuizImportPanel({
    isAlive: options.isAlive || (() => true),
    onComplete: options.onComplete || (() => {}),
  });

  const nodes = flattenQuizDom(panel);
  const input = nodes.find((node) => node.tag === 'input');
  const choose = nodes.find((node) => node.tag === 'button' && node.textContent.includes('Selecionar arquivo JSON'));
  const confirm = nodes.find((node) => node.tag === 'button' && node.textContent.includes('Importar perguntas válidas'));
  const status = nodes.find((node) => node.attributes?.role === 'status');
  const preview = nodes.find((node) => node.className === 'quiz-admin-import-preview');

  return { ...module, panel, input, choose, confirm, status, preview, nodes };
}

async function selectImportFile(fixture, questions, name = 'perguntas.json') {
  fixture.input.files = [{
    name,
    async text() { return JSON.stringify({ questions }); },
  }];
  await fixture.input.listeners.change();
}

const validImportQuestion = (overrides = {}) => ({
  question: 'Quem construiu a arca?',
  options: ['Noé', 'Moisés', 'Abraão', 'Davi'],
  correct: 0,
  explanation: 'Noé construiu a arca conforme a narrativa bíblica.',
  reference: 'Gênesis 6:14',
  category: 'Geral',
  difficulty: 'medium',
  ...overrides,
});

test('importador aceita JSON com questions e lista direta', async () => {
  const { normalizePayload } = await loadQuizImportModule();
  const question = validImportQuestion();

  assert.deepEqual(normalizePayload({ questions: [question] }), [question]);
  assert.deepEqual(normalizePayload([question]), [question]);
});

test('importador rejeita JSON vazio, formato inválido e mais de 100 perguntas', async () => {
  const { normalizePayload } = await loadQuizImportModule();

  assert.throws(() => normalizePayload({}), /lista de perguntas/i);
  assert.throws(() => normalizePayload({ questions: [] }), /não contém perguntas/i);
  assert.throws(
    () => normalizePayload({ questions: Array.from({ length: 101 }, () => validImportQuestion()) }),
    /limite é de 100/i
  );
});

test('importador separa perguntas válidas e inválidas usando o validador real', async () => {
  const { validateBatch } = await loadQuizImportModule();

  const batch = validateBatch([
    validImportQuestion(),
    validImportQuestion({ correct: 8 }),
    validImportQuestion({ options: ['A', 'B'] }),
  ]);

  assert.equal(batch.length, 3);
  assert.equal(batch[0].valid, true);
  assert.equal(batch[1].valid, false);
  assert.equal(batch[2].valid, false);
  assert.match(batch[1].error, /alternativas corretas/i);
  assert.match(batch[2].error, /quatro alternativas/i);
});


test('importador rejeita arquivo acima de 1 MB antes de ler seu conteúdo', async () => {
  const fixture = await loadQuizImportModule();
  let readCalled = false;

  fixture.input.files = [{
    name: 'perguntas.json',
    size: 1024 * 1024 + 1,
    async text() {
      readCalled = true;
      return JSON.stringify({ questions: [validImportQuestion()] });
    },
  }];

  await fixture.input.listeners.change();

  assert.equal(readCalled, false);
  assert.equal(fixture.confirm.disabled, true);
  assert.match(fixture.status.textContent, /limite de 1 MB/i);
});

test('painel importa perguntas válidas como rascunho e atualiza a lista', async () => {
  const calls = [];
  let availabilityChecks = 0;
  let completed = 0;

  const fixture = await loadQuizImportModule({
    repository: {
      async ensureAdminTableAvailable() { availabilityChecks++; },
      async createQuestion(question) { calls.push(question); },
    },
    onComplete() { completed++; },
  });

  await selectImportFile(fixture, [
    validImportQuestion(),
    validImportQuestion({ question: 'Quem recebeu os Dez Mandamentos?' }),
  ]);

  assert.equal(fixture.confirm.disabled, false);
  await fixture.confirm.listeners.click();

  assert.equal(availabilityChecks, 1);
  assert.equal(calls.length, 2);
  assert.ok(calls.every((item) => item.status === 'draft'));
  assert.equal(completed, 1);
  assert.match(fixture.status.textContent, /2 pergunta\(s\) importada\(s\)/);
});

test('painel continua importando quando uma pergunta individual falha', async () => {
  const calls = [];
  let completed = 0;

  const fixture = await loadQuizImportModule({
    repository: {
      async ensureAdminTableAvailable() {},
      async createQuestion(question) {
        calls.push(question);
        if (question.question.includes('falha')) throw new Error('Erro simulado');
      },
    },
    onComplete() { completed++; },
  });

  await selectImportFile(fixture, [
    validImportQuestion({ question: 'Primeira pergunta' }),
    validImportQuestion({ question: 'Pergunta com falha' }),
    validImportQuestion({ question: 'Terceira pergunta' }),
  ]);

  await fixture.confirm.listeners.click();

  assert.equal(calls.length, 3);
  assert.equal(completed, 1);
  assert.match(fixture.status.textContent, /2 pergunta\(s\) importada\(s\)/);
  assert.match(fixture.status.textContent, /1 falha\(s\)/);
  assert.match(fixture.preview.children.map((node) => node.textContent).join(' '), /Pergunta 2/);
});

test('painel não cria perguntas quando a verificação administrativa falha', async () => {
  let createCalls = 0;

  const fixture = await loadQuizImportModule({
    repository: {
      async ensureAdminTableAvailable() { throw new Error('Acesso administrativo expirado'); },
      async createQuestion() { createCalls++; },
    },
  });

  await selectImportFile(fixture, [validImportQuestion()]);
  await fixture.confirm.listeners.click();

  assert.equal(createCalls, 0);
  assert.match(fixture.status.textContent, /0 pergunta\(s\) importada\(s\)/);
  assert.match(fixture.preview.children.map((node) => node.textContent).join(' '), /Acesso administrativo expirado/);
});

test('painel impede duas importações simultâneas', async () => {
  let release;
  let createCalls = 0;

  const fixture = await loadQuizImportModule({
    repository: {
      async ensureAdminTableAvailable() {},
      async createQuestion() {
        createCalls++;
        await new Promise((resolve) => { release = resolve; });
      },
    },
  });

  await selectImportFile(fixture, [validImportQuestion()]);

  const first = fixture.confirm.listeners.click();
  await Promise.resolve();
  await Promise.resolve();

  const second = fixture.confirm.listeners.click();
  await second;

  assert.equal(createCalls, 1);
  release();
  await first;
  assert.equal(createCalls, 1);
});

test('painel não atualiza a tela nem recarrega a lista após sair da rota', async () => {
  let active = true;
  let completed = 0;
  let release;

  const fixture = await loadQuizImportModule({
    isAlive: () => active,
    repository: {
      async ensureAdminTableAvailable() {},
      async createQuestion() {
        await new Promise((resolve) => { release = resolve; });
      },
    },
    onComplete() { completed++; },
  });

  await selectImportFile(fixture, [validImportQuestion()]);
  const importing = fixture.confirm.listeners.click();

  await Promise.resolve();
  await Promise.resolve();
  active = false;
  release();
  await importing;

  assert.equal(completed, 0);
});
