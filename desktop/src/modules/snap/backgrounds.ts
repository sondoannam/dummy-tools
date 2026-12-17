/**
 * Backgrounds behind the window. Scenes are drawn as SVG from a fixed seed, so they are
 * sharp at any size, need no image files and look the same in the preview and the export.
 */

export interface Background {
  id: string;
  title: string;
  kind: "scene" | "gradient" | "solid" | "none";
  /** SVG elements that fill a w by h box. `uid` keeps gradient ids unique on the page. */
  draw: (w: number, h: number, uid: string) => string;
}

function rng(seed: number) {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** A skyline by midpoint displacement, closed along the bottom edge. */
function ridge(w: number, h: number, base: number, amp: number, seed: number, rough = 0.55) {
  const rand = rng(seed);
  const n = 64;
  const ys = new Array<number>(n + 1).fill(0);
  ys[0] = (rand() - 0.5) * amp;
  ys[n] = (rand() - 0.5) * amp;
  let step = n;
  let spread = amp;
  while (step > 1) {
    const half = step / 2;
    for (let i = half; i < n; i += step) {
      ys[i] = (ys[i - half] + ys[i + half]) / 2 + (rand() - 0.5) * spread;
    }
    spread *= rough;
    step = half;
  }
  const pts = ys.map((y, i) => `${((i / n) * w).toFixed(1)},${(base + y).toFixed(1)}`);
  return `M0,${h} L${pts.join(" L")} L${w},${h} Z`;
}

/** Soft rolling hills: a few sine waves added together. */
function hills(w: number, h: number, base: number, amp: number, seed: number) {
  const rand = rng(seed);
  const waves = [0, 1, 2].map(() => ({ f: 0.5 + rand() * 2.2, p: rand() * Math.PI * 2 }));
  const pts: string[] = [];
  for (let i = 0; i <= 48; i++) {
    const x = (i / 48) * w;
    const y =
      base +
      waves.reduce((sum, wv, k) => sum + Math.sin((x / w) * Math.PI * wv.f + wv.p) / (k + 1), 0) *
        amp *
        0.55;
    pts.push(`${x.toFixed(1)},${y.toFixed(1)}`);
  }
  return `M0,${h} L${pts.join(" L")} L${w},${h} Z`;
}

function sky(uid: string, stops: string[], w: number, h: number, angle: "v" | "d" = "v") {
  const id = `${uid}-sky`;
  const [x2, y2] = angle === "v" ? ["0", "1"] : ["1", "1"];
  const s = stops
    .map((c, i) => `<stop offset="${(i / (stops.length - 1)).toFixed(2)}" stop-color="${c}"/>`)
    .join("");
  return `<defs><linearGradient id="${id}" x1="0" y1="0" x2="${x2}" y2="${y2}">${s}</linearGradient></defs><rect width="${w}" height="${h}" fill="url(#${id})"/>`;
}

function pines(w: number, h: number, base: number, size: number, color: string, seed: number) {
  const rand = rng(seed);
  let out = "";
  let x = -size * rand();
  while (x < w + size) {
    const th = size * (0.7 + rand() * 0.7);
    const tw = th * 0.42;
    const y = base + (rand() - 0.5) * size * 0.35;
    out += `<path d="M${x.toFixed(1)},${(y - th).toFixed(1)} L${(x + tw / 2).toFixed(1)},${y.toFixed(1)} L${(x - tw / 2).toFixed(1)},${y.toFixed(1)} Z" fill="${color}"/>`;
    x += tw * (0.45 + rand() * 0.5);
  }
  return `${out}<rect x="0" y="${base - 1}" width="${w}" height="${h - base + 1}" fill="${color}"/>`;
}

function stars(w: number, h: number, count: number, seed: number) {
  const rand = rng(seed);
  let out = "";
  for (let i = 0; i < count; i++) {
    const r = rand() < 0.1 ? 1.4 : 0.8;
    out += `<circle cx="${(rand() * w).toFixed(1)}" cy="${(rand() * h).toFixed(1)}" r="${r}" fill="#fff" opacity="${(0.35 + rand() * 0.6).toFixed(2)}"/>`;
  }
  return out;
}

export const BACKGROUNDS: Background[] = [
  {
    id: "ridge",
    title: "Ridge at dawn",
    kind: "scene",
    draw: (w, h, uid) =>
      sky(uid, ["#2b2d6e", "#8a4f9e", "#f08a6b", "#ffc98b"], w, h) +
      `<circle cx="${w * 0.72}" cy="${h * 0.56}" r="${Math.min(w, h) * 0.09}" fill="#fff1c9" opacity="0.92"/>` +
      `<path d="${ridge(w, h, h * 0.55, h * 0.3, 11)}" fill="#a3597f" opacity="0.75"/>` +
      `<path d="${ridge(w, h, h * 0.66, h * 0.26, 23)}" fill="#6d3f73"/>` +
      `<path d="${ridge(w, h, h * 0.78, h * 0.22, 37)}" fill="#432a59"/>` +
      `<path d="${ridge(w, h, h * 0.9, h * 0.14, 41)}" fill="#24183a"/>`,
  },
  {
    id: "night-sea",
    title: "Night sea",
    kind: "scene",
    draw: (w, h, uid) =>
      sky(uid, ["#05081a", "#0d1b3d", "#1d3a6b"], w, h) +
      stars(w, h * 0.55, Math.round((w * h) / 9000), 7) +
      `<circle cx="${w * 0.24}" cy="${h * 0.24}" r="${Math.min(w, h) * 0.07}" fill="#f3efe0"/>` +
      `<rect x="${w * 0.24 - 2}" y="${h * 0.6}" width="4" height="${h * 0.4}" fill="#f3efe0" opacity="0.18"/>` +
      `<path d="${hills(w, h, h * 0.6, h * 0.03, 3)}" fill="#14305e"/>` +
      `<path d="${hills(w, h, h * 0.7, h * 0.04, 5)}" fill="#0f2650"/>` +
      `<path d="${hills(w, h, h * 0.82, h * 0.05, 8)}" fill="#0a1c3e"/>` +
      `<path d="${hills(w, h, h * 0.93, h * 0.05, 13)}" fill="#06122a"/>`,
  },
  {
    id: "pines",
    title: "Misty pines",
    kind: "scene",
    draw: (w, h, uid) =>
      sky(uid, ["#dfe9e2", "#b9cfc2", "#8fb09e"], w, h) +
      `<circle cx="${w * 0.3}" cy="${h * 0.3}" r="${Math.min(w, h) * 0.1}" fill="#f6f4e8" opacity="0.85"/>` +
      `<path d="${ridge(w, h, h * 0.5, h * 0.22, 5)}" fill="#9fbcaa"/>` +
      pines(w, h, h * 0.7, h * 0.22, "#6f9583", 17) +
      pines(w, h, h * 0.85, h * 0.3, "#3f6b59", 29) +
      pines(w, h, h * 1.02, h * 0.38, "#1f3f33", 31),
  },
  {
    id: "dunes",
    title: "Dunes",
    kind: "scene",
    draw: (w, h, uid) =>
      sky(uid, ["#f9e3c4", "#f6c79b", "#ec9f74"], w, h) +
      `<circle cx="${w * 0.62}" cy="${h * 0.34}" r="${Math.min(w, h) * 0.12}" fill="#fff4dd"/>` +
      `<path d="${hills(w, h, h * 0.58, h * 0.12, 21)}" fill="#e7a978"/>` +
      `<path d="${hills(w, h, h * 0.7, h * 0.14, 34)}" fill="#d98b5b"/>` +
      `<path d="${hills(w, h, h * 0.82, h * 0.12, 55)}" fill="#c26f45"/>` +
      `<path d="${hills(w, h, h * 0.94, h * 0.1, 89)}" fill="#9c5233"/>`,
  },
  {
    id: "aurora",
    title: "Aurora",
    kind: "scene",
    draw: (w, h, uid) =>
      sky(uid, ["#030b16", "#0a1d2c", "#122f3a"], w, h) +
      stars(w, h * 0.6, Math.round((w * h) / 12000), 19) +
      `<defs><filter id="${uid}-glow" x="-20%" y="-50%" width="140%" height="200%"><feGaussianBlur stdDeviation="${Math.max(w, h) * 0.025}"/></filter></defs>` +
      `<g filter="url(#${uid}-glow)" opacity="0.85">` +
      `<path d="M${-w * 0.1},${h * 0.42} C${w * 0.2},${h * 0.12} ${w * 0.45},${h * 0.5} ${w * 0.7},${h * 0.2} S${w * 1.05},${h * 0.18} ${w * 1.1},${h * 0.3}" stroke="#3ef0a8" stroke-width="${h * 0.09}" fill="none"/>` +
      `<path d="M${-w * 0.1},${h * 0.32} C${w * 0.25},${h * 0.05} ${w * 0.5},${h * 0.36} ${w * 0.8},${h * 0.1}" stroke="#7a5cff" stroke-width="${h * 0.06}" fill="none" opacity="0.7"/>` +
      `</g>` +
      `<path d="${ridge(w, h, h * 0.74, h * 0.28, 71, 0.6)}" fill="#c9d6df"/>` +
      `<path d="${ridge(w, h, h * 0.88, h * 0.16, 73)}" fill="#0b1a24"/>`,
  },
  {
    id: "dusk",
    title: "Dusk",
    kind: "gradient",
    draw: (w, h, uid) => sky(uid, ["#ff7eb3", "#7a5cff", "#2a1b5a"], w, h, "d"),
  },
  {
    id: "lagoon",
    title: "Lagoon",
    kind: "gradient",
    draw: (w, h, uid) => sky(uid, ["#a8edea", "#45b6c4", "#1f5f8b"], w, h, "d"),
  },
  {
    id: "ember",
    title: "Ember",
    kind: "gradient",
    draw: (w, h, uid) => sky(uid, ["#fbd786", "#f7797d", "#8e2de2"], w, h, "d"),
  },
  {
    id: "moss",
    title: "Moss",
    kind: "gradient",
    draw: (w, h, uid) => sky(uid, ["#d4e7b0", "#7fb77e", "#2f5d50"], w, h, "d"),
  },
  {
    id: "paper",
    title: "Paper",
    kind: "solid",
    draw: (w, h) => `<rect width="${w}" height="${h}" fill="#ece8df"/>`,
  },
  {
    id: "graphite",
    title: "Graphite",
    kind: "solid",
    draw: (w, h) => `<rect width="${w}" height="${h}" fill="#26272b"/>`,
  },
  { id: "none", title: "Transparent", kind: "none", draw: () => "" },
];

export function backgroundById(id: string): Background {
  return BACKGROUNDS.find((b) => b.id === id) ?? BACKGROUNDS[0];
}

/** A small picture of the background for its button in the picker. */
export function thumbnail(id: string): string {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="96" height="60" viewBox="0 0 96 60">${backgroundById(id).draw(96, 60, `t-${id}`)}</svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}
