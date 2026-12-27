const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');

test('conversa e perfil usam a imagem oficial compartilhada do anjo', () => {
  const icons = read('www/js/components/icons.js');
  const assistant = read('www/js/features/assistant/assistant.js');
  const profile = read('www/js/features/profile/profile.js');
  assert.match(icons, /angel:\s*'<img src="assets\/icons\/assistant-angel\.jpg" alt="" class="assistant-angel-image">'/);
  assert.match(assistant, /class="assistant-message-avatar" aria-hidden="true">\$\{icons\.angel\}/);
  assert.match(assistant, /avatar\.innerHTML = icons\.angel/);
  assert.match(profile, /id="perfilUsoAssistente"[\s\S]*?<div class="streak-flame">\$\{icons\.angel\}<\/div>/);
  assert.equal(fs.existsSync(path.join(root, 'www/assets/icons/assistant-angel.jpg')), true);
});

test('tema claro usa arte transparente sem contêiner azul, moldura ou filtro', () => {
  const css = read('www/css/components.css');
  assert.match(css, /\[data-theme="light"\] \.assistant-page \.assistant-message-avatar\s*\{[^}]*background:\s*transparent;[^}]*border:\s*0;[^}]*box-shadow:\s*none/s);
  assert.match(css, /\[data-theme="light"\] #perfilUsoAssistente \.streak-flame\s*\{[^}]*background:\s*transparent;[^}]*border:\s*0;[^}]*box-shadow:\s*none/s);
  assert.match(css, /\[data-theme="light"\] #perfilUsoAssistente \.streak-flame \.assistant-angel-image\s*\{[^}]*content:\s*url\("\.\.\/assets\/icons\/assistant-angel-gold\.png"\)/s);
  assert.doesNotMatch(css, /\[data-theme="light"\][^{}]*assistant-angel-image\s*\{[^}]*filter:/s);
});

test('tema escuro mantém os estilos existentes sem novas regras específicas', () => {
  const css = read('www/css/components.css');
  assert.match(css, /\.assistant-page \.assistant-message-avatar\s*\{[^}]*background:\s*linear-gradient\(145deg, rgba\(201,169,110,\.20\), rgba\(201,169,110,\.07\)\)/s);
  assert.match(css, /\.assistant-page \.assistant-message-avatar \.assistant-angel-image\s*\{[^}]*width:\s*100%;[^}]*height:\s*100%;[^}]*border-radius:\s*50%/s);
  assert.doesNotMatch(css, /\[data-theme="dark"\][^{}]*(assistant-message-avatar|perfilUsoAssistente)/);
});

test('sem emoji alternativo; acessibilidade e dimensões dos avatares são preservadas', () => {
  const assistant = read('www/js/features/assistant/assistant.js');
  const profile = read('www/js/features/profile/profile.js');
  const css = read('www/css/components.css');
  assert.match(assistant, /class="assistant-message-avatar" aria-hidden="true">\$\{icons\.angel\}/);
  assert.match(profile, /id="perfilUsoAssistente" role="button"/);
  assert.doesNotMatch(assistant, /class="assistant-message-avatar"[^<]*>\s*[👼😇✨💡📖]/);
  assert.doesNotMatch(profile, /id="perfilUsoAssistente"[\s\S]{0,180}>(?:👼|😇|✨|💡|📖)/);
  assert.match(css, /\.assistant-page \.assistant-message-avatar\s*\{[^}]*width:\s*56px;[^}]*height:\s*56px/s);
  assert.match(css, /#perfilUsoAssistente \.streak-flame \.assistant-angel-image\s*\{[^}]*width:\s*44px;[^}]*height:\s*44px/s);
});
