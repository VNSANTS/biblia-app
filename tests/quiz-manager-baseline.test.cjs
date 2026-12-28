const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');

async function importarModulo(source) {
  const encoded = Buffer.from(source).toString('base64');
  return import(`data:text/javascript;base64,${encoded}`);
}

async function carregarQuiz() {
  const source = fs.readFileSync('www/data/quiz.js', 'utf8');
  return importarModulo(source);
}

async function carregarStats() {
  const storageSource = fs.readFileSync(
    'www/js/utils/storage.js',
    'utf8'
  );

  const storageUrl = `data:text/javascript;base64,${
    Buffer.from(storageSource).toString('base64')
  }`;

  let statsSource = fs.readFileSync(
    'www/js/data-access/statsRepository.js',
    'utf8'
  );

  statsSource = statsSource.replace(
    "'../utils/storage.js'",
    `'${storageUrl}'`
  );

  return importarModulo(statsSource);
}

function criarStorageInicial() {
  const dados = new Map();

  global.window = {
    localStorage: {
      getItem(key) {
        return dados.has(key) ? dados.get(key) : null;
      },
      setItem(key, value) {
        dados.set(key, String(value));
      },
      removeItem(key) {
        dados.delete(key);
      }
    }
  };

  return dados;
}

test('banco possui pelo menos as 40 perguntas originais', async () => {
  const { QUIZ_QUESTIONS } = await carregarQuiz();

  assert.ok(Array.isArray(QUIZ_QUESTIONS));
  assert.ok(QUIZ_QUESTIONS.length >= 40);
});

test('todas as perguntas possuem estrutura válida', async () => {
  const { QUIZ_QUESTIONS } = await carregarQuiz();

  for (const [index, pergunta] of QUIZ_QUESTIONS.entries()) {
    assert.equal(typeof pergunta.question, 'string',
      `Enunciado inválido na pergunta ${index + 1}`);

    assert.ok(pergunta.question.trim().length > 0);

    assert.ok(Array.isArray(pergunta.options),
      `Alternativas inválidas na pergunta ${index + 1}`);

    assert.equal(pergunta.options.length, 4,
      `Quantidade incorreta de alternativas na pergunta ${index + 1}`);

    for (const alternativa of pergunta.options) {
      assert.equal(typeof alternativa, 'string');
      assert.ok(alternativa.trim().length > 0);
    }

    assert.ok(Number.isInteger(pergunta.correct));
    assert.ok(pergunta.correct >= 0 && pergunta.correct <= 3);
  }
});

test('sorteio padrão retorna dez perguntas diferentes', async () => {
  const { QUIZ_QUESTIONS, sortearPerguntas } = await carregarQuiz();

  const sorteadas = sortearPerguntas();

  assert.equal(sorteadas.length, 10);
  assert.equal(new Set(sorteadas).size, 10);

  for (const pergunta of sorteadas) {
    assert.ok(QUIZ_QUESTIONS.includes(pergunta));
  }
});

test('sorteio não modifica o banco original', async () => {
  const { QUIZ_QUESTIONS, sortearPerguntas } = await carregarQuiz();

  const original = [...QUIZ_QUESTIONS];

  sortearPerguntas(10);

  assert.deepEqual(QUIZ_QUESTIONS, original);
});

test('sorteio respeita a quantidade solicitada', async () => {
  const { QUIZ_QUESTIONS, sortearPerguntas } = await carregarQuiz();

  assert.equal(sortearPerguntas(1).length, 1);
  assert.equal(sortearPerguntas(5).length, 5);
  assert.equal(sortearPerguntas(10).length, 10);
  assert.equal(sortearPerguntas(QUIZ_QUESTIONS.length).length,
    QUIZ_QUESTIONS.length);
});

test('resultado perfeito incrementa contador uma vez', async () => {
  criarStorageInicial();

  const { statsRepository } = await carregarStats();

  assert.equal(statsRepository.getPerfectQuizCount(), 0);
  assert.equal(statsRepository.registerQuizResult(10, 10), true);
  assert.equal(statsRepository.getPerfectQuizCount(), 1);
});

test('resultado parcial não incrementa contador', async () => {
  criarStorageInicial();

  const { statsRepository } = await carregarStats();

  assert.equal(statsRepository.registerQuizResult(8, 10), true);
  assert.equal(statsRepository.getPerfectQuizCount(), 0);
});

test('resultado inválido não incrementa contador', async () => {
  criarStorageInicial();

  const { statsRepository } = await carregarStats();

  assert.equal(statsRepository.registerQuizResult(-1, 10), true);
  assert.equal(statsRepository.registerQuizResult(10, 0), true);
  assert.equal(statsRepository.getPerfectQuizCount(), 0);
});

test('armazenamento corrompido não permite registrar resultado', async () => {
  const dados = criarStorageInicial();
  dados.set('bibliaAppStats', '{json-invalido');

  const { statsRepository } = await carregarStats();

  assert.equal(statsRepository.registerQuizResult(10, 10), false);
});

test('armazenamento indisponível não permite registrar resultado', async () => {
  criarStorageInicial();

  global.window.localStorage.getItem = () => {
    throw new Error('Storage indisponível');
  };

  const { statsRepository } = await carregarStats();

  assert.equal(statsRepository.registerQuizResult(10, 10), false);
});
