"use strict";

// ==========================================
// ZENITH MUSIC CARDS + THEME SYSTEM
//
//  1) Cards (image):   createNowPlayingCard / createQueueCard / createSearchCard / createHelpCard
//  2) Themes:          purple, dark, gradient, light, snitch, gold
//  3) ~theme command:  handleTheme() -> settings + preview dashboard
//  4) Source badges:   YouTube, Spotify, Deezer, JioSaavn (song name se pehle)
// ==========================================

const fs = require("node:fs");
const path = require("node:path");
const { createCanvas, loadImage } = require("@napi-rs/canvas");
const {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  EmbedBuilder,
  MessageFlags,
  PermissionFlagsBits,
  StringSelectMenuBuilder,
} = require("discord.js");

const THEME_FILE = path.join(__dirname, "themes.json");
const ART_FILE = path.join(__dirname, "assets", "music-art.png");
const DASHBOARD_LIFETIME_MS = 3 * 60 * 1000;
const CARD_WIDTH = 1536;
const EMBED_COLOR = 0xe8735a;

const FONT =
  '"Montserrat","Poppins","Segoe UI","Segoe UI Emoji","Apple Color Emoji","Noto Color Emoji",Arial,sans-serif';
const SCRIPT_FONT =
  '"Segoe Script","Brush Script MT","Snell Roundhand","Lucida Handwriting",cursive';

// ==========================================
// THEMES
// ==========================================

const THEMES = {
  purple: {
    label: "Purple",
    bgType: "vertical",
    bg: ["#04020c", "#10092f"],
    cloudRGB: "124,58,237",
    sparkle: true,
    accent: "#8b5cf6",
    accent2: "#c084fc",
    border: "#7c3aed",
    glow: "rgba(139,92,246,0.95)",
    panel: "rgba(16,9,48,0.90)",
    panel2: "rgba(34,18,86,0.70)",
    text: "#ffffff",
    sub: "#a78bfa",
    subTitle: "#a855f7",
    muted: "#c4b5fd",
    track: "#2b2057",
    pill: "#4c1dd8",
    pillText: "#ffffff",
    knob: "#ffffff",
  },
  dark: {
    label: "Dark",
    bgType: "vertical",
    bg: ["#0b0c10", "#15171f"],
    cloudRGB: "91,140,255",
    sparkle: false,
    accent: "#5b8cff",
    accent2: "#9db8ff",
    border: "#3a4256",
    glow: "rgba(91,140,255,0.55)",
    panel: "rgba(24,26,34,0.94)",
    panel2: "rgba(36,39,50,0.92)",
    text: "#ffffff",
    sub: "#9db8ff",
    subTitle: "#7aa2ff",
    muted: "#a4adc2",
    track: "#2a2f3d",
    pill: "#2f4fd0",
    pillText: "#ffffff",
    knob: "#ffffff",
  },
  gradient: {
    label: "Gradient",
    bgType: "diag",
    bg: ["#7c3aed", "#ec4899", "#2563eb"],
    cloudRGB: null,
    sparkle: true,
    accent: "#ffffff",
    accent2: "#ffd6f0",
    border: "rgba(255,255,255,0.55)",
    glow: "rgba(255,255,255,0.45)",
    panel: "rgba(255,255,255,0.14)",
    panel2: "rgba(255,255,255,0.14)",
    text: "#ffffff",
    sub: "#ffe3f5",
    subTitle: "#ffd6f0",
    muted: "rgba(255,255,255,0.82)",
    track: "rgba(255,255,255,0.28)",
    pill: "rgba(255,255,255,0.24)",
    pillText: "#ffffff",
    knob: "#ffffff",
  },
  light: {
    label: "Light",
    bgType: "vertical",
    bg: ["#fce8e0", "#fce8e0"],
    cloudRGB: null,
    sparkle: false,
    accent: "#f97316",
    accent2: "#fb923c",
    border: "#f1c4b0",
    glow: "rgba(249,115,22,0.30)",
    panel: "rgba(255,255,255,0.97)",
    panel2: "rgba(255,246,241,1)",
    text: "#111111",
    sub: "#7a6f86",
    subTitle: "#f97316",
    muted: "#8b8b8b",
    track: "#f3dfd5",
    pill: "#f97316",
    pillText: "#ffffff",
    knob: "#ffffff",
    light: true,
  },
  snitch: {
    label: "Minimal Dark (Snitch)",
    bgType: "vertical",
    bg: ["#16171d", "#16171d"],
    cloudRGB: null,
    sparkle: false,
    accent: "#ffffff",
    accent2: "#e4e4e7",
    border: "#2c2f3b",
    glow: "rgba(255,255,255,0.18)",
    panel: "#1c1e26",
    panel2: "#22242e",
    text: "#ffffff",
    sub: "#9ca3af",
    subTitle: "#f472b6",
    muted: "#8b90a0",
    track: "#3f4352",
    pill: "#2c2f3b",
    pillText: "#ffffff",
    knob: "#ffffff",
    minimal: true,
  },
  gold: {
    label: "Gold Vinyl (Dark)",
    bgType: "vertical",
    bg: ["#0d0c09", "#17140d"],
    cloudRGB: "212,162,76",
    sparkle: false,
    accent: "#f0c14b",
    accent2: "#ffe699",
    accentRed: "#ff4e42",
    border: "#c89b3c",
    glow: "rgba(240,193,75,0.55)",
    panel: "rgba(20,18,13,0.96)",
    panel2: "rgba(32,28,20,0.92)",
    text: "#fff4d2",
    sub: "#d6cfb8",
    subTitle: "#f0c14b",
    muted: "#b3a88d",
    track: "#2c261b",
    pill: "#b88928",
    pillText: "#141008",
    knob: "#ffd970",
    goldVinyl: true,
  },
};

const THEME_ORDER = Object.keys(THEMES);

const CARD_KINDS = {
  music: {
    short: "Music Card",
    label: "Music Playback Card",
    description: "Now Playing card",
    emoji: "🎵",
  },
  queue: {
    short: "Queue Card",
    label: "Music Queue Card",
    description: "Music queue card",
    emoji: "📜",
  },
  search: {
    short: "Search Card",
    label: "Song Search Card",
    description: "Track search selection card",
    emoji: "🔍",
  },
  help: {
    short: "Help Menu",
    label: "Help Menu Page",
    description: "Help command main menu page",
    emoji: "❓",
  },
};

// ==========================================
// THEME STORAGE  (themes.json)
// ==========================================

const DEFAULT_THEMES = {
  general: "dark",
  music: "gold",
  queue: "dark",
  search: "dark",
  help: "dark",
};

function readThemes() {
  try {
    if (!fs.existsSync(THEME_FILE)) return {};
    const raw = fs.readFileSync(THEME_FILE, "utf8").trim();
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch (error) {
    console.error("[MusicCard] themes.json read failed:", error);
    return {};
  }
}

function getGuildThemes(guildId) {
  const saved = readThemes()[String(guildId)] || {};
  const out = { ...DEFAULT_THEMES };
  for (const key of Object.keys(DEFAULT_THEMES)) {
    if (THEMES[saved[key]]) out[key] = saved[key];
  }
  return out;
}

function setGuildTheme(guildId, kind, themeName) {
  if (!THEMES[themeName] || !(kind in DEFAULT_THEMES)) return false;
  try {
    const all = readThemes();
    const key = String(guildId);
    all[key] = { ...(all[key] || {}), [kind]: themeName };
    const tmp = `${THEME_FILE}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(all, null, 2), "utf8");
    fs.renameSync(tmp, THEME_FILE);
    return true;
  } catch (error) {
    console.error("[MusicCard] themes.json save failed:", error);
    return false;
  }
}

function getTheme(guildId, kind) {
  const themes = getGuildThemes(guildId);
  return THEMES[themes[kind]] ? themes[kind] : themes.general;
}

// ==========================================
// SOURCE DETECTION + VECTOR AVATAR BADGES
// ==========================================

function resolveSourceKey(data = {}) {
  const raw = String(
    data.sourceKey ||
      data.originSource ||
      data.sourceName ||
      data.current?.sourceKey ||
      data.current?.sourceName ||
      "",
  ).toLowerCase();
  const uri = String(
    data.originUri || data.uri || data.current?.uri || "",
  ).toLowerCase();

  if (
    raw.includes("spotify") ||
    uri.includes("spotify.com") ||
    uri.includes("spotify.link") ||
    uri.includes("spotify:")
  ) {
    return "spotify";
  }
  if (raw.includes("deezer") || uri.includes("deezer.com")) {
    return "deezer";
  }
  if (
    raw.includes("jiosaavn") ||
    raw.includes("saavn") ||
    uri.includes("jiosaavn.com") ||
    uri.includes("saavn.com")
  ) {
    return "jiosaavn";
  }
  if (raw.includes("soundcloud") || uri.includes("soundcloud.com")) {
    return "soundcloud";
  }
  return "youtube";
}

function drawSourceBadge(ctx, sourceKey, cx, cy, size = 40) {
  const r = size / 2;
  ctx.save();
  ctx.translate(cx, cy);

  if (sourceKey === "spotify") {
    // Green circle + 3 curved sound waves
    ctx.fillStyle = "#1DB954";
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = "#0b0b0b";
    ctx.lineCap = "round";
    const waves = [
      { y: -r * 0.24, w: r * 0.56, lw: r * 0.14 },
      { y: r * 0.04, w: r * 0.46, lw: r * 0.12 },
      { y: r * 0.3, w: r * 0.36, lw: r * 0.1 },
    ];
    waves.forEach((wv) => {
      ctx.lineWidth = wv.lw;
      ctx.beginPath();
      ctx.moveTo(-wv.w, wv.y + r * 0.04);
      ctx.quadraticCurveTo(0, wv.y - r * 0.22, wv.w, wv.y + r * 0.12);
      ctx.stroke();
    });
  } else if (sourceKey === "deezer") {
    // Deezer purple rounded badge + iconic heart/bars mark
    const g = ctx.createLinearGradient(-r, -r, r, r);
    g.addColorStop(0, "#A238FF");
    g.addColorStop(1, "#6C1CD1");
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.fill();

    // Stylized Deezer purple equalizer bars (white)
    ctx.fillStyle = "#ffffff";
    const bars = [
      { x: -0.44, h: 0.38 },
      { x: -0.22, h: 0.68 },
      { x: 0.0, h: 0.48 },
      { x: 0.22, h: 0.72 },
      { x: 0.44, h: 0.4 },
    ];
    const bw = r * 0.15;
    bars.forEach((b) => {
      const bh = r * b.h;
      roundRect(ctx, b.x * r - bw / 2, -bh / 2, bw, bh, bw / 2);
      ctx.fill();
    });
  } else if (sourceKey === "jiosaavn") {
    // Teal circle + white wave dot
    ctx.fillStyle = "#2BC5B4";
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#ffffff";
    drawText(ctx, "J", 0, r * 0.36, {
      size: Math.round(r * 1.15),
      weight: "800",
      color: "#ffffff",
      align: "center",
    });
  } else if (sourceKey === "soundcloud") {
    // Orange circle + white bars
    ctx.fillStyle = "#FF5500";
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#ffffff";
    [-0.42, -0.22, -0.02, 0.18, 0.38].forEach((bx, idx) => {
      const heights = [0.28, 0.45, 0.6, 0.52, 0.34];
      const bh = r * heights[idx];
      roundRect(ctx, bx * r - r * 0.06, r * 0.28 - bh, r * 0.12, bh, r * 0.06);
      ctx.fill();
    });
  } else {
    // YouTube red circle/badge + white play triangle
    ctx.fillStyle = "#FF0000";
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#ffffff";
    ctx.beginPath();
    ctx.moveTo(-r * 0.24, -r * 0.34);
    ctx.lineTo(r * 0.4, 0);
    ctx.lineTo(-r * 0.24, r * 0.34);
    ctx.closePath();
    ctx.fill();
  }

  // Subtle rim for contrast on any theme background
  ctx.strokeStyle = "rgba(255,255,255,0.28)";
  ctx.lineWidth = Math.max(1.5, size * 0.045);
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, Math.PI * 2);
  ctx.stroke();

  ctx.restore();
}

// ==========================================
// SMALL DRAW HELPERS
// ==========================================

function setFont(ctx, size, weight = "600", style = "") {
  ctx.font = `${style} ${weight} ${size}px ${FONT}`.trim();
}

function drawText(ctx, str, x, y, o = {}) {
  const {
    size = 24,
    weight = "600",
    color = "#fff",
    align = "left",
    style = "",
  } = o;
  ctx.save();
  setFont(ctx, size, weight, style);
  ctx.fillStyle = color;
  ctx.textAlign = align;
  ctx.textBaseline = "alphabetic";
  ctx.fillText(String(str), x, y);
  ctx.restore();
}

function fitText(ctx, str, maxW, size, weight = "600") {
  setFont(ctx, size, weight);
  let t = String(str ?? "");
  if (ctx.measureText(t).width <= maxW) return t;
  while (t.length > 1 && ctx.measureText(`${t}...`).width > maxW)
    t = t.slice(0, -1);
  return `${t.trimEnd()}...`;
}

function measure(ctx, str, size, weight = "600") {
  setFont(ctx, size, weight);
  return ctx.measureText(String(str)).width;
}

function roundRect(ctx, x, y, w, h, r) {
  const rr = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
}

function chamferPath(ctx, x, y, w, h, cuts = [0, 0, 0, 0]) {
  const [tl, tr, br, bl] = cuts;
  ctx.beginPath();
  ctx.moveTo(x + tl, y);
  ctx.lineTo(x + w - tr, y);
  ctx.lineTo(x + w, y + tr);
  ctx.lineTo(x + w, y + h - br);
  ctx.lineTo(x + w - br, y + h);
  ctx.lineTo(x + bl, y + h);
  ctx.lineTo(x, y + h - bl);
  ctx.lineTo(x, y + tl);
  ctx.closePath();
}

function panel(
  ctx,
  pal,
  x,
  y,
  w,
  h,
  cuts,
  { fill, glow = true, lineWidth = 3 } = {},
) {
  chamferPath(ctx, x, y, w, h, cuts);
  ctx.save();
  ctx.fillStyle = fill || pal.panel;
  ctx.fill();
  ctx.restore();
  ctx.save();
  if (glow) {
    ctx.shadowColor = pal.glow;
    ctx.shadowBlur = pal.light ? 10 : 22;
  }
  ctx.strokeStyle = pal.border;
  ctx.lineWidth = lineWidth;
  ctx.stroke();
  ctx.restore();
}

async function safeImage(src) {
  if (!src) return null;
  try {
    return await loadImage(src);
  } catch {
    return null;
  }
}

function drawCover(ctx, img, x, y, w, h) {
  const scale = Math.max(w / img.width, h / img.height);
  const dw = img.width * scale;
  const dh = img.height * scale;
  ctx.drawImage(img, x + (w - dw) / 2, y + (h - dh) / 2, dw, dh);
}

function fmtTime(ms) {
  if (!Number.isFinite(ms) || ms < 0) return "00:00";
  const total = Math.floor(ms / 1000);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const p = (n) => String(n).padStart(2, "0");
  return h ? `${h}:${p(m)}:${p(s)}` : `${p(m)}:${p(s)}`;
}

function fmtDuration(track) {
  if (track?.isStream || track?.duration === null || track?.duration === 0) {
    return track?.isStream || track?.duration === 0 ? "LIVE" : "00:00";
  }
  return fmtTime(track?.duration);
}

function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ==========================================
// ICONS (vector)
// ==========================================

function iconNote(ctx, cx, cy, s, color) {
  ctx.save();
  ctx.fillStyle = color;
  ctx.strokeStyle = color;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.lineWidth = s * 0.09;
  ctx.beginPath();
  ctx.ellipse(
    cx - s * 0.22,
    cy + s * 0.32,
    s * 0.2,
    s * 0.15,
    -0.4,
    0,
    Math.PI * 2,
  );
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(
    cx + s * 0.2,
    cy + s * 0.2,
    s * 0.2,
    s * 0.15,
    -0.4,
    0,
    Math.PI * 2,
  );
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(cx - s * 0.06, cy + s * 0.28);
  ctx.lineTo(cx - s * 0.06, cy - s * 0.38);
  ctx.moveTo(cx + s * 0.36, cy + s * 0.16);
  ctx.lineTo(cx + s * 0.36, cy - s * 0.5);
  ctx.stroke();
  ctx.lineWidth = s * 0.15;
  ctx.beginPath();
  ctx.moveTo(cx - s * 0.06, cy - s * 0.38);
  ctx.lineTo(cx + s * 0.36, cy - s * 0.5);
  ctx.stroke();
  ctx.restore();
}

function iconCrown(ctx, cx, cy, w, color) {
  const h = w * 0.72;
  ctx.save();
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(cx - w / 2, cy + h / 2);
  ctx.lineTo(cx - w / 2, cy - h * 0.2);
  ctx.lineTo(cx - w * 0.25, cy + h * 0.1);
  ctx.lineTo(cx, cy - h / 2);
  ctx.lineTo(cx + w * 0.25, cy + h * 0.1);
  ctx.lineTo(cx + w / 2, cy - h * 0.2);
  ctx.lineTo(cx + w / 2, cy + h / 2);
  ctx.closePath();
  ctx.fill();
  for (const [px, py] of [
    [cx - w / 2, cy - h * 0.2],
    [cx, cy - h / 2],
    [cx + w / 2, cy - h * 0.2],
  ]) {
    ctx.beginPath();
    ctx.arc(px, py, w * 0.07, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function iconClock(ctx, cx, cy, r, color) {
  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = r * 0.18;
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(cx, cy - r * 0.55);
  ctx.lineTo(cx, cy);
  ctx.lineTo(cx + r * 0.42, cy + r * 0.2);
  ctx.stroke();
  ctx.restore();
}

function iconUser(ctx, cx, cy, s, color) {
  ctx.save();
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.arc(cx, cy - s * 0.2, s * 0.24, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(cx, cy + s * 0.5, s * 0.44, s * 0.38, 0, Math.PI, 0);
  ctx.fill();
  ctx.restore();
}

function iconList(ctx, cx, cy, s, color) {
  ctx.save();
  ctx.fillStyle = color;
  for (let i = -1; i <= 1; i++) {
    const y = cy + i * s * 0.32;
    ctx.beginPath();
    ctx.arc(cx - s * 0.4, y, s * 0.07, 0, Math.PI * 2);
    ctx.fill();
    roundRect(ctx, cx - s * 0.24, y - s * 0.06, s * 0.68, s * 0.12, s * 0.06);
    ctx.fill();
  }
  ctx.restore();
}

function iconBars(ctx, cx, cy, s, color) {
  ctx.save();
  ctx.fillStyle = color;
  const hs = [0.5, 0.85, 0.65];
  hs.forEach((h, i) => {
    roundRect(
      ctx,
      cx - s * 0.36 + i * s * 0.28,
      cy + s * 0.4 - s * h,
      s * 0.18,
      s * h,
      s * 0.05,
    );
    ctx.fill();
  });
  ctx.restore();
}

function arrowHead(ctx, x, y, s) {
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.lineTo(x - s * 0.22, y - s * 0.18);
  ctx.lineTo(x - s * 0.22, y + s * 0.18);
  ctx.closePath();
  ctx.fill();
}

function iconShuffle(ctx, cx, cy, s, color) {
  ctx.save();
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineWidth = s * 0.11;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  const l = cx - s * 0.5;
  const r = cx + s * 0.42;
  const t = cy - s * 0.3;
  const b = cy + s * 0.3;
  ctx.beginPath();
  ctx.moveTo(l, t);
  ctx.lineTo(cx - s * 0.12, t);
  ctx.lineTo(cx + s * 0.14, b);
  ctx.lineTo(r - s * 0.1, b);
  ctx.moveTo(l, b);
  ctx.lineTo(cx - s * 0.12, b);
  ctx.lineTo(cx + s * 0.14, t);
  ctx.lineTo(r - s * 0.1, t);
  ctx.stroke();
  arrowHead(ctx, r + s * 0.12, t, s);
  arrowHead(ctx, r + s * 0.12, b, s);
  ctx.restore();
}

function iconRepeat(ctx, cx, cy, s, color) {
  ctx.save();
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineWidth = s * 0.11;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.beginPath();
  ctx.moveTo(cx - s * 0.42, cy - s * 0.08);
  ctx.lineTo(cx - s * 0.42, cy - s * 0.26);
  ctx.lineTo(cx + s * 0.3, cy - s * 0.26);
  ctx.stroke();
  arrowHead(ctx, cx + s * 0.46, cy - s * 0.26, s * 0.9);
  ctx.beginPath();
  ctx.moveTo(cx + s * 0.42, cy + s * 0.08);
  ctx.lineTo(cx + s * 0.42, cy + s * 0.26);
  ctx.lineTo(cx - s * 0.3, cy + s * 0.26);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(cx - s * 0.46, cy + s * 0.26);
  ctx.lineTo(cx - s * 0.26, cy + s * 0.1);
  ctx.lineTo(cx - s * 0.26, cy + s * 0.42);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function iconPrev(ctx, cx, cy, s, color) {
  ctx.save();
  ctx.fillStyle = color;
  roundRect(ctx, cx - s * 0.46, cy - s * 0.36, s * 0.12, s * 0.72, s * 0.04);
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(cx + s * 0.44, cy - s * 0.38);
  ctx.lineTo(cx - s * 0.24, cy);
  ctx.lineTo(cx + s * 0.44, cy + s * 0.38);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function iconNext(ctx, cx, cy, s, color) {
  ctx.save();
  ctx.fillStyle = color;
  roundRect(ctx, cx + s * 0.34, cy - s * 0.36, s * 0.12, s * 0.72, s * 0.04);
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(cx - s * 0.44, cy - s * 0.38);
  ctx.lineTo(cx + s * 0.24, cy);
  ctx.lineTo(cx - s * 0.44, cy + s * 0.38);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function iconStop(ctx, cx, cy, s, color) {
  ctx.save();
  ctx.fillStyle = color;
  roundRect(ctx, cx - s * 0.36, cy - s * 0.36, s * 0.72, s * 0.72, s * 0.12);
  ctx.fill();
  ctx.restore();
}

function iconPlay(ctx, cx, cy, s, color) {
  ctx.save();
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(cx - s * 0.28, cy - s * 0.4);
  ctx.lineTo(cx + s * 0.42, cy);
  ctx.lineTo(cx - s * 0.28, cy + s * 0.4);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function iconPause(ctx, cx, cy, s, color) {
  ctx.save();
  ctx.fillStyle = color;
  roundRect(ctx, cx - s * 0.34, cy - s * 0.4, s * 0.24, s * 0.8, s * 0.07);
  ctx.fill();
  roundRect(ctx, cx + s * 0.1, cy - s * 0.4, s * 0.24, s * 0.8, s * 0.07);
  ctx.fill();
  ctx.restore();
}

function iconVolume(ctx, cx, cy, s, color) {
  ctx.save();
  ctx.fillStyle = color;
  ctx.strokeStyle = color;
  ctx.lineWidth = s * 0.11;
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.moveTo(cx - s * 0.46, cy - s * 0.18);
  ctx.lineTo(cx - s * 0.2, cy - s * 0.18);
  ctx.lineTo(cx + s * 0.06, cy - s * 0.42);
  ctx.lineTo(cx + s * 0.06, cy + s * 0.42);
  ctx.lineTo(cx - s * 0.2, cy + s * 0.18);
  ctx.lineTo(cx - s * 0.46, cy + s * 0.18);
  ctx.closePath();
  ctx.fill();
  ctx.beginPath();
  ctx.arc(cx + s * 0.1, cy, s * 0.22, -0.7, 0.7);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(cx + s * 0.1, cy, s * 0.38, -0.7, 0.7);
  ctx.stroke();
  ctx.restore();
}

function iconHeadphones(ctx, cx, cy, s, color) {
  ctx.save();
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineWidth = s * 0.12;
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.arc(cx, cy, s * 0.5, Math.PI * 1.05, Math.PI * 1.95);
  ctx.stroke();
  roundRect(ctx, cx - s * 0.62, cy - s * 0.02, s * 0.26, s * 0.5, s * 0.1);
  ctx.fill();
  roundRect(ctx, cx + s * 0.36, cy - s * 0.02, s * 0.26, s * 0.5, s * 0.1);
  ctx.fill();
  ctx.restore();
}

function iconWaveLogo(ctx, cx, cy, size) {
  const heights = [0.35, 0.72, 0.52, 0.92, 0.58, 0.8, 0.4];
  const colors = [
    "#8b5cf6",
    "#a855f7",
    "#ec4899",
    "#ffffff",
    "#f43f5e",
    "#ef4444",
    "#fb7185",
  ];
  const w = size / (heights.length * 1.7);
  const gap = w * 0.72;
  const totalW = heights.length * w + (heights.length - 1) * gap;
  let x = cx - totalW / 2;

  ctx.save();
  heights.forEach((h, i) => {
    const bh = size * h;
    ctx.fillStyle = colors[i % colors.length];
    roundRect(ctx, x, cy - bh / 2, w, bh, w / 2);
    ctx.fill();
    x += w + gap;
  });
  ctx.restore();
}

function iconZenithTriangle(ctx, cx, cy, s, color) {
  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = Math.max(2, s * 0.1);
  ctx.lineJoin = "round";
  ctx.beginPath();
  ctx.moveTo(cx, cy - s * 0.48);
  ctx.lineTo(cx + s * 0.44, cy + s * 0.1);
  ctx.lineTo(cx, cy + s * 0.48);
  ctx.lineTo(cx - s * 0.44, cy + s * 0.1);
  ctx.closePath();
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(cx - s * 0.2, cy + s * 0.16);
  ctx.lineTo(cx, cy - s * 0.2);
  ctx.lineTo(cx + s * 0.2, cy + s * 0.16);
  ctx.stroke();
  ctx.restore();
}

// ==========================================
// DECORATIONS
// ==========================================

function paintBackground(ctx, W, H, pal) {
  let g;
  if (pal.bgType === "diag") {
    g = ctx.createLinearGradient(0, 0, W, H);
    pal.bg.forEach((c, i) => g.addColorStop(i / (pal.bg.length - 1), c));
  } else {
    g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, pal.bg[0]);
    g.addColorStop(1, pal.bg[1]);
  }
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);

  if (pal.cloudRGB) {
    const clouds = [
      [70, H - 140, 340, 0.42],
      [W - 60, 50, 280, 0.26],
      [W / 2, H + 40, 460, 0.22],
    ];
    for (const [x, y, r, a] of clouds) {
      const rg = ctx.createRadialGradient(x, y, 0, x, y, r);
      rg.addColorStop(0, `rgba(${pal.cloudRGB},${a})`);
      rg.addColorStop(1, `rgba(${pal.cloudRGB},0)`);
      ctx.fillStyle = rg;
      ctx.fillRect(0, 0, W, H);
    }
  }

  if (pal.sparkle) {
    const rand = rng(42);
    ctx.save();
    for (let i = 0; i < 90; i++) {
      ctx.globalAlpha = 0.15 + rand() * 0.5;
      ctx.fillStyle = "#ffffff";
      ctx.beginPath();
      ctx.arc(rand() * W, rand() * H, 0.6 + rand() * 1.6, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }
}

function eqBars(
  ctx,
  pal,
  x,
  bottom,
  width,
  maxH,
  count,
  { seed = 7, alpha = 0.9, mountain = true } = {},
) {
  const rand = rng(seed);
  const step = width / count;
  const bw = step * 0.62;
  ctx.save();
  ctx.globalAlpha = alpha;
  for (let i = 0; i < count; i++) {
    const t = count > 1 ? i / (count - 1) : 0;
    const env = mountain
      ? Math.pow(Math.sin(Math.PI * Math.min(1, t * 0.92 + 0.04)), 1.1)
      : 1;
    const h = Math.max(5, maxH * env * (0.45 + rand() * 0.55));
    const g = ctx.createLinearGradient(0, bottom - h, 0, bottom);
    g.addColorStop(0, pal.accent2);
    g.addColorStop(1, pal.accent);
    ctx.fillStyle = g;
    roundRect(ctx, x + i * step, bottom - h, bw, h, bw / 2);
    ctx.fill();
  }
  ctx.restore();
}

function glowNote(ctx, pal, x, y, s) {
  ctx.save();
  ctx.shadowColor = pal.glow;
  ctx.shadowBlur = 16;
  iconNote(ctx, x, y, s, pal.accent2);
  ctx.restore();
}

function placeholderArt(ctx, pal, x, y, w, h) {
  const g = ctx.createLinearGradient(x, y, x + w, y + h);
  g.addColorStop(0, pal.accent);
  g.addColorStop(1, pal.accent2);
  ctx.save();
  ctx.fillStyle = g;
  ctx.globalAlpha = 0.55;
  ctx.fillRect(x, y, w, h);
  ctx.restore();
  iconNote(
    ctx,
    x + w / 2,
    y + h / 2,
    Math.min(w, h) * 0.5,
    pal.light ? "#ffffff" : "#e9ddff",
  );
}

// ==========================================
// SHARED PANELS: QUEUE ROWS + FOOTER
// ==========================================

function newCanvas(W, H, pal) {
  const canvas = createCanvas(W, H);
  const ctx = canvas.getContext("2d");
  paintBackground(ctx, W, H, pal);
  return { canvas, ctx };
}

function allTracks(data) {
  const current = data.current || {
    title: data.title,
    author: data.author,
    duration: data.duration,
    artworkURL: data.artworkURL,
    sourceKey: data.sourceKey,
    sourceName: data.sourceName,
    uri: data.uri,
    isStream: data.isStream,
  };
  const upcoming = Array.isArray(data.upcoming)
    ? data.upcoming
    : Array.isArray(data.queue)
      ? data.queue
      : [];
  return [current, ...upcoming];
}

async function drawQueuePanel(ctx, pal, y0, tracks, opts = {}) {
  const {
    title = "Queue",
    total = tracks.length,
    startIndex = 0,
    nowIndex = 0,
    emptyText = "No upcoming songs in queue — add more with ~play",
  } = opts;
  const x = 100;
  const w = 1336 + 72;
  const rowH = 108;
  const gap = 10;
  const h = 84 + Math.max(1, tracks.length) * (rowH + gap) + 8;

  panel(ctx, pal, x, y0, w, h, [24, 0, 24, 0]);

  iconList(ctx, 162, y0 + 40, 46, pal.accent2);
  drawText(ctx, title, 216, y0 + 52, {
    size: 34,
    weight: "700",
    color: pal.text,
  });
  const tw = measure(ctx, title, 34, "700");
  const pillText = `${total} Songs`;
  const pillW = measure(ctx, pillText, 22, "700") + 40;
  const pillX = 216 + tw + 28;
  ctx.fillStyle = pal.pill;
  roundRect(ctx, pillX, y0 + 20, pillW, 40, 20);
  ctx.fill();
  drawText(ctx, pillText, pillX + pillW / 2, y0 + 48, {
    size: 22,
    weight: "700",
    color: pal.pillText,
    align: "center",
  });

  if (!tracks.length) {
    const ry = y0 + 84;
    const rx = 123;
    const rw = 1364;
    ctx.fillStyle = pal.panel2;
    roundRect(ctx, rx, ry, rw, rowH, 18);
    ctx.fill();
    ctx.save();
    ctx.strokeStyle = pal.border;
    ctx.globalAlpha = 0.4;
    ctx.lineWidth = 1.5;
    roundRect(ctx, rx, ry, rw, rowH, 18);
    ctx.stroke();
    ctx.restore();

    drawText(ctx, emptyText, rx + rw / 2, ry + rowH / 2 + 9, {
      size: 26,
      weight: "600",
      color: pal.muted,
      align: "center",
    });
    return h;
  }

  const thumbs = await Promise.all(tracks.map((t) => safeImage(t.artworkURL)));

  tracks.forEach((t, i) => {
    const ry = y0 + 84 + i * (rowH + gap);
    const rx = 123;
    const rw = 1364;
    const isNow = nowIndex >= 0 && startIndex + i === nowIndex;
    const srcKey = resolveSourceKey(t);

    ctx.fillStyle = pal.panel2;
    roundRect(ctx, rx, ry, rw, rowH, 18);
    ctx.fill();
    ctx.save();
    ctx.strokeStyle = pal.border;
    ctx.globalAlpha = 0.5;
    ctx.lineWidth = 1.5;
    roundRect(ctx, rx, ry, rw, rowH, 18);
    ctx.stroke();
    ctx.restore();

    ctx.save();
    roundRect(ctx, rx + 1, ry + 1, 174, rowH - 2, 16);
    ctx.clip();
    if (thumbs[i]) drawCover(ctx, thumbs[i], rx + 1, ry + 1, 174, rowH - 2);
    else placeholderArt(ctx, pal, rx + 1, ry + 1, 174, rowH - 2);
    ctx.restore();

    // Small source avatar before song title in queue row
    drawSourceBadge(ctx, srcKey, rx + 215, ry + 40, 30);

    drawText(
      ctx,
      fitText(ctx, t.title || "Unknown title", 660, 32, "700"),
      rx + 239,
      ry + 50,
      { size: 32, weight: "700", color: pal.text },
    );
    drawText(
      ctx,
      fitText(ctx, t.author || "Unknown artist", 600, 27, "600"),
      rx + 197,
      ry + 88,
      { size: 27, weight: "600", color: pal.sub },
    );

    const dur = fmtDuration(t);
    const dw = measure(ctx, dur, 28, "600");
    const pillRight = rx + rw - 17;
    const pill2W = 204;
    const durRight = pillRight - pill2W - 36;
    drawText(ctx, dur, durRight, ry + 64, {
      size: 28,
      weight: "600",
      color: pal.muted,
      align: "right",
    });
    iconClock(ctx, durRight - dw - 24, ry + 54, 14, pal.muted);

    const px = pillRight - pill2W;
    const py = ry + 27;
    if (isNow) {
      ctx.fillStyle = pal.pill;
      roundRect(ctx, px, py, pill2W, 54, 27);
      ctx.fill();
      ctx.save();
      ctx.strokeStyle = pal.accent;
      ctx.lineWidth = 2;
      ctx.shadowColor = pal.glow;
      ctx.shadowBlur = 10;
      roundRect(ctx, px, py, pill2W, 54, 27);
      ctx.stroke();
      ctx.restore();
      iconPlay(ctx, px + 36, py + 27, 24, pal.pillText);
      drawText(ctx, "Now Playing", px + 62, py + 36, {
        size: 24,
        weight: "700",
        color: pal.pillText,
      });
    } else {
      ctx.save();
      ctx.strokeStyle = pal.border;
      ctx.lineWidth = 2;
      roundRect(ctx, px, py, pill2W, 54, 27);
      ctx.stroke();
      ctx.restore();
      drawText(
        ctx,
        `#${startIndex + i + 1}  Up next`,
        px + pill2W / 2,
        py + 36,
        { size: 23, weight: "600", color: pal.muted, align: "center" },
      );
    }
  });

  return h;
}

function drawFooter(ctx, pal, y1, requester) {
  const x = 100;
  const w = 1408;
  const h = 92;
  panel(ctx, pal, x, y1, w, h, [22, 0, 22, 0], { lineWidth: 2.5 });

  iconCrown(ctx, 172, y1 + 46, 50, pal.accent2);
  drawText(ctx, "Requested by:", 226, y1 + 57, {
    size: 28,
    weight: "500",
    color: pal.muted,
  });
  const lw = measure(ctx, "Requested by: ", 28, "500");
  drawText(
    ctx,
    fitText(ctx, requester || "Unknown", 330, 30, "700"),
    226 + lw,
    y1 + 57,
    { size: 30, weight: "700", color: pal.text },
  );

  ctx.save();
  ctx.strokeStyle = pal.border;
  ctx.globalAlpha = 0.8;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(618, y1 + 20);
  ctx.lineTo(618, y1 + 72);
  ctx.stroke();
  ctx.restore();

  iconBars(ctx, 690, y1 + 46, 38, pal.accent);
  drawText(ctx, "Music System · Zenith", 738, y1 + 56, {
    size: 26,
    weight: "500",
    color: pal.muted,
  });

  eqBars(ctx, pal, 1060, y1 + 74, 420, 58, 40, {
    seed: 11,
    alpha: 0.85,
    mountain: false,
  });
  return h;
}

// ==========================================
// CARD 1A: GOLD VINYL DARK CARD (NEW!)
// ==========================================

async function createGoldVinylCard(data = {}, pal) {
  const W = 1536;
  const H = 864;
  const { canvas, ctx } = newCanvas(W, H, pal);
  const srcKey = resolveSourceKey(data);

  // Subtle ambient radial glows behind vinyl & waveform
  const leftGlow = ctx.createRadialGradient(410, 420, 30, 410, 420, 430);
  leftGlow.addColorStop(0, "rgba(218,165,55,0.22)");
  leftGlow.addColorStop(0.55, "rgba(180,55,40,0.10)");
  leftGlow.addColorStop(1, "rgba(0,0,0,0)");
  ctx.fillStyle = leftGlow;
  ctx.fillRect(0, 0, W, H);

  const rightGlow = ctx.createRadialGradient(1120, 450, 20, 1120, 450, 380);
  rightGlow.addColorStop(0, "rgba(218,140,45,0.12)");
  rightGlow.addColorStop(1, "rgba(0,0,0,0)");
  ctx.fillStyle = rightGlow;
  ctx.fillRect(0, 0, W, H);

  // Outer card frame with gold metallic border
  const fx = 34;
  const fy = 34;
  const fw = W - 68;
  const fh = H - 68;
  ctx.save();
  roundRect(ctx, fx, fy, fw, fh, 30);
  const cardBg = ctx.createLinearGradient(fx, fy, fx + fw, fy + fh);
  cardBg.addColorStop(0, "rgba(17,15,12,0.96)");
  cardBg.addColorStop(0.55, "rgba(22,19,14,0.96)");
  cardBg.addColorStop(1, "rgba(14,12,10,0.98)");
  ctx.fillStyle = cardBg;
  ctx.fill();
  ctx.restore();

  ctx.save();
  const goldBorder = ctx.createLinearGradient(fx, fy, fx + fw, fy + fh);
  goldBorder.addColorStop(0, "#8d6a22");
  goldBorder.addColorStop(0.25, "#ffe494");
  goldBorder.addColorStop(0.55, "#b3872e");
  goldBorder.addColorStop(0.85, "#6b5018");
  goldBorder.addColorStop(1, "#cfa244");
  ctx.shadowColor = "rgba(240,193,75,0.45)";
  ctx.shadowBlur = 18;
  ctx.strokeStyle = goldBorder;
  ctx.lineWidth = 3.5;
  roundRect(ctx, fx, fy, fw, fh, 30);
  ctx.stroke();
  ctx.restore();

  // Vinyl disc (left)
  const vx = 415;
  const vy = 432;
  const outerR = 250;

  // Decorative wavy gold sound aura lines on outer sides
  ctx.save();
  ctx.strokeStyle = "rgba(225,180,82,0.22)";
  ctx.lineWidth = 2.5;
  for (let w = 0; w < 3; w++) {
    ctx.beginPath();
    for (let a = -0.4; a <= 0.4; a += 0.04) {
      const rr = outerR + 36 + w * 18 + Math.sin(a * 16 + w) * 6;
      const px = vx + Math.cos(a - 0.55) * rr;
      const py = vy + Math.sin(a - 0.55) * rr;
      if (a === -0.4) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.stroke();
  }
  for (let w = 0; w < 3; w++) {
    ctx.beginPath();
    for (let a = -0.4; a <= 0.4; a += 0.04) {
      const rr = outerR + 36 + w * 18 + Math.sin(a * 16 + w) * 6;
      const px = vx + Math.cos(a + Math.PI - 0.45) * rr;
      const py = vy + Math.sin(a + Math.PI - 0.45) * rr;
      if (a === -0.4) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.stroke();
  }
  ctx.restore();

  // Red + Gold glowing halo ring around vinyl
  ctx.save();
  const halo = ctx.createLinearGradient(
    vx - outerR,
    vy - outerR,
    vx + outerR,
    vy + outerR,
  );
  halo.addColorStop(0, "#ffe188");
  halo.addColorStop(0.5, "#e04838");
  halo.addColorStop(1, "#ffca5c");
  ctx.shadowColor = "rgba(255,90,54,0.55)";
  ctx.shadowBlur = 32;
  ctx.strokeStyle = halo;
  ctx.lineWidth = 8;
  ctx.beginPath();
  ctx.arc(vx, vy, outerR, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();

  // Black vinyl record body
  ctx.save();
  ctx.beginPath();
  ctx.arc(vx, vy, outerR - 4, 0, Math.PI * 2);
  ctx.fillStyle = "#0b0b0c";
  ctx.fill();
  ctx.clip();

  // Glossy diagonal light reflections
  for (const ang of [-0.6, Math.PI - 0.6]) {
    ctx.save();
    ctx.translate(vx, vy);
    ctx.rotate(ang);
    const sheen = ctx.createLinearGradient(0, -140, 0, 140);
    sheen.addColorStop(0, "rgba(255,240,190,0)");
    sheen.addColorStop(0.5, "rgba(255,240,190,0.16)");
    sheen.addColorStop(1, "rgba(255,240,190,0)");
    ctx.fillStyle = sheen;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.arc(0, 0, outerR, -0.35, 0.35);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  // Concentric vinyl grooves
  for (let r = 158; r < outerR - 8; r += 6) {
    ctx.strokeStyle =
      r % 12 === 0 ? "rgba(255,230,170,0.10)" : "rgba(255,255,255,0.05)";
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.arc(vx, vy, r, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.restore();

  // Center circular artwork
  const artR = 148;
  const songArtworkURL = data.artworkURL || data.current?.artworkURL || null;
  let artImg = await safeImage(songArtworkURL);
  if (!artImg && fs.existsSync(ART_FILE)) artImg = await safeImage(ART_FILE);

  ctx.save();
  ctx.beginPath();
  ctx.arc(vx, vy, artR, 0, Math.PI * 2);
  ctx.closePath();
  ctx.clip();
  if (artImg) {
    drawCover(ctx, artImg, vx - artR, vy - artR, artR * 2, artR * 2);
  } else {
    placeholderArt(ctx, pal, vx - artR, vy - artR, artR * 2, artR * 2);
  }
  ctx.restore();

  // Gold ring around artwork
  ctx.save();
  ctx.strokeStyle = "#f0c14b";
  ctx.lineWidth = 4;
  ctx.shadowColor = "rgba(240,193,75,0.65)";
  ctx.shadowBlur = 14;
  ctx.beginPath();
  ctx.arc(vx, vy, artR, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();

  // Tiny dark center spindle hole
  ctx.save();
  ctx.fillStyle = "rgba(10,9,7,0.82)";
  ctx.beginPath();
  ctx.arc(vx, vy, 13, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = "rgba(240,193,75,0.7)";
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.restore();

  // Crown on top of vinyl disc
  ctx.save();
  ctx.shadowColor = "rgba(255,212,96,0.75)";
  ctx.shadowBlur = 20;
  iconCrown(ctx, vx, vy - outerR - 48, 86, "#f4c85b");
  ctx.restore();

  // Right column content
  const rx = 740;
  const maxW = 695;

  // Pill badge: NOW PLAYING • HI-RES AUDIO
  const pillW = 410;
  const pillH = 54;
  ctx.save();
  ctx.fillStyle = "rgba(34,26,16,0.92)";
  roundRect(ctx, rx, 148, pillW, pillH, 27);
  ctx.fill();
  ctx.strokeStyle = "rgba(235,190,88,0.62)";
  ctx.lineWidth = 2;
  ctx.shadowColor = "rgba(240,193,75,0.35)";
  ctx.shadowBlur = 14;
  roundRect(ctx, rx, 148, pillW, pillH, 27);
  ctx.stroke();
  ctx.restore();

  // Mini bars icon inside pill
  const bHeights = [0.4, 0.85, 1, 0.7, 0.45];
  bHeights.forEach((h, i) => {
    const bh = 24 * h;
    ctx.fillStyle = "#f4c85b";
    roundRect(ctx, rx + 26 + i * 7, 175 - bh / 2, 4, bh, 2);
    ctx.fill();
  });
  drawText(ctx, "NOW PLAYING  •  ", rx + 72, 184, {
    size: 21,
    weight: "700",
    color: "#f2ca65",
  });
  const npW = measure(ctx, "NOW PLAYING  •  ", 21, "700");
  drawText(ctx, "HI-RES AUDIO", rx + 72 + npW, 184, {
    size: 21,
    weight: "700",
    color: "#ff5c4d",
  });

  // Source avatar RIGHT BEFORE the song title
  const badgeSize = 52;
  drawSourceBadge(ctx, srcKey, rx + badgeSize / 2, 268, badgeSize);

  // Big bold gold-cream title
  const rawTitle = data.title || data.current?.title || "Unknown Track";
  const fittedTitle = fitText(ctx, rawTitle, maxW - badgeSize - 24, 62, "800");
  ctx.save();
  setFont(ctx, 62, "800");
  const titleGrad = ctx.createLinearGradient(rx, 232, rx, 305);
  titleGrad.addColorStop(0, "#fff8de");
  titleGrad.addColorStop(1, "#f2c357");
  ctx.fillStyle = titleGrad;
  ctx.shadowColor = "rgba(240,193,75,0.35)";
  ctx.shadowBlur = 16;
  ctx.fillText(fittedTitle, rx + badgeSize + 18, 290);
  ctx.restore();

  // Artist name + note icon
  const artist = fitText(
    ctx,
    data.author || data.current?.author || "Unknown Artist",
    maxW - 56,
    34,
    "500",
  );
  drawText(ctx, artist, rx, 344, {
    size: 34,
    weight: "500",
    color: "#dcd4bd",
  });
  const aw = measure(ctx, artist, 34, "500");
  iconNote(ctx, rx + aw + 28, 332, 34, "#f0c14b");

  // Audio waveform (gold -> crimson)
  const isLive = Boolean(data.isStream) || data.duration === 0;
  const duration = Number(data.duration) || 0;
  const position = Number(data.position) || 0;
  const ratio = isLive
    ? 1
    : duration > 0
      ? Math.max(0, Math.min(1, position / duration))
      : 0;

  const waveX = rx;
  const waveW = maxW;
  const waveCenterY = 432;
  const waveCount = 62;
  const waveStep = waveW / waveCount;
  const rand = rng(99);
  for (let i = 0; i < waveCount; i++) {
    const t = i / (waveCount - 1);
    const pulse =
      0.35 +
      0.65 *
        Math.abs(
          Math.sin(t * Math.PI * 3.1 + 0.3) * Math.sin(t * Math.PI * 1.1 + 0.2),
        );
    const h = Math.max(10, 108 * pulse * (0.45 + rand() * 0.55));
    const bx = waveX + i * waveStep;
    const g = ctx.createLinearGradient(
      0,
      waveCenterY - h / 2,
      0,
      waveCenterY + h / 2,
    );
    if (t <= Math.max(0.45, ratio)) {
      g.addColorStop(0, "#ffe48f");
      g.addColorStop(0.5, "#f0b940");
      g.addColorStop(1, "#b8791e");
    } else {
      g.addColorStop(0, "#ff6855");
      g.addColorStop(0.5, "#d83c34");
      g.addColorStop(1, "#7c1e1e");
    }
    ctx.fillStyle = g;
    roundRect(ctx, bx, waveCenterY - h / 2, waveStep * 0.52, h, 3);
    ctx.fill();
  }

  // Progress bar
  const barY = 516;
  ctx.fillStyle = "#2d281f";
  roundRect(ctx, rx, barY - 5, maxW, 10, 5);
  ctx.fill();

  const fillW = Math.max(14, maxW * Math.max(0.02, ratio));
  const progGrad = ctx.createLinearGradient(rx, 0, rx + maxW, 0);
  progGrad.addColorStop(0, "#ffe28a");
  progGrad.addColorStop(0.65, "#f0b940");
  progGrad.addColorStop(1, "#e53e3e");
  ctx.fillStyle = progGrad;
  roundRect(ctx, rx, barY - 5, fillW, 10, 5);
  ctx.fill();

  const kx = Math.min(rx + maxW - 10, Math.max(rx + 10, rx + maxW * ratio));
  ctx.save();
  ctx.shadowColor = "rgba(255,214,102,0.85)";
  ctx.shadowBlur = 20;
  const knobG = ctx.createRadialGradient(kx - 3, barY - 3, 2, kx, barY, 16);
  knobG.addColorStop(0, "#fff8db");
  knobG.addColorStop(0.55, "#f5c44e");
  knobG.addColorStop(1, "#a97719");
  ctx.fillStyle = knobG;
  ctx.beginPath();
  ctx.arc(kx, barY, 15, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  drawText(ctx, fmtTime(position), rx, 558, {
    size: 24,
    weight: "600",
    color: "#c8be9e",
  });
  drawText(ctx, isLive ? "LIVE" : fmtTime(duration), rx + maxW, 558, {
    size: 24,
    weight: "600",
    color: "#c8be9e",
    align: "right",
  });

  // Control dock (Shuffle | Prev | Glowing Play/Pause | Next | Repeat)
  const dockX = rx + 65;
  const dockY = 594;
  const dockW = 550;
  const dockH = 98;
  ctx.save();
  ctx.fillStyle = "rgba(24,20,14,0.92)";
  roundRect(ctx, dockX, dockY, dockW, dockH, 22);
  ctx.fill();
  ctx.strokeStyle = "rgba(218,176,82,0.52)";
  ctx.lineWidth = 2;
  roundRect(ctx, dockX, dockY, dockW, dockH, 22);
  ctx.stroke();
  ctx.restore();

  const cyDock = dockY + dockH / 2;
  const drawMiniCircle = (cx, iconFn, color = "#e8c468") => {
    ctx.save();
    ctx.fillStyle = "rgba(40,34,24,0.85)";
    ctx.beginPath();
    ctx.arc(cx, cyDock, 30, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = "rgba(218,176,82,0.45)";
    ctx.lineWidth = 1.8;
    ctx.stroke();
    ctx.restore();
    iconFn(ctx, cx, cyDock, 30, color);
  };

  iconShuffle(ctx, dockX + 58, cyDock, 32, "#d8b45c");
  drawMiniCircle(dockX + 148, iconPrev);
  drawMiniCircle(dockX + dockW - 148, iconNext);
  iconRepeat(ctx, dockX + dockW - 58, cyDock, 32, "#d8b45c");

  // Center glowing Play / Pause button
  const pcx = dockX + dockW / 2;
  ctx.save();
  ctx.shadowColor = "rgba(255,78,66,0.85)";
  ctx.shadowBlur = 32;
  const ringG = ctx.createLinearGradient(
    pcx - 50,
    cyDock - 50,
    pcx + 50,
    cyDock + 50,
  );
  ringG.addColorStop(0, "#ffe48c");
  ringG.addColorStop(0.55, "#f0b940");
  ringG.addColorStop(1, "#e53e3e");
  ctx.fillStyle = "#1a150e";
  ctx.beginPath();
  ctx.arc(pcx, cyDock, 56, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = ringG;
  ctx.lineWidth = 6;
  ctx.stroke();
  ctx.restore();

  ctx.save();
  ctx.strokeStyle = "rgba(255,228,140,0.65)";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(pcx, cyDock, 44, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();

  if (data.paused) iconPlay(ctx, pcx + 3, cyDock, 44, "#ffe28a");
  else iconPause(ctx, pcx, cyDock, 44, "#ffe28a");

  // Bottom footer bar inside outer frame
  const fLineY = 740;
  ctx.save();
  ctx.strokeStyle = "rgba(200,155,60,0.32)";
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(fx + 36, fLineY);
  ctx.lineTo(fx + fw - 36, fLineY);
  ctx.stroke();
  ctx.restore();

  const fTextY = 794;
  iconCrown(ctx, fx + 62, fTextY - 9, 26, "#f0c14b");
  drawText(ctx, "Requested by: ", fx + 86, fTextY, {
    size: 22,
    weight: "500",
    color: "#a89f86",
  });
  const rbW = measure(ctx, "Requested by: ", 22, "500");
  const reqStr = fitText(ctx, data.requester || "Unknown", 220, 22, "700");
  drawText(ctx, reqStr, fx + 86 + rbW, fTextY, {
    size: 22,
    weight: "700",
    color: "#f2d88f",
  });

  const upNextX = fx + 440;
  const upNextTitle =
    data.upNextTitle ||
    (Array.isArray(data.upcoming) && data.upcoming[0]?.title) ||
    "None";
  iconNext(ctx, upNextX, fTextY - 8, 22, "#f0c14b");
  drawText(ctx, "Up Next: ", upNextX + 20, fTextY, {
    size: 22,
    weight: "500",
    color: "#a89f86",
  });
  const unW = measure(ctx, "Up Next: ", 22, "500");
  drawText(
    ctx,
    fitText(ctx, upNextTitle, 280, 22, "700"),
    upNextX + 20 + unW,
    fTextY,
    { size: 22, weight: "700", color: "#f2d88f" },
  );

  const volX = fx + 870;
  const volNum = Number.isFinite(Number(data.volume))
    ? Number(data.volume)
    : 70;
  iconVolume(ctx, volX, fTextY - 8, 24, "#f0c14b");
  drawText(ctx, "Volume: ", volX + 20, fTextY, {
    size: 22,
    weight: "500",
    color: "#a89f86",
  });
  const vW = measure(ctx, "Volume: ", 22, "500");
  drawText(ctx, `${volNum}%`, volX + 20 + vW, fTextY, {
    size: 22,
    weight: "700",
    color: "#f2d88f",
  });

  // Right brand: Zenith Audio
  iconZenithTriangle(ctx, fx + fw - 208, fTextY - 8, 34, "#f0c14b");
  drawText(ctx, "Zenith Audio", fx + fw - 44, fTextY, {
    size: 23,
    weight: "600",
    color: "#e2cf98",
    align: "right",
  });

  return canvas.toBuffer("image/png");
}

// ==========================================
// CARD 1B: MINIMAL SNITCH-STYLE NOW PLAYING
// ==========================================

async function createMinimalNowPlayingCard(data = {}, pal) {
  const W = 1400;
  const H = 780;
  const { canvas, ctx } = newCanvas(W, H, pal);
  const srcKey = resolveSourceKey(data);

  // Top header bar
  ctx.fillStyle = pal.panel;
  roundRect(ctx, 48, 44, W - 96, 130, 26);
  ctx.fill();
  ctx.strokeStyle = pal.border;
  ctx.lineWidth = 2;
  roundRect(ctx, 48, 44, W - 96, 130, 26);
  ctx.stroke();

  // Logo badge left
  ctx.fillStyle = pal.panel2;
  roundRect(ctx, 76, 64, 90, 90, 20);
  ctx.fill();
  ctx.strokeStyle = pal.border;
  ctx.lineWidth = 2;
  roundRect(ctx, 76, 64, 90, 90, 20);
  ctx.stroke();
  iconWaveLogo(ctx, 121, 109, 54);

  // Center NOW PLAYING
  drawText(ctx, "NOW PLAYING", W / 2, 122, {
    size: 38,
    weight: "800",
    color: pal.text,
    align: "center",
  });

  // Right brand
  drawText(ctx, "Zenith", W - 82, 118, {
    size: 24,
    weight: "700",
    color: pal.muted,
    align: "right",
  });

  // Main body card
  const bodyY = 204;
  const bodyH = 530;
  ctx.fillStyle = pal.panel;
  roundRect(ctx, 48, bodyY, W - 96, bodyH, 28);
  ctx.fill();
  ctx.strokeStyle = pal.border;
  ctx.lineWidth = 2;
  roundRect(ctx, 48, bodyY, W - 96, bodyH, 28);
  ctx.stroke();

  // Artwork box (left)
  const artX = 82;
  const artY = bodyY + 34;
  const artSize = 370;
  const songArtworkURL = data.artworkURL || data.current?.artworkURL || null;
  let artImg = await safeImage(songArtworkURL);
  if (!artImg && fs.existsSync(ART_FILE)) artImg = await safeImage(ART_FILE);

  ctx.save();
  roundRect(ctx, artX, artY, artSize, artSize, 26);
  ctx.fillStyle = pal.panel2;
  ctx.fill();
  ctx.clip();
  if (artImg) {
    drawCover(ctx, artImg, artX, artY, artSize, artSize);
  } else {
    iconWaveLogo(ctx, artX + artSize / 2, artY + artSize / 2, 190);
  }
  ctx.restore();
  ctx.strokeStyle = pal.border;
  ctx.lineWidth = 2;
  roundRect(ctx, artX, artY, artSize, artSize, 26);
  ctx.stroke();

  // Right text metadata with source avatar before song title
  const tx = 510;
  const maxTW = W - tx - 86;
  const title = data.title || data.current?.title || "Unknown Track";
  const author = data.author || data.current?.author || "Unknown Artist";
  const isPaused = Boolean(data.paused);
  const volume = Number.isFinite(Number(data.volume))
    ? Number(data.volume)
    : 70;
  const loopLabel =
    data.loop === "track"
      ? "Track Loop"
      : data.loop === "queue"
        ? "Queue Loop"
        : "No Repeat";
  const upcomingCount = Array.isArray(data.upcoming)
    ? data.upcoming.length
    : Number(data.queueCount) || 0;

  drawSourceBadge(ctx, srcKey, tx + 24, bodyY + 80, 48);
  drawText(
    ctx,
    fitText(ctx, title, maxTW - 64, 48, "800"),
    tx + 62,
    bodyY + 96,
    { size: 48, weight: "800", color: pal.text },
  );
  drawText(ctx, fitText(ctx, author, maxTW, 34, "500"), tx, bodyY + 150, {
    size: 34,
    weight: "500",
    color: pal.sub,
  });

  drawText(
    ctx,
    `Status: ${isPaused ? "Paused" : "Playing"}  |  Volume: ${volume}%  |  ${loopLabel}`,
    tx,
    bodyY + 252,
    { size: 28, weight: "500", color: pal.text },
  );
  drawText(
    ctx,
    `Requested by: ${fitText(ctx, data.requester || "Unknown", 520, 28, "500")}`,
    tx,
    bodyY + 306,
    { size: 28, weight: "500", color: pal.muted },
  );

  // Progress bar
  const isLive = Boolean(data.isStream) || data.duration === 0;
  const duration = Number(data.duration) || 0;
  const position = Number(data.position) || 0;
  const ratio = isLive
    ? 1
    : duration > 0
      ? Math.max(0, Math.min(1, position / duration))
      : 0;
  const barX = 82;
  const barW = W - 164;
  const barY = bodyY + 448;

  ctx.fillStyle = pal.track;
  roundRect(ctx, barX, barY - 6, barW, 12, 6);
  ctx.fill();

  if (ratio > 0) {
    ctx.fillStyle = pal.accent;
    roundRect(ctx, barX, barY - 6, Math.max(12, barW * ratio), 12, 6);
    ctx.fill();
  }

  const kx = barX + barW * ratio;
  ctx.fillStyle = pal.knob;
  ctx.beginPath();
  ctx.arc(
    Math.min(barX + barW - 4, Math.max(barX + 4, kx)),
    barY,
    12,
    0,
    Math.PI * 2,
  );
  ctx.fill();

  drawText(ctx, fmtTime(position), barX, barY + 48, {
    size: 26,
    weight: "600",
    color: pal.muted,
  });
  drawText(ctx, `${upcomingCount} tracks in queue`, W / 2, barY + 48, {
    size: 26,
    weight: "700",
    color: pal.text,
    align: "center",
  });
  drawText(ctx, isLive ? "LIVE" : fmtTime(duration), barX + barW, barY + 48, {
    size: 26,
    weight: "600",
    color: pal.muted,
    align: "right",
  });

  return canvas.toBuffer("image/png");
}

// ==========================================
// CARD 1C: NOW PLAYING (ZENITH NEON)
// ==========================================

function splitTitle(ctx, title, maxW) {
  const clean = String(title || "Unknown title")
    .replace(/\s+/g, " ")
    .trim();
  const sep = clean.match(/\s[-–—|]\s/);
  if (sep) {
    return [
      clean.slice(0, sep.index).trim(),
      clean.slice(sep.index + sep[0].length).trim(),
    ];
  }
  setFont(ctx, 46, "700");
  if (ctx.measureText(clean).width <= maxW) return [clean, ""];
  const words = clean.split(" ");
  let l1 = "";
  let i = 0;
  while (
    i < words.length &&
    ctx.measureText(`${l1} ${words[i]}`.trim()).width <= maxW
  ) {
    l1 = `${l1} ${words[i]}`.trim();
    i++;
  }
  if (!l1) {
    l1 = words[0];
    i = 1;
  }
  return [l1, words.slice(i).join(" ")];
}

async function createNowPlayingCard(data = {}, themeName = "gold") {
  const pal = THEMES[themeName] || THEMES.gold;
  if (pal.goldVinyl) return createGoldVinylCard(data, pal);
  if (pal.minimal) return createMinimalNowPlayingCard(data, pal);

  const W = CARD_WIDTH;
  const srcKey = resolveSourceKey(data);

  const upcoming = Array.isArray(data.upcoming)
    ? data.upcoming
    : Array.isArray(data.queue)
      ? data.queue
      : [];
  const shown = upcoming.slice(0, 3);
  const queueH = 84 + Math.max(1, shown.length) * 118 + 8;
  const queueY = 600;
  const footerY = queueY + queueH + 30;
  const H = footerY + 92 + 30;

  const { canvas, ctx } = newCanvas(W, H, pal);

  eqBars(ctx, pal, 1262, 52, 230, 40, 34, {
    seed: 3,
    alpha: 0.9,
    mountain: false,
  });
  glowNote(ctx, pal, 1140, 30, 46);

  glowNote(ctx, pal, 80, 175, 50);
  glowNote(ctx, pal, 102, 290, 58);
  glowNote(ctx, pal, 1442, 125, 54);
  glowNote(ctx, pal, 1432, 480, 52);
  glowNote(ctx, pal, 36, 735, 46);

  panel(ctx, pal, 145, 55, 1365, 520, [34, 34, 34, 34]);

  const songArtworkURL = data.artworkURL || data.current?.artworkURL || null;
  let artImg = await safeImage(songArtworkURL);
  if (!artImg && fs.existsSync(ART_FILE)) artImg = await safeImage(ART_FILE);

  const cx = 335;
  const cy = 265;
  const radius = 152;
  if (artImg) {
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, radius, 0, Math.PI * 2);
    ctx.closePath();
    ctx.clip();
    drawCover(ctx, artImg, cx - radius, cy - radius, radius * 2, radius * 2);
    ctx.restore();
  } else {
    const rg = ctx.createRadialGradient(cx, cy, 10, cx, cy, 160);
    rg.addColorStop(0, pal.accent2);
    rg.addColorStop(1, pal.accent);
    ctx.save();
    ctx.globalAlpha = 0.28;
    ctx.fillStyle = rg;
    ctx.beginPath();
    ctx.arc(cx, cy, radius, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    iconHeadphones(ctx, cx, cy + 10, 170, pal.accent2);
    iconCrown(ctx, cx, cy - 8, 62, pal.accent2);
  }
  ctx.save();
  ctx.shadowColor = pal.glow;
  ctx.shadowBlur = 26;
  ctx.strokeStyle = pal.accent;
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.arc(cx, cy, radius + 3, 0, Math.PI * 2);
  ctx.stroke();
  ctx.globalAlpha = 0.45;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(cx, cy, radius + 20, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();
  iconCrown(ctx, 316, 84, 78, pal.accent2);

  panel(ctx, pal, 535, 58, 290, 72, [20, 20, 20, 20], {
    fill: pal.panel,
    lineWidth: 2.5,
  });
  iconNote(ctx, 585, 94, 44, pal.accent2);
  drawText(ctx, "Now Playing", 625, 104, {
    size: 28,
    weight: "700",
    color: pal.text,
  });
  ctx.save();
  ctx.fillStyle = pal.accent;
  ctx.globalAlpha = 0.9;
  for (let i = 0; i < 3; i++) {
    ctx.beginPath();
    ctx.moveTo(845 + i * 22, 92);
    ctx.lineTo(858 + i * 22, 92);
    ctx.lineTo(844 + i * 22, 112);
    ctx.lineTo(831 + i * 22, 112);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();

  // Source avatar RIGHT BEFORE the song title
  drawSourceBadge(ctx, srcKey, 582, 201, 44);

  const [line1, line2] = splitTitle(
    ctx,
    data.title || data.current?.title,
    562,
  );
  drawText(ctx, fitText(ctx, line1, 562, 46, "700"), 614, 216, {
    size: 46,
    weight: "700",
    color: pal.text,
  });
  if (line2) {
    drawText(ctx, fitText(ctx, line2, 620, 38, "700"), 560, 268, {
      size: 38,
      weight: "700",
      color: pal.subTitle,
    });
  }

  iconUser(ctx, 577, 309, 38, pal.accent2);
  drawText(
    ctx,
    fitText(
      ctx,
      data.author || data.current?.author || "Unknown artist",
      520,
      28,
      "500",
    ),
    625,
    320,
    { size: 28, weight: "500", color: pal.text },
  );

  const isLive = Boolean(data.isStream) || data.duration === 0;
  const duration = Number(data.duration) || 0;
  const position = Number(data.position) || 0;
  const ratio = isLive
    ? 1
    : duration > 0
      ? Math.max(0, Math.min(1, position / duration))
      : 0;
  const barX = 560;
  const barW = 617;
  const barY = 357;
  ctx.fillStyle = pal.track;
  roundRect(ctx, barX, barY - 8, barW, 16, 8);
  ctx.fill();
  if (ratio > 0) {
    const g = ctx.createLinearGradient(barX, 0, barX + barW, 0);
    g.addColorStop(0, pal.accent);
    g.addColorStop(1, pal.accent2);
    ctx.fillStyle = g;
    roundRect(ctx, barX, barY - 8, Math.max(16, barW * ratio), 16, 8);
    ctx.fill();
  }
  const kx = barX + barW * ratio;
  ctx.save();
  ctx.shadowColor = pal.glow;
  ctx.shadowBlur = 14;
  ctx.fillStyle = pal.knob;
  ctx.beginPath();
  ctx.arc(Math.min(kx, barX + barW - 6), barY, 12, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = pal.accent;
  ctx.lineWidth = 4;
  ctx.stroke();
  ctx.restore();

  iconClock(ctx, 572, 393, 12, pal.muted);
  drawText(ctx, fmtTime(position), 597, 402, {
    size: 26,
    weight: "500",
    color: pal.muted,
  });
  const totalText = isLive ? "LIVE" : fmtTime(duration);
  const ttw = measure(ctx, totalText, 26, "500");
  drawText(ctx, totalText, 1172, 402, {
    size: 26,
    weight: "500",
    color: pal.muted,
    align: "right",
  });
  iconClock(ctx, 1172 - ttw - 26, 393, 12, pal.muted);

  eqBars(ctx, pal, 1195, 322, 295, 165, 36, {
    seed: 5,
    alpha: 0.55,
    mountain: true,
  });
  ctx.save();
  ctx.shadowColor = pal.glow;
  ctx.shadowBlur = 18;
  const sg = ctx.createLinearGradient(1230, 0, 1470, 0);
  sg.addColorStop(0, pal.accent);
  sg.addColorStop(1, pal.accent2);
  ctx.fillStyle = sg;
  ctx.font = `italic 700 104px ${SCRIPT_FONT}`;
  ctx.textAlign = "center";
  ctx.textBaseline = "alphabetic";
  ctx.fillText("Music", 1346, 362);
  ctx.strokeStyle = pal.accent;
  ctx.lineWidth = 4;
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.moveTo(1262, 392);
  ctx.bezierCurveTo(1320, 372, 1400, 372, 1468, 384);
  ctx.stroke();
  ctx.restore();
  iconCrown(ctx, 1390, 276, 56, pal.accent2);
  drawText(ctx, "Enjoy the Vibes", 1388, 424, {
    size: 21,
    weight: "500",
    color: pal.muted,
    align: "center",
  });
  iconNote(ctx, 1488, 417, 22, pal.accent2);

  const btns = [
    { x: 565, w: 140, label: "Shuffle", icon: iconShuffle },
    { x: 720, w: 140, label: "Previous", icon: iconPrev },
    { x: 1040, w: 140, label: "Next", icon: iconNext },
    { x: 1197, w: 142, label: "Stop", icon: iconStop },
  ];
  for (const b of btns) {
    panel(ctx, pal, b.x, 453, b.w, 88, [16, 16, 16, 16], {
      fill: pal.panel2,
      glow: false,
      lineWidth: 2,
    });
    b.icon(ctx, b.x + b.w / 2, 485, 38, pal.text);
    drawText(ctx, b.label, b.x + b.w / 2, 525, {
      size: 22,
      weight: "600",
      color: pal.text,
      align: "center",
    });
  }
  const pcx = 950;
  const pcy = 497;
  const pg = ctx.createRadialGradient(pcx, pcy, 6, pcx, pcy, 66);
  pg.addColorStop(0, pal.accent);
  pg.addColorStop(1, pal.border);
  ctx.save();
  ctx.fillStyle = pg;
  ctx.globalAlpha = 0.35;
  ctx.beginPath();
  ctx.arc(pcx, pcy, 64, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
  ctx.save();
  ctx.shadowColor = pal.glow;
  ctx.shadowBlur = 28;
  ctx.strokeStyle = pal.accent2;
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.arc(pcx, pcy, 66, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();
  if (data.paused) iconPlay(ctx, pcx + 3, pcy, 62, pal.text);
  else iconPause(ctx, pcx, pcy, 62, pal.text);

  await drawQueuePanel(ctx, pal, queueY, shown, {
    title: "Queue",
    total: upcoming.length,
    startIndex: 0,
    nowIndex: -1,
  });
  drawFooter(ctx, pal, footerY, data.requester);

  return canvas.toBuffer("image/png");
}

// ==========================================
// CARD 2: QUEUE
// ==========================================

const QUEUE_PER_PAGE = 6;

async function createQueueCard(data = {}, themeName = "dark") {
  const pal = THEMES[themeName] || THEMES.dark;
  const W = CARD_WIDTH;
  const tracks = allTracks(data);
  const pages = Math.max(1, Math.ceil(tracks.length / QUEUE_PER_PAGE));
  const page = Math.max(0, Math.min(pages - 1, Number(data.page) || 0));
  const slice = tracks.slice(
    page * QUEUE_PER_PAGE,
    page * QUEUE_PER_PAGE + QUEUE_PER_PAGE,
  );

  const topY = 40;
  const queueH = 84 + Math.max(1, slice.length) * 118 + 8;
  const footerY = topY + queueH + 30;
  const H = footerY + 92 + 30;

  const { canvas, ctx } = newCanvas(W, H, pal);
  const used = await drawQueuePanel(ctx, pal, topY, slice, {
    title: pages > 1 ? `Queue · Page ${page + 1}/${pages}` : "Queue",
    total: tracks.length,
    startIndex: page * QUEUE_PER_PAGE,
    nowIndex: 0,
  });
  drawFooter(ctx, pal, topY + used + 30, data.requester);
  return canvas.toBuffer("image/png");
}

// ==========================================
// CARD 3: SEARCH RESULTS
// ==========================================

async function createSearchCard(data = {}, themeName = "dark") {
  const pal = THEMES[themeName] || THEMES.dark;
  const W = CARD_WIDTH;
  const tracks = (data.tracks || []).slice(0, 10);
  const rowH = 96;
  const gap = 10;
  const headH = 112;
  const panelH = headH + Math.max(1, tracks.length) * (rowH + gap) + 10;
  const topY = 40;
  const footerY = topY + panelH + 30;
  const H = footerY + 92 + 30;

  const { canvas, ctx } = newCanvas(W, H, pal);
  panel(ctx, pal, 100, topY, 1408, panelH, [24, 0, 24, 0]);

  iconNote(ctx, 168, topY + 52, 54, pal.accent2);
  drawText(ctx, "Search Results", 216, topY + 52, {
    size: 36,
    weight: "700",
    color: pal.text,
  });
  const q = fitText(
    ctx,
    `Results for "${data.query || "..."}"`,
    760,
    24,
    "500",
  );
  drawText(ctx, q, 216, topY + 90, { size: 24, weight: "500", color: pal.sub });
  const pillText = `${tracks.length} results`;
  const pillW = measure(ctx, pillText, 22, "700") + 44;
  ctx.fillStyle = pal.pill;
  roundRect(ctx, 1488 - pillW - 8, topY + 30, pillW, 44, 22);
  ctx.fill();
  drawText(ctx, pillText, 1488 - pillW / 2 - 8, topY + 60, {
    size: 22,
    weight: "700",
    color: pal.pillText,
    align: "center",
  });

  const thumbs = await Promise.all(tracks.map((t) => safeImage(t.artworkURL)));
  tracks.forEach((t, i) => {
    const ry = topY + headH + i * (rowH + gap);
    const rx = 123;
    const rw = 1364;
    ctx.fillStyle = pal.panel2;
    roundRect(ctx, rx, ry, rw, rowH, 18);
    ctx.fill();
    ctx.save();
    ctx.strokeStyle = pal.border;
    ctx.globalAlpha = 0.5;
    ctx.lineWidth = 1.5;
    roundRect(ctx, rx, ry, rw, rowH, 18);
    ctx.stroke();
    ctx.restore();

    ctx.fillStyle = pal.pill;
    ctx.beginPath();
    ctx.arc(rx + 44, ry + rowH / 2, 24, 0, Math.PI * 2);
    ctx.fill();
    drawText(ctx, i + 1, rx + 44, ry + rowH / 2 + 9, {
      size: 26,
      weight: "700",
      color: pal.pillText,
      align: "center",
    });

    ctx.save();
    roundRect(ctx, rx + 86, ry + 10, 120, rowH - 20, 12);
    ctx.clip();
    if (thumbs[i]) drawCover(ctx, thumbs[i], rx + 86, ry + 10, 120, rowH - 20);
    else placeholderArt(ctx, pal, rx + 86, ry + 10, 120, rowH - 20);
    ctx.restore();

    drawSourceBadge(ctx, resolveSourceKey(t), rx + 247, ry + 34, 28);
    drawText(
      ctx,
      fitText(ctx, t.title || "Unknown title", 720, 30, "700"),
      rx + 270,
      ry + 44,
      { size: 30, weight: "700", color: pal.text },
    );
    drawText(
      ctx,
      fitText(ctx, t.author || "Unknown artist", 600, 25, "600"),
      rx + 232,
      ry + 76,
      { size: 25, weight: "600", color: pal.sub },
    );

    const dur = fmtDuration(t);
    const dw = measure(ctx, dur, 28, "600");
    drawText(ctx, dur, rx + rw - 30, ry + rowH / 2 + 10, {
      size: 28,
      weight: "600",
      color: pal.muted,
      align: "right",
    });
    iconClock(ctx, rx + rw - 30 - dw - 24, ry + rowH / 2, 14, pal.muted);
  });

  if (!tracks.length) {
    drawText(ctx, "Koi result nahi mila.", 804, topY + headH + 60, {
      size: 28,
      weight: "600",
      color: pal.muted,
      align: "center",
    });
  }

  drawFooter(ctx, pal, footerY, data.requester);
  return canvas.toBuffer("image/png");
}

// ==========================================
// CARD 4: HELP MENU PAGE (exact same as help.js!)
// ==========================================

async function createHelpCard(data = {}, themeName = "dark") {
  const { createHomeCard } = require("./help");
  return createHomeCard({
    prefix: data.prefix || "~",
    logoURL: data.logoURL || null,
    themeName,
  });
}

// ==========================================
// HELPER FOR Music.js / help.js
// ==========================================

async function renderForGuild(guildId, kind, data) {
  const theme = getTheme(guildId, kind);
  if (kind === "queue") return createQueueCard(data, theme);
  if (kind === "search") return createSearchCard(data, theme);
  if (kind === "help") return createHelpCard(data, theme);
  return createNowPlayingCard(data, theme);
}

// ==========================================
// ~theme DASHBOARD
// ==========================================

const SAMPLE_TRACKS = [
  {
    title: "Pal Pal",
    author: "Afusic",
    duration: 147000,
    sourceKey: "deezer",
  },
  {
    title: "Pal Pal (Remix)",
    author: "AliSoomroMusic",
    duration: 198000,
    sourceKey: "spotify",
  },
  {
    title: "Alfaaz",
    author: "Hamza Malik, Zain Zohaib",
    duration: 185000,
    sourceKey: "youtube",
  },
  {
    title: "Midnight Rain",
    author: "Lofi Collective",
    duration: 243000,
    sourceKey: "deezer",
  },
  {
    title: "Golden Hour",
    author: "Daydream",
    duration: 205000,
    sourceKey: "spotify",
  },
];

const previewCache = new Map();

async function getPreview(kind, themeName, requester, logoURL = null) {
  const key = `${kind}:${themeName}:${requester}`;
  if (previewCache.has(key)) return previewCache.get(key);
  let buffer;
  if (kind === "queue") {
    buffer = await createQueueCard(
      {
        current: SAMPLE_TRACKS[0],
        upcoming: SAMPLE_TRACKS.slice(1),
        requester,
      },
      themeName,
    );
  } else if (kind === "search") {
    buffer = await createSearchCard(
      { query: "pal pal", tracks: SAMPLE_TRACKS, requester },
      themeName,
    );
  } else if (kind === "help") {
    buffer = await createHelpCard({ prefix: "~", logoURL }, themeName);
  } else {
    buffer = await createNowPlayingCard(
      {
        title: SAMPLE_TRACKS[0].title,
        author: SAMPLE_TRACKS[0].author,
        sourceKey: "deezer",
        upcoming: SAMPLE_TRACKS.slice(1, 4),
        upNextTitle: SAMPLE_TRACKS[1].title,
        position: 42000,
        duration: SAMPLE_TRACKS[0].duration,
        paused: false,
        volume: 85,
        loop: "off",
        requester,
      },
      themeName,
    );
  }
  previewCache.set(key, buffer);
  return buffer;
}

function settingsEmbed(guildId) {
  const t = getGuildThemes(guildId);
  return new EmbedBuilder()
    .setColor(EMBED_COLOR)
    .setTitle("Server Theme Settings")
    .setDescription(
      "Manage and preview your server's card designs.\n\n" +
        `• **General Theme**: \`${t.general}\`\n` +
        `• **Music Card**: \`${t.music}\`\n` +
        `• **Queue Card**: \`${t.queue}\`\n` +
        `• **Search Card**: \`${t.search}\`\n` +
        `• **Help Menu Page**: \`${t.help}\`\n\n` +
        "Click the **Available** button below to open the interactive preview dashboard!",
    )
    .setTimestamp();
}

function availableRow() {
  return new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId("theme_available")
      .setLabel("Available")
      .setEmoji("🖼️")
      .setStyle(ButtonStyle.Primary),
  );
}

function kindMenu(selectedKind) {
  return new ActionRowBuilder().addComponents(
    new StringSelectMenuBuilder()
      .setCustomId("theme_kind")
      .setPlaceholder("Select a card...")
      .addOptions(
        Object.entries(CARD_KINDS).map(([value, k]) => ({
          label: k.label,
          value,
          description: k.description,
          emoji: k.emoji,
          default: value === selectedKind,
        })),
      ),
  );
}

function navRow() {
  return new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId("theme_prev")
      .setEmoji("◀️")
      .setStyle(ButtonStyle.Primary),
    new ButtonBuilder()
      .setCustomId("theme_apply")
      .setLabel("Apply Theme")
      .setEmoji("✅")
      .setStyle(ButtonStyle.Success),
    new ButtonBuilder()
      .setCustomId("theme_back")
      .setLabel("Back")
      .setStyle(ButtonStyle.Secondary),
    new ButtonBuilder()
      .setCustomId("theme_next")
      .setEmoji("▶️")
      .setStyle(ButtonStyle.Primary),
  );
}

function canManageTheme(member) {
  return Boolean(
    member?.permissions?.has(PermissionFlagsBits.ManageGuild) ||
    member?.permissions?.has(PermissionFlagsBits.Administrator),
  );
}

async function handleTheme(message, args = [], prefix = "~") {
  const guild = message.guild;
  const ownerId = message.author.id;
  const requester = message.author.username;
  const logoURL =
    message.client?.user?.displayAvatarURL({
      extension: "png",
      size: 128,
    }) || null;

  if (args[0]?.toLowerCase() === "list") {
    return message.reply(
      `🎨 Available themes: ${THEME_ORDER.map((n) => `\`${n}\``).join(", ")}\n` +
        `Use \`${prefix}theme <name>\` to apply one to every card, or \`${prefix}theme\` to open the dashboard.`,
    );
  }

  if (args[0]) {
    const name = args[0].toLowerCase();
    if (!THEMES[name]) {
      return message.reply(
        `❌ \`${args[0]}\` naam ka theme nahi mila. Available: ${THEME_ORDER.map((n) => `\`${n}\``).join(", ")}`,
      );
    }
    if (!canManageTheme(message.member)) {
      return message.reply(
        "❌ Theme badalne ke liye **Manage Server** permission chahiye.",
      );
    }
    for (const key of Object.keys(DEFAULT_THEMES))
      setGuildTheme(guild.id, key, name);
    return message.reply(
      `✅ **${THEMES[name].label}** theme sab cards (including Help Menu) par apply ho gaya.`,
    );
  }

  const state = { mode: "settings", kind: "music", idx: 0 };
  const themeOf = (kind) =>
    Math.max(0, THEME_ORDER.indexOf(getGuildThemes(guild.id)[kind]));

  const settingsPayload = () => ({
    embeds: [settingsEmbed(guild.id)],
    attachments: [],
    files: [],
    components: [availableRow()],
  });

  async function dashboardPayload() {
    const themeName = THEME_ORDER[state.idx];
    const buffer = await getPreview(state.kind, themeName, requester, logoURL);
    const fileName = `theme-${state.kind}-${themeName}.png`;
    const embed = new EmbedBuilder()
      .setColor(EMBED_COLOR)
      .setTitle(
        `Theme Preview: ${THEMES[themeName].label} (${CARD_KINDS[state.kind].short})`,
      )
      .setDescription(
        "Use the navigation buttons (◀️ and ▶️) to cycle themes.\n" +
          "Use the dropdown menu to preview different cards.\n" +
          "Click **Apply Theme** to set this theme for the server.",
      )
      .setImage(`attachment://${fileName}`)
      .setTimestamp();
    return {
      embeds: [embed],
      attachments: [],
      files: [{ attachment: buffer, name: fileName }],
      components: [kindMenu(state.kind), navRow()],
    };
  }

  const sent = await message.reply({
    embeds: [settingsEmbed(guild.id)],
    components: [availableRow()],
  });

  const collector = sent.createMessageComponentCollector({
    filter: (i) => i.customId.startsWith("theme_"),
    time: DASHBOARD_LIFETIME_MS,
  });

  collector.on("collect", async (interaction) => {
    if (interaction.user.id !== ownerId) {
      return interaction
        .reply({
          content: `❌ Yeh dashboard aapke liye nahi hai. Apna \`${prefix}theme\` chalayein.`,
          flags: MessageFlags.Ephemeral,
        })
        .catch(() => {});
    }

    try {
      const id = interaction.customId;

      if (id === "theme_apply") {
        if (!canManageTheme(interaction.member)) {
          return interaction.reply({
            content:
              "❌ Theme apply karne ke liye **Manage Server** permission chahiye.",
            flags: MessageFlags.Ephemeral,
          });
        }
        const themeName = THEME_ORDER[state.idx];
        setGuildTheme(guild.id, state.kind, themeName);
        return interaction.reply({
          content: `✅ **${THEMES[themeName].label}** theme **${CARD_KINDS[state.kind].short}** par apply ho gaya.`,
          flags: MessageFlags.Ephemeral,
        });
      }

      if (id === "theme_available") {
        state.mode = "dashboard";
        state.idx = themeOf(state.kind);
      } else if (id === "theme_kind") {
        state.kind = interaction.values[0];
        state.idx = themeOf(state.kind);
      } else if (id === "theme_prev") {
        state.idx = (state.idx - 1 + THEME_ORDER.length) % THEME_ORDER.length;
      } else if (id === "theme_next") {
        state.idx = (state.idx + 1) % THEME_ORDER.length;
      } else if (id === "theme_back") {
        state.mode = "settings";
      }

      await interaction.deferUpdate();
      return await interaction.editReply(
        state.mode === "settings"
          ? settingsPayload()
          : await dashboardPayload(),
      );
    } catch (error) {
      console.error("Theme dashboard interaction failed:", error);
    }
  });

  collector.on("end", async () => {
    await sent.edit({ components: [] }).catch(() => {});
  });
}

module.exports = {
  THEMES,
  THEME_ORDER,
  getTheme,
  getGuildThemes,
  setGuildTheme,
  resolveSourceKey,
  drawSourceBadge,
  createNowPlayingCard,
  createQueueCard,
  createSearchCard,
  createHelpCard,
  renderForGuild,
  handleTheme,
};
