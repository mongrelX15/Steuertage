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
  const comments = [
    ['Was man nicht alles für eine Steuererklärung braucht …', 'The things we do for a tax return …'],
    ['Wer hat sich eigentlich die Steuererklärung ausgedacht?', 'Who came up with tax returns, anyway?'],
    ['Ein Kalender voller Arbeit. Wie aufregend!', 'A calendar full of work. How exciting!'],
    ['Papierkram? Nicht gerade mein Lieblingshobby.', 'Paperwork? It’s hardly my favourite hobby.'],
    ['Heute Büro oder Sofa?', 'Office or sofa today?'],
    ['Homeoffice klingt irgendwie gemütlicher.', 'Working from home sounds a bit cosier.'],
    ['Schon wieder Montag? Das ging schnell.', 'Monday again? That was quick.'],
    ['Ich arbeite übrigens immer von zu Hause.', 'I always work from home, by the way.'],
    ['Psst … ich denke gerade nach.', 'Psst … I’m thinking.'],
    ['Ich bin klein, aber ziemlich organisiert.', 'I’m small, but pretty organised.'],
    ['Ich brauche dringend einen digitalen Kaffee.', 'I could really use a digital coffee.'],
    ['Manchmal blinzle ich nur, um dramatisch zu wirken.', 'Sometimes I blink just for dramatic effect.'],
    ['Ich glaube, ich habe gerade einen Gedanken verloren.', 'I think I just lost my train of thought.'],
    ['Nicht stören. Ich sehe beschäftigt aus.', 'Do not disturb. I look busy.'],
    ['Tag an der Arbeitsstätte erkannt. Ich war natürlich schon hier.', 'Workplace day spotted. Of course, I was already here.'],
    ['Wenn ich Augenbrauen hätte, würde ich sie jetzt hochziehen.', 'If I had eyebrows, I’d raise them now.'],
    ['Manchmal frage ich mich, wer hier eigentlich wen verwaltet.', 'Sometimes I wonder who’s managing whom.'],
    ['Kaffee zählt leider nicht als Arbeitszeit.', 'Sadly, coffee doesn’t count as work.'],
    ['Ich bin übrigens auch ohne WLAN ziemlich niedlich.', 'I’m pretty cute even without Wi-Fi, by the way.'],
    ['Ich zähle Tage. Andere zählen Schafe.', 'I count days. Other people count sheep.'],
    ['Ich hätte auch einfach eine Wetter-App werden können.', 'I could’ve just become a weather app.'],
    ['Mein Arbeitsweg beträgt ungefähr drei Pixel.', 'My commute is about three pixels long.'],
    ['Ich wollte gerade etwas Wichtiges sagen … vergessen.', 'I was about to say something important … I forgot.'],
    ['Warum mögen Kalender keine Geheimnisse? Weil alles drinsteht.', 'Why can’t calendars keep secrets? Everything’s in there.'],
    ['Was macht ein Kalender im Urlaub? Er nimmt sich frei.', 'What does a calendar do on holiday? It takes a few days off.'],
    ['Ich wollte einen Steuerwitz machen … aber der wäre zu trocken.', 'I was going to tell a tax joke … but it didn’t add up.'],
    ['Meine Lieblingssportart? Tage zählen.', 'My favourite sport? Counting days.'],
    ['Ich habe einen Witz über Montag. Der kommt nicht gut an.', 'I have a joke about Mondays. It never goes down well.'],
    ['Warum bin ich so entspannt? Ich habe alle Tage im Blick.', 'Why am I so relaxed? I’ve got all my days covered.'],
    ['Der Weg vom Bett zum Schreibtisch ist mein kürzester Arbeitsweg.', 'The bed-to-desk trip is my shortest commute.'],
  ];
  let message = messages.greeting;
  const commentBag = [];
  let previousComment;
  let rotation;
  let intro;
  let writing;
  let textFade;
  let visible = false;
  function show(text, animate = true) {
    clearTimeout(writing);
    textFade?.cancel();
    message = text;
    const value = label(...message);
    accessible.textContent = value;
    speech.parentElement.dataset.line = value;
    speech.classList.remove('is-typing');
    if (!animate || motion.matches || document.hidden || !visible) {
      speech.textContent = value;
      return;
    }
    const letters = Array.from(value);
    speech.textContent = '';
    speech.classList.add('is-typing');
    textFade = speech.animate([{ opacity: .5 }, { opacity: 1 }], { duration: 200, easing: 'ease-out' });
    let index = 0;
    function write() {
      const char = letters[index++];
      speech.textContent += char;
      if (index < letters.length) writing = setTimeout(write, /[,.!?…]/.test(char) ? 145 : 37 + (index % 4) * 7);
      else speech.classList.remove('is-typing');
    }
    write();
  }
  function nextComment() {
    if (!commentBag.length) {
      commentBag.push(...comments);
      for (let index = commentBag.length - 1; index > 0; index--) {
        const other = Math.floor(Math.random() * (index + 1));
        [commentBag[index], commentBag[other]] = [commentBag[other], commentBag[index]];
      }
      const last = commentBag.length - 1;
      if (commentBag[last] === previousComment) {
        const other = Math.floor(Math.random() * last);
        [commentBag[last], commentBag[other]] = [commentBag[other], commentBag[last]];
      }
    }
    previousComment = commentBag.pop();
    return previousComment;
  }

  function displayTime() {
    const length = Array.from(label(...message)).length;
    // Allow time for typing and reading, scaled to the length of the displayed translation.
    return Math.max(8, Math.min(15, Math.round(5.4 + length * .16))) * 1000;
  }

  function scheduleComment() {
    clearTimeout(rotation);
    if (!visible || motion.matches || document.hidden || mascot.sleeping) return;
    rotation = setTimeout(() => {
      if (!visible || motion.matches || document.hidden || mascot.sleeping) return;
      show(nextComment());
      scheduleComment();
    }, displayTime());
  }

  let wokeAt = -Infinity;
  const mascot = new SteuertageMascot(host, {
    onSleep: () => {
      clearTimeout(rotation);
      show(messages.sleep);
    },
    onWake: () => {
      wokeAt = performance.now();
      show(messages.wake);
      scheduleComment();
    },
    playful: true,
    mobileExpressions: matchMedia('(max-width: 640px), (hover: none) and (pointer: coarse)'),
  });
  let started = false;
  host.addEventListener('berta-visibility', event => {
    visible = event.detail;
    if (!visible) {
      clearTimeout(intro);
      clearTimeout(rotation);
      show(message, false);
    } else if (!started) {
      intro = setTimeout(() => {
        started = true;
        if (mascot.target === 'clock') mascot.set('smile', 'check');
        if (message === messages.greeting) show(messages.greeting);
        scheduleComment();
      }, 430);
    } else {
      scheduleComment();
    }
  });
  if (motion.matches) mascot.set('smile', 'check');
  show(messages.greeting, false);
  let lastClick = -Infinity;
  host.addEventListener('click', () => {
    const now = performance.now();
    if (now - lastClick < 420 || now - wokeAt < 450) return;
    lastClick = now;
    if (mascot.target === 'clock') {
      mascot.set('smile', 'check');
      show(messages.help);
    } else {
      mascot.set('clock', 'check');
      show(messages.click);
    }
    scheduleComment();
  });
  document.addEventListener('steuertage-language', () => {
    show(message, false);
    scheduleComment();
  });
  motion.addEventListener('change', () => {
    if (motion.matches) show(message, false);
    scheduleComment();
  });
})();
