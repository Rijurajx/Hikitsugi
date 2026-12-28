import { chromium } from "playwright";
import fs from "node:fs";
import { pathToFileURL } from "node:url";

// Regenerate the committed scene with node apps/web/art/render.ts
const browser = await chromium.launch(
  process.env.CI ? {} : { channel: "chrome" },
);
try {
  const page = await browser.newPage();
  page.on("pageerror", (error) => {
    throw error;
  });
  await page.goto(pathToFileURL("apps/web/art/index.html").href);
  await page.waitForSelector("body[data-ready]", { timeout: 60000 });
  for (const width of [2400, 1200]) {
    const url = await page.evaluate((width) => {
      const source = document.querySelector("canvas")!;
      const copy = document.createElement("canvas");
      copy.width = width;
      copy.height = Math.round((width / source.width) * source.height);
      const context = copy.getContext("2d")!;
      context.imageSmoothingQuality = "high";
      context.drawImage(source, 0, 0, copy.width, copy.height);
      return copy.toDataURL("image/webp", 0.8);
    }, width);
    const body = Buffer.from(url.split(",")[1], "base64");
    fs.writeFileSync(`apps/web/art/sakura-${width}.webp`, body);
    console.log(width, body.length);
  }
} finally {
  await browser.close();
}
