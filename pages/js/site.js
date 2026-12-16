(() => {
  const languageButton = document.querySelector('#language');
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  const url = new URL(location.href);
  const preference = key => {
    try { return localStorage.getItem('steuertage-' + key); } catch { return null; }
  };
  const remember = (key, value) => {
    try { localStorage.setItem('steuertage-' + key, value); } catch { /* Optional preference. */ }
  };
  const copy = [...document.querySelectorAll('[data-en]')].map(node => [node, node.textContent]);
  const ariaLabels = [...document.querySelectorAll('[data-en-label]')].map(node => [node, node.getAttribute('aria-label')]);
  const top = document.querySelector('.top');
  const nav = top.querySelector('.navlinks');
  const activeLink = nav.querySelector('[aria-current="page"]');

  function revealActiveLink() {
    if (!activeLink || nav.scrollWidth <= nav.clientWidth) return;
    const visible = nav.getBoundingClientRect();
    const active = activeLink.getBoundingClientRect();
    if (active.right > visible.right) nav.scrollLeft += active.right - visible.right;
    else if (active.left < visible.left) nav.scrollLeft += active.left - visible.left;
  }

  new ResizeObserver(() => {
    document.documentElement.style.setProperty('--header-height', top.offsetHeight + 'px');
  }).observe(top);
  let lang = url.searchParams.get('lang') || preference('language') || 'de';

  const label = (de, en) => lang === 'en' ? en : de;
  function translate() {
    document.documentElement.lang = lang;
    for (const [node, german] of copy) node.textContent = label(german, node.dataset.en);
    for (const [node, german] of ariaLabels) node.setAttribute('aria-label', label(german, node.dataset.enLabel));
    languageButton.textContent = label('EN', 'DE');
    languageButton.lang = label('en', 'de');
    languageButton.setAttribute('aria-label', label('English', 'Deutsch'));
    document.querySelector('#mascot')?.setAttribute('aria-label', label('Berta begrüßen', 'Say hello to Berta'));
    document.querySelector('meta[name=description]').content = label(
      'Steuertage für Home Assistant erfasst Arbeitstage an der Arbeitsstätte und im Homeoffice.',
      'Steuertage for Home Assistant tracks workdays at the workplace and at home.'
    );
    for (const link of document.querySelectorAll('a[href]')) {
      const href = link.getAttribute('href');
      if (!/^[\w-]+\.html(?:#|$)/.test(href) && !/^[\w-]+\.html\?/.test(href)) continue;
      const [path, fragment] = href.split('#');
      link.setAttribute('href', path.split('?')[0] + '?lang=' + lang + (fragment ? '#' + fragment : ''));
    }
    revealActiveLink();
    document.dispatchEvent(new Event('steuertage-language'));
  }
  lang = lang === 'en' ? 'en' : 'de';
  languageButton.addEventListener('click', () => {
    lang = label('en', 'de');
    remember('language', lang);
    url.searchParams.set('lang', lang);
    try { history.replaceState(null, '', url.pathname + url.search + location.hash); } catch { /* File previews can restrict history. */ }
    translate();
  });
  window.SteuertageSite = { label, language: () => lang, motion };
  translate();

  if ('IntersectionObserver' in window) {
    const reveal = new IntersectionObserver(entries => {
      for (const { target, isIntersecting } of entries) {
        if (!isIntersecting) continue;
        reveal.unobserve(target);
        if (!motion.matches && !document.hidden) {
          target.animate([{ opacity: .62, transform: 'translateY(12px)' }, { opacity: 1, transform: 'none' }], 390);
        }
      }
    }, { threshold: .12 });
    for (const node of document.querySelectorAll('main section.wrap > h2, figure, .roadmap-cards .card, .export-demo')) reveal.observe(node);
  }
  const stage = document.querySelector('.hero-stage');
  if (stage) {
    const mobile = matchMedia('(max-width: 640px), (hover: none) and (pointer: coarse)');
    let frame = 0;
    function update() {
      frame = 0;
      const top = stage.closest('.hero').getBoundingClientRect().top;
      stage.style.translate = '0 ' + Math.min(Math.max(-top * .08, 0), 22) + 'px';
    }
    function onScroll() {
      if (!frame && !document.hidden) frame = requestAnimationFrame(update);
    }
    function syncParallax() {
      if (mobile.matches || motion.matches) {
        removeEventListener('scroll', onScroll);
        cancelAnimationFrame(frame);
        frame = 0;
        stage.style.translate = '';
      } else {
        addEventListener('scroll', onScroll, { passive: true });
      }
    }
    mobile.addEventListener('change', syncParallax);
    motion.addEventListener('change', syncParallax);
    syncParallax();
  }
})();
