(() => {
  const calendar = document.querySelector('.calendar-demo');
  const days = [...calendar.querySelectorAll('td[data-kind]')];
  const appearance = document.querySelector('.ha-preview');
  const ping = document.querySelector('.ping-demo');
  const { motion } = window.SteuertageSite;
  const berta = new SteuertageMascot(document.querySelector('.setup-berta'), { passive: true });
  berta.set('smile', 'check');

  const visible = new Set();
  let frame = 0;
  let previousCount = days.length;
  const clamp = value => Math.max(0, Math.min(1, value));

  function paint() {
    frame = 0;
    if (document.hidden) return;
    const top = calendar.getBoundingClientRect().top / innerHeight;
    const progress = motion.matches ? 1 : clamp((.91 - top) / .56);
    const count = Math.min(days.length, Math.floor(progress * (days.length + 1)));
    for (let i = Math.min(previousCount, count); i < Math.max(previousCount, count); i++) {
      days[i].classList.toggle('is-unfilled', i >= count);
    }
    previousCount = count;
    const previewTop = appearance.getBoundingClientRect().top / innerHeight;
    appearance.dataset.previewTheme = !motion.matches && previewTop < .48 ? 'dark' : 'light';
  }

  function schedule() {
    if (!frame) frame = requestAnimationFrame(paint);
  }

  const observer = new IntersectionObserver(entries => {
    for (const { target, isIntersecting } of entries) {
      if (target === ping) {
        ping.classList.toggle('is-visible', isIntersecting);
      } else if (isIntersecting) {
        visible.add(target);
      } else {
        visible.delete(target);
      }
    }
    if (visible.size) addEventListener('scroll', schedule, { passive: true });
    else removeEventListener('scroll', schedule);
    schedule();
  });
  for (const element of [calendar, appearance, ping]) observer.observe(element);
  addEventListener('resize', schedule);
  motion.addEventListener('change', schedule);
  document.addEventListener('visibilitychange', () => {
    ping.classList.toggle('is-hidden', document.hidden);
    if (!document.hidden) schedule();
  });
  paint();
})();
