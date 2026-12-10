(() => {
  const root = document.documentElement;
  const system = matchMedia('(prefers-color-scheme: dark)');
  const key = 'steuertage-theme';
  const readChoice = () => {
    try {
      const value = sessionStorage.getItem(key);
      return value === 'light' || value === 'dark' ? value : null;
    } catch { return null; }
  };
  let choice = readChoice();
  const active = () => choice || (system.matches ? 'dark' : 'light');

  // Run before the stylesheet and body so a saved choice never flashes the system theme.
  if (choice) root.dataset.theme = choice;

  document.addEventListener('DOMContentLoaded', () => {
    const button = document.querySelector('#theme');
    function update() {
      if (choice) root.dataset.theme = choice;
      else delete root.dataset.theme;
      const dark = active() === 'dark';
      button.setAttribute('aria-pressed', String(dark));
      button.setAttribute('aria-label', root.lang === 'en' ? 'Dark mode' : 'Dunkles Design');
      button.title = root.lang === 'en'
        ? (dark ? 'Switch to light mode' : 'Switch to dark mode')
        : (dark ? 'Zum hellen Design wechseln' : 'Zum dunklen Design wechseln');
    }
    button.addEventListener('click', () => {
      choice = active() === 'dark' ? 'light' : 'dark';
      try { sessionStorage.setItem(key, choice); } catch { /* The current page still uses the choice. */ }
      update();
    });
    system.addEventListener('change', update);
    document.addEventListener('steuertage-language', update);
    window.addEventListener('pageshow', event => {
      if (event.persisted) {
        choice = readChoice() || choice;
        update();
      }
    });
    update();
    button.disabled = false;
  });
})();
