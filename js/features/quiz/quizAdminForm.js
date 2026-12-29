import { el } from '../../utils/dom.js';
import {
  quizRepository,
  QuizTableNotConfiguredError,
  QUIZ_TABLE_NOT_CONFIGURED_TITLE,
  QUIZ_TABLE_NOT_CONFIGURED_MESSAGE,
} from '../../data-access/quizRepository.js';

const DIFFICULTIES = [['easy', 'Fácil'], ['medium', 'Média'], ['hard', 'Difícil']];

function field(labelText, control, hint = '') {
  const wrapper = el('label', { className: 'quiz-admin-field' });
  wrapper.append(el('span', { className: 'quiz-admin-label' }, labelText), control);
  if (hint) wrapper.appendChild(el('small', { className: 'quiz-admin-hint' }, hint));
  return wrapper;
}

function input(name, value = '', type = 'text', attrs = {}) {
  const node = el(type === 'textarea' ? 'textarea' : 'input', {
    className: 'quiz-admin-input',
    name,
    ...(type === 'textarea' ? {} : { type }),
    maxlength: attrs.maxlength,
    required: attrs.required ? '' : null,
    rows: type === 'textarea' ? String(attrs.rows || 3) : null,
  });
  node.value = value || '';
  return node;
}

function select(name, items, value) {
  const node = el('select', { className: 'quiz-admin-input', name });
  for (const [optionValue, label] of items) {
    const option = el('option', { value: optionValue }, label);
    option.selected = optionValue === value;
    node.appendChild(option);
  }
  return node;
}

function showError(container, error) {
  container.replaceChildren(el('p', { className: 'quiz-admin-message is-error', role: 'alert' }, error?.message || 'Não foi possível salvar a pergunta.'));
}

function showTableNotConfigured(container) {
  container.replaceChildren(el('section', { className: 'quiz-admin-page' }, [
    el('h2', {}, QUIZ_TABLE_NOT_CONFIGURED_TITLE),
    el('p', { className: 'quiz-admin-message', role: 'status' }, QUIZ_TABLE_NOT_CONFIGURED_MESSAGE),
    el('a', { className: 'read-btn', href: '#/quiz' }, 'Voltar ao quiz'),
  ]));
}

export const quizAdminFormPage = {
  async render(container, params = {}, isCurrent = () => true) {
    let existing = null;
    try {
      await quizRepository.ensureAdminTableAvailable();
      if (!isCurrent()) return;
      if (params.id) existing = await quizRepository.getAdminQuestion(params.id);
    } catch (error) {
      if (!isCurrent()) return;
      if (error instanceof QuizTableNotConfiguredError) showTableNotConfigured(container);
      else showError(container, error);
      return;
    }
    if (!isCurrent()) return;
    if (params.id && !existing) {
      showError(container, new Error('Pergunta não encontrada.'));
      return;
    }

    const options = existing?.options || ['', '', '', ''];
    const form = el('form', { className: 'quiz-admin-form' });
    const message = el('p', { className: 'quiz-admin-message', role: 'status', 'aria-live': 'polite' });
    const questionInput = input('question', existing?.question || '', 'textarea', { maxlength: 1000, required: true, rows: 4 });
    const categoryInput = input('category', existing?.category || '', 'text', { maxlength: 100, required: true });
    const correctSelect = select('correct', options.map((_option, index) => [String(index), `Alternativa ${index + 1}`]), String(existing?.correct ?? 0));
    const difficultySelect = select('difficulty', DIFFICULTIES, existing?.difficulty || 'medium');
    const statusSelect = select('status', [['draft', 'Rascunho'], ['published', 'Publicada'], ['inactive', 'Desativada']], existing?.status || 'draft');
    const optionInputs = options.map((option, index) => field(`Alternativa ${index + 1}`, input(`option${index + 1}`, option, 'text', { maxlength: 500, required: true })));

    const preview = el('section', { className: 'quiz-admin-preview', 'aria-label': 'Pré-visualização' });
    function renderPreview() {
      preview.replaceChildren(
        el('h3', {}, questionInput.value || 'Enunciado da pergunta'),
        el('ol', {}, optionInputs.map((wrapper, index) => el('li', {}, `${wrapper.querySelector('input').value || `Alternativa ${index + 1}`}${String(index) === correctSelect.value ? ' ✓' : ''}`))),
        el('p', {}, questionInput.value ? `Correta: alternativa ${Number(correctSelect.value) + 1}` : 'Selecione a alternativa correta.'),
      );
    }

    const actions = el('div', { className: 'quiz-admin-actions' }, [
      el('button', { className: 'read-btn', type: 'submit' }, existing ? 'Salvar alterações' : 'Criar rascunho'),
      el('button', { className: 'quiz-admin-button secondary', type: 'button', onClick: () => { if (isCurrent()) window.location.hash = '#/quiz/admin'; } }, 'Cancelar'),
    ]);

    form.append(
      field('Pergunta', questionInput),
      ...optionInputs,
      field('Resposta correta', correctSelect),
      field('Explicação', input('explanation', existing?.explanation || '', 'textarea', { rows: 3 })),
      field('Referência bíblica', input('reference', existing?.reference || '', 'text', { maxlength: 200 })),
      field('Categoria', categoryInput),
      field('Dificuldade', difficultySelect),
      field('Situação', statusSelect, 'A publicação também é protegida pela política RLS no banco.'),
      actions,
      message,
    );
    container.replaceChildren(el('section', { className: 'quiz-admin-page' }, [
      el('a', { className: 'quiz-admin-back', href: '#/quiz/admin' }, '← Voltar à lista'),
      el('h2', {}, existing ? 'Editar pergunta' : 'Nova pergunta'),
      form,
      preview,
    ]));
    renderPreview();
    form.addEventListener('input', renderPreview);
    form.addEventListener('change', renderPreview);
    let saving = false;
    form.addEventListener('submit', async (event) => {
      event.preventDefault();
      if (!isCurrent() || saving) return;
      saving = true;
      form.querySelectorAll('input, textarea, select, button').forEach((control) => { control.disabled = true; });
      message.textContent = 'Salvando…';
      const payload = {
        question: questionInput.value,
        options: optionInputs.map((wrapper) => wrapper.querySelector('input').value),
        correct: Number(correctSelect.value),
        explanation: form.elements.explanation.value,
        reference: form.elements.reference.value,
        category: categoryInput.value,
        difficulty: difficultySelect.value,
        status: statusSelect.value,
      };
      try {
        const saved = existing
          ? await quizRepository.updateQuestion(existing.id, payload)
          : await quizRepository.createQuestion(payload);
        if (!isCurrent()) return;
        statusSelect.value = saved.status;
        message.textContent = 'Pergunta salva.';
        window.location.hash = '#/quiz/admin';
      } catch (error) {
        if (!isCurrent()) return;
        if (error instanceof QuizTableNotConfiguredError) {
          message.replaceChildren(
            el('strong', {}, QUIZ_TABLE_NOT_CONFIGURED_TITLE),
            el('span', {}, QUIZ_TABLE_NOT_CONFIGURED_MESSAGE),
          );
          form.querySelectorAll('input, textarea, select, button').forEach((control) => { control.disabled = true; });
          return;
        }
        message.textContent = error?.message || 'Não foi possível salvar.';
        message.classList.add('is-error');
        saving = false;
        form.querySelectorAll('input, textarea, select, button').forEach((control) => { control.disabled = false; });
      }
    });

    if (existing) {
      try {
        const history = await quizRepository.listHistory(existing.id);
        if (!isCurrent()) return;
        const historySection = el('section', { className: 'quiz-admin-history' }, [el('h3', {}, 'Histórico de alterações')]);
        if (!history.length) historySection.appendChild(el('p', {}, 'Ainda não há alterações registradas.'));
        for (const entry of history) {
          const labels = {
            question: 'enunciado', options: 'alternativas', correct_index: 'resposta correta',
            explanation: 'explicação', reference: 'referência', category: 'categoria',
            difficulty: 'dificuldade', status: 'situação',
          };
          const changedFields = entry.operation === 'insert'
            ? ['cadastro inicial']
            : Object.keys(labels).filter((key) => JSON.stringify(entry.before_data?.[key]) !== JSON.stringify(entry.after_data?.[key])).map((key) => labels[key]);
          historySection.appendChild(el('article', { className: 'quiz-admin-history-item' }, [
            el('div', {}, [
              el('strong', {}, entry.operation === 'insert' ? 'Cadastro' : 'Edição'),
              el('p', {}, changedFields.length ? `Campos: ${changedFields.join(', ')}` : 'Sem mudança de conteúdo.'),
            ]),
            el('time', { datetime: entry.changed_at || '' }, entry.changed_at ? new Date(entry.changed_at).toLocaleString('pt-BR') : ''),
          ]));
        }
        container.querySelector('.quiz-admin-page').appendChild(historySection);
      } catch (error) {
        if (!isCurrent()) return;
        container.querySelector('.quiz-admin-page').appendChild(el('p', { className: 'quiz-admin-message is-error' }, `Histórico indisponível: ${error.message}`));
      }
    }
  },
};
