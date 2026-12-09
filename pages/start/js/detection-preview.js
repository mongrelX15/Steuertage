(() => {
  const section = document.querySelector('.detection-story');
  const pin = section.querySelector('.detection-pin');
  const steps = [...section.querySelectorAll('.detection-steps li')];
  const elapsed = section.querySelector('#detection-elapsed');
  const time = section.querySelector('#detection-time');
  const back = section.querySelector('#detection-back');
  const next = section.querySelector('#detection-next');
  const announcement = section.querySelector('#detection-announcement');
  const motion = window.SteuertageSite.motion;
  const shortViewport = matchMedia('(max-height: 650px)');
  const minutes = [0, 0, 0, 60, 120, 120];
  let step = -1;
  let progressBar = -1;
  let manual = false;
  let frame = 0;

  function paint(index, duration = minutes[index]) {
    if (duration !== progressBar) {
      progressBar = duration;
      elapsed.value = duration;
      time.textContent = Math.floor(duration / 60) + ':' + String(duration % 60).padStart(2, '0') + ' / 2 h';
    }
    if (index === step) return;
    step = index;
    section.dataset.phase = step;
    for (const [i, node] of steps.entries()) {
      if (i === step) node.setAttribute('aria-current', 'step');
      else node.removeAttribute('aria-current');
    }
    back.setAttribute('aria-disabled', String(step === 0));
    next.setAttribute('aria-disabled', String(step === steps.length - 1));
  }

  function scroll() {
    frame = 0;
    if (manual || motion.matches || shortViewport.matches || document.hidden) return;
    const travel = section.offsetHeight - pin.offsetHeight;
    if (travel <= 0) return;
    const start = section.getBoundingClientRect().top;
    const position = (pin.getBoundingClientRect().top - start) / travel;
    const phase = Math.max(0, Math.min(steps.length - 1, position * steps.length));
    const i = Math.floor(phase);
    const duration = i < 2 ? 0 : i >= 4 ? 120 : Math.floor((phase - 2) * 60);
    paint(i, duration);
  }

  function schedule() {
    if (!frame) frame = requestAnimationFrame(scroll);
  }

  function choose(direction) {
    const index = step + direction;
    if (index < 0 || index >= steps.length) return;
    manual = true;
    paint(index);
    announcement.textContent = steps[index].textContent;
  }

  back.addEventListener('click', () => choose(-1));
  next.addEventListener('click', () => choose(1));
  section.querySelector('.detection-controls').hidden = false;
  elapsed.hidden = false;
  section.classList.add('detection-enhanced');
  paint(0);
  new IntersectionObserver(([entry]) => {
    if (entry.isIntersecting) addEventListener('scroll', schedule, { passive: true });
    else {
      removeEventListener('scroll', schedule);
      if (!motion.matches && !shortViewport.matches) manual = false;
    }
    schedule();
  }).observe(section);
  addEventListener('resize', schedule);
  motion.addEventListener('change', schedule);
  document.addEventListener('visibilitychange', schedule);
})();
