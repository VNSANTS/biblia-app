const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const reader = fs.readFileSync(path.join(root, 'www/js/features/bible/reader.js'), 'utf8');
const icons = fs.readFileSync(path.join(root, 'www/js/components/icons.js'), 'utf8');
const css = fs.readFileSync(path.join(root, 'www/css/components.css'), 'utf8');

test('botão do assistente no leitor reutiliza o ícone angel compartilhado e preserva ação/acessibilidade', () => {
  const button = reader.match(/<button class="tool-btn assistant-chapter-btn" id="btnExplainChapter"[^>]*>([\s\S]*?)<\/button>/);
  assert.ok(button);
  assert.match(button[0], /title="Estudo do capitulo com IA"/);
  assert.match(button[0], /aria-label="Pedir estudo do capitulo ao Assistente"/);
  assert.match(button[1], /\$\{icons\.angel\}/);
  assert.doesNotMatch(button[1], /✨/);
  assert.match(reader, /qs\('#btnExplainChapter', container\)\.addEventListener\('click', \(\) => showChapterExplanation\(/);
  assert.match(icons, /angel:\s*'<img src="assets\/icons\/assistant-angel\.jpg" alt="" class="assistant-angel-image">'/);
  assert.equal(fs.existsSync(path.join(root, 'www/assets/icons/assistant-angel.jpg')), true);
  assert.match(reader, /class="verse-explain-ref"><span class="ministry-ai-icon">\$\{icons\.angel\}<\/span> Explicação/);
});

test('imagem mantém proporção, recorte arredondado e cabe no botão de 40px em celular', () => {
  assert.match(css, /#btnExplainChapter \.assistant-angel-image\s*\{[^}]*width:\s*24px;[^}]*height:\s*24px;[^}]*object-fit:\s*cover;[^}]*border-radius:\s*50%/s);
  assert.match(css, /@media \(max-width: 600px\) and \(orientation: portrait\)[\s\S]*?\.read-toolbar \.tool-btn\s*\{[^}]*width:\s*40px !important;[^}]*height:\s*40px !important/s);
  assert.match(reader, /id="btnPlayPause"[^>]*>\$\{icons\.listen\}/);
  assert.match(reader, /id="btnStop"[^>]*>\$\{icons\.stop\}/);
  assert.match(reader, /id="btnSleep"[^>]*>🌙/);
  assert.match(reader, /id="btnSpeed"[\s\S]*?⚡ <span id="btnSpeedLabel"/);
});
