(() => {
  const section = document.querySelector('.export-story');
  const pin = section.querySelector('.export-pin');
  const formatButtons = [...section.querySelectorAll('[data-format]')];
  const preview = document.querySelector('#sheet-preview');
  const report = preview.querySelector('table');
  const sample = preview.querySelector('pre');
  const { label } = window.SteuertageSite;
  const samples = {
    CSV: ['Kategorie;Tage\nHomeoffice;134\nArbeitsstätte;82', 'Category;Days\nHome office;134\nOn-site;82'],
    TXT: ['Jahresauswertung 2026\nHomeoffice     134\nArbeitsstätte   82', 'Annual report 2026\nHome office     134\nOn-site          82'],
    HTML: ['<h1>Jahresauswertung 2026</h1>\n<p>Homeoffice: 134 Tage</p>\n<p>Arbeitsstätte: 82 Tage</p>',
      '<h1>Annual report 2026</h1>\n<p>Home office: 134 days</p>\n<p>On-site: 82 days</p>']
  };
  const berta = new SteuertageMascot(section.querySelector('.export-mascot'), { passive: true });
  berta.set('attentive', 'check');
  let reacting = false;
  let activeFormat = 'PDF';
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  const compact = matchMedia('(max-height: 600px)');
  const clamp = value => Math.min(1, Math.max(0, value));
  const span = (value, from, to) => clamp((value - from) / (to - from));
  const ease = value => value * value * (3 - 2 * value);
  let manualAt = null;
  function paint() {
    const travel = section.offsetHeight - pin.offsetHeight;
    const scrolled = pin.getBoundingClientRect().top - section.getBoundingClientRect().top;
    const progress = motion.matches || compact.matches || activeFormat !== 'PDF' || manualAt === window.scrollY || travel <= 0 ? 1 : clamp(scrolled / travel);
    const flight = ease(span(progress, .46, .83));
    const click = Math.max(0, 1 - Math.abs(progress - .39) / .025);
    const values = {
      bars: ease(span(progress, 0, .28)),
      travel: span(progress, .42, .69),
      'pointer-x': (100 + 72 * (1 - ease(span(progress, .17, .39)))) + '%',
      'pointer-y': (49 - 100 * (1 - ease(span(progress, .17, .39)))) + '%',
      cursor: span(progress, .14, .23) * (1 - span(progress, .41, .47)),
      click: 1 - click * .16,
      'sheet-opacity': .08 + .92 * span(progress, .45, .69),
      depth: .59 + .41 * flight,
      swing: (29 * (1 - flight)) + 'deg',
      rise: (35 * (1 - flight)) + 'px',
      reaction: ease(span(progress, .77, .92)),
    };
    if (reacting !== (progress >= .82)) {
      reacting = !reacting;
      berta.set(reacting ? 'happy' : 'attentive', 'check');
    }
    for (const [key,value] of Object.entries(values)) section.style.setProperty('--' + key,value);
  }
  function showFormat(format) {
    activeFormat = format;
    document.querySelector('#export-type').textContent = format;
    for (const button of formatButtons) button.setAttribute('aria-pressed',String(button.dataset.format === format));
    report.hidden = format !== 'PDF';
    sample.hidden = !report.hidden;
    if (report.hidden) sample.textContent = label(...samples[format]);
    paint();
  }

  function select(format) {
    const controls = formatButtons[0].parentElement;
    const top = controls.getBoundingClientRect().top;
    section.classList.toggle('export-short', format !== 'PDF');
    manualAt = format === 'PDF' ? window.scrollY : null;
    showFormat(format);
    // Keep the controls in place when the PDF's scroll distance is removed.
    const shift = controls.getBoundingClientRect().top - top;
    if (format !== 'PDF' && Math.abs(shift) > 1) window.scrollBy({ top: shift, behavior: 'instant' });
  }

  document.addEventListener('steuertage-language', () => showFormat(activeFormat));
  for (const button of formatButtons) button.addEventListener('click', () => select(button.dataset.format));
  section.querySelector('.export-pdf').addEventListener('click',() => select('PDF'));
  let frame;
  function schedule() {
    if (frame) return;
    frame = requestAnimationFrame(() => { frame = 0; paint(); });
  }
  function onScroll() {
    if (manualAt !== window.scrollY) manualAt = null;
    schedule();
  }
  let observing = false;
  new IntersectionObserver(([entry]) => {
    if (entry.isIntersecting === observing) return;
    observing = entry.isIntersecting;
    if (observing) addEventListener('scroll', onScroll, { passive: true });
    else {
      removeEventListener('scroll', onScroll);
      manualAt = null;
    }
    schedule();
  }).observe(section);
  addEventListener('resize', schedule);
  motion.addEventListener('change',schedule);
  paint();
})();
