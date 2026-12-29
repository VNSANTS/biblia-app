// O conteúdo fica visível por padrão, inclusive sem JavaScript de animação.
export function revealOnScroll(root) {
  if (!globalThis.IntersectionObserver || !root.animate ||
      matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const targets = root.querySelectorAll(
    '.daily-links, .study-assistant, .section-title, .menu-item, .plan-card, .streak-banner, .prayer-card, .book-btn, .chapter-btn, .quiz-card, .settings-card, .diary-item'
  );
  const observed = new WeakSet();
  const watcher = new IntersectionObserver(entries => {
    let delay = 0;
    for (const entry of entries) {
      const node = entry.target;
      if (!entry.isIntersecting) {
        if (entry.boundingClientRect.height && entry.boundingClientRect.top >= entry.rootBounds?.bottom)
          observed.add(node);
        continue;
      }
      watcher.unobserve(node);
      if (!observed.has(node) || node.matches(':focus-within') ||
          matchMedia('(prefers-reduced-motion: reduce)').matches) continue;
      node.animate([{opacity:.15, translate:'0 18px'}, {opacity:1, translate:'0 0'}],
        {duration:440, delay, fill:'backwards', easing:'cubic-bezier(.2,.72,.2,1)'});
      delay = Math.min(65, delay + 32);
    }
  }, {root});
  for (const node of targets) watcher.observe(node);
  return () => watcher.disconnect();
}
