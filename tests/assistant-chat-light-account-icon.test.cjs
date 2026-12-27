const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');

test('caixa externa e apresentação do assistente usam creme claro com texto marinho', () => {
  const css = read('www/css/components.css');
  assert.match(css, /\[data-theme="light"\] \.assistant-page \.assistant-intro\s*\{[^}]*color:\s*#1a2744;[^}]*background:\s*linear-gradient\(155deg, #fffdf8, #f4eee3\);[^}]*border-color:[^;]+;[^}]*box-shadow:[^;]+/s);
  assert.match(css, /\[data-theme="light"\] \.assistant-page \.assistant-message--bot\s*\{[^}]*color:\s*#1a2744;[^}]*background:\s*#fff8eb;[^}]*border-color:[^;]+;[^}]*box-shadow:/s);
  assert.match(css, /\[data-theme="light"\] \.assistant-page \.assistant-intro h3,[\s\S]*?color:\s*#8a6426/);
});

test('campo de pergunta claro tem texto legível, placeholder contrastante e foco visível', () => {
  const css = read('www/css/components.css');
  assert.match(css, /\[data-theme="light"\] \.assistant-page \.assistant-form\s*\{[^}]*background:\s*#f8f4ec;[^}]*border-color:/s);
  assert.match(css, /\[data-theme="light"\] \.assistant-page \.assistant-form \.assistant-input\s*\{[^}]*color:\s*#1a2744;[^}]*background:\s*#fffdfa/s);
  assert.match(css, /\[data-theme="light"\] \.assistant-page \.assistant-form \.assistant-input::placeholder\s*\{[^}]*color:\s*#596579;[^}]*opacity:\s*1/s);
  assert.match(css, /\[data-theme="light"\] \.assistant-page \.assistant-form:focus-within\s*\{[^}]*border-color:\s*#8a6426;[^}]*box-shadow:/s);
});

test('controles de histórico, nova conversa e envio conservam ações e ficam dourados no claro', () => {
  const assistant = read('www/js/features/assistant/assistant.js');
  const css = read('www/css/components.css');
  assert.match(assistant, /id="assistantNewConversation"[^>]*aria-label="Nova conversa"/);
  assert.match(assistant, /id="assistantToggleHistory"[^>]*aria-label="Histórico de conversas"/);
  assert.match(assistant, /<textarea[\s\S]*?id="assistantInput"[\s\S]*?placeholder="Digite sua pergunta\.\.\."/);
  assert.match(assistant, /type="submit"\s+id="assistantSendButton"[^>]*aria-label="Enviar pergunta"/);
  assert.match(assistant, /form\.addEventListener\('submit', async \(event\) =>/);
  assert.match(css, /\[data-theme="light"\] \.assistant-page \.assistant-form \.assistant-history-button\s*\{[^}]*color:\s*#8a6426/s);
  assert.match(css, /\[data-theme="light"\] \.assistant-page \.assistant-form \.btn-primary \.assistant-send-svg\s*\{[^}]*stroke:\s*#805d24/s);
  assert.match(css, /\.assistant-page \.assistant-form \.btn-primary \.assistant-send-svg\s*\{\s*display:\s*none;\s*\}/);
});

test('tema escuro conserva cartão azul profundo, campo escuro e imagem original da seta', () => {
  const css = read('www/css/components.css');
  const assistant = read('www/js/features/assistant/assistant.js');
  assert.match(css, /\.assistant-page \.assistant-intro\s*\{[^}]*linear-gradient\(155deg, var\(--navy-lighter\), var\(--navy-light\)\)/s);
  assert.match(css, /\.assistant-page \.assistant-message--bot\s*\{[^}]*linear-gradient\(145deg, rgba\(48,76,108,\.52\), rgba\(24,45,69,\.72\)\)/s);
  assert.match(css, /\.assistant-page \.assistant-form\s*\{[^}]*background:\s*rgba\(8,20,34,\.48\)/s);
  assert.match(css, /\.assistant-page \.assistant-form \.btn-primary \.assistant-send-image\s*\{[^}]*mix-blend-mode:\s*screen/s);
  assert.match(assistant, /src="assets\/icons\/assistant-send\.jpg"/);
  assert.doesNotMatch(css, /\[data-theme="dark"\][^{}]*(assistant-page|assistant-form)/);
});

test('avatar oficial do anjo transparente permanece aplicado nos dois temas', () => {
  const icons = read('www/js/components/icons.js');
  const assistant = read('www/js/features/assistant/assistant.js');
  const profile = read('www/js/features/profile/profile.js');
  const css = read('www/css/components.css');
  assert.match(icons, /angel:\s*'<img src="assets\/icons\/assistant-angel\.jpg" alt="" class="assistant-angel-image">'/);
  assert.match(assistant, /class="assistant-message-avatar" aria-hidden="true">\$\{icons\.angel\}/);
  assert.match(profile, /id="perfilUsoAssistente"[\s\S]*?\$\{icons\.angel\}/);
  assert.match(css, /\[data-theme="light"\] \.assistant-page \.assistant-message-avatar \.assistant-angel-image\s*\{[^}]*content:\s*url\("\.\.\/assets\/icons\/assistant-angel-gold\.png"\)/s);
});

test('cartão Minha Conta usa o SVG profile, sem emoji e com acessibilidade decorativa', () => {
  const profile = read('www/js/features/profile/profile.js');
  const icons = read('www/js/components/icons.js');
  const css = read('www/css/components.css');
  assert.equal((profile.match(/class="menu-icon" aria-hidden="true">\$\{icons\.profile\}/g) || []).length, 2);
  assert.doesNotMatch(profile, /<div class="menu-icon">👤<\/div>/);
  assert.match(icons, /profile:\s*wrap\(/);
  assert.match(icons, /const wrap = \(inner, extra = ''\) =>[\s\S]*?stroke="currentColor"/);
  assert.match(css, /\.profile-account-summary \.menu-icon\s*\{[^}]*color:\s*var\(--gold-light\)/s);
  assert.match(css, /\[data-theme="light"\] \.profile-account-summary \.menu-icon\s*\{[^}]*color:\s*#805d24;[^}]*background:/s);
});
