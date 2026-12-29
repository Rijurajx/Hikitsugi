async function copy(button, text) {
  try {
    await navigator.clipboard.writeText(text);
    button.textContent = "Copied";
  } catch {
    button.textContent = "Select text";
  }
  setTimeout(() => (button.textContent = "Copy"), 1800);
}
for (const button of document.querySelectorAll("[data-copy]"))
  button.onclick = () =>
    copy(button, button.parentElement.querySelector("code").textContent);
for (const block of document.querySelectorAll("pre code")) {
  const frame = document.createElement("div");
  frame.className = "code";
  const button = document.createElement("button");
  button.textContent = "Copy";
  button.onclick = () => copy(button, block.textContent);
  block.parentElement.replaceWith(frame);
  frame.append(block.parentElement, button);
}

const steps = [...document.querySelectorAll("[data-step]")];
function show() {
  const step = Number(location.hash.split("step-")[1]) || 0;
  steps.forEach((el, i) => (el.hidden = i !== step));
  const active = steps[step] || steps[0];
  if (active) {
    active.hidden = false;
    active.querySelector(".primary").focus({ preventScroll: true });
  }
}
if (steps.length) {
  document.querySelectorAll("[data-next]").forEach(
    (el) =>
      (el.onclick = () => {
        const url = "#step-" + el.dataset.next;
        history.pushState(null, "", url);
        show();
      }),
  );
  window.onhashchange = window.onpopstate = show;
  if (location.hash.startsWith("#step-")) show();
}

// Petals leave the painted crown, ride a shared breeze and cross the page.
const canvas = document.querySelector("#petals");
const scene = document.querySelector(".scene");
const still = matchMedia("(prefers-reduced-motion: reduce)");
const motion = document.querySelector("#motion");
const between = (a, b) => a + Math.random() * (b - a);
const context = canvas.getContext("2d");
const sprites = ["#f6c5c4", "#efa6ad", "#e58f9b", "#d57a8b"].map((color) => {
  const sprite = document.createElement("canvas");
  sprite.width = sprite.height = 64;
  const c = sprite.getContext("2d");
  c.translate(32, 32);
  const fill = c.createLinearGradient(0, -26, 0, 26);
  fill.addColorStop(0, color + "b8");
  fill.addColorStop(0.65, color);
  fill.addColorStop(1, "#bd6177");
  c.fillStyle = fill;
  c.beginPath();
  c.moveTo(0, 26);
  c.bezierCurveTo(-22, 12, -20, -18, -5, -26);
  c.lineTo(0, -20);
  c.lineTo(5, -26);
  c.bezierCurveTo(20, -18, 22, 12, 0, 26);
  c.fill();
  return sprite;
});
let width, height, petals, frame, last, scrolled;
let pointer = { x: -999, y: -999, vx: 0 };

function place(petal, scattered) {
  const box = scene?.getBoundingClientRect();
  petal.depth = between(0.55, 1.15);
  petal.size = between(8, 17) * petal.depth;
  petal.sprite = sprites[Math.floor(Math.random() * sprites.length)];
  petal.phase = between(0, 6.28);
  petal.spin = between(0.5, 1.5) * (Math.random() < 0.5 ? -1 : 1);
  petal.turn = between(0, 6.28);
  petal.fall = between(26, 50) * petal.depth;
  petal.age = 0;
  // Start in the blossom when it is on screen, otherwise above the page.
  const inBlossom = box && box.top < height * 0.8 && box.bottom > height * 0.35;
  if (inBlossom) {
    petal.x = box.left + box.width * between(0.22, 0.98);
    petal.y = box.top + box.height * between(0.08, 0.46);
  } else {
    petal.x = between(width * 0.15, width * 1.2);
    petal.y = -20;
  }
  if (scattered) {
    const lead = between(0, 9);
    petal.x -= lead * between(16, 42);
    petal.y += lead * petal.fall;
    petal.age = 2;
    if (!inBlossom) petal.y = between(0, height);
  }
  return petal;
}
function resize() {
  const ratio = Math.min(devicePixelRatio || 1, 2);
  width = innerWidth;
  height = innerHeight;
  canvas.width = width * ratio;
  canvas.height = height * ratio;
  context.setTransform(ratio, 0, 0, ratio, 0, 0);
  petals = Array.from({ length: width < 700 ? 18 : 42 }, () => place({}, true));
}
function draw(now) {
  frame = requestAnimationFrame(draw);
  const step = Math.min((now - last) / 1000, 0.05);
  last = now;
  const t = now / 1000;
  const shift = scrollY - scrolled;
  scrolled = scrollY;
  const breeze = -32 - 16 * Math.sin(t * 0.23) - 11 * Math.sin(t * 0.61 + 1.7);
  pointer.vx *= 0.94;
  context.clearRect(0, 0, width, height);
  for (const p of petals) {
    p.age += step;
    const sway = Math.sin(t * 1.15 * p.spin + p.phase);
    const near = Math.max(
      0,
      1 - Math.hypot(p.x - pointer.x, p.y - pointer.y) / 150,
    );
    p.x += (breeze * p.depth + sway * 24 + near * pointer.vx * 9) * step;
    p.y += (p.fall + Math.cos(t * 1.7 + p.phase) * 13 - near * 24) * step;
    p.y -= shift * p.depth;
    p.turn += p.spin * step * 0.9;
    if (p.y > height + 24 || p.x < -24 || p.y < -height * 0.6) place(p);
    context.save();
    context.globalAlpha = Math.min(1, p.age / 1.1) * (0.5 + p.depth * 0.4);
    context.translate(p.x, p.y);
    context.rotate(p.turn + sway * 0.5);
    // Narrowing the sprite reads as a petal tumbling edge-on.
    context.scale(
      0.28 + 0.72 * Math.abs(Math.cos(t * 0.9 * p.spin + p.phase)),
      1,
    );
    context.drawImage(p.sprite, -p.size / 2, -p.size / 2, p.size, p.size);
    context.restore();
  }
}
function play() {
  cancelAnimationFrame(frame);
  const paused = localStorage.petals === "paused";
  motion.textContent = paused ? "Let petals fall" : "Pause petals";
  if (paused || still.matches || document.hidden) {
    if (paused) context.clearRect(0, 0, width, height);
    return;
  }
  last = performance.now();
  scrolled = scrollY;
  frame = requestAnimationFrame(draw);
}
motion.onclick = () => {
  localStorage.petals = localStorage.petals === "paused" ? "" : "paused";
  play();
};
addEventListener(
  "pointermove",
  (event) => {
    pointer = {
      x: event.clientX,
      y: event.clientY,
      vx: Math.max(-60, Math.min(60, pointer.vx + event.movementX)),
    };
  },
  { passive: true },
);
addEventListener("resize", () => {
  if (innerWidth !== width) resize();
});
document.addEventListener("visibilitychange", play);
still.addEventListener("change", play);
resize();
play();
