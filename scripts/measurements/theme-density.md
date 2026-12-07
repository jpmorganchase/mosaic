# Theme density during production hydration

Related to [#939](https://github.com/jpmorganchase/mosaic/issues/939).
This measures one density transition; it does not complete the broader runtime
styling investigation or remove Salt's runtime styles.

## Observed baseline and patch

Measured unchanged main `7d97877b7343673ac8ff8a35ce45b2b1345cf193` and this
patch with Node 24.22.3, Yarn 4.10.3, Next 16.4.6 and Playwright 1.65.0.
Browser versions were Chromium 158.0.8127.18, Firefox 159.0 and WebKit 27.2.
These are local observations, not performance guarantees.

On the committed `/mosaic` page, all three engines painted desktop density as
`low → touch → low` before the patch, and `low` throughout after it. Mobile
remained `touch`. Chromium exposed these layout-shift sums without recent input:

| Viewport width | Before               | After |
| -------------- | -------------------- | ----- |
| 375            | 0                    | 0     |
| 768            | 0                    | 0     |
| 1024           | 0.012664794921875002 | 0     |
| 1440           | 0.007850636574074074 | 0     |

Firefox and WebKit did not expose `layout-shift` performance entries. Their
frame-by-frame class/geometry observations are evidence of the density
transition, not measurements of zero CLS. Font loading finished before the
observed desktop transitions; the shifted elements included cards and header
controls. The Hero image's geometry was stable. Correlation alone does not
attribute every possible shift on other pages or networks.

The cause is the initially unresolved Salt breakpoint (`null`): treating it as
mobile briefly applies touch density on desktop. Waiting for a resolved
breakpoint avoids that change. Applying the resulting density in Salt's public
isomorphic layout effect prevents a painted default-low interval on mobile.
Server markup and the global mobile-view hook remain unchanged.

## Reproduce the committed-page observation

Run separately in the baseline checkout and the patched checkout. Use Node 24+
and the checked-in Yarn release. No cloud API credentials are needed.

```sh
yarn install --immutable
yarn build
yarn playwright install chromium firefox webkit
cd packages/site
MOSAIC_MODE=snapshot-file MOSAIC_SNAPSHOT_DIR=snapshots/latest NEXT_TELEMETRY_DISABLED=1 yarn build
MOSAIC_MODE=snapshot-file MOSAIC_SNAPSHOT_DIR=snapshots/latest NEXT_TELEMETRY_DISABLED=1 yarn start --hostname 127.0.0.1 --port 3000
```

With that production server running, execute the following from the repository
root in another terminal. This exact snippet was run against both revisions
(12 browser/viewport cases each). Set the URL to the port used by your server.
It records painted-frame density classes, main height, font state and available
layout-shift entries. Preserve `supported` when interpreting the results.

```sh
MOSAIC_MEASURE_URL=http://127.0.0.1:3000 node --input-type=module <<'JS'
import { chromium, firefox, webkit } from '@playwright/test';
const url = new URL('/mosaic', process.env.MOSAIC_MEASURE_URL).href;
const results = [];
for (const [engine, browserType] of Object.entries({ chromium, firefox, webkit })) {
  const browser = await browserType.launch({ headless: true });
  try {
    for (const width of [375, 768, 1024, 1440]) {
      const context = await browser.newContext({ viewport: { width, height: 1000 }, reducedMotion: 'reduce' });
      await context.addInitScript(() => {
        window.measurement = { frames: [], shifts: [], supported: PerformanceObserver.supportedEntryTypes };
        if (measurement.supported.includes('layout-shift')) {
          new PerformanceObserver(list => measurement.shifts.push(...list.getEntries().map(e => ({ value: e.value, recentInput: e.hadRecentInput })))).observe({ type: 'layout-shift', buffered: true });
        }
        const frame = () => {
          measurement.frames.push({ time: performance.now(), classes: document.documentElement.className, fonts: document.fonts.status, mainHeight: document.querySelector('main')?.getBoundingClientRect().height });
          if (measurement.frames.length < 180) requestAnimationFrame(frame);
        };
        requestAnimationFrame(frame);
      });
      try {
        const page = await context.newPage();
        const response = await page.goto(url, { waitUntil: 'load' });
        if (response.status() !== 200) throw new Error(`Unexpected HTTP ${response.status()}`);
        await page.waitForTimeout(1250);
        results.push({ engine, version: browser.version(), width, ...(await page.evaluate(() => measurement)) });
      } finally { await context.close(); }
    }
  } finally { await browser.close(); }
}
console.log(JSON.stringify(results, null, 2));
JS
```

## Wider fixture and limits

The baseline and final patch also ran 36 production-browser cases: two routes,
three engines, hydrated rendering at widths 375/768/1024/1440 and JavaScript-off
rendering at widths 375/1440. The second route used an ignored snapshot copy
containing responsive `Tiles`/`Cards`, `Grid`, a button and an inline host border;
the original `/mosaic` page supplied the Hero/image comparison. Snapshot fixtures
included their extensionless physical alias, as required by this baseline's
file loader. No application source was modified to inject instrumentation.

The isolated layout had no Chromium layout-shift entries. Its hydrated Salt
styles contained 194–217 CSSOM rules (53,255–56,149 rule characters), of which
125–138 exactly matched normalized rules in linked static CSS. This is a rule
comparison, not a compressed-byte saving estimate or proof that injection can be
removed safely. The patch does not remove that CSS.

All cases retained the host border. Additional final checks exercised the real
theme menu, persisted dark mode after reload, mobile/desktop resize density,
teal accent and keyboard access to the fixture button in each engine. Existing
unit tests retain nested-provider/Spinner identity and custom Cards breakpoint
coverage. JavaScript-off rendering uses the server's default light/low density;
it does not execute the viewport/theme preference script.

The browser instrumentation observes stylesheet insertion and samples frames;
it can affect timing. The runs use local fonts/assets, reduced motion and a
1,250 ms observation window. They do not establish slow-network, every dynamic
Salt component, every host override or universal first-paint behavior. The
fixture measurements use the reference workspace production template, not a
separate published-package installation.
