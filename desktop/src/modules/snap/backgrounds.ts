/**
 * Backgrounds behind the window. Scenes are drawn as SVG from a fixed seed, so they are
 * sharp at any size, need no image files and look the same in the preview and the export.
 */

export interface Background {
  id: string;
  title: string;
  kind: "scene" | "gradient" | "pattern" | "solid" | "none";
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

/** The y of a hills curve at each of 48 steps across, for lines that follow the land. */
function hillLine(w: number, base: number, amp: number, seed: number) {
  const d = hills(w, 0, base, amp, seed);
  return `M${d.slice(d.indexOf("L") + 1, d.lastIndexOf(" L"))}`;
}

/** Soft blobs of colour on a base, the look of a mesh gradient. */
function mesh(
  uid: string,
  w: number,
  h: number,
  base: string,
  blobs: [number, number, number, string][],
) {
  const m = Math.max(w, h);
  let defs = "";
  let body = `<rect width="${w}" height="${h}" fill="${base}"/>`;
  blobs.forEach(([x, y, r, c], i) => {
    const id = `${uid}-m${i}`;
    defs += `<radialGradient id="${id}" gradientUnits="userSpaceOnUse" cx="${(x * w).toFixed(1)}" cy="${(y * h).toFixed(1)}" r="${(r * m).toFixed(1)}"><stop offset="0" stop-color="${c}"/><stop offset="0.55" stop-color="${c}" stop-opacity="0.45"/><stop offset="1" stop-color="${c}" stop-opacity="0"/></radialGradient>`;
    body += `<rect width="${w}" height="${h}" fill="url(#${id})"/>`;
  });
  return `<defs>${defs}</defs>${body}`;
}

/** A fine film grain over the whole box, so flat colour does not band. */
function grain(uid: string, w: number, h: number, opacity: number) {
  return `<defs><filter id="${uid}-grain" x="0" y="0" width="100%" height="100%" color-interpolation-filters="sRGB"><feTurbulence type="fractalNoise" baseFrequency="0.85" numOctaves="2" seed="4" stitchTiles="stitch"/><feColorMatrix values="0 0 0 0 1  0 0 0 0 1  0 0 0 0 1  0.6 0.2 0.2 0 -0.35"/></filter></defs><rect width="${w}" height="${h}" filter="url(#${uid}-grain)" opacity="${opacity}"/>`;
}

/** Limestone islands rising out of water: steep sides, lumpy tops, as in a bay of karsts. */
function karsts(w: number, base: number, count: number, hMin: number, hMax: number, seed: number) {
  const rand = rng(seed);
  let d = "";
  for (let i = 0; i < count; i++) {
    const cx = ((i + rand() * 0.9) / count) * w * 1.1 - w * 0.05;
    const wd = w * (0.08 + rand() * 0.13);
    const ht = hMin + rand() * (hMax - hMin);
    const ph = rand() * 6;
    const ph2 = rand() * 6;
    const tilt = (rand() - 0.5) * 0.5;
    const pts: string[] = [];
    for (let k = 0; k <= 24; k++) {
      const t = k / 24;
      const lift = Math.max(0, 1 - Math.abs(2 * t - 1) ** 2.6) ** 0.7 * (1 + tilt * (t - 0.5));
      const bumps = 1 + 0.07 * Math.sin(t * 7 + ph) + 0.025 * Math.sin(t * 19 + ph2);
      pts.push(`${(cx - wd / 2 + t * wd).toFixed(1)},${(base - ht * lift * bumps).toFixed(1)}`);
    }
    d += `M${pts.join(" L")} Z `;
  }
  return d;
}

/** A row of towers with lit windows. */
function skyline(
  w: number,
  h: number,
  base: number,
  unit: number,
  color: string,
  lit: string,
  seed: number,
  windows: boolean,
) {
  const rand = rng(seed);
  let out = "";
  let x = -unit * rand() * 4;
  while (x < w) {
    const bw = unit * (4 + rand() * 7);
    const bh = unit * (8 + rand() * 26);
    const top = base - bh;
    out += `<rect x="${x.toFixed(1)}" y="${top.toFixed(1)}" width="${(bw + 0.5).toFixed(1)}" height="${(h - top).toFixed(1)}" fill="${color}"/>`;
    if (windows) {
      for (let wy = top + unit * 1.4; wy < base - unit; wy += unit * 1.6) {
        for (let wx = x + unit * 0.9; wx < x + bw - unit * 0.9; wx += unit * 1.3) {
          if (rand() < 0.28) {
            out += `<rect x="${wx.toFixed(1)}" y="${wy.toFixed(1)}" width="${(unit * 0.55).toFixed(2)}" height="${(unit * 0.7).toFixed(2)}" fill="${lit}" opacity="${(0.45 + rand() * 0.55).toFixed(2)}"/>`;
          }
        }
      }
    }
    x += bw + unit * rand() * 0.8;
  }
  return out;
}

/** Closed rings around a few centres, wobbly like the lines on a hiking map. */
function contours(w: number, h: number, color: string, seed: number) {
  const rand = rng(seed);
  const m = Math.max(w, h);
  let d = "";
  for (let c = 0; c < 4; c++) {
    const cx = rand() * w;
    const cy = rand() * h;
    const p = [0, 1, 2].map(() => rand() * Math.PI * 2);
    const rings = 9 + Math.floor(rand() * 6);
    for (let k = 1; k <= rings; k++) {
      const r = k * m * 0.028;
      const pts: string[] = [];
      for (let i = 0; i < 72; i++) {
        const a = (i / 72) * Math.PI * 2;
        const rr =
          r *
          (1 +
            0.16 * Math.sin(3 * a + p[0] + k * 0.15) +
            0.08 * Math.sin(5 * a + p[1]) +
            0.05 * Math.sin(7 * a + p[2] - k * 0.2));
        pts.push(
          `${(cx + Math.cos(a) * rr).toFixed(1)},${(cy + Math.sin(a) * rr * 0.8).toFixed(1)}`,
        );
      }
      d += `M${pts.join(" L")} Z `;
    }
  }
  return `<path d="${d}" fill="none" stroke="${color}" stroke-width="${Math.max(0.5, m / 900).toFixed(2)}"/>`;
}

function tile(uid: string, w: number, h: number, bg: string, size: number, inner: string) {
  const id = `${uid}-tile`;
  return `<defs><pattern id="${id}" patternUnits="userSpaceOnUse" width="${size.toFixed(2)}" height="${size.toFixed(2)}">${inner}</pattern></defs><rect width="${w}" height="${h}" fill="${bg}"/><rect width="${w}" height="${h}" fill="url(#${id})"/>`;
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
    id: "karsts",
    title: "Karst bay",
    kind: "scene",
    draw: (w, h, uid) => {
      const water = h * 0.74;
      const near = karsts(w, water, 5, h * 0.2, h * 0.38, 61);
      return (
        sky(uid, ["#c9d7d9", "#e6e4d6", "#f3dcc0"], w, h) +
        `<circle cx="${w * 0.68}" cy="${h * 0.3}" r="${Math.min(w, h) * 0.08}" fill="#fff6e4" opacity="0.9"/>` +
        `<path d="${karsts(w, water, 9, h * 0.08, h * 0.2, 43)}" fill="#a9bcbd" opacity="0.8"/>` +
        `<path d="${karsts(w, water, 7, h * 0.13, h * 0.28, 52)}" fill="#7d9798"/>` +
        `<rect y="${water}" width="${w}" height="${h - water}" fill="#8fa9a8"/>` +
        `<g transform="translate(0 ${water * 2}) scale(1 -1)" opacity="0.28"><path d="${near}" fill="#2f4747"/></g>` +
        `<path d="${near}" fill="#3f5b5a"/>` +
        `<rect y="${water - h * 0.02}" width="${w}" height="${h * 0.05}" fill="#f2efe4" opacity="0.35"/>` +
        `<path d="${hillLine(w, h * 0.86, h * 0.006, 4)}" stroke="#e8efe9" stroke-width="${h * 0.003}" fill="none" opacity="0.5"/>` +
        `<path d="${hillLine(w, h * 0.93, h * 0.008, 9)}" stroke="#e8efe9" stroke-width="${h * 0.003}" fill="none" opacity="0.35"/>`
      );
    },
  },
  {
    id: "terraces",
    title: "Rice terraces",
    kind: "scene",
    draw: (w, h, uid) => {
      const greens = [
        "#d9e3a0",
        "#c4d785",
        "#adc96e",
        "#94b95b",
        "#7aa64c",
        "#628f40",
        "#4b7834",
        "#37602a",
        "#264a20",
      ];
      let bands = "";
      greens.forEach((c, i) => {
        const base = h * (0.4 + i * 0.075);
        bands += `<path d="${hills(w, h, base, h * 0.16, 27)}" fill="${c}"/>`;
        bands += `<path d="${hillLine(w, base, h * 0.16, 27)}" stroke="#f4f7d8" stroke-width="${Math.max(0.6, h * 0.004)}" fill="none" opacity="0.7"/>`;
      });
      return (
        sky(uid, ["#f7efcf", "#eef0d2", "#dfe9c8"], w, h) +
        `<circle cx="${w * 0.22}" cy="${h * 0.22}" r="${Math.min(w, h) * 0.09}" fill="#fffbe9"/>` +
        `<path d="${ridge(w, h, h * 0.36, h * 0.18, 13)}" fill="#b9c9a6" opacity="0.8"/>` +
        bands
      );
    },
  },
  {
    id: "city",
    title: "City at night",
    kind: "scene",
    draw: (w, h, uid) => {
      const unit = Math.max(1, h / 70);
      return (
        sky(uid, ["#070a1f", "#1f1745", "#4a2661", "#b4476a"], w, h) +
        stars(w, h * 0.4, Math.round((w * h) / 16000), 29) +
        skyline(w, h, h * 0.72, unit * 1.2, "#2a1f4d", "#8f7bd6", 47, false) +
        skyline(w, h, h * 0.84, unit, "#120f26", "#ffd27a", 53, true) +
        `<rect y="${h * 0.95}" width="${w}" height="${h * 0.05}" fill="#09081a"/>`
      );
    },
  },
  {
    id: "synthwave",
    title: "Synthwave",
    kind: "scene",
    draw: (w, h, uid) => {
      const hz = h * 0.62;
      const r = Math.min(w, h) * 0.2;
      const cx = w / 2;
      const sx = w * 0.79;
      let cuts = "";
      for (let i = 0; i < 6; i++) {
        const y = hz - r * 0.75 + i * r * 0.16;
        cuts += `<rect x="${sx - r}" y="${y.toFixed(1)}" width="${r * 2}" height="${(r * (0.02 + i * 0.016)).toFixed(1)}" fill="#000"/>`;
      }
      let grid = "";
      for (let i = 1; i <= 12; i++) {
        const y = hz + (h - hz) * (i / 12) ** 1.8;
        grid += `M0,${y.toFixed(1)} L${w},${y.toFixed(1)} `;
      }
      for (let i = -14; i <= 14; i++) {
        grid += `M${cx},${hz} L${(cx + i * w * 0.12).toFixed(1)},${h} `;
      }
      return (
        sky(uid, ["#120328", "#3d0f5c", "#a0216f", "#ff7b54"], w, h) +
        `<defs><linearGradient id="${uid}-sun" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffe066"/><stop offset="1" stop-color="#ff3d8b"/></linearGradient>` +
        `<mask id="${uid}-cut"><rect width="${w}" height="${h}" fill="#fff"/>${cuts}</mask></defs>` +
        `<circle cx="${sx}" cy="${hz - r * 0.35}" r="${r}" fill="url(#${uid}-sun)" mask="url(#${uid}-cut)"/>` +
        `<path d="${ridge(w, h, hz + 1, h * 0.12, 83, 0.5)}" fill="#2a0a45"/>` +
        `<rect y="${hz}" width="${w}" height="${h - hz}" fill="#14042a"/>` +
        `<path d="${grid}" stroke="#ff4fd8" stroke-width="${Math.max(0.5, h / 500).toFixed(2)}" opacity="0.7" fill="none"/>`
      );
    },
  },
  {
    id: "lanterns",
    title: "River lanterns",
    kind: "scene",
    draw: (w, h, uid) => {
      const rand = rng(97);
      const bank = h * 0.5;
      let lights = "";
      for (let i = 0; i < 34; i++) {
        const t = rand();
        const y = bank + (h - bank) * (0.06 + t * 0.9);
        const s = Math.min(w, h) * (0.008 + t * 0.03);
        const x = rand() * w;
        lights += `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${(s * 3.2).toFixed(1)}" fill="url(#${uid}-glow)"/>`;
        for (let k = 0; k < 3; k++) {
          const ry = y + s * (0.9 + k * 0.9);
          const rw = s * (0.9 - k * 0.2);
          lights += `<rect x="${(x - rw / 2).toFixed(1)}" y="${ry.toFixed(1)}" width="${rw.toFixed(1)}" height="${(s * 0.18).toFixed(1)}" rx="${(s * 0.09).toFixed(1)}" fill="#ffb347" opacity="${(0.32 - k * 0.09).toFixed(2)}"/>`;
        }
        lights += `<rect x="${(x - s / 2).toFixed(1)}" y="${(y - s * 0.6).toFixed(1)}" width="${s.toFixed(1)}" height="${(s * 1.1).toFixed(1)}" rx="${(s * 0.3).toFixed(1)}" fill="#ffcf73"/>`;
      }
      return (
        sky(uid, ["#060a1c", "#0e1a3a", "#1b2c55"], w, h) +
        `<defs><radialGradient id="${uid}-glow"><stop offset="0" stop-color="#ffb347" stop-opacity="0.55"/><stop offset="1" stop-color="#ffb347" stop-opacity="0"/></radialGradient></defs>` +
        stars(w, h * 0.4, Math.round((w * h) / 14000), 41) +
        `<path d="${ridge(w, h, bank - h * 0.04, h * 0.12, 67)}" fill="#0b1430"/>` +
        skyline(w, h, bank + 1, Math.max(1, h / 90), "#070d22", "#ffcf73", 71, true) +
        `<rect y="${bank}" width="${w}" height="${h - bank}" fill="#0a1532"/>` +
        lights
      );
    },
  },
  {
    id: "peaks",
    title: "Snow peaks",
    kind: "scene",
    draw: (w, h, uid) =>
      sky(uid, ["#9fc0e3", "#cfe0ef", "#eef4f8"], w, h) +
      `<path d="${ridge(w, h, h * 0.42, h * 0.42, 101, 0.62)}" fill="#ffffff"/>` +
      `<path d="${ridge(w, h, h * 0.5, h * 0.42, 101, 0.62)}" fill="#8aa3c2"/>` +
      `<path d="${ridge(w, h, h * 0.6, h * 0.3, 107, 0.6)}" fill="#f4f8fb"/>` +
      `<path d="${ridge(w, h, h * 0.66, h * 0.3, 107, 0.6)}" fill="#5f7ea3"/>` +
      pines(w, h, h * 0.86, h * 0.2, "#2b4660", 113) +
      pines(w, h, h * 1.0, h * 0.28, "#172b3d", 127),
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
    id: "candy",
    title: "Candy",
    kind: "gradient",
    draw: (w, h, uid) =>
      mesh(uid, w, h, "#ffd9e8", [
        [0.1, 0.15, 0.55, "#ff8fb1"],
        [0.9, 0.2, 0.5, "#a78bfa"],
        [0.6, 1.0, 0.6, "#7dd3fc"],
      ]) + grain(uid, w, h, 0.12),
  },
  {
    id: "nebula",
    title: "Nebula",
    kind: "gradient",
    draw: (w, h, uid) =>
      mesh(uid, w, h, "#0b0820", [
        [0.15, 0.85, 0.55, "#6d28d9"],
        [0.85, 0.2, 0.5, "#db2777"],
        [0.55, 0.45, 0.35, "#0ea5e9"],
      ]) + grain(uid, w, h, 0.1),
  },
  {
    id: "citrus",
    title: "Citrus",
    kind: "gradient",
    draw: (w, h, uid) =>
      mesh(uid, w, h, "#fff4c7", [
        [0.0, 0.0, 0.6, "#fbbf24"],
        [1.0, 0.3, 0.5, "#fb7185"],
        [0.3, 1.0, 0.55, "#34d399"],
      ]) + grain(uid, w, h, 0.12),
  },
  {
    id: "glacier",
    title: "Glacier",
    kind: "gradient",
    draw: (w, h, uid) =>
      mesh(uid, w, h, "#e6f4fd", [
        [0.2, 0.1, 0.55, "#7dd3fc"],
        [0.95, 0.75, 0.55, "#818cf8"],
        [0.1, 0.95, 0.4, "#f0abfc"],
      ]) + grain(uid, w, h, 0.1),
  },
  {
    id: "lacquer",
    title: "Lacquer",
    kind: "gradient",
    draw: (w, h, uid) =>
      mesh(uid, w, h, "#1a0907", [
        [0.15, 0.2, 0.6, "#8e1d16"],
        [0.85, 0.85, 0.45, "#c8902e"],
        [0.75, 0.1, 0.3, "#4a120d"],
      ]) + grain(uid, w, h, 0.14),
  },
  {
    id: "indigo",
    title: "Faded indigo",
    kind: "gradient",
    draw: (w, h, uid) =>
      mesh(uid, w, h, "#161a24", [
        [0.0, 1.0, 0.65, "#33477f"],
        [0.95, 0.05, 0.5, "#5d72b8"],
        [0.8, 0.95, 0.22, "#e0a23c"],
      ]) + grain(uid, w, h, 0.1),
  },
  {
    id: "dots",
    title: "Dot grid",
    kind: "pattern",
    draw: (w, h, uid) => {
      const s = Math.max(w, h) / 48;
      return tile(
        uid,
        w,
        h,
        "#14161d",
        s,
        `<circle cx="${s / 2}" cy="${s / 2}" r="${Math.max(0.5, s * 0.07).toFixed(2)}" fill="#3a4152"/>`,
      );
    },
  },
  {
    id: "blueprint",
    title: "Blueprint",
    kind: "pattern",
    draw: (w, h, uid) => {
      const s = Math.max(w, h) / 12;
      const thin = Math.max(0.4, s / 120).toFixed(2);
      let lines = "";
      for (let i = 1; i < 5; i++) {
        const p = ((s * i) / 5).toFixed(2);
        lines += `M${p},0 V${s} M0,${p} H${s} `;
      }
      return tile(
        uid,
        w,
        h,
        "#1d3d72",
        s,
        `<path d="${lines}" stroke="#7fa6e0" stroke-width="${thin}" opacity="0.35" fill="none"/><path d="M0,0 V${s} M0,0 H${s}" stroke="#a9c6f0" stroke-width="${(Number(thin) * 2).toFixed(2)}" opacity="0.5" fill="none"/>`,
      );
    },
  },
  {
    id: "topo",
    title: "Topography",
    kind: "pattern",
    draw: (w, h) =>
      `<rect width="${w}" height="${h}" fill="#f1ede3"/>${contours(w, h, "#cbbfa3", 211)}`,
  },
  {
    id: "night-topo",
    title: "Night map",
    kind: "pattern",
    draw: (w, h) =>
      `<rect width="${w}" height="${h}" fill="#10141d"/>${contours(w, h, "#2c3a52", 307)}`,
  },
  {
    id: "pinstripe",
    title: "Pinstripe",
    kind: "pattern",
    draw: (w, h, uid) => {
      const s = Math.max(w, h) / 60;
      return `<defs><pattern id="${uid}-tile" patternUnits="userSpaceOnUse" width="${s.toFixed(2)}" height="${s.toFixed(2)}" patternTransform="rotate(45)"><rect width="${(s * 0.5).toFixed(2)}" height="${s.toFixed(2)}" fill="#242833"/></pattern></defs><rect width="${w}" height="${h}" fill="#1c1f28"/><rect width="${w}" height="${h}" fill="url(#${uid}-tile)"/>`;
    },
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
  {
    id: "ink",
    title: "Ink",
    kind: "solid",
    draw: (w, h) => `<rect width="${w}" height="${h}" fill="#161a24"/>`,
  },
  {
    id: "white",
    title: "White",
    kind: "solid",
    draw: (w, h) => `<rect width="${w}" height="${h}" fill="#ffffff"/>`,
  },
  { id: "none", title: "Transparent", kind: "none", draw: () => "" },
];

export function backgroundById(id: string): Background {
  return BACKGROUNDS.find((b) => b.id === id) ?? BACKGROUNDS[0];
}

const thumbs = new Map<string, string>();

/** A small picture of the background for its button in the picker, drawn once. */
export function thumbnail(id: string): string {
  let url = thumbs.get(id);
  if (!url) {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="96" height="60" viewBox="0 0 96 60">${backgroundById(id).draw(96, 60, `t-${id}`)}</svg>`;
    url = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
    thumbs.set(id, url);
  }
  return url;
}
