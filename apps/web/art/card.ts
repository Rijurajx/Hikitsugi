import { chromium } from "playwright";
import fs from "node:fs";

// The picture shown when someone shares a link. Regenerate it with
// node apps/web/art/card.ts, which needs Chrome.
const data = (file: string, type: string) =>
  `data:${type};base64,${fs.readFileSync(file).toString("base64")}`;
const font = (name: string) =>
  `node_modules/@fontsource-variable/${name}-latin-wght-normal.woff2`;
const browser = await chromium.launch({ channel: "chrome" });
try {
  const page = await browser.newPage({
    viewport: { width: 1200, height: 630 },
  });
  await page.setContent(`<style>
@font-face { font-family: Playfair; font-weight: 400 900; src: url(${data(font("playfair-display/files/playfair-display"), "font/woff2")}) }
@font-face { font-family: Inter; font-weight: 100 900; src: url(${data(font("inter/files/inter"), "font/woff2")}) }
body { margin: 0; height: 630px; overflow: hidden; position: relative; color: #3a322b; background: #f5f0de url(${data("apps/web/paper.svg", "image/svg+xml")}) }
img { position: absolute; width: 800px; right: -40px; bottom: -36px; mix-blend-mode: multiply }
div { position: absolute; left: 72px; top: 76px; width: 640px }
h1 { font: 600 76px/1 Playfair; text-transform: uppercase; margin: 0 0 36px; letter-spacing: -0.02em }
h2 { font: 600 45px/1.18 Playfair; margin: 0 0 26px; width: 520px }
p { font: 500 24px/1.5 Inter; color: #5f554b; margin: 0; width: 400px }
</style><img src="${data("apps/web/art/sakura-2400.webp", "image/webp")}"><div><h1>Hikitsugi</h1><h2>Switch coding agents without starting over.</h2><p>Local memory that flags a decision when the code behind it changes.</p></div>`);
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({
    path: "apps/web/art/card.jpg",
    type: "jpeg",
    quality: 88,
  });
} finally {
  await browser.close();
}
