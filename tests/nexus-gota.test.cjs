const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const read = file => fs.readFileSync('www/' + file, 'utf8');

test('a gota começa e termina como cápsula e afina no meio sem sair da trilha', async () => {
  const { geometry, ease } = await import('../www/js/components/nexusDrop.mjs');
  for (const [w,h,d] of [[88,40,88],[108,38,216],[161,44,165]]) {
    for (let i = 0; i <= 100; i++) {
      const t = ease(i/100);
      assert.ok(t >= 0 && t <= 1 && t >= ease(Math.max(0,i-1)/100));
      const { start,end,tail,path } = geometry(w,h,d,t);
      assert.ok(start >= -d*t && end <= w+d*(1-t)+1e-6);
      assert.doesNotMatch(path,/NaN|Infinity/);
      if (!i || i === 100) assert.ok(Math.abs(tail-h/2)<1e-6);
    }
    assert.ok(geometry(w,h,d,.5).tail < .07*h);
  }
});

test('menu recolhido, abas acessíveis e módulo em cache', () => {
  assert.match(read('index.html'),/id="bottomMenuToggle"[^>]+aria-expanded="false"/);
  assert.doesNotMatch(read('index.html'),/class="dock-links"/);
  assert.match(read('js/features/home/home.js'), /role="tabpanel"/);
  assert.ok(read('sw.js').includes('./js/components/nexusDrop.mjs'));
});
