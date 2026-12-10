const assert = require("node:assert/strict");
const { join } = require("node:path");
const test = require("node:test");
const { chromium, devices } = require("playwright");

const pages = join(__dirname, "../pages");
const base = "https://steuertage.test/Steuertage/";
const sizes = [["desktop", { viewport: { width: 1360, height: 940 } }], ["mobile", devices["iPhone 13"]]];

for (const [label, options] of sizes) {
  for (const [name, path] of [["home", "index.html"], ["advisor", "setup.html"]]) {
    test("sleep letters rise on " + name + " (" + label + ")", async () => {
      const executablePath = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH;
      const browser = await chromium.launch(executablePath ? { executablePath } : {});
      try {
        const page = await browser.newPage(options);
        await page.route(base + "**", route => {
          const path = new URL(route.request().url()).pathname.split("/Steuertage/")[1];
          return route.fulfill({ path: join(pages, path) });
        });
        await page.clock.install();
        await page.goto(base + path);
        await page.clock.runFor(22200);
        const mascot = page.locator("#mascot");
        assert.ok(await mascot.evaluate(node => node.classList.contains("is-sleeping")));
        const samples = await mascot.locator(".sleep-letter").evaluateAll(letters => letters.map(letter => {
          const [animation] = letter.getAnimations();
          if (!animation) return null;
          const state = animation.playState;
          const { delay, duration, iterations } = animation.effect.getTiming();
          const scale = letter.ownerSVGElement.getBoundingClientRect().width / 256;
          animation.pause();
          function sample(at, cycle = 0) {
            animation.currentTime = delay + (cycle + at) * duration;
            const bounds = letter.querySelector("text").getBoundingClientRect();
            const parent = letter.ownerSVGElement.getBoundingClientRect();
            return { x: (bounds.x - parent.x) / scale, y: (bounds.y - parent.y) / scale,
              opacity: Number(getComputedStyle(letter).opacity) };
          }
          return { state, iterations, start: sample(.22), end: sample(.72), exit: sample(.99), next: sample(.22, 1) };
        }));
        assert.equal(samples.length, 3);
        for (const sample of samples) {
          assert.ok(sample, "missing sleep animation");
          assert.equal(sample.state, "running");
          assert.equal(sample.iterations, Infinity);
          assert.ok(sample.start.y < 80 && sample.exit.y > -3, "letter must remain inside the SVG near the head");
          assert.ok(sample.start.y - sample.end.y > 10 && sample.end.y - sample.exit.y > 1, "letter must visibly rise");
          assert.ok(sample.end.x > sample.start.x && sample.end.x - sample.start.x < 6, "small sideways drift");
          assert.ok(sample.start.opacity > sample.end.opacity && sample.exit.opacity < .1, "letter fades as it rises");
          assert.ok(Math.abs(sample.next.y - sample.start.y) < 1, "motion repeats");
        }
        await page.keyboard.press("Tab");
        await page.clock.runFor(450);
        assert.equal(await mascot.locator(".sleep-letter").first().evaluate(n => n.getAnimations().length), 0);
        await page.emulateMedia({ reducedMotion: "reduce" });
        await page.reload();
        await page.clock.runFor(22200);
        assert.equal(await mascot.locator(".sleep-letter").first().evaluate(n => n.getAnimations().length), 0);
        if (name === "home") assert.equal(await page.locator(".setup-berta.is-sleeping").count(), 0);
      } finally {
        await browser.close();
      }
    });
  }
}
