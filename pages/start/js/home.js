(() => {
  const host = document.querySelector('#mascot');
  const speech = document.querySelector('#greeting');
  const accessible = document.querySelector('#greeting-accessible');
  const { label, motion } = window.SteuertageSite;
  const messages = {
    greeting: ['Hallo, ich bin Berta!', 'Hello, I’m Berta!'],
    help: ['Ich helfe dir gerne bei der Einrichtung.', 'I’d love to help you get set up.'],
    click: ['Schön, dass du da bist!', 'I’m glad you’re here!'],
    sleep: ['Ich mache kurz ein Nickerchen …', 'I’m taking a quick nap …'],
    wake: ['Oh, da bist du ja wieder!', 'Oh, you’re back!'],
  };
  let message = 'greeting';
  let writing;
  let visible = false;
  function show(key, animate = true) {
    clearTimeout(writing);
    message = key;
    const value = label(...messages[key]);
    accessible.textContent = value;
    speech.classList.remove('is-typing');
    if (!animate || motion.matches || document.hidden || !visible) {
      speech.textContent = value;
      return;
    }
    const letters = Array.from(value);
    speech.textContent = '';
    speech.classList.add('is-typing');
    let index = 0;
    function write() {
      const char = letters[index++];
      speech.textContent += char;
      if (index < letters.length) writing = setTimeout(write, /[,.!?…]/.test(char) ? 145 : 37 + (index % 4) * 7);
      else speech.classList.remove('is-typing');
    }
    write();
  }
  let wokeAt = -Infinity;
  const mascot = new SteuertageMascot(host, {
    onSleep: () => show('sleep'),
    onWake: () => { wokeAt = performance.now(); show('wake'); },
    playful: true,
    mobileExpressions: matchMedia('(max-width: 640px), (hover: none) and (pointer: coarse)'),
  });
  let started = false;
  host.addEventListener('berta-visibility', event => {
    visible = event.detail;
    if (!visible) show(message, false);
    if (visible && !started) {
      started = true;
      setTimeout(() => {
        if (mascot.target === 'clock') mascot.set('smile', 'check');
        if (message === 'greeting') show('greeting');
      }, 430);
    }
  });
  if (motion.matches) mascot.set('smile', 'check');
  show('greeting', false);
  let lastClick = -Infinity;
  host.addEventListener('click', () => {
    const now = performance.now();
    if (now - lastClick < 420 || now - wokeAt < 450) return;
    lastClick = now;
    if (mascot.target === 'clock') {
      mascot.set('smile', 'check');
      show('help');
    } else {
      mascot.set('clock', 'check');
      show('click');
    }
  });
  document.addEventListener('steuertage-language', () => show(message, false));
})();
