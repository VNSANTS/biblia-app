// A lente só altera o fundo da barra. O centro neutro mantém os controles nítidos.
function mountOptics(dock) {
  if (!window.ResizeObserver || !window.CSS?.supports('backdrop-filter', 'url(#dock-optics)')) return;
  const map = dock.querySelector('#dock-map');
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  function draw() {
    const w = dock.offsetWidth;
    const h = dock.offsetHeight;
    if (!w || !h || (canvas.width === w && canvas.height === h)) return;
    canvas.width = w;
    canvas.height = h;
    const pixels = ctx.createImageData(w, h);
    const r = Math.min(w, h) / 2;
    const edge = Math.min(11, r * 0.6);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const px = x + .5 - w / 2;
        const py = y + .5 - h / 2;
        const dx = Math.max(0, Math.abs(px) - w / 2 + r);
        const dy = Math.max(0, Math.abs(py) - h / 2 + r);
        const d = Math.hypot(dx, dy);
        const t = Math.min(1, Math.max(0, (d - r + edge) / edge));
        const amount = t ? 120 * Math.tan(Math.asin(t) - Math.asin(t / 1.46)) / d : 0;
        const i = 4 * (y * w + x);
        pixels.data[i] = 128 - Math.sign(px) * dx * amount;
        pixels.data[i+1] = 128 - Math.sign(py) * dy * amount;
        pixels.data[i+3] = 255;
      }
    }
    ctx.putImageData(pixels, 0, 0);
    map.setAttribute('href', canvas.toDataURL());
    dock.classList.add('has-optics');
  }
  new ResizeObserver(draw).observe(dock);
}

export function initDock(icons, navigateTo) {
  const dock = document.querySelector('.glass-dock');
  const menu = dock.querySelector('#moreMenu');
  const toggle = dock.querySelector('#bottomMenuToggle');
  const links = [...dock.querySelectorAll('[data-nav-key]')];
  const slots = [...dock.querySelectorAll('.dock-links button')];
  const drop = dock.querySelector('.dock-drop');
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  let previous = null;
  let morph;

  function indicate(target) {
    const index = slots.indexOf(target);
    drop.hidden = index < 0;
    const direction = Math.sign(index - previous);
    drop.style.transform = 'translateX(' + index * 100 + '%)';
    if (index >= 0 && previous !== null && direction && !reduced.matches && drop.animate) {
      // A posição fica a cargo do CSS, que retoma do ponto atual em uma inversão.
      morph?.cancel();
      const tail = direction > 0 ? '60% 42% 42% 60% / 50% 50% 50% 50%' : '42% 60% 60% 42% / 50% 50% 50% 50%';
      morph = drop.animate([
        { scale: '1 1', borderRadius: '40px' },
        { scale: '1.22 .82', borderRadius: tail, offset: .45 },
        { scale: '1 1', borderRadius: '40px' }
      ], { duration: 750, easing: 'cubic-bezier(.36,0,.18,1)' });
    }
    previous = index < 0 ? null : index;
  }

  links.forEach(btn => {
    const icon = btn.querySelector('.nav-icon');
    icon.innerHTML = icons[btn.dataset.navKey] || '';
    icon.setAttribute('aria-hidden', 'true');
    btn.addEventListener('click', () => {
      menu.close();
      navigateTo(btn.dataset.route);
    });
  });
  toggle.addEventListener('click', () => {
    menu.showModal();
    toggle.setAttribute('aria-expanded', 'true');
  });
  menu.querySelector('#closeMenu').addEventListener('click', () => menu.close());
  menu.addEventListener('click', event => {
    if (event.target !== menu) return;
    const box = menu.getBoundingClientRect();
    if (event.clientX < box.left || event.clientX > box.right ||
        event.clientY < box.top || event.clientY > box.bottom) menu.close();
  });
  menu.addEventListener('close', () => toggle.setAttribute('aria-expanded', 'false'));
  mountOptics(dock);

  return function updateBottomNav(key) {
    menu.close();
    const current = links.find(btn => btn.dataset.navKey === key);
    links.forEach(btn => {
      if (btn === current) btn.setAttribute('aria-current', 'page');
      else btn.removeAttribute('aria-current');
    });
    const inMenu = !!current && menu.contains(current);
    toggle.classList.toggle('active', inMenu);
    indicate(inMenu ? toggle : current);
  };
}
