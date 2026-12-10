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
    content: [[101,124,108,124,115,124],[139,124,146,124,153,124],[112,148,127,167,142,148]],
    curious: [[107,112,107,121,107,130],[148,120,148,125,148,130],[118,149,130,165,141,148]],
    pondering: [[105,117,105,124,105,130],[141,119,141,125,141,130],[113,154,123,149,133,153]],
    happy: [[99,123,108,108,117,123],[137,123,146,108,155,123],[105,144,127,177,149,144]],
    sad: [[108,121,108,127,108,133],[146,121,146,127,146,133],[115,158,127,141,139,158]],
    tired: [[101,124,108,130,115,124],[139,124,146,130,153,124],[121,151,127,159,133,151]],
    sleep: [[101,125,108,125,115,125],[139,125,146,125,153,125],[121,152,127,165,133,152]],
  };
  const slim = new Set(['blink', 'approve', 'content', 'happy', 'tired', 'sleep']);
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
  const pointOnCurve = (start, control, end) => (start + 2 * control + end) / 4;
  const mix = (a, b, t) => a + (b - a) * t;
  const smooth = t => t * t * (3 - 2 * t);
  const clamp = t => Math.max(0, Math.min(1, t));

  const expressions = ['smile', 'happy', 'curious', 'surprise', 'wink', 'content', 'pondering'];
  const randomDelay = (min, max) => mix(min, max, Math.random());

  class SteuertageMascot {
    constructor(host, { onSleep = () => {}, onWake = () => {}, playful = false, passive = false, mobileExpressions = null } = {}) {
      this.host = host;
      this.onSleep = onSleep;
      this.onWake = onWake;
      this.playful = playful;
      this.mobileExpressions = mobileExpressions;
      this.passive = passive;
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
          <circle class="mascot-disc" cx="127" cy="137" r="58" fill="#ffc400"/>
          <g data-face fill="none" stroke="#19181a" stroke-linecap="round" stroke-linejoin="round"><path/><path/><path/></g>
          <g data-status transform="translate(198 200)" fill="none" stroke="#ffb400" stroke-width="4.5" stroke-linecap="round" stroke-linejoin="round"></g>
        </g>
        <g class="mascot-zzz">
          <g class="sleep-letter" style="--delay:0s"><text x="151" y="72" style="font-size:16px">Z</text></g>
          <g class="sleep-letter" style="--delay:1.6s"><text x="176" y="67" style="font-size:21px">Z</text></g>
          <g class="sleep-letter" style="--delay:3.2s"><text x="196" y="61" style="font-size:26px">Z</text></g>
        </g>
      </svg>`;
      this.gazeX = 0;
      this.gazeY = 0;
      this.disc = host.querySelector('.mascot-disc');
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
      if (this.passive) return;
      for (const event of ['pointermove', 'scroll', 'pointerdown', 'keydown', 'touchstart', 'click']) {
        window.addEventListener(event, () => this.activity(), { passive: true });
      }
      window.addEventListener('pointermove', event => {
        if (event.pointerType === 'touch' || this.paused || this.spinning || this.sleeping || this.target === 'clock') return;
        const bounds = host.getBoundingClientRect();
        const centerX = bounds.left + bounds.width / 2;
        const centerY = bounds.top + bounds.height / 2;
        const x = (event.clientX - centerX) / Math.max(centerX, innerWidth - centerX, 1);
        const y = (event.clientY - centerY) / Math.max(centerY, innerHeight - centerY, 1);
        this.setGaze(clamp((x + 1) / 2) * 2 - 1, clamp((y + 1) / 2) * 2 - 1);
      });
      document.documentElement.addEventListener('pointerleave', () => {
        this.setGaze();
      });
    }

    get paused() { return !this.visible || document.hidden || this.motion.matches; }

    updateVisibility() {
      this.host.classList.toggle('is-paused', this.paused);
      this.host.dispatchEvent(new CustomEvent('berta-visibility', { detail: !this.paused }));
      clearTimeout(this.idleTimer);
      if (this.paused) {
        this.idlePausedAt ??= performance.now();
        if (this.motion.matches && (this.autoLogo || this.expressionEnd)) {
          this.resetIdleEffects();
          this.render(...this.desired);
        }
        this.setGaze();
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
        if (this.idlePausedAt != null) {
          const elapsed = performance.now() - this.idlePausedAt;
          for (const deadline of ['nextBlink', 'nextExpression', 'nextLogo', 'expressionEnd', 'logoEnd']) {
            if (this[deadline]) this[deadline] += elapsed;
          }
          this.idlePausedAt = null;
        }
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
      this.resetIdleEffects();
      this.host.classList.remove('is-sleeping');
      this.resetSleep = setTimeout(() => this.host.classList.remove('has-sleep-effects'), 340);
      this.render(...this.desired);
      this.onWake();
      this.scheduleIdle();
    }

    resetIdleEffects() {
      const now = performance.now();
      this.autoLogo = this.logoEnd = this.expressionEnd = null;
      this.nextLogo = this.playful && !this.mobileExpressions?.matches ? now + randomDelay(20000, 45000) : Infinity;
      this.nextExpression = this.playful ? now + (this.mobileExpressions?.matches ? randomDelay(4200, 6500) : randomDelay(5500, 9500)) : Infinity;
      this.nextBlink = now + 5100;
    }

    scheduleIdle() {
      clearTimeout(this.idleTimer);
      if (this.passive || this.paused || this.sleeping || this.desired[0] === 'clock') return;
      const sleepAt = this.lastActivity + 20000;
      const tiredAt = !this.autoLogo && this.target !== 'tired' ? this.lastActivity + 16500 : Infinity;
      const nextEffect = this.autoLogo ? (this.logoEnd || Infinity)
        : this.transition || this.target === 'tired' ? Infinity
        : this.expressionEnd || Math.min(this.nextBlink, this.nextExpression, this.nextLogo);
      this.idleTimer = setTimeout(() => this.idle(), Math.max(30, Math.min(sleepAt, tiredAt, nextEffect) - performance.now()));
    }

    idle() {
      if (this.paused || this.sleeping || this.desired[0] === 'clock') return;
      const now = performance.now();
      const elapsed = now - this.lastActivity;
      if (elapsed >= 20000) {
        this.resetIdleEffects();
        this.sleeping = true;
        clearTimeout(this.resetSleep);
        this.host.classList.add('is-sleeping', 'has-sleep-effects');
        this.render('sleep', this.desired[1]);
        this.onSleep();
        return;
      }
      if (this.autoLogo) {
        if (this.logoEnd && now >= this.logoEnd) {
          this.logoEnd = null;
          this.autoLogo = 'returning';
          this.render(...this.desired);
        }
      } else if (elapsed >= 16500) {
        if (this.target !== 'tired') {
          this.expressionEnd = null;
          this.render('tired', this.desired[1]);
        }
      } else if (!this.transition) {
        if (this.expressionEnd && now >= this.expressionEnd) {
          this.expressionEnd = null;
          if (this.mobileExpressions?.matches) this.setGaze();
          this.render(...this.desired);
        } else if (!this.expressionEnd && now >= this.nextLogo) {
          this.autoLogo = 'entering';
          this.render('clock', this.desired[1]);
        } else if (!this.expressionEnd && now >= this.nextExpression) {
          const moods = this.mobileExpressions?.matches ? ['wink', 'smile', 'curious', 'content'] : expressions;
          const choices = moods.filter(mood => mood !== this.lastExpression);
          const mood = choices[Math.floor(Math.random() * choices.length)];
          this.lastExpression = mood;
          this.nextExpression = now + randomDelay(6500, 12000);
          this.expressionEnd = now + (mood === 'wink' || mood === 'content' ? 850 : 1500);
          this.render(mood, this.desired[1]);
          if (this.mobileExpressions?.matches && mood === 'curious') {
            this.setGaze(randomDelay(.16, .28) * (Math.random() < .5 ? -1 : 1), -.07);
          }
        } else if (!this.expressionEnd && now >= this.nextBlink) {
          this.nextBlink = now + randomDelay(5100, 7500);
          this.expressionEnd = now + 255;
          this.render('blink', this.desired[1]);
        }
      }
      this.scheduleIdle();
    }

    react(mood) {
      if (this.paused || this.sleeping || this.spinning || this.autoLogo) return;
      this.expressionEnd = performance.now() + 850;
      this.render(mood, this.desired[1]);
      this.scheduleIdle();
    }

    set(mood, status) {
      this.desired = [mood, status];
      this.resetIdleEffects();
      this.activity();
      this.render(mood, status);
      this.scheduleIdle();
    }

    setGaze(x = 0, y = 0) {
      cancelAnimationFrame(this.gazeFrame);
      const fromX = this.gazeX;
      const fromY = this.gazeY;
      if (this.paused || (x === fromX && y === fromY)) {
        this.gazeX = x;
        this.gazeY = y;
        this.draw();
        return;
      }

      const duration = x === 0 && y === 0 ? 260 : 180;
      const start = performance.now();
      const step = now => {
        const progress = clamp((now - start) / duration);
        const eased = 1 - (1 - progress) ** 3;
        this.gazeX = mix(fromX, x, eased);
        this.gazeY = mix(fromY, y, eased);
        this.draw();
        if (progress < 1) this.gazeFrame = requestAnimationFrame(step);
      };
      this.gazeFrame = requestAnimationFrame(step);
    }

    draw() {
      const x = this.gazeX;
      const y = this.gazeY;
      const yaw = x * 42 * Math.PI / 180;
      const pitch = y * 28 * Math.PI / 180;
      const cosYaw = Math.cos(yaw);
      const sinYaw = Math.sin(yaw);
      const cosPitch = Math.cos(pitch);
      const sinPitch = Math.sin(pitch);
      const shiftX = x * 2.6;
      const shiftY = y * 1.8;
      this.disc.setAttribute('transform', `translate(${shiftX} ${shiftY})`);
      this.face.setAttribute('transform', `rotate(${this.angle} 127 137)`);

      // Lift each point of the original Bézier onto the same sphere before rotating it.
      const rotatePoint = (px, py) => {
        const u = px - 127;
        const v = py - 137;
        const depth = Math.sqrt(Math.max(0, 58 ** 2 - u ** 2 - v ** 2));
        const turnedDepth = depth * cosYaw - u * sinYaw;
        return [127 + u * cosYaw + depth * sinYaw + shiftX,
          137 + v * cosPitch + turnedDepth * sinPitch + shiftY,
          turnedDepth * cosPitch - v * sinPitch];
      };

      this.paths.forEach((path, index) => {
        const [sx,sy,cx,cy,ex,ey] = this.coords[index];
        let width = this.widths[index];
        let d = `M${sx} ${sy}Q${cx} ${cy} ${ex} ${ey}`;
        if (x || y) {
          const point = t => {
            const i = 1 - t;
            return rotatePoint(i * i * sx + 2 * i * t * cx + t * t * ex,
              i * i * sy + 2 * i * t * cy + t * t * ey);
          };
          let [leftX, leftY] = point(0);
          d = `M${leftX} ${leftY}`;
          // Four short quadratic segments capture curvature through the turn.
          for (let segment = 0; segment < 4; segment++) {
            const [mx, my] = point((segment + .5) / 4);
            const [rightX, rightY] = point((segment + 1) / 4);
            d += `Q${2 * mx - (leftX + rightX) / 2} ${2 * my - (leftY + rightY) / 2} ${rightX} ${rightY}`;
            leftX = rightX;
            leftY = rightY;
          }
          // Modulate stroke thickness by the change in depth of the surface normal.
          const neutralDepth = Math.sqrt(58 ** 2 - (pointOnCurve(sx, cx, ex) - 127) ** 2
            - (pointOnCurve(sy, cy, ey) - 137) ** 2);
          width *= Math.max(.28, Math.min(1.12, point(.5)[2] / neutralDepth));
        }
        path.setAttribute('d', d);
        path.setAttribute('stroke-width', width);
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
      this.spinning = false;
      this.draw();
      if (this.autoLogo === 'entering') {
        this.autoLogo = 'holding';
        this.logoEnd = performance.now() + randomDelay(3000, 5000);
      } else if (this.autoLogo === 'returning') {
        this.resetIdleEffects();
      }
      this.scheduleIdle();
    }

    render(mood, status) {
      this.symbol(status);
      if (this.target === mood) return;
      cancelAnimationFrame(this.frame);
      if (mood === 'clock' || mood === 'tired' || mood === 'sleep') this.setGaze();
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
      this.spinning = spin;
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
