// Original procedural watercolor. Everything is drawn on white, because the
// site multiplies the result into its paper background.
const W = 2400,
  H = 1840;
let seed = 20261228;
const rnd = () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const range = (a, b) => a + rnd() * (b - a);
const gauss = () => (rnd() + rnd() + rnd() + rnd() - 2) / 1.15;
const pick = (list) => list[Math.floor(rnd() * list.length)];
const lerp = (a, b, t) => a + (b - a) * t;

const lattice = Array.from({ length: 65536 }, rnd);
function noise(x, y) {
  const xi = Math.floor(x),
    yi = Math.floor(y),
    s = (t) => t * t * (3 - 2 * t),
    at = (i, j) => lattice[((i & 255) << 8) | (j & 255)],
    u = s(x - xi),
    v = s(y - yi);
  return lerp(
    lerp(at(xi, yi), at(xi + 1, yi), u),
    lerp(at(xi, yi + 1), at(xi + 1, yi + 1), u),
    v,
  );
}
const cloud = (x, y) =>
  noise(x, y) * 0.55 +
  noise(x * 2.3, y * 2.3) * 0.3 +
  noise(x * 5, y * 5) * 0.15;

const main = document.querySelector("canvas");
main.width = W;
main.height = H;
const page = main.getContext("2d");
page.fillStyle = "#fff";
page.fillRect(0, 0, W, H);

// Paint a layer separately so its edges wobble and its pigment settles.
function layer(draw, { filter = "none", alpha = 1, mode = "multiply" } = {}) {
  const canvas = new OffscreenCanvas(W, H);
  const c = canvas.getContext("2d");
  draw(c);
  page.save();
  page.globalCompositeOperation = mode;
  page.globalAlpha = alpha;
  page.filter = filter;
  page.drawImage(canvas, 0, 0);
  page.restore();
}

function roughen(points, amount, times) {
  for (let k = 0; k < times; k++) {
    const next = [];
    points.forEach(([x, y], i) => {
      const [a, b] = points[(i + 1) % points.length];
      const size = Math.hypot(a - x, b - y) * amount;
      next.push(
        [x, y],
        [(x + a) / 2 + gauss() * size, (y + b) / 2 + gauss() * size],
      );
    });
    points = next;
  }
  return points;
}
const trace = (c, points) => {
  c.beginPath();
  points.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y)));
  c.closePath();
};

// Many translucent, slightly different polygons bleed like a wet wash.
function wash(c, x, y, rx, ry, color, strength = 0.5, layers = 26) {
  const base = roughen(
    Array.from({ length: 11 }, (_, i) => {
      const a = (i / 11) * Math.PI * 2;
      return [
        x + Math.cos(a) * rx * range(0.8, 1.1),
        y + Math.sin(a) * ry * range(0.8, 1.1),
      ];
    }),
    0.34,
    2,
  );
  c.fillStyle = color;
  for (let i = 0; i < layers; i++) {
    c.globalAlpha = (strength / layers) * range(0.7, 1.6);
    trace(c, roughen(base, 0.42, 3));
    c.fill();
  }
  c.globalAlpha = 1;
}

function blossom(c, x, y, r) {
  const petals = 3 + Math.floor(rnd() * 3),
    turn = rnd() * 6.28;
  c.beginPath();
  for (let i = 0; i < petals; i++) {
    const a = turn + (i / petals) * 6.28 + range(-0.3, 0.3),
      d = r * range(0.4, 0.72);
    const px = x + Math.cos(a) * d,
      py = y + Math.sin(a) * d;
    c.moveTo(px, py);
    c.ellipse(px, py, r * range(0.42, 0.66), r * range(0.34, 0.54), a, 0, 6.29);
  }
  c.fill();
}

const pinks = [
  "#fbe1dc",
  "#f8cfcc",
  "#f2b8ba",
  "#e79ea7",
  "#d38593",
  "#b0667a",
  "#8a4f65",
];
const greens = [
  "#d3d8cc",
  "#aeb9ae",
  "#83958d",
  "#5d766f",
  "#41605a",
  "#2c4845",
  "#1f3533",
];
const tone = (list, t) =>
  list[
    Math.max(0, Math.min(list.length - 1, Math.round(t * (list.length - 1))))
  ];

// Foliage gets a soft wash, clustered blossoms, then flecks past the edge.
function foliage(
  c,
  puffs,
  colors,
  { density = 1, size = 1, fade = () => 1 } = {},
) {
  for (const [x, y, r, t] of puffs) {
    wash(c, x, y, r * 0.86, r * 0.72, tone(colors, t * 0.75), 0.5 * fade(x, y));
    wash(
      c,
      x + r * 0.15,
      y + r * 0.2,
      r * 0.5,
      r * 0.4,
      tone(colors, t * 0.9 + 0.06),
      0.34 * fade(x, y),
    );
  }
  for (const pass of [0, 1, 2]) {
    for (const [x, y, r, t] of puffs) {
      const count = Math.round(((r * r) / 95) * density * [1, 0.95, 0.5][pass]);
      for (let i = 0; i < count; i++) {
        const a = rnd() * 6.283,
          d = Math.pow(rnd(), 0.56) * r * 1.06;
        const px = x + Math.cos(a) * d * 1.08,
          py = y + Math.sin(a) * d * 0.86;
        const patch = cloud(px / 88 + 9, py / 88 + pass * 5);
        // Leave untouched paper between clusters.
        if (patch < 0.36 + (d / r) * 0.17) continue;
        const shade =
          t + (patch - 0.52) * 1.35 + ((py - y) / r) * 0.1 + gauss() * 0.13;
        c.fillStyle = tone(colors, shade - (pass === 2 ? 0 : 0.1));
        c.globalAlpha =
          [0.22, 0.4, 0.66][pass] * range(0.65, 1.2) * fade(px, py);
        blossom(c, px, py, [17, 10.5, 6.5][pass] * size * range(0.6, 1.35));
      }
    }
  }
  for (const [x, y, r, t] of puffs) {
    for (let i = 0; i < r / 9; i++) {
      const a = rnd() * 6.283,
        d = r * range(0.95, 1.45);
      c.fillStyle = tone(colors, t * 0.8 + gauss() * 0.2);
      c.globalAlpha = range(0.25, 0.75) * fade(x, y);
      c.beginPath();
      c.ellipse(
        x + Math.cos(a) * d,
        y + Math.sin(a) * d * 0.85,
        range(1.5, 7),
        range(1.5, 5),
        rnd() * 3,
        0,
        6.29,
      );
      c.fill();
    }
  }
  c.globalAlpha = 1;
}

// Lift ink back out with a leafy brush, so hard shapes sink into the planting.
function lift(c, spots) {
  c.save();
  c.globalCompositeOperation = "destination-out";
  c.fillStyle = "#000";
  for (const [x, y, rx, ry] of spots) {
    for (let i = 0; i < (rx * ry) / 26; i++) {
      const a = rnd() * 6.283,
        d = Math.pow(rnd(), 0.6);
      c.globalAlpha = range(0.35, 0.95) * (1 - d * 0.45);
      blossom(
        c,
        x + Math.cos(a) * d * rx,
        y + Math.sin(a) * d * ry,
        range(6, 17),
      );
    }
  }
  c.restore();
}

function spline(points, steps = 26) {
  const out = [];
  for (let i = 0; i < points.length - 1; i++) {
    const p = [
      points[i - 1] ?? points[i],
      points[i],
      points[i + 1],
      points[i + 2] ?? points[i + 1],
    ];
    for (let k = 0; k < steps; k++) {
      const t = k / steps;
      out.push(
        [0, 1].map(
          (n) =>
            0.5 *
            (2 * p[1][n] +
              (p[2][n] - p[0][n]) * t +
              (2 * p[0][n] - 5 * p[1][n] + 4 * p[2][n] - p[3][n]) * t * t +
              (3 * p[1][n] - p[0][n] - 3 * p[2][n] + p[3][n]) * t * t * t),
        ),
      );
    }
  }
  out.push(points.at(-1));
  return out;
}

const inks = ["#26201b", "#2f2822", "#3a3029", "#1e1a17"];
function limb(c, points, from, to, knots = 1) {
  const line = spline(points);
  const left = [],
    right = [],
    k = rnd() * 99;
  line.forEach(([x, y], i) => {
    const t = i / (line.length - 1),
      a = line[Math.min(i + 1, line.length - 1)],
      b = line[Math.max(i - 1, 0)],
      angle = Math.atan2(a[1] - b[1], a[0] - b[0]) + Math.PI / 2,
      width = lerp(from, to, Math.pow(t, 0.8)) / 2;
    const bump = (s) => width * (0.72 + knots * 0.62 * noise(i / 4.2 + s, k));
    const l = bump(3),
      r = bump(40);
    left.push([x + Math.cos(angle) * l, y + Math.sin(angle) * l]);
    right.unshift([x - Math.cos(angle) * r, y - Math.sin(angle) * r]);
  });
  c.fillStyle = pick(inks);
  c.globalAlpha = 0.95;
  trace(c, [...left, ...right]);
  c.fill();
  // Dry brush bark, lit from the upper left.
  if (from > 24) {
    c.save();
    c.clip();
    c.globalCompositeOperation = "source-atop";
    for (let i = 0; i < from * 7; i++) {
      const at = Math.floor(rnd() * (line.length - 9)),
        off = range(-0.5, 0.5),
        width = lerp(from, to, at / line.length);
      c.strokeStyle =
        off > 0.12
          ? pick(["#8f7b68", "#ab9680", "#6d5b4c"])
          : pick(["#141110", "#473a31"]);
      c.globalAlpha = range(0.2, 0.7);
      c.lineWidth = range(1, 4.5);
      c.beginPath();
      for (let j = 0; j < 8; j++) {
        const [x, y] = line[at + j],
          [nx, ny] = line[at + j + 1],
          angle = Math.atan2(ny - y, nx - x) - Math.PI / 2;
        const px = x + Math.cos(angle) * off * width + gauss() * 2,
          py = y + Math.sin(angle) * off * width + gauss() * 2;
        if (j) c.lineTo(px, py);
        else c.moveTo(px, py);
      }
      c.stroke();
    }
    c.restore();
  }
  c.globalAlpha = 1;
  return line;
}

// Angular twigs, the way old plum and cherry branches are drawn in ink.
const tips = [];
function twig(c, x, y, angle, length, width, depth, droop = 0.03) {
  c.strokeStyle = pick(inks);
  c.lineCap = "round";
  c.lineJoin = "round";
  c.globalAlpha = 0.9;
  const parts = 5;
  for (let i = 0; i < parts; i++) {
    const nx = x + Math.cos(angle) * (length / parts),
      ny = y + Math.sin(angle) * (length / parts);
    c.lineWidth = Math.max(1.3, width * (1 - (i / parts) * 0.6));
    c.beginPath();
    c.moveTo(x, y);
    c.lineTo(nx, ny);
    c.stroke();
    x = nx;
    y = ny;
    angle += range(-0.38, 0.38) + droop;
    if (depth && rnd() < 0.62)
      twig(
        c,
        x,
        y,
        angle + pick([-1, 1]) * range(0.45, 1.05),
        length * range(0.4, 0.68),
        width * 0.52,
        depth - 1,
        droop,
      );
    tips.push([x, y, depth]);
  }
  c.globalAlpha = 1;
}
function sprout(
  c,
  line,
  { every = 9, start = 0.15, length = 130, width = 6, depth = 2, bias = 0 },
) {
  for (
    let i = Math.floor(line.length * start);
    i < line.length - 1;
    i += every
  ) {
    const [x, y] = line[i],
      [nx, ny] = line[i + 1];
    const along = Math.atan2(ny - y, nx - x);
    twig(
      c,
      x,
      y,
      along + pick([-1, 1]) * range(0.5, 1.15) + bias,
      length * range(0.6, 1.25),
      width,
      depth,
    );
  }
}

function pagoda(c, x, base, s) {
  const ink = "#2a2723";
  const roof = (y, w, h, lift) => {
    const g = c.createLinearGradient(x - w, y - h, x + w, y);
    g.addColorStop(0, "#5c564c");
    g.addColorStop(0.35, "#2c2925");
    g.addColorStop(1, "#1d1b19");
    c.fillStyle = g;
    c.beginPath();
    c.moveTo(x - w * 0.24, y - h);
    c.quadraticCurveTo(x - w * 0.42, y - h * 0.24, x - w * 1.05, y - lift);
    c.quadraticCurveTo(x - w * 1.0, y + h * 0.02, x - w * 0.8, y + h * 0.1);
    c.quadraticCurveTo(x, y + h * 0.3, x + w * 0.8, y + h * 0.1);
    c.quadraticCurveTo(x + w * 1.0, y + h * 0.02, x + w * 1.05, y - lift);
    c.quadraticCurveTo(x + w * 0.42, y - h * 0.24, x + w * 0.24, y - h);
    c.closePath();
    c.fill();
    c.strokeStyle = "#a99f8b";
    c.lineWidth = 1.6 * s;
    for (let i = -9; i <= 9; i++) {
      const t = i / 9;
      c.globalAlpha = 0.22 + rnd() * 0.2;
      c.beginPath();
      c.moveTo(x + t * w * 0.22, y - h * 0.96);
      c.quadraticCurveTo(
        x + t * w * 0.42,
        y - h * 0.25,
        x + t * w * 0.86,
        y + h * 0.06 + (1 - t * t) * h * 0.1,
      );
      c.stroke();
    }
    c.globalAlpha = 1;
  };
  const walls = (y, w, h) => {
    c.fillStyle = "#b9a98e";
    c.fillRect(x - w, y - h, w * 2, h);
    c.fillStyle = "#6d5d4a";
    c.globalAlpha = 0.55;
    c.fillRect(x + w * 0.1, y - h, w * 0.9, h);
    c.globalAlpha = 1;
    c.fillStyle = ink;
    c.fillRect(x - w, y - h, w * 2, h * 0.2);
    for (let i = 0; i <= 6; i++)
      c.fillRect(x - w + (i / 6) * w * 2 - 3 * s, y - h, 6 * s, h);
    for (let i = 0; i < 6; i++)
      if (i !== 0 && i !== 5)
        c.fillRect(
          x - w + ((i + 0.24) / 6) * w * 2,
          y - h * 0.68,
          w * 0.17,
          h * 0.55,
        );
    // Balcony.
    c.fillRect(x - w * 1.24, y - h * 0.34, w * 2.48, 4.5 * s);
    c.fillRect(x - w * 1.24, y - h * 0.16, w * 2.48, 3 * s);
    c.fillRect(x - w * 1.3, y - 7 * s, w * 2.6, 9 * s);
    for (let i = 0; i <= 14; i++)
      c.fillRect(
        x - w * 1.24 + (i / 14) * w * 2.44,
        y - h * 0.36,
        3.4 * s,
        h * 0.36,
      );
  };
  let y = base;
  c.fillStyle = "#4a453c";
  c.fillRect(x - 128 * s, y, 256 * s, 20 * s);
  for (const [w, wall, r, h] of [
    [92, 88, 196, 84],
    [74, 74, 164, 74],
    [57, 62, 132, 66],
  ]) {
    walls(y, w * s, wall * s);
    y -= wall * s;
    roof(y + 10 * s, r * s, h * s, 26 * s);
    y -= h * 0.8 * s;
  }
  c.fillStyle = ink;
  c.fillRect(x - 3.4 * s, y - 168 * s, 6.8 * s, 178 * s);
  c.fillRect(x - 19 * s, y - 8 * s, 38 * s, 14 * s);
  for (let i = 0; i < 8; i++) {
    c.beginPath();
    c.ellipse(
      x,
      y - 24 * s - i * 14.5 * s,
      (16 - i * 1.35) * s,
      4.2 * s,
      0,
      0,
      6.29,
    );
    c.fill();
  }
  c.beginPath();
  c.ellipse(x, y - 156 * s, 6 * s, 10 * s, 0, 0, 6.29);
  c.fill();
}

const deck = (t) => [lerp(1010, 1990, t), 1478 - Math.sin(t * Math.PI) * 158];
function bridge(c) {
  const band = (top, bottom, color) => {
    c.fillStyle = color;
    c.beginPath();
    for (let i = 0; i <= 60; i++)
      c.lineTo(deck(i / 60)[0], deck(i / 60)[1] + top);
    for (let i = 60; i >= 0; i--)
      c.lineTo(deck(i / 60)[0], deck(i / 60)[1] + bottom);
    c.fill();
  };
  // Shadowed soffit with an open arch.
  c.fillStyle = "#37332d";
  c.beginPath();
  for (let i = 0; i <= 60; i++) c.lineTo(...deck(i / 60));
  c.lineTo(1990, 1580);
  c.lineTo(1850, 1580);
  c.bezierCurveTo(1760, 1380, 1240, 1380, 1150, 1580);
  c.lineTo(1010, 1580);
  c.fill();
  band(-5, 20, "#1f1c19");
  band(-14, -5, "#75695a");
  band(-56, -48, "#2a2622");
  band(-98, -85, "#231f1c");
  for (let i = 0; i <= 10; i++) {
    const [x, y] = deck(i / 10);
    const tall = i % 2 === 0;
    c.fillStyle = tall ? "#1d1a17" : "#2e2924";
    const w = tall ? 21 : 11;
    c.fillRect(x - w / 2, y - (tall ? 122 : 92), w, tall ? 142 : 100);
    if (tall) {
      c.beginPath();
      c.ellipse(x, y - 126, 14, 11, 0, 0, 6.29);
      c.fill();
      c.fillStyle = "#8d7e6b";
      c.globalAlpha = 0.55;
      c.fillRect(x - w / 2 + 2, y - 114, 4, 128);
      c.globalAlpha = 1;
    }
  }
}

// ---- Composition, back to front ----
const low = (x, y) => Math.max(0, Math.min(1, (1760 - y) / 330));
layer(
  (c) => {
    // Mist, far hills and warm ground.
    for (const [x, y, rx, ry, color, s] of [
      [1500, 1130, 620, 170, "#e6dfca", 0.8],
      [1750, 1010, 380, 120, "#dcd8c6", 0.7],
      [1560, 1270, 560, 150, "#cfc8ae", 0.7],
      [900, 1330, 640, 190, "#cbd0c0", 0.6],
      [2150, 1290, 380, 200, "#cbbfa6", 0.6],
      [560, 1180, 420, 220, "#dfe0d3", 0.55],
      [1950, 860, 230, 70, "#e9e6da", 0.8],
      [1320, 700, 420, 260, "#fbe6e0", 0.7],
    ])
      wash(c, x, y, rx, ry, color, s, 30);
  },
  { filter: "blur(9px) url(#pigment)" },
);

layer(
  (c) => {
    // Hazy trees beyond the water.
    foliage(
      c,
      [
        [1480, 1210, 130, 0.12],
        [1640, 1250, 120, 0.2],
        [1340, 1230, 120, 0.18],
        [1990, 1270, 110, 0.2],
      ],
      ["#e3ddc8", "#d2ccb4", "#b8b69e", "#99a08c", "#7f8b7c"],
      { size: 1.2 },
    );
  },
  { filter: "blur(1.6px) url(#pigment)", alpha: 0.85 },
);

layer(
  (c) => {
    const trunk = limb(
      c,
      [
        [2390, 1500],
        [2330, 1330],
        [2350, 1180],
        [2280, 1030],
        [2300, 880],
      ],
      34,
      8,
    );
    sprout(c, trunk, { every: 8, length: 170, width: 7, depth: 2, bias: -0.1 });
    lift(c, [[2370, 1480, 80, 60]]);
  },
  { filter: "url(#rough)", alpha: 0.8 },
);
layer(
  (c) =>
    foliage(
      c,
      [
        [2300, 800, 130, 0.2],
        [2390, 900, 160, 0.42],
        [2200, 960, 150, 0.24],
        [2340, 1060, 180, 0.3],
        [2180, 1140, 150, 0.2],
        [2390, 1210, 150, 0.42],
        [2240, 1260, 130, 0.35],
      ],
      pinks,
    ),
  { filter: "url(#pigment)", alpha: 0.95 },
);

layer(
  (c) => {
    pagoda(c, 1925, 1345, 0.98);
    lift(c, [
      [1800, 1370, 60, 26],
      [2050, 1366, 60, 30],
      [1925, 1378, 190, 22],
    ]);
  },
  { filter: "url(#rough) url(#dry)" },
);

// Back canopy sits behind the trunk.
layer(
  (c) =>
    foliage(
      c,
      [
        [1090, 190, 170, 0.5],
        [1270, 270, 170, 0.3],
        [930, 330, 180, 0.46],
        [1110, 420, 210, 0.24],
        [860, 560, 220, 0.4],
        [640, 700, 180, 0.42],
        [500, 840, 150, 0.3],
        [1040, 700, 220, 0.22],
        [760, 860, 210, 0.26],
        [1290, 880, 190, 0.2],
        [1430, 1010, 190, 0.22],
        [1190, 1070, 210, 0.24],
        [980, 1000, 180, 0.2],
      ],
      pinks,
    ),
  { filter: "url(#pigment)", alpha: 0.95 },
);

layer(
  (c) =>
    foliage(
      c,
      [
        [230, 1130, 120, 0.42],
        [170, 1250, 100, 0.28],
        [390, 1090, 130, 0.45],
        [350, 1260, 170, 0.6],
        [560, 1130, 170, 0.62],
        [690, 1240, 180, 0.72],
        [520, 1360, 190, 0.66],
        [290, 1420, 150, 0.32],
        [160, 1480, 120, 0.14],
        [820, 1390, 170, 0.62],
        [950, 1300, 130, 0.4],
      ],
      greens,
      { size: 1.15, fade: low },
    ),
  { filter: "url(#pigment)" },
);

layer(
  (c) => {
    const trunk = limb(
      c,
      [
        [905, 1500],
        [868, 1420],
        [812, 1290],
        [806, 1160],
        [890, 1030],
        [1010, 930],
        [1118, 818],
        [1150, 680],
        [1222, 560],
        [1350, 500],
        [1470, 446],
        [1540, 350],
        [1622, 262],
      ],
      104,
      15,
      1.1,
    );
    limb(
      c,
      [
        [960, 1500],
        [930, 1400],
        [905, 1290],
        [920, 1170],
        [950, 1010],
      ],
      44,
      30,
      1,
    );
    const reach = limb(
      c,
      [
        [1462, 446],
        [1590, 462],
        [1690, 532],
        [1820, 560],
        [1960, 640],
      ],
      32,
      6,
    );
    const mid = limb(
      c,
      [
        [1168, 640],
        [1290, 706],
        [1430, 716],
        [1560, 790],
        [1700, 806],
        [1830, 880],
      ],
      36,
      6,
    );
    const west = limb(
      c,
      [
        [1090, 846],
        [1010, 730],
        [920, 690],
        [860, 590],
        [760, 560],
      ],
      38,
      7,
    );
    const north = limb(
      c,
      [
        [1230, 556],
        [1170, 450],
        [1190, 340],
        [1110, 240],
      ],
      30,
      6,
    );
    const south = limb(
      c,
      [
        [960, 990],
        [1080, 1010],
        [1200, 960],
        [1330, 980],
      ],
      26,
      5,
    );
    sprout(c, trunk, {
      every: 13,
      start: 0.42,
      length: 150,
      width: 9,
      depth: 2,
    });
    for (const line of [reach, mid])
      sprout(c, line, {
        every: 7,
        length: 130,
        width: 6,
        depth: 2,
        bias: 0.12,
      });
    for (const line of [west, north, south])
      sprout(c, line, {
        every: 8,
        length: 135,
        width: 6,
        depth: 2,
        bias: -0.08,
      });
    // Bare shrubs in the lower left.
    for (const [x, y] of [
      [610, 1560],
      [470, 1560],
      [720, 1580],
    ])
      for (let i = 0; i < 4; i++)
        twig(c, x + range(-30, 30), y, -1.57 + range(-0.5, 0.5), 260, 7, 2, 0);
    lift(c, [
      [600, 1580, 280, 74],
      [905, 1530, 130, 50],
    ]);
  },
  { filter: "url(#rough)" },
);

// Blossom in front of the ink, thickest on the outer branches.
layer(
  (c) => {
    foliage(
      c,
      [
        [1080, 200, 130, 0.72],
        [980, 300, 110, 0.8],
        [850, 500, 150, 0.86],
        [700, 640, 160, 0.92],
        [600, 740, 120, 0.74],
        [1260, 330, 110, 0.4],
        [1040, 540, 120, 0.42],
        [960, 800, 140, 0.34],
        [1240, 800, 110, 0.32],
        [1100, 960, 130, 0.36],
        [1350, 1080, 140, 0.32],
        [800, 940, 130, 0.4],
      ],
      pinks,
      { density: 0.62, size: 0.92 },
    );
    for (const [x, y] of tips) {
      if (x < 1180 || x > 2010 || y > 960 || y < 200) continue;
      if (rnd() < 0.36) continue;
      for (let i = 0; i < 3; i++) {
        c.fillStyle = tone(pinks, range(0.12, 0.7));
        c.globalAlpha = range(0.5, 0.95);
        blossom(c, x + gauss() * 17, y + gauss() * 14, range(4.5, 12));
      }
    }
  },
  { filter: "url(#pigment)" },
);

layer(
  (c) => {
    bridge(c);
    lift(c, [
      [1030, 1550, 120, 74],
      [1120, 1590, 90, 40],
      [1000, 1460, 34, 56],
      [1960, 1550, 130, 74],
      [1860, 1596, 80, 34],
      [1996, 1450, 34, 70],
    ]);
  },
  { filter: "url(#rough) url(#dry)" },
);

// Banks, shrubs and a reflection that dissolves into bare paper.
layer(
  (c) => {
    for (const [x, y, rx, ry, color, s] of [
      [1500, 1610, 420, 40, "#8b9489", 0.6],
      [1480, 1660, 520, 46, "#b5b9aa", 0.6],
      [1000, 1590, 330, 60, "#6f8078", 0.6],
      [2140, 1590, 330, 70, "#6b776d", 0.6],
      [1900, 1680, 460, 50, "#cdccbd", 0.6],
      [760, 1650, 420, 60, "#bfc8bb", 0.6],
      [1500, 1560, 330, 26, "#4c5650", 0.45],
    ])
      wash(c, x, y, rx, ry, color, s, 26);
  },
  { filter: "blur(5px) url(#pigment)" },
);
layer(
  (c) => {
    foliage(
      c,
      [
        [1020, 1490, 130, 0.78],
        [1130, 1560, 110, 0.72],
        [880, 1560, 140, 0.7],
        [2060, 1520, 130, 0.72],
        [2210, 1520, 150, 0.8],
        [2370, 1500, 150, 0.7],
        [2130, 1600, 120, 0.6],
        [2330, 1620, 140, 0.55],
      ],
      greens,
      { fade: low },
    );
    foliage(
      c,
      [
        [960, 1440, 120, 0.42],
        [1080, 1470, 90, 0.5],
        [830, 1480, 90, 0.44],
        [760, 1420, 80, 0.36],
        [2040, 1420, 105, 0.46],
        [2160, 1390, 120, 0.42],
        [2290, 1400, 130, 0.52],
        [2390, 1350, 110, 0.46],
        [2230, 1500, 100, 0.5],
      ],
      pinks,
      { density: 0.95, size: 0.95 },
    );
  },
  { filter: "url(#pigment)" },
);

// Loose petals and spatter around the crown.
layer((c) => {
  for (let i = 0; i < 90; i++) {
    const a = range(2.4, 5.2),
      d = range(560, 900);
    c.fillStyle = tone(pinks, range(0.2, 0.85));
    c.globalAlpha = range(0.3, 0.8);
    c.beginPath();
    c.ellipse(
      1080 + Math.cos(a) * d * 0.98,
      800 + Math.sin(a) * d * 0.84,
      range(2, 10),
      range(2, 7),
      rnd() * 3,
      0,
      6.29,
    );
    c.fill();
  }
});
document.body.dataset.ready = "true";
