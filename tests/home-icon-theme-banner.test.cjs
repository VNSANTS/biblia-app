const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');

test('Ler Bíblia usa o SVG monocromático compartilhado', () => {
  const home = read('www/js/features/home/home.js');
  assert.match(home, /class="menu-icon">\$\{icons\.bibleNav\}<\/div>\s*<div class="menu-title">Ler Bíblia<\/div>/);
});

test('Bíblia Completa e Versículos lidos usam o ícone bíblico vetorial compartilhado', () => {
  const profile = read('www/js/features/profile/profile.js');
  assert.match(profile, /\{ icon: icons\.bibleNav, name: 'Bíblia Completa'/);
  assert.match(profile, /id="btnProfileBible"[\s\S]*?<div class="menu-icon">\$\{icons\.bibleNav\}<\/div>[\s\S]*?<div class="menu-desc">Versículos lidos<\/div>/);
  assert.doesNotMatch(profile, /icons\.badgeFull/);
});

test('Meus Marcadores usa o SVG compartilhado, sem emoji', () => {
  const profile = read('www/js/features/profile/profile.js');
  assert.match(profile, /id="btnProfileMarcadores"[\s\S]*?<div class="menu-icon">\$\{icons\.bookmark\}<\/div>[\s\S]*?<div class="menu-desc">Meus Marcadores<\/div>/);
  assert.doesNotMatch(profile, /id="btnProfileMarcadores"[\s\S]{0,300}📚/);
});

test('cartão Assistente Bíblico mantém a imagem oficial do anjo e seu papel acessível', () => {
  const profile = read('www/js/features/profile/profile.js');
  const icons = read('www/js/components/icons.js');
  assert.match(profile, /class="streak-banner" id="perfilUsoAssistente" role="button"/);
  assert.match(profile, /id="perfilUsoAssistente"[\s\S]*?<div class="streak-flame">\$\{icons\.angel\}<\/div>[\s\S]*?<h4>Assistente Bíblico<\/h4>/);
  assert.match(icons, /angel:\s*'<img src="assets\/icons\/assistant-angel\.jpg" alt="" class="assistant-angel-image">'/);
  assert.equal(fs.existsSync(path.join(root, 'www/assets/icons/assistant-angel.jpg')), true);
});

test('acessibilidade existente do banner e dos rótulos visíveis é preservada', () => {
  const home = read('www/js/features/home/home.js');
  const profile = read('www/js/features/profile/profile.js');
  assert.match(home, /data-home-hero-image[^>]*|<img src="\$\{heroImage\}" alt="" aria-hidden="true"/);
  assert.match(profile, /id="btnProfileBible"[\s\S]*?Versículos lidos/);
  assert.match(profile, /id="btnProfileMarcadores"[\s\S]*?Meus Marcadores/);
  assert.match(profile, /id="perfilUsoAssistente" role="button"/);
});

test('banner inicia com o tema atual e troca a imagem sem recarregar a Home', () => {
  const home = read('www/js/features/home/home.js');
  const theme = read('www/js/state/theme.js');
  assert.match(home, /theme === 'light' \? 'assets\/hero-light\.png' : 'assets\/hero\.webp'/);
  assert.match(home, /heroImageForTheme\(getTheme\(\)\)/);
  assert.match(home, /onThemeChange\(\(theme\) => \{[\s\S]*?hero\.src = heroImageForTheme\(theme\)/);
  assert.match(theme, /export function setTheme\(next\)[\s\S]*?listeners\.forEach\(\(fn\) => fn\(theme\)\)/);
});

test('as duas artes existem e o banner mantém o layout móvel compartilhado', () => {
  const css = read('www/css/components.css');
  const dark = path.join(root, 'www/assets/hero.webp');
  const light = path.join(root, 'www/assets/hero-light.png');
  assert.equal(fs.existsSync(dark), true);
  assert.equal(fs.existsSync(light), true);
  assert.match(css, /\.hero-card video, \.hero-card img\s*\{[^}]*width:\s*100%;[^}]*height:\s*180px;[^}]*object-fit:\s*cover/s);
  assert.match(css, /@media \(min-width:\s*900px\) and \(min-height:\s*600px\)\s*\{[\s\S]*?\.home-grid > \.hero-card img\s*\{[^}]*width:\s*100%;[^}]*height:\s*auto !important/s);
  assert.doesNotMatch(css, /\.hero-card[^}]*filter:/);
});

test('o mapa de ícones compartilhados mantém SVGs currentColor e os outros consumidores', () => {
  const icons = read('www/js/components/icons.js');
  const home = read('www/js/features/home/home.js');
  const profile = read('www/js/features/profile/profile.js');
  assert.match(icons, /bibleNav:\s*wrap\(/);
  assert.match(icons, /bookmark:\s*wrap\(/);
  assert.match(home, /icons\.bibleNav/);
  assert.match(profile, /icons\.bookmark/);
  assert.match(profile, /\$\{icons\.prayer\}/);
});

test('ícones de livro da sequência no perfil e na Home usam bibleNav', () => {
  const home = read('www/js/features/home/home.js');
  const profile = read('www/js/features/profile/profile.js');
  assert.ok(home.includes('<div class="streak-flame">${icons.bibleNav}</div>'));
  assert.ok(profile.includes('<div class="streak-flame">${icons.bibleNav}</div>'));
  assert.match(read('www/css/components.css'), /\.streak-banner \.streak-flame svg\s*\{\s*color:\s*var\(--gold\);\s*\}/);
});

test('Versículo do Dia e referência Salmos usam bibleNav', () => {
  const home = read('www/js/features/home/home.js');
  assert.ok(home.includes('<div class="verse-label">${icons.bibleNav} Versículo do Dia</div>'));
  assert.ok(home.includes('<h4>${icons.bibleNav} Salmos ${chapterIndex + 1}:1</h4>'));
});

test('os quatro consumidores não voltam ao ícone bíblico colorido nem ao emoji de livro', () => {
  const home = read('www/js/features/home/home.js');
  const profile = read('www/js/features/profile/profile.js');
  assert.doesNotMatch(home, /\$\{icons\.bible\}/);
  assert.doesNotMatch(profile, /\$\{icons\.bible\}/);
  assert.doesNotMatch(home, /📖|📚/);
  assert.doesNotMatch(profile, /📖|📚/);
});

test('ícone oficial do assistente e elementos já aprovados continuam presentes', () => {
  const home = read('www/js/features/home/home.js');
  const profile = read('www/js/features/profile/profile.js');
  assert.ok(home.includes('<div class="menu-icon">${icons.bibleNav}</div>\n        <div class="menu-title">Ler Bíblia</div>'));
  assert.ok(profile.includes("{ icon: icons.bibleNav, name: 'Bíblia Completa'"));
  assert.ok(profile.includes('<div class="menu-icon">${icons.bibleNav}</div>\n        <div class="menu-title">${readVersesDisplay}</div>'));
  assert.ok(profile.includes('<div class="menu-icon">${icons.bookmark}</div>\n        <div class="menu-title">${favoritesCount}</div>'));
  assert.ok(profile.includes('<div class="streak-flame">${icons.angel}</div>'));
  assert.ok(home.includes('assets/hero-light.png'));
  assert.ok(home.includes('assets/hero.webp'));
});

test('a estatística de áudio ouvido permanece ausente do perfil', () => {
  const profile = read('www/js/features/profile/profile.js');
  assert.doesNotMatch(profile, /áudio\s+ouvido|audio\s+ouvido|Versículos de áudio|Estatística de áudio/i);
});
