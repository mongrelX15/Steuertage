(() => {
  const section = document.querySelector('#calendar');
  const calendar = section.querySelector('.calendar-demo');
  const motion = window.SteuertageSite.motion;
  let frame = 0;
  let visible = false;

  function paint() {
    frame = 0;
    const top = calendar.getBoundingClientRect().top / window.innerHeight;
    calendar.dataset.build = motion.matches || top < .38 ? 2 : top < .66 ? 1 : 0;
  }

  function schedule() {
    if (!frame) frame = requestAnimationFrame(paint);
  }

  const ping = document.querySelector('.ping-demo');
  new IntersectionObserver(([entry]) => {
    if (visible === entry.isIntersecting) return;
    visible = entry.isIntersecting;
    if (visible) addEventListener('scroll', schedule, { passive: true });
    else removeEventListener('scroll', schedule);
    schedule();
  }).observe(section);
  const pingObserver = new IntersectionObserver(([entry]) => {
    ping.classList.toggle('is-visible', entry.isIntersecting);
  });
  pingObserver.observe(ping);
  addEventListener('resize', schedule);
  motion.addEventListener('change', schedule);
  document.addEventListener('visibilitychange', () => {
    ping.classList.toggle('is-hidden', document.hidden);
    if (!document.hidden) schedule();
  });
  paint();
})();
