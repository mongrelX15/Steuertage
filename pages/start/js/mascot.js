(() => {
  const svgNS = 'http://www.w3.org/2000/svg';
  const face = {
    clock: [[127,101,127,110,127,119],[127,119,127,128,127,137],[127,137,140,146,153,155]],
    smile: [[108,118,108,124,108,130],[146,118,146,124,146,130],[109,146,127,172,145,146]],
    attentive: [[107,115,107,122,107,129],[147,115,147,122,147,129],[119,156,127,164,135,156]],
    blink: [[101,124,108,124,115,124],[139,124,146,124,153,124],[109,146,127,172,145,146]],
    think: [[108,115,108,121,108,127],[146,119,146,125,146,131],[123,155,134,148,143,153]],
    approve: [[101,125,108,115,115,125],[139,125,146,115,153,125],[109,146,127,174,145,146]],
    surprise: [[108,111,108,119,108,127],[146,111,146,119,146,127],[121,150,127,172,133,150]],
    wink: [[101,125,108,116,115,125],[146,118,146,124,146,130],[109,146,127,172,145,146]],
    happy: [[99,123,108,108,117,123],[137,123,146,108,155,123],[105,144,127,177,149,144]],
    sad: [[108,121,108,127,108,133],[146,121,146,127,146,133],[115,158,127,141,139,158]],
    tired: [[101,124,108,130,115,124],[139,124,146,130,153,124],[121,151,127,159,133,151]],
    sleep: [[101,125,108,125,115,125],[139,125,146,125,153,125],[121,152,127,165,133,152]],
  };
  const slim = new Set(['blink', 'approve', 'happy', 'tired', 'sleep']);
  const icons = {
    check: '<path d="M-23 1l14 15 33-32" stroke-width="15"/>',
    question: '<path d="M-12 -8a12 12 0 1 1 18 10q-6 3-6 8M0 19v1"/>',
    wait: '<path d="M-13 -19H13M-13 19H13M-10 -19v5q0 6 10 14 10 8 10 14v5M10 -19v5Q10 -8 0 0q-10 8-10 14v5"/><path d="M-7 14H7L0 6Z" fill="#ffc400" stroke="none"/>',
    error: '<path d="M-13 -13l26 26m0-26l-26 26" stroke="#ff625b" stroke-width="8"/>',
    flag: '<path d="M-15 19v-37m0 1c10-8 22 5 31-2v22c-9 7-21-6-31 2"/><path d="M-14-17l8-2v8l-8 2zm8 6 8 2v8l-8-2zm8-6 8 2v8l-8-2zm8 10 6-2v8l-6 2z" fill="#ffc400" stroke="none"/>',
    progress: '<rect x="-19" y="-9" width="38" height="18" rx="8"/><rect x="-14" y="-4" width="19" height="8" rx="4" fill="#ffc400" stroke="none"/>',
  };
  for (const number of [1, 2, 3]) {
    icons['count' + number] = '<text y="13" text-anchor="middle" fill="#ffc400" stroke="none" font-size="35" font-weight="800">' + number + '</text>';
  }
  const mix = (a, b, t) => a + (b - a) * t;
  const smooth = t => t * t * (3 - 2 * t);
  const clamp = t => Math.max(0, Math.min(1, t));

  class SteuertageMascot {
    constructor(host, { onSleep = () => {}, onWake = () => {}, playful = false } = {}) {
      this.host = host;
      this.onSleep = onSleep;
      this.onWake = onWake;
      this.playful = playful;
      this.motion = window.SteuertageSite.motion;
      this.visible = false;
      this.sleeping = false;
      this.desired = ['clock', 'check'];
      this.target = 'clock';
      this.coords = face.clock;
      this.widths = [13.5, 13.5, 13.5];
      this.angle = 0;
      this.lastActivity = performance.now();
      host.innerHTML = `<svg class="mascot-svg" viewBox="0 -3 256 260" aria-hidden="true">
        <g class="mascot-body">
          <g fill="#19181a" stroke="#fff" stroke-width="6.5" stroke-linejoin="round">
            <path d="M64 61V45Q64 8 99 8h56q36 0 36 37v16h-27V44q0-6-7-6H99q-8 0-8 7v16Z"/>
            <rect x="7" y="106" width="240" height="137" rx="33"/>
            <path d="M58 142H42Q3 142 3 107V96Q3 58 45 58h164q43 0 43 38v11q0 34-40 35h-18"/>
          </g>
          <circle cx="127" cy="137" r="58" fill="#ffc400"/>
          <g data-face fill="none" stroke="#19181a" stroke-linecap="round" stroke-linejoin="round"><path/><path/><path/></g>
          <g data-status transform="translate(198 200)" fill="none" stroke="#ffb400" stroke-width="4.5" stroke-linecap="round" stroke-linejoin="round"></g>
        </g>
        <g class="mascot-zzz"><text x="116" y="123" style="--delay:0s">Z</text><text x="122" y="123" style="--delay:1.3s">Z</text><text x="128" y="123" style="--delay:2.6s">Z</text></g>
      </svg>`;
      this.face = host.querySelector('[data-face]');
      this.paths = [...this.face.children];
      this.status = host.querySelector('[data-status]');
      this.draw();
      this.symbol('check');
      if ('IntersectionObserver' in window) {
        new IntersectionObserver(([entry]) => {
          this.visible = entry.isIntersecting;
          this.updateVisibility();
        }).observe(host);
      } else {
        this.visible = true;
        this.updateVisibility();
      }
      document.addEventListener('visibilitychange', () => this.updateVisibility());
      this.motion.addEventListener('change', () => this.updateVisibility());
      for (const event of ['pointermove', 'scroll', 'pointerdown', 'keydown', 'touchstart', 'click']) {
        window.addEventListener(event, () => this.activity(), { passive: true });
      }
      host.addEventListener('pointermove', event => {
        if (event.pointerType === 'touch' || this.paused || this.transition || this.sleeping || this.target === 'clock') return;
        const bounds = host.getBoundingClientRect();
        this.look = [mix(-4, 4, clamp((event.clientX - bounds.left) / bounds.width)),
          mix(-3, 3, clamp((event.clientY - bounds.top) / bounds.height))];
        this.draw();
      });
      host.addEventListener('pointerleave', () => {
        if (!this.look) return;
        this.look = null;
        this.draw();
      });
    }

    get paused() { return !this.visible || document.hidden || this.motion.matches; }

    updateVisibility() {
      this.host.classList.toggle('is-paused', this.paused);
      this.host.dispatchEvent(new CustomEvent('berta-visibility', { detail: !this.paused }));
      clearTimeout(this.idleTimer);
      if (this.paused) {
        if (this.transition) {
          if (this.motion.matches) this.finish();
          else {
            cancelAnimationFrame(this.frame);
            this.suspendedAt ??= performance.now();
          }
        }
        this.status.querySelectorAll('[data-icon]').forEach(icon => icon.getAnimations().forEach(animation => animation.finish()));
        if (this.motion.matches && this.sleeping) this.activity();
      } else {
        if (this.transition && this.suspendedAt != null) {
          this.startedAt += performance.now() - this.suspendedAt;
          this.suspendedAt = null;
          this.frame = requestAnimationFrame(this.tick);
        }
        this.lastActivity = performance.now();
        this.scheduleIdle();
      }
    }

    activity() {
      this.lastActivity = performance.now();
      if (!this.sleeping) {
        if (this.target === 'tired') this.render(...this.desired);
        return;
      }
      this.sleeping = false;
      this.host.classList.remove('is-sleeping');
      this.resetSleep = setTimeout(() => this.host.classList.remove('has-sleep-effects'), 340);
      this.render(...this.desired);
      this.onWake();
      this.scheduleIdle();
    }

    scheduleIdle() {
      clearTimeout(this.idleTimer);
      if (this.paused || this.sleeping) return;
      const now = performance.now();
      const sleepAt = this.lastActivity + 20000;
      const blinkAt = this.nextBlink || now + 5100;
      const tiredAt = this.playful && this.target !== 'tired' ? this.lastActivity + 16500 : Infinity;
      this.nextBlink = blinkAt;
      this.idleTimer = setTimeout(() => this.idle(), Math.max(30, Math.min(sleepAt, blinkAt, tiredAt) - now));
    }

    idle() {
      if (this.paused || this.sleeping) return;
      const now = performance.now();
      if (now - this.lastActivity >= 19980 && this.desired[0] !== 'clock') {
        this.sleeping = true;
        clearTimeout(this.resetSleep);
        this.host.classList.add('is-sleeping', 'has-sleep-effects');
        this.render('sleep', this.desired[1]);
        this.onSleep();
        return;
      }
      if (this.playful && now - this.lastActivity >= 16480 && this.target !== 'clock') {
        this.render('tired', this.desired[1]);
      }
      if (now >= this.nextBlink - 20) {
        this.nextBlink = now + (this.playful ? 6200 : 8100);
        if (!this.transition && ['smile', 'attentive', 'happy'].includes(this.target)) this.react('blink', 255);
      }
      if (this.desired[0] !== 'clock') this.scheduleIdle();
    }

    react(mood, duration = 760) {
      if (this.sleeping || this.motion.matches) return;
      clearTimeout(this.reaction);
      this.render(mood, this.desired[1]);
      this.reaction = setTimeout(() => {
        if (!this.sleeping) this.render(...this.desired);
      }, duration);
    }

    set(mood, status) {
      clearTimeout(this.reaction);
      this.desired = [mood, status];
      this.activity();
      this.render(mood, status);
      this.scheduleIdle();
    }

    draw() {
      this.face.setAttribute('transform', 'rotate(' + this.angle + ' 127 137)');
      this.paths.forEach((path, index) => {
        const [sx,sy,cx,cy,ex,ey] = this.coords[index].map((value, dimension) =>
          value + (index < 2 && this.look ? this.look[dimension % 2] : 0));
        path.setAttribute('d', `M${sx} ${sy}Q${cx} ${cy} ${ex} ${ey}`);
        path.setAttribute('stroke-width', this.widths[index]);
      });
    }

    symbol(id) {
      if (this.statusId === id) return;
      this.statusId = id;
      const previous = this.status.lastElementChild;
      for (const stale of [...this.status.children]) if (stale !== previous) stale.remove();
      const next = document.createElementNS(svgNS, 'g');
      next.dataset.icon = id;
      next.innerHTML = icons[id] ?? icons.check;
      this.status.append(next);
      if (!previous) return;
      if (this.paused) {
        previous.remove();
        return;
      }
      previous.getAnimations().forEach(animation => animation.cancel());
      previous.animate([{ opacity: 1, transform: 'scale(1)' }, { opacity: 0, transform: 'scale(.75) rotate(12deg)' }],
        { duration: 230, fill: 'forwards' }).onfinish = () => previous.remove();
      next.animate([{ opacity: 0, transform: 'scale(.78) rotate(-12deg)' }, { opacity: 1, transform: 'scale(1)' }],
        { duration: 340, easing: 'ease-out' });
    }

    finish() {
      cancelAnimationFrame(this.frame);
      this.coords = face[this.target];
      this.widths = this.targetWidths;
      this.angle = 0;
      this.transition = false;
      this.suspendedAt = null;
      this.draw();
    }

    render(mood, status) {
      this.symbol(status);
      if (this.target === mood) return;
      cancelAnimationFrame(this.frame);
      this.look = null;
      const from = this.coords;
      const widths = this.widths;
      const initial = this.angle;
      const spin = (this.target === 'clock') !== (mood === 'clock') || initial > 0;
      const end = initial + (spin ? 360 - initial % 360 : 0);
      this.target = mood;
      this.targetWidths = mood === 'clock' ? [13.5, 13.5, 13.5] : slim.has(mood) ? [6, 6, 6] : [9, 9, 6];
      if (this.paused) {
        this.finish();
        return;
      }
      this.transition = true;
      this.startedAt = performance.now();
      this.suspendedAt = null;
      const duration = spin ? 2050 : mood === 'blink' ? 120 : 360;
      this.tick = now => {
        const t = clamp((now - this.startedAt) / duration);
        if (this.paused) {
          this.suspendedAt ??= performance.now();
          return;
        }
        if (t === 1) {
          this.finish();
          return;
        }
        const drift = smooth(t);
        const morph = spin ? smooth(clamp((drift - .08) / .84)) : drift;
        this.angle = mix(initial, end, drift);
        this.coords = from.map((line, i) => line.map((value, j) => mix(value, face[mood][i][j], morph)));
        this.widths = widths.map((value, i) => mix(value, this.targetWidths[i], morph));
        this.draw();
        this.frame = requestAnimationFrame(this.tick);
      };
      this.frame = requestAnimationFrame(this.tick);
    }
  }

  window.SteuertageMascot = SteuertageMascot;
})();
