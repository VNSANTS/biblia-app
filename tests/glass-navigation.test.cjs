const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const read = name => fs.readFileSync(path.join(__dirname, '../www', name), 'utf8');

test('barra e menu preservam os destinos e usam as rotas registradas', () => {
  const html = read('index.html');
  const main = read('js/main.js');
  const routes = Array.from(html.matchAll(/data-nav-key="([^"]+)" data-route="([^"]+)"/g));
  const expected = ['home', 'bible', 'prayer', 'profile', 'title-index', 'diary', 'quiz', 'assistant', 'favorites', 'settings'];
  assert.deepEqual(routes.map(([, key]) => key).sort(), expected.sort());
  for (const [, key, route] of routes) {
    const record = main.split('\n').find(line => line.includes(`registerRoute('${route}',`));
    assert.ok(record?.includes(`navKey: '${key}'`), route);
  }
  assert.match(html, /aria-controls="moreMenu"/);
  assert.match(html, /<dialog id="moreMenu"/);
});

test('recursos do vidro são locais e acompanham o cache do aplicativo', () => {
  const cache = read('sw.js');
  for (const file of ['css/glass.css', 'js/components/glassDock.js']) {
    assert.ok(read(file).length);
    assert.ok(cache.includes(`'./${file}'`));
  }
  assert.ok(read('index.html').includes('href="css/glass.css"'));
  assert.ok(read('js/main.js').includes("from './components/glassDock.js'"));
});
