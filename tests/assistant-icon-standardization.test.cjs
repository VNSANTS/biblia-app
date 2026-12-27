const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');

test('pontos de entrada e resultados do Assistente usam o anjo compartilhado', () => {
  const ministry = read('www/js/features/ministry/ministryList.js');
  const corner = read('www/js/features/bible/studyCorner.js');
  const verseExplain = read('www/js/features/bible/verseExplanation.js');
  const chapterExplain = read('www/js/features/bible/chapterExplanation.js');
  const toolbar = read('www/js/features/bible/selectionToolbar.js');
  const onboarding = read('www/js/features/onboarding/onboarding.js');
  const reader = read('www/js/features/bible/reader.js');
  const main = read('www/js/main.js');

  assert.match(ministry, /className: 'plan-icon-box', html: icons\.angel/);
  assert.match(ministry, /Gerado pelo Assistente/);
  assert.match(ministry, /class="ministry-generated-title"[^>]*><span class="ministry-ai-icon">\$\{icons\.angel\}/);
  assert.match(ministry, /className: 'plan-icon-box', html: icons\.explain/);
  assert.match(corner, /id="btnStudyAiExplain"[^>]*><span class="ministry-ai-icon">\$\{icons\.angel\}/);
  assert.match(verseExplain, /class="ministry-ai-icon">\$\{icons\.angel\}<\/span> Pedir explicação ao Assistente/);
  assert.match(chapterExplain, /class="ministry-ai-icon">\$\{icons\.angel\}<\/span> Estudo de/);
  assert.match(toolbar, /icon: icons\.angel, label: 'Explicar'/);
  assert.match(onboarding, /icon: icons\.angel,[\s\S]*?title: 'Assistente Bíblico'/);
  assert.match(reader, /class="ministry-ai-icon">\$\{icons\.angel\}<\/span> Explicação/);
  assert.match(main, /assistant: icons\.angel/);
});

test('ícone inicial nos dois HTMLs reutiliza o mesmo arquivo de anjo', () => {
  const webHtml = read('www/index.html');
  const rootHtml = read('index.html');
  assert.match(webHtml, /data-nav-key="assistant"[\s\S]*?assets\/icons\/assistant-angel\.jpg/);
  assert.match(rootHtml, /data-nav-key="assistant"[\s\S]*?www\/assets\/icons\/assistant-angel\.jpg/);
  assert.equal(fs.existsSync(path.join(root, 'www/assets/icons/assistant-angel.jpg')), true);
});

test('ícones editoriais e dos temas comuns permanecem independentes do Assistente', () => {
  const corner = read('www/js/features/bible/studyCorner.js');
  const verseExplain = read('www/js/features/bible/verseExplanation.js');
  const ministry = read('www/js/features/ministry/ministryList.js');
  assert.match(corner, /sectionHtml\('💡', 'Explicação', commentary\.explicacao\)/);
  assert.match(verseExplain, /sectionHtml\('💡', 'Explicação', commentary\.explicacao\)/);
  assert.match(ministry, /className: 'plan-icon-box', html: icons\.explain/);
});

test('imagens de anjo respeitam os tamanhos de cartão, navegação, toolbar e onboarding', () => {
  const css = read('www/css/components.css');
  assert.match(css, /\.plan-icon-box \.assistant-angel-image\s*\{[^}]*width:\s*30px;[^}]*height:\s*30px/s);
  assert.match(css, /\.bottom-nav\.compact-menu \.nav-item \.nav-icon \.assistant-angel-image\s*\{[^}]*width:\s*24px;[^}]*height:\s*24px/s);
  assert.match(css, /\.selection-toolbar \.sel-ico \.assistant-angel-image\s*\{[^}]*width:\s*28px;[^}]*height:\s*28px/s);
  assert.match(css, /\.onboarding-icon \.assistant-angel-image\s*\{[^}]*width:\s*48px;[^}]*height:\s*48px/s);
});
