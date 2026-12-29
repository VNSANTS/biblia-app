// A lente só altera o fundo da barra. O centro neutro mantém os controles nítidos.
export function mountOptics(dock, key) {
  if (!window.ResizeObserver || !window.CSS?.supports('backdrop-filter', 'url(#dock-optics)')) return;
  const ns = 'http://www.w3.org/2000/svg';
  const defs = document.createElementNS(ns,'svg');
  const id = key + '-optics';
  defs.setAttribute('aria-hidden','true');
  defs.setAttribute('class','optics');
  defs.innerHTML = `<defs><filter id="${id}" x="0" y="0" width="100%" height="100%" color-interpolation-filters="sRGB">
    <feImage id="${key}-map" width="100%" height="100%" preserveAspectRatio="none" result="map"/>
    <feDisplacementMap in="SourceGraphic" in2="map" scale="30" xChannelSelector="R" yChannelSelector="G"/>
  </filter></defs>`;
  const map = defs.querySelector('feImage');
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  dock.prepend(defs);

  function draw() {
    // Limita a textura do mapa nas telas grandes.
    const scale = Math.min(1, 610 / Math.max(dock.offsetWidth, dock.offsetHeight));
    const w = Math.round(dock.offsetWidth * scale);
    const h = Math.round(dock.offsetHeight * scale);
    if (!w || !h || (canvas.width === w && canvas.height === h)) return;
    canvas.width = w;
    canvas.height = h;
    const pixels = ctx.createImageData(w, h);
    const r = Math.min(w/2, h/2, parseFloat(getComputedStyle(dock).borderTopLeftRadius) * scale);
    const edge = Math.min(15 * scale, r * 0.68);
    if (!edge) return;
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
    dock.style.setProperty('--lens', 'url(#' + id + ')');
  }
  const observer = new ResizeObserver(draw);
  observer.observe(dock);
  return () => {
    observer.disconnect();
    dock.style.removeProperty('--lens');
    defs.remove();
  };
}

export function initDock(icons, navigateTo) {
  const dock = document.querySelector('.glass-dock');
  const menu = dock.querySelector('#moreMenu');
  const toggle = dock.querySelector('#bottomMenuToggle');
  const links = [...dock.querySelectorAll('[data-nav-key]')];
  toggle.innerHTML = '<span aria-hidden="true">' + icons.bible + '</span>';
  menu.querySelector('#closeMenu').innerHTML = icons.close;
  links.forEach(btn => {
    btn.title = btn.textContent.trim();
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
  let exiting;
  function dismiss() {
    if (exiting || !menu.open) return;
    if (!menu.animate || matchMedia('(prefers-reduced-motion: reduce)').matches) {
      menu.close();
      return;
    }
    exiting = menu.animate([{opacity:1, transform:'scale(1)'}, {opacity:0, transform:'scale(.78)'}],
      {duration:180, easing:'ease-in'});
    exiting.onfinish = () => menu.close();
  }
  menu.addEventListener('cancel', event => { event.preventDefault(); dismiss(); });
  menu.querySelector('#closeMenu').addEventListener('click', dismiss);
  menu.addEventListener('click', event => {
    if (event.target !== menu) return;
    const box = menu.getBoundingClientRect();
    if (event.clientX < box.left || event.clientX > box.right ||
        event.clientY < box.top || event.clientY > box.bottom) dismiss();
  });
  menu.addEventListener('close', () => {
    exiting?.cancel();
    exiting = null;
    if (!menu.open) {
      toggle.setAttribute('aria-expanded', 'false');
      if (toggle.animate && !matchMedia('(prefers-reduced-motion: reduce)').matches)
        toggle.animate([{transform:'scale(.72) rotate(-28deg)'},{transform:'scale(1.09) rotate(4deg)',offset:.65},{transform:'none'}], {duration:340,easing:'ease-out'});
    }
  });
  mountOptics(toggle, 'dock');

  return function updateBottomNav(key) {
    menu.close();
    const current = links.find(btn => btn.dataset.navKey === key);
    links.forEach(btn => {
      if (btn === current) btn.setAttribute('aria-current', 'page');
      else btn.removeAttribute('aria-current');
    });
  };
}
