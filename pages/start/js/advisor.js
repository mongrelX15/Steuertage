(() => {
  const { label: tr } = window.SteuertageSite;
  const { durationLimits, formatChecklist, weekdays, flow, options, normalize, revise, complete, durationLabel, recommendation } = window.SteuertageAdvisorRules;
  const key = 'steuertage-advisor-v2';
  const $ = id => document.getElementById(id);
  const box = $('question');
  const feedback = $('feedback');
  const next = $('next');
  const mascot = new SteuertageMascot($('mascot'));
  const language = () => document.documentElement.lang === 'en' ? 'en' : 'de';
  const pair = text => tr(...text);
  let saved;
  try { saved = JSON.parse(localStorage.getItem(key)); } catch { /* Start in memory. */ }
  let answers = normalize(saved?.answers);
  let current = saved?.current || 'mode';
  let checked = Array.isArray(saved?.checked) ? new Set(saved.checked) : new Set();
  let temporaryStorage = false;
  let ignorePointerUntil = 0;

  function persist() {
    try { localStorage.setItem(key, JSON.stringify({ answers, current, checked: [...checked] })); }
    catch {
      temporaryStorage = true;
      $('advisor-storage').textContent = tr('Dieser Browser speichert den Fortschritt nicht dauerhaft.', 'This browser cannot save progress permanently.');
    }
  }

  function el(tag, text, attrs = {}) {
    const node = document.createElement(tag);
    if (text) node.textContent = text;
    for (const [name, value] of Object.entries(attrs)) node.setAttribute(name, value);
    return node;
  }
  function button(text, fn) {
    const node = el('button', text, { type: 'button' });
    node.addEventListener('click', fn);
    return node;
  }
  function change(id, value) {
    if (JSON.stringify(answers[id]) !== JSON.stringify(value)) checked.clear();
    answers = revise(answers, id, value);
    feedback.textContent = '';
    persist();
  }

  function showDuration() {
    const row = el('div', '', { class: 'advisor-duration' });
    const output = el('output', '', { for: 'advisor-minutes' });
    const range = el('input', '', { id: 'advisor-minutes', type: 'range', min: durationLimits.min, max: durationLimits.max, step: durationLimits.step, 'aria-labelledby': 'advisor-title' });
    const less = button('−', () => update(answers.duration - durationLimits.step));
    const more = button('+', () => update(answers.duration + durationLimits.step));
    less.setAttribute('aria-label', tr('30 Minuten weniger', '30 minutes less'));
    more.setAttribute('aria-label', tr('30 Minuten mehr', '30 minutes more'));
    function sync() {
      const value = durationLabel(answers.duration, language());
      range.value = answers.duration;
      range.setAttribute('aria-valuetext', value);
      output.value = value;
      less.disabled = answers.duration === durationLimits.min;
      more.disabled = answers.duration === durationLimits.max;
    }
    function update(value) {
      change('duration', value);
      sync();
    }
    range.addEventListener('input', () => update(Number(range.value)));
    row.append(less, range, more);
    sync();
    box.append(output, row, button(tr('Standardwert wiederherstellen', 'Restore default'), () => update(durationLimits.default)));
  }

  function showDays() {
    const group = el('div', '', { class: 'advisor-days' });
    weekdays.forEach((day, index) => {
      const input = el('input', '', { type: 'checkbox' });
      input.checked = answers.days.includes(index);
      input.addEventListener('change', () => change('days', input.checked
        ? [...answers.days, index] : answers.days.filter(value => value !== index)));
      const label = el('label');
      label.append(input, document.createTextNode(pair(day)));
      group.append(label);
    });
    box.append(group);
  }

  function showChoices(question) {
    const group = el('div', '', { class: 'choices', role: 'group', 'aria-labelledby': 'advisor-title' });
    const choices = options(question, answers);
    for (const option of choices) {
      const choice = button(pair(option.name), event => {
        if (question.id !== current || (event.detail && performance.now() < ignorePointerUntil)) return;
        ignorePointerUntil = performance.now() + 280;
        change(question.id, option.value);
        advance();
        if (current !== 'done') mascot.react('approve');
      });
      choice.disabled = option.disabled;
      choice.setAttribute('aria-pressed', String(answers[question.id] === option.value));
      if (option.description[0]) choice.append(el('small', pair(option.description)));
      group.append(choice);
    }
    if (choices.some(option => option.disabled)) {
      box.append(el('p', tr('Netzwerkprüfung benötigt mindestens eine Arbeitsgeräte-Entität.', 'Network detection requires at least one work-device entity.')));
    }
    box.append(group);
  }

  async function copyChecklist(steps, control) {
    const text = formatChecklist(steps);
    try {
      await navigator.clipboard.writeText(text);
      feedback.textContent = tr('Checkliste kopiert.', 'Checklist copied.');
      return;
    } catch { /* Offer selection in browsers without clipboard write access. */ }
    let area = $('checklist-copy');
    if (!area) {
      area = el('textarea', '', { id: 'checklist-copy', rows: '6', readonly: '', 'aria-label': tr('Checkliste zum Kopieren', 'Checklist to copy') });
      control.after(area);
    }
    area.value = text;
    area.focus({ preventScroll: true });
    area.select();
    area.setSelectionRange(0, text.length);
    if (document.execCommand?.('copy')) {
      feedback.textContent = tr('Checkliste kopiert.', 'Checklist copied.');
      control.focus({ preventScroll: true });
      area.remove();
    } else {
      feedback.textContent = tr('Der Text ist ausgewählt. Kopiere ihn über das Browsermenü.', 'The text is selected. Copy it using your browser menu.');
    }
  }

  function showResult() {
    const steps = recommendation(answers, language());
    const list = el('ol', '', { class: 'advisor-checklist', role: 'list' });
    const count = el('p', '', { role: 'status' });
    const updateCount = () => {
      const done = steps.filter(s => checked.has(s.id)).length;
      count.textContent = tr(done + ' von ' + steps.length + ' erledigt', done + ' of ' + steps.length + ' complete');
    };
    for (const step of steps) {
      const input = el('input', '', { type: 'checkbox' });
      input.checked = checked.has(step.id);
      input.addEventListener('change', () => {
        if (input.checked) checked.add(step.id);
        else checked.delete(step.id);
        persist();
        updateCount();
      });
      const label = el('label');
      label.append(input, el('strong', step.title));
      const item = el('li');
      item.append(label, el('p', step.hint));
      list.append(item);
    }
    const copy = button(tr('Checkliste kopieren', 'Copy checklist'), () => copyChecklist(steps, copy));
    updateCount();
    box.append(el('p', tr('Geschafft! Hier ist deine persönliche Einrichtungsanleitung für Steuertage.',
      'All done! Here is your personal Steuertage setup guide.')), count, list, copy);
  }

  function updateNavigation(index, total) {
    const finished = index === total;
    $('back').disabled = index === 0;
    next.hidden = finished || !['duration', 'days'].includes(current);
    next.disabled = !finished && !Object.hasOwn(answers, current);
    next.textContent = index === total - 1 ? tr('Anleitung anzeigen', 'Show guide') : tr('Weiter', 'Continue');
    const progress = $('advisor-progress');
    progress.textContent = finished ? tr('Abgeschlossen', 'Complete')
      : tr('Schritt ' + (index + 1) + ' von ' + total, 'Step ' + (index + 1) + ' of ' + total);
  }

  function render(focus = false) {
    const path = flow(answers);
    const firstUnanswered = path.findIndex(q => !Object.hasOwn(answers, q.id));
    const remembered = path.findIndex(q => q.id === current);
    let index = current === 'done' && complete(answers) ? path.length : Math.max(0, remembered);
    if (firstUnanswered !== -1) index = Math.min(index, firstUnanswered);
    const question = path[index];
    current = question?.id || 'done';
    persist();
    if (temporaryStorage) $('advisor-storage').textContent = tr('Dieser Browser speichert den Fortschritt nicht dauerhaft.', 'This browser cannot save progress permanently.');
    updateNavigation(index, path.length);
    const heading = el('h2', question ? pair(question.title) : tr('Deine Einrichtungscheckliste', 'Your setup checklist'),
      { id: 'advisor-title', tabindex: '-1' });
    box.replaceChildren(heading);
    if (question?.help) box.append(el('p', pair(question.help)));
    if (!question) showResult();
    else if (current === 'duration') showDuration();
    else if (current === 'days') showDays();
    else showChoices(question);
    box.append(next);
    mascot.set(question ? 'attentive' : 'happy', question ? 'question' : 'flag');
    if (focus) heading.focus({ preventScroll: true });
  }
  function advance() {
    if (!Object.hasOwn(answers, current)) return;
    const path = flow(answers);
    current = path[path.findIndex(q => q.id === current) + 1]?.id || 'done';
    render(true);
  }
  next.addEventListener('click', event => {
    if (event.detail && performance.now() < ignorePointerUntil) return;
    ignorePointerUntil = performance.now() + 280;
    advance();
  });
  $('back').addEventListener('click', () => {
    const path = flow(answers);
    const index = current === 'done' ? path.length : path.findIndex(q => q.id === current);
    current = path[Math.max(0, index - 1)].id;
    render(true);
  });
  $('reset').addEventListener('click', () => {
    answers = normalize();
    checked.clear();
    current = 'mode';
    feedback.textContent = '';
    render(true);
  });
  $('mascot').addEventListener('click', () => mascot.react('wink'));
  document.addEventListener('steuertage-language', () => render());
  render();
})();
