import { el } from '../../utils/dom.js';
import { createQuizImportPanel } from './quizAdminImport.js';
import {
  quizRepository,
  QuizTableNotConfiguredError,
  isQuizManagerApiMissing,
  QUIZ_TABLE_NOT_CONFIGURED_TITLE,
  QUIZ_TABLE_NOT_CONFIGURED_MESSAGE,
} from '../../data-access/quizRepository.js';

const STATUS_LABELS = { draft: 'Rascunho', published: 'Publicada', inactive: 'Desativada' };

export function createLatestRequestGate() {
  let version = 0;
  return Object.freeze({
    begin: () => ++version,
    isCurrent: (token) => token === version,
    invalidate: () => { version++; },
  });
}

function select(name, options, initial = '') {
  const node = el('select', { className: 'quiz-admin-input', name, 'aria-label': name });
  for (const [value, label] of options) {
    const item = el('option', { value }, label);
    item.selected = value === initial;
    node.appendChild(item);
  }
  return node;
}

export const quizAdminListPage = {
  async render(container, _params = {}, isCurrent = () => true) {
    let active = true;
    const requestGate = createLatestRequestGate();
    let timer = null;
    const knownCategories = new Set();
    const isAlive = () => active && isCurrent();
    const page = el('section', { className: 'quiz-admin-page' });
    const status = el('div', { className: 'quiz-admin-message', role: 'status', 'aria-live': 'polite' });
    try {
      await quizRepository.requireAdmin();
    } catch (error) {
      if (!isAlive()) return;
      container.replaceChildren(el('section', { className: 'quiz-admin-page' }, [
        el('h2', {}, 'Área administrativa'),
        el('p', { className: 'quiz-admin-message is-error', role: 'alert' }, error.message),
        el('a', { className: 'read-btn', href: '#/quiz' }, 'Voltar ao quiz'),
      ]));
      return;
    }
    if (!isAlive()) return;

    const search = el('input', { className: 'quiz-admin-input', type: 'search', placeholder: 'Pesquisar enunciado', 'aria-label': 'Pesquisar enunciado' });
    const category = select('category', [['', 'Todas as categorias']]);
    const state = select('status', [['', 'Todas as situações'], ['draft', 'Rascunhos'], ['published', 'Publicadas'], ['inactive', 'Desativadas']]);
    const list = el('div', { className: 'quiz-admin-list' });
    const filters = el('form', { className: 'quiz-admin-filters' }, [search, category, state]);
    const newQuestionLink = el('a', {
      className: 'quiz-admin-create-button quiz-admin-create-disabled',
      'aria-disabled': 'true',
      title: 'Aguarde a confirmação da configuração do banco.',
    }, 'Nova pergunta');
    function setMutationsEnabled(enabled) {
      if (enabled) {
        newQuestionLink.setAttribute('href', '#/quiz/admin/nova');
        newQuestionLink.removeAttribute('aria-disabled');
        newQuestionLink.classList.remove('quiz-admin-create-disabled');
        newQuestionLink.removeAttribute('title');
      } else {
        newQuestionLink.removeAttribute('href');
        newQuestionLink.setAttribute('aria-disabled', 'true');
        newQuestionLink.classList.add('quiz-admin-create-disabled');
      }
    }
    function showTableNotConfigured() {
      setMutationsEnabled(false);
      status.classList.remove('is-error');
      status.replaceChildren(
        el('strong', {}, QUIZ_TABLE_NOT_CONFIGURED_TITLE),
        el('p', {}, QUIZ_TABLE_NOT_CONFIGURED_MESSAGE),
        el('p', {}, 'A listagem remota ainda não está disponível. Os filtros permanecem visíveis; as perguntas locais do quiz continuam funcionando.'),
      );
      list.replaceChildren();
    }
    const header = el('div', { className: 'quiz-admin-list-header' }, [
      el('div', {}, [el('p', {}, 'Perguntas publicadas ficam disponíveis para todos os jogadores.')]),
    ]);
    const importPanel = createQuizImportPanel({
      isAlive,
      onComplete: () => reload(),
    });

    page.append(header, importPanel, newQuestionLink, filters, status, list);
    container.replaceChildren(page);

    async function reload() {
      if (!isAlive()) return;
      const request = requestGate.begin();
      status.textContent = 'Carregando perguntas…';
      status.classList.remove('is-error');
      list.replaceChildren();
      try {
        const questions = await quizRepository.listAdminQuestions({ search: search.value, category: category.value, status: state.value });
        if (!isAlive() || !requestGate.isCurrent(request)) return;
        setMutationsEnabled(true);
        for (const item of questions) if (item.category) knownCategories.add(item.category);
        const categories = [...knownCategories].sort((a, b) => a.localeCompare(b, 'pt-BR'));
        const selectedCategory = category.value;
        const categoryOptions = select('category', [['', 'Todas as categorias'], ...categories.map((item) => [item, item])], selectedCategory);
        category.replaceChildren(...Array.from(categoryOptions.childNodes));
        status.textContent = `${questions.length} pergunta(s).`;
        if (!questions.length) list.appendChild(el('p', { className: 'quiz-admin-empty' }, 'Nenhuma pergunta corresponde aos filtros.'));
        for (const question of questions) {
          const card = el('article', { className: 'quiz-admin-item' });
          const summary = el('div', {}, [
            el('h3', {}, question.question),
            el('p', { className: 'quiz-admin-meta' }, `${question.category} · ${question.difficulty} · ${STATUS_LABELS[question.status] || question.status}`),
            question.reference ? el('p', { className: 'quiz-admin-meta' }, question.reference) : null,
          ]);
          const edit = el('a', { className: 'quiz-admin-button', href: `#/quiz/admin/editar/${encodeURIComponent(question.id)}` }, 'Editar e histórico');
          const nextStatus = question.status === 'published' ? 'inactive' : 'published';
          const toggle = el('button', { className: 'quiz-admin-button secondary', type: 'button' }, nextStatus === 'published' ? 'Publicar' : 'Desativar');
          toggle.addEventListener('click', async () => {
            if (!isAlive()) return;
            toggle.disabled = true;
            toggle.textContent = 'Salvando…';
            try {
              await quizRepository.setStatus(question.id, nextStatus);
              if (!isAlive()) return;
              await reload();
            } catch (error) {
              if (!isAlive()) return;
              if (error instanceof QuizTableNotConfiguredError || isQuizManagerApiMissing(error)) {
                showTableNotConfigured();
                return;
              }
              status.textContent = error.message || 'Falha ao atualizar situação.';
              status.classList.add('is-error');
              toggle.disabled = false;
              toggle.textContent = nextStatus === 'published' ? 'Publicar' : 'Desativar';
            }
          });
          card.append(summary, el('div', { className: 'quiz-admin-item-actions' }, [edit, toggle]));
          list.appendChild(card);
        }
      } catch (error) {
        if (!isAlive() || !requestGate.isCurrent(request)) return;
        if (error instanceof QuizTableNotConfiguredError || isQuizManagerApiMissing(error)) {
          showTableNotConfigured();
          return;
        }
        status.textContent = error.message || 'Não foi possível carregar as perguntas.';
        status.classList.add('is-error');
      }
    }

    const reloadNow = () => { clearTimeout(timer); timer = null; return reload(); };
    filters.addEventListener('submit', (event) => { event.preventDefault(); reloadNow(); });
    search.addEventListener('input', () => {
      clearTimeout(timer);
      timer = setTimeout(() => { timer = null; reload(); }, 250);
    });
    category.addEventListener('change', reloadNow);
    state.addEventListener('change', reloadNow);
    await reload();
    return () => { active = false; clearTimeout(timer); requestGate.invalidate(); };
  },
};
