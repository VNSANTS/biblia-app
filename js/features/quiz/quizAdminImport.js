import { el } from '../../utils/dom.js';
import {
  quizRepository,
  validateQuizQuestion,
} from '../../data-access/quizRepository.js';

const MAX_IMPORT_QUESTIONS = 100;
const MAX_IMPORT_FILE_BYTES = 1024 * 1024;

export function normalizePayload(data) {
  const questions = Array.isArray(data) ? data : data?.questions;

  if (!Array.isArray(questions)) {
    throw new Error('O JSON precisa conter uma lista de perguntas ou a propriedade "questions".');
  }

  if (!questions.length) {
    throw new Error('O arquivo não contém perguntas.');
  }

  if (questions.length > MAX_IMPORT_QUESTIONS) {
    throw new Error(`O limite é de ${MAX_IMPORT_QUESTIONS} perguntas por importação.`);
  }

  return questions;
}

export function validateBatch(data) {
  return normalizePayload(data).map((item, index) => {
    try {
      return {
        index: index + 1,
        valid: true,
        data: validateQuizQuestion(item),
        error: null,
      };
    } catch (error) {
      return {
        index: index + 1,
        valid: false,
        data: item,
        error: error.message || 'Pergunta inválida.',
      };
    }
  });
}

export function createQuizImportPanel({ isAlive = () => true, onComplete = () => {} } = {}) {
  const panel = el('section', { className: 'quiz-admin-import' });
  const status = el('p', {
    className: 'quiz-admin-message',
    role: 'status',
    'aria-live': 'polite',
  });
  const preview = el('div', { className: 'quiz-admin-import-preview' });
  const input = el('input', {
    type: 'file',
    accept: '.json,application/json',
    'aria-label': 'Selecionar arquivo JSON de perguntas',
  });
  input.hidden = true;

  const choose = el('button', {
    type: 'button',
    className: 'quiz-admin-button',
  }, 'Selecionar arquivo JSON');

  const confirm = el('button', {
    type: 'button',
    className: 'quiz-admin-button',
    disabled: true,
  }, 'Importar perguntas válidas');

  let batch = [];
  let importing = false;

  function showStatus(message, isError = false) {
    status.textContent = message;
    status.classList.toggle?.('is-error', isError);
    if (isError) status.classList.add('is-error');
    else status.classList.remove('is-error');
  }

  function renderPreview() {
    preview.replaceChildren();

    const valid = batch.filter((item) => item.valid).length;
    const invalid = batch.length - valid;

    preview.appendChild(el('p', {}, `${batch.length} pergunta(s): ${valid} válida(s) e ${invalid} com erro.`));

    for (const item of batch) {
      const title = String(item.data?.question || 'Pergunta sem enunciado').slice(0, 180);
      const detail = item.valid
        ? `${item.data.category} · ${item.data.difficulty} · Será salva como rascunho`
        : item.error;

      preview.appendChild(el('article', {
        className: `quiz-admin-import-item${item.valid ? '' : ' is-error'}`,
      }, [
        el('strong', {}, `${item.index}. ${title}`),
        el('p', {}, detail),
      ]));
    }

    confirm.disabled = valid === 0;
  }

  choose.addEventListener('click', () => {
    if (!importing && isAlive()) input.click();
  });

  input.addEventListener('change', async () => {
    if (!isAlive()) return;

    const file = input.files?.[0];
    if (!file) return;

    batch = [];
    confirm.disabled = true;
    preview.replaceChildren();

    try {
      if (!/\.json$/i.test(file.name || '')) {
        throw new Error('Selecione um arquivo com extensão .json.');
      }

      if (Number.isFinite(file.size) && file.size > MAX_IMPORT_FILE_BYTES) {
        throw new Error('O arquivo ultrapassa o limite de 1 MB.');
      }

      const data = JSON.parse(await file.text());
      if (!isAlive()) return;

      batch = validateBatch(data);
      renderPreview();
      showStatus('Confira a prévia antes de confirmar a importação.');
    } catch (error) {
      batch = [];
      confirm.disabled = true;
      showStatus(error.message || 'Não foi possível ler o arquivo JSON.', true);
    }
  });

  confirm.addEventListener('click', async () => {
    if (!isAlive() || importing) return;

    const validQuestions = batch.filter((item) => item.valid);
    if (!validQuestions.length) return;

    importing = true;
    confirm.disabled = true;
    choose.disabled = true;

    let imported = 0;
    const failures = [];

    showStatus('Verificando acesso ao gerenciador…');

    try {
      await quizRepository.ensureAdminTableAvailable();
      if (!isAlive()) return;

      showStatus('Importando perguntas…');

      for (const item of validQuestions) {
        if (!isAlive()) break;

        try {
          await quizRepository.createQuestion({
            ...item.data,
            status: 'draft',
          });
          imported++;
        } catch (error) {
          failures.push({
            index: item.index,
            message: error.message || 'Falha ao salvar.',
          });
        }
      }
    } catch (error) {
      if (!isAlive()) return;
      failures.push({
        index: 0,
        message: error.message || 'Não foi possível acessar o gerenciador.',
      });
    } finally {
      importing = false;
    }

    if (!isAlive()) return;

    choose.disabled = false;

    const summary = `${imported} pergunta(s) importada(s) como rascunho. ${failures.length} falha(s).`;
    showStatus(summary, failures.length > 0);

    if (failures.length) {
      preview.replaceChildren(
        el('p', {}, 'Falhas durante a importação:'),
        ...failures.map((failure) => el('p', {
          className: 'quiz-admin-message is-error',
        }, `${failure.index ? `Pergunta ${failure.index}: ` : ''}${failure.message}`)),
      );
    }

    if (imported > 0 && isAlive()) await onComplete();
  });

  const heading = el('div', { className: 'quiz-admin-import-heading' }, [
    el('span', { className: 'quiz-admin-import-icon', 'aria-hidden': 'true' }, 'JSON'),
    el('div', {}, [
      el('h3', {}, 'Importar perguntas em lote'),
      el('p', { className: 'quiz-admin-import-subtitle' }, 'Adicione várias perguntas de uma só vez.'),
    ]),
  ]);

  const instructions = el('p', { className: 'quiz-admin-import-description' }, [
    'Selecione um arquivo JSON. As perguntas válidas serão adicionadas como ',
    el('strong', {}, 'rascunhos'),
    ' para revisão antes da publicação.',
  ]);

  choose.classList.add('quiz-admin-import-choose');
  confirm.classList.add('quiz-admin-import-confirm');

  panel.append(
    heading,
    instructions,
    input,
    el('div', { className: 'quiz-admin-actions quiz-admin-import-actions' }, [choose, confirm]),
    status,
    preview,
  );

  return panel;
}
