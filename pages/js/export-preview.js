(() => {
  const group = document.querySelector('.export-formats');
  const example = document.querySelector('#export-example');
  const report = example.querySelector('table');
  const sample = example.querySelector('pre');
  const { label, motion } = window.SteuertageSite;
  const samples = {
    CSV: ['Kategorie;Tage\nHomeoffice;134\nArbeitsstätte;82', 'Category;Days\nHome office;134\nOn-site;82'],
    TXT: ['Jahresauswertung 2026\nHomeoffice     134\nArbeitsstätte   82', 'Annual report 2026\nHome office     134\nOn-site          82'],
    HTML: ['<h1>Jahresauswertung 2026</h1>\n<p>Homeoffice: 134 Tage</p>\n<p>Arbeitsstätte: 82 Tage</p>',
      '<h1>Annual report 2026</h1>\n<p>Home office: 134 days</p>\n<p>On-site: 82 days</p>']
  };
  let format = 'PDF';
  let transition;
  const buttons = [...group.querySelectorAll('button')];
  function render() {
    report.hidden = format !== 'PDF';
    sample.hidden = !report.hidden;
    if (report.hidden) sample.textContent = label(...samples[format]);
  }
  for (const button of buttons) {
    button.addEventListener('click', () => {
      if (format === button.dataset.format) return;
      format = button.dataset.format;
      for (const option of buttons) option.setAttribute('aria-pressed', String(option === button));
      transition?.cancel();
      render();
      if (!motion.matches) {
        transition = example.animate([{ opacity: .46 }, { opacity: 1 }], 180);
      }
    });
  }
  group.hidden = false;
  document.addEventListener('steuertage-language', render);
})();
