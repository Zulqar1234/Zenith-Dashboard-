"use strict";

// ==========================================
// ZENITH HELP SYSTEM (THEME-AWARE + VECTOR ICONS)
//  - ~theme ke Help Menu theme ke hisaab se colors auto-change hote hain
//  - Flat Snitch-style vector icons card pe (100% crisp har OS pe)
//  - Optional custom server emoji IDs dropdown ke liye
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
  ModalBuilder,
  StringSelectMenuBuilder,
  TextInputBuilder,
  TextInputStyle,
} = require("discord.js");
const { HELP_CATEGORIES: CATEGORIES } = require("./commandDeffins");

const BOT_NAME = "Zenith";
const BOT_VERSION = "v1.0.0";
const MENU_LIFETIME_MS = 3 * 60 * 1000;
const PER_PAGE = 24;
const THEME_FILE = path.join(__dirname, "themes.json");

// Optional: Agar 100% same icons dropdown mein chahiye to apni server emoji ID daalein
// Example: music: "<:music:123456789012345678>"
const CUSTOM_DROPDOWN_EMOJIS = {
  // home: "",
  // filter: "",
  // spotify: "",
  // utility: "",
  // economy: "",
  // fun: "",
  // information: "",
  // leveling: "",
  // management: "",
  // moderation: "",
  // music: "",
  // playlists: "",
  // settings: "",
  // sources: "",
  // stats: "",
  // tickets: "",
  // voice: "",
};

const W = 1126;
const H = 876;
const FONT = '"Poppins","Segoe UI",Arial,sans-serif';

// ==========================================
// THEME PALETTES (synced with MusicCard.js)
// ==========================================

const HELP_PALETTES = {
  purple: {
    bgType: "vertical",
    bg: ["#04020c", "#10092f"],
    cloudRGB: "124,58,237",
    box: "rgba(22,13,58,0.92)",
    boxBorder: "rgba(139,92,246,0.55)",
    shadow: "rgba(139,92,246,0.22)",
    title: "#ffffff",
    sub: "#c4b5fd",
    muted: "#b7a7eb",
    accent: "#8b5cf6",
    activeBox: "#8b5cf6",
    activeIcon: "#ffffff",
    embedColor: 0x8b5cf6,
    light: false,
  },
  dark: {
    bgType: "vertical",
    bg: ["#0b0c10", "#15171f"],
    cloudRGB: "91,140,255",
    box: "rgba(26,29,39,0.95)",
    boxBorder: "rgba(74,85,112,0.7)",
    shadow: "rgba(0,0,0,0.4)",
    title: "#ffffff",
    sub: "#9db8ff",
    muted: "#a4adc2",
    accent: "#5b8cff",
    activeBox: "#5b8cff",
    activeIcon: "#ffffff",
    embedColor: 0x5b8cff,
    light: false,
  },
  gradient: {
    bgType: "diag",
    bg: ["#7c3aed", "#ec4899", "#2563eb"],
    cloudRGB: null,
    box: "rgba(255,255,255,0.16)",
    boxBorder: "rgba(255,255,255,0.42)",
    shadow: "rgba(0,0,0,0.18)",
    title: "#ffffff",
    sub: "#ffe3f5",
    muted: "rgba(255,255,255,0.86)",
    accent: "#ffffff",
    activeBox: "rgba(255,255,255,0.92)",
    activeIcon: "#7c3aed",
    embedColor: 0xec4899,
    light: false,
  },
  light: {
    bgType: "vertical",
    bg: ["#fce8e0", "#fce8e0"],
    cloudRGB: null,
    box: "#ffffff",
    boxBorder: "rgba(0,0,0,0.04)",
    shadow: "rgba(0,0,0,0.07)",
    title: "#111111",
    sub: "#7a6f86",
    muted: "#8b8b8b",
    accent: "#f97316",
    activeBox: "#111111",
    activeIcon: "#ffffff",
    embedColor: 0xfce8e0,
    light: true,
  },
  snitch: {
    bgType: "vertical",
    bg: ["#16171d", "#16171d"],
    cloudRGB: null,
    box: "#1e2028",
    boxBorder: "#2e313d",
    shadow: "rgba(0,0,0,0.38)",
    title: "#ffffff",
    sub: "#9ca3af",
    muted: "#8b90a0",
    accent: "#f97316",
    activeBox: "#f97316",
    activeIcon: "#ffffff",
    embedColor: 0xf97316,
    light: false,
  },
  gold: {
    bgType: "vertical",
    bg: ["#0d0c09", "#17140d"],
    cloudRGB: "212,162,76",
    box: "rgba(24,20,14,0.95)",
    boxBorder: "rgba(218,176,82,0.55)",
    shadow: "rgba(240,193,75,0.20)",
    title: "#fff4d2",
    sub: "#f0c14b",
    muted: "#b9ae92",
    accent: "#f0c14b",
    activeBox: "#f0c14b",
    activeIcon: "#141008",
    embedColor: 0xf0c14b,
    light: false,
  },
};

function readGuildHelpTheme(guildId) {
  try {
    if (!guildId || !fs.existsSync(THEME_FILE)) return "dark";
    const parsed = JSON.parse(fs.readFileSync(THEME_FILE, "utf8") || "{}");
    const entry = parsed?.[String(guildId)];
    const name = entry?.help || entry?.general || "dark";
    return HELP_PALETTES[name] ? name : "dark";
  } catch {
    return "dark";
  }
}

function getPalette(themeName) {
  return HELP_PALETTES[themeName] || HELP_PALETTES.dark;
}

// ==========================================
// VECTOR CATEGORY ICONS (100% crisp Snitch look)
// ==========================================

function drawCategoryIcon(ctx, key, cx, cy, size, color) {
  const r = size / 2;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.fillStyle = color;
  ctx.strokeStyle = color;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";

  switch (key) {
    case "home": {
      ctx.beginPath();
      ctx.moveTo(0, -r * 0.85);
      ctx.lineTo(r * 0.9, -r * 0.05);
      ctx.lineTo(r * 0.65, -r * 0.05);
      ctx.lineTo(r * 0.65, r * 0.8);
      ctx.lineTo(r * 0.2, r * 0.8);
      ctx.lineTo(r * 0.2, r * 0.28);
      ctx.lineTo(-r * 0.2, r * 0.28);
      ctx.lineTo(-r * 0.2, r * 0.8);
      ctx.lineTo(-r * 0.65, r * 0.8);
      ctx.lineTo(-r * 0.65, -r * 0.05);
      ctx.lineTo(-r * 0.9, -r * 0.05);
      ctx.closePath();
      ctx.fill();
      break;
    }
    case "filter": {
      ctx.beginPath();
      ctx.moveTo(-r * 0.85, -r * 0.72);
      ctx.lineTo(r * 0.85, -r * 0.72);
      ctx.lineTo(r * 0.22, r * 0.05);
      ctx.lineTo(r * 0.22, r * 0.78);
      ctx.lineTo(-r * 0.22, r * 0.54);
      ctx.lineTo(-r * 0.22, r * 0.05);
      ctx.closePath();
      ctx.fill();
      break;
    }
    case "spotify": {
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.92, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = "#ffffff";
      [-0.25, 0.05, 0.34].forEach((yy, idx) => {
        const w = r * (0.58 - idx * 0.1);
        ctx.lineWidth = r * (0.16 - idx * 0.02);
        ctx.beginPath();
        ctx.moveTo(-w, yy * r);
        ctx.quadraticCurveTo(0, (yy - 0.22) * r, w, (yy + 0.06) * r);
        ctx.stroke();
      });
      break;
    }
    case "utility": {
      ctx.lineWidth = r * 0.34;
      ctx.beginPath();
      ctx.moveTo(-r * 0.58, r * 0.58);
      ctx.lineTo(r * 0.22, -r * 0.22);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(r * 0.42, -r * 0.42, r * 0.42, Math.PI * 0.2, Math.PI * 1.65);
      ctx.stroke();
      break;
    }
    case "economy": {
      for (const yy of [0.42, 0.0, -0.42]) {
        ctx.beginPath();
        ctx.ellipse(0, yy * r, r * 0.68, r * 0.24, 0, 0, Math.PI * 2);
        ctx.fill();
      }
      break;
    }
    case "fun": {
      roundRect(ctx, -r * 0.9, -r * 0.5, r * 1.8, r * 1.0, r * 0.45);
      ctx.fill();
      ctx.fillStyle = "#ffffff";
      // D-pad
      ctx.fillRect(-r * 0.58, -r * 0.08, r * 0.4, r * 0.16);
      ctx.fillRect(-r * 0.46, -r * 0.2, r * 0.16, r * 0.4);
      // Buttons
      ctx.beginPath();
      ctx.arc(r * 0.35, -r * 0.14, r * 0.1, 0, Math.PI * 2);
      ctx.arc(r * 0.56, r * 0.08, r * 0.1, 0, Math.PI * 2);
      ctx.fill();
      break;
    }
    case "information": {
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.88, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#ffffff";
      ctx.beginPath();
      ctx.arc(0, -r * 0.36, r * 0.14, 0, Math.PI * 2);
      ctx.fill();
      roundRect(ctx, -r * 0.12, -r * 0.1, r * 0.24, r * 0.6, r * 0.08);
      ctx.fill();
      break;
    }
    case "leveling": {
      roundRect(ctx, -r * 0.72, r * 0.05, r * 0.38, r * 0.72, r * 0.08);
      ctx.fill();
      roundRect(ctx, -r * 0.19, -r * 0.75, r * 0.38, r * 1.52, r * 0.08);
      ctx.fill();
      roundRect(ctx, r * 0.34, -r * 0.3, r * 0.38, r * 1.07, r * 0.08);
      ctx.fill();
      break;
    }
    case "management": {
      roundRect(ctx, -r * 0.82, -r * 0.38, r * 1.64, r * 1.15, r * 0.2);
      ctx.fill();
      ctx.lineWidth = r * 0.18;
      ctx.beginPath();
      ctx.moveTo(-r * 0.34, -r * 0.38);
      ctx.lineTo(-r * 0.34, -r * 0.68);
      ctx.lineTo(r * 0.34, -r * 0.68);
      ctx.lineTo(r * 0.34, -r * 0.38);
      ctx.stroke();
      break;
    }
    case "moderation": {
      ctx.rotate(-0.65);
      roundRect(ctx, -r * 0.55, -r * 0.62, r * 1.1, r * 0.48, r * 0.14);
      ctx.fill();
      roundRect(ctx, -r * 0.14, -r * 0.18, r * 0.28, r * 0.96, r * 0.1);
      ctx.fill();
      break;
    }
    case "music": {
      ctx.lineWidth = r * 0.19;
      ctx.beginPath();
      ctx.moveTo(-r * 0.25, r * 0.42);
      ctx.lineTo(-r * 0.25, -r * 0.58);
      ctx.lineTo(r * 0.62, -r * 0.78);
      ctx.lineTo(r * 0.62, r * 0.2);
      ctx.stroke();
      ctx.beginPath();
      ctx.ellipse(
        -r * 0.48,
        r * 0.46,
        r * 0.3,
        r * 0.22,
        -0.35,
        0,
        Math.PI * 2,
      );
      ctx.ellipse(r * 0.38, r * 0.24, r * 0.3, r * 0.22, -0.35, 0, Math.PI * 2);
      ctx.fill();
      break;
    }
    case "playlists": {
      for (const yy of [-0.46, 0, 0.46]) {
        ctx.beginPath();
        ctx.arc(-r * 0.62, yy * r, r * 0.13, 0, Math.PI * 2);
        ctx.fill();
        roundRect(ctx, -r * 0.32, (yy - 0.11) * r, r * 1.1, r * 0.22, r * 0.1);
        ctx.fill();
      }
      break;
    }
    case "settings": {
      ctx.lineWidth = r * 0.32;
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.48, 0, Math.PI * 2);
      ctx.stroke();
      for (let i = 0; i < 8; i++) {
        ctx.save();
        ctx.rotate((Math.PI / 4) * i);
        roundRect(ctx, -r * 0.16, -r * 0.92, r * 0.32, r * 0.34, r * 0.08);
        ctx.fill();
        ctx.restore();
      }
      break;
    }
    case "sources": {
      ctx.lineWidth = r * 0.2;
      ctx.beginPath();
      ctx.moveTo(-r * 0.36, -r * 0.42);
      ctx.lineTo(-r * 0.78, 0);
      ctx.lineTo(-r * 0.36, r * 0.42);
      ctx.moveTo(r * 0.36, -r * 0.42);
      ctx.lineTo(r * 0.78, 0);
      ctx.lineTo(r * 0.36, r * 0.42);
      ctx.moveTo(r * 0.16, -r * 0.62);
      ctx.lineTo(-r * 0.16, r * 0.62);
      ctx.stroke();
      break;
    }
    case "stats": {
      ctx.lineWidth = r * 0.2;
      ctx.beginPath();
      ctx.moveTo(-r * 0.72, -r * 0.68);
      ctx.lineTo(-r * 0.72, r * 0.68);
      ctx.lineTo(r * 0.78, r * 0.68);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(-r * 0.48, r * 0.3);
      ctx.lineTo(-r * 0.08, -r * 0.1);
      ctx.lineTo(r * 0.22, r * 0.18);
      ctx.lineTo(r * 0.66, -r * 0.42);
      ctx.stroke();
      break;
    }
    case "tickets": {
      roundRect(ctx, -r * 0.85, -r * 0.52, r * 1.7, r * 1.04, r * 0.18);
      ctx.fill();
      ctx.fillStyle = "#ffffff";
      roundRect(ctx, -r * 0.38, -r * 0.22, r * 0.76, r * 0.44, r * 0.08);
      ctx.fill();
      break;
    }
    case "voice": {
      roundRect(ctx, -r * 0.32, -r * 0.82, r * 0.64, r * 1.02, r * 0.32);
      ctx.fill();
      ctx.lineWidth = r * 0.18;
      ctx.beginPath();
      ctx.arc(0, -r * 0.05, r * 0.56, 0.2, Math.PI - 0.2);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(0, r * 0.5);
      ctx.lineTo(0, r * 0.82);
      ctx.moveTo(-r * 0.36, r * 0.82);
      ctx.lineTo(r * 0.36, r * 0.82);
      ctx.stroke();
      break;
    }
    default: {
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.5, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.restore();
}

// ==========================================
// SMALL HELPERS
// ==========================================

function countOf(cat) {
  return cat.count ?? cat.commands.length;
}

function pagesOf(cat) {
  return Math.max(1, Math.ceil(cat.commands.length / PER_PAGE));
}

function cmdName(usage) {
  return usage.split("/")[0].trim().split(/\s+/)[0];
}

function cmdNames(usage) {
  return usage
    .split("/")
    .map((part) => part.trim().split(/\s+/)[0].toLowerCase());
}

function findCommand(query) {
  const q = String(query || "")
    .trim()
    .toLowerCase();
  if (!q) return null;
  for (const cat of CATEGORIES) {
    for (let i = 0; i < cat.commands.length; i++) {
      if (cmdNames(cat.commands[i][0]).includes(q)) {
        return {
          cat,
          index: i,
          usage: cat.commands[i][0],
          desc: cat.commands[i][1],
        };
      }
    }
  }
  return null;
}

function searchCommand(query) {
  const exact = findCommand(query);
  if (exact) return exact;
  const q = String(query || "")
    .trim()
    .toLowerCase();
  if (!q) return null;
  for (const cat of CATEGORIES) {
    for (let i = 0; i < cat.commands.length; i++) {
      if (cmdNames(cat.commands[i][0]).some((n) => n.includes(q))) {
        return {
          cat,
          index: i,
          usage: cat.commands[i][0],
          desc: cat.commands[i][1],
        };
      }
    }
  }
  return null;
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function themedBox(ctx, pal, x, y, w, h, r) {
  ctx.save();
  ctx.shadowColor = pal.shadow;
  ctx.shadowBlur = pal.light ? 10 : 14;
  ctx.shadowOffsetY = pal.light ? 2 : 0;
  ctx.fillStyle = pal.box;
  roundRect(ctx, x, y, w, h, r);
  ctx.fill();
  ctx.restore();

  if (pal.boxBorder) {
    ctx.save();
    ctx.strokeStyle = pal.boxBorder;
    ctx.lineWidth = pal.light ? 1 : 1.5;
    roundRect(ctx, x, y, w, h, r);
    ctx.stroke();
    ctx.restore();
  }
}

function hexToRgba(hex, a) {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${n >> 16},${(n >> 8) & 255},${n & 255},${a})`;
}

function fitText(ctx, text, maxWidth) {
  if (ctx.measureText(text).width <= maxWidth) return text;
  let t = String(text);
  while (t.length > 1 && ctx.measureText(`${t}...`).width > maxWidth) {
    t = t.slice(0, -1);
  }
  return `${t.trimEnd()}...`;
}

function infoBar(ctx, pal, y, text) {
  themedBox(ctx, pal, 128, y, 963, 40, 14);
  ctx.textAlign = "center";
  ctx.textBaseline = "alphabetic";
  ctx.fillStyle = pal.muted;
  ctx.font = `19px ${FONT}`;
  ctx.fillText(text, 609, y + 27);
}

async function drawLogo(ctx, pal, logoURL) {
  themedBox(ctx, pal, 32, 35, 55, 55, 18);
  if (!logoURL) return;
  try {
    const img = await loadImage(logoURL);
    ctx.save();
    roundRect(ctx, 42, 45, 35, 35, 10);
    ctx.clip();
    ctx.drawImage(img, 42, 45, 35, 35);
    ctx.restore();
  } catch {}
}

function drawSidebar(ctx, pal, activeKey) {
  const x = 40;
  const step = 41.3;

  const homeActive = !activeKey;
  if (homeActive) {
    ctx.save();
    ctx.fillStyle = pal.activeBox;
    roundRect(ctx, x, 112, 38, 38, 12);
    ctx.fill();
    ctx.restore();
  } else {
    themedBox(ctx, pal, x, 112, 38, 38, 12);
  }
  drawCategoryIcon(
    ctx,
    "home",
    x + 19,
    131,
    20,
    homeActive ? pal.activeIcon : pal.accent,
  );

  CATEGORIES.forEach((c, i) => {
    const y = 153 + i * step;
    const active = c.key === activeKey;
    if (active) {
      ctx.save();
      ctx.fillStyle = pal.activeBox;
      roundRect(ctx, x, y, 38, 38, 12);
      ctx.fill();
      ctx.restore();
    } else {
      themedBox(ctx, pal, x, y, 38, 38, 12);
    }
    drawCategoryIcon(
      ctx,
      c.key,
      x + 19,
      y + 19,
      19,
      active ? pal.activeIcon : c.color,
    );
  });
}

function newCanvas(pal) {
  const canvas = createCanvas(W, H);
  const ctx = canvas.getContext("2d");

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
    [
      [110, H - 120, 320, 0.3],
      [W - 100, 90, 280, 0.24],
    ].forEach(([cx, cy, r, a]) => {
      const rg = ctx.createRadialGradient(cx, cy, 0, cx, cy, r);
      rg.addColorStop(0, `rgba(${pal.cloudRGB},${a})`);
      rg.addColorStop(1, `rgba(${pal.cloudRGB},0)`);
      ctx.fillStyle = rg;
      ctx.fillRect(0, 0, W, H);
    });
  }
  return { canvas, ctx };
}

// ==========================================
// HOME CARD
// ==========================================

async function createHomeCard({
  prefix = "~",
  logoURL = null,
  themeName = "dark",
} = {}) {
  const pal = getPalette(themeName);
  const { canvas, ctx } = newCanvas(pal);

  ctx.textBaseline = "alphabetic";
  ctx.textAlign = "left";
  ctx.fillStyle = pal.title;
  ctx.font = `bold 46px ${FONT}`;
  ctx.fillText(BOT_NAME, 133, 62);
  ctx.fillStyle = pal.sub;
  ctx.font = `bold 21px ${FONT}`;
  ctx.fillText("Command Help", 133, 87);

  const badge = (text, x, w) => {
    themedBox(ctx, pal, x, 33, w, 35, 12);
    ctx.fillStyle = pal.title;
    ctx.font = `bold 16px ${FONT}`;
    ctx.textAlign = "center";
    ctx.fillText(text, x + w / 2, 56);
  };
  badge(`${BOT_NAME} ${BOT_VERSION}`, 847, 138);
  badge(`Prefix: ${prefix}`, 994, 95);

  await drawLogo(ctx, pal, logoURL);
  drawSidebar(ctx, pal, null);

  themedBox(ctx, pal, 133, 105, 953, 115, 30);
  ctx.textAlign = "center";
  ctx.fillStyle = pal.title;
  ctx.font = `bold 25px ${FONT}`;
  ctx.fillText(`Welcome to the ${BOT_NAME} Help Menu`, 609, 142);
  ctx.fillStyle = pal.muted;
  ctx.font = `17px ${FONT}`;
  ctx.fillText(
    "Select a category from the dropdown below or the sidebar icons to view commands.",
    609,
    173,
  );
  ctx.fillText(
    `For specific command info, type "${prefix}help [command]"`,
    609,
    198,
  );

  const colX = [133, 456, 779];
  CATEGORIES.forEach((c, i) => {
    const x = colX[i % 3];
    const y = 241 + Math.floor(i / 3) * 77.6;
    themedBox(ctx, pal, x, y, 308, 62, 20);

    ctx.fillStyle = hexToRgba(c.color, pal.light ? 0.14 : 0.22);
    ctx.beginPath();
    ctx.arc(x + 30, y + 31, 19, 0, Math.PI * 2);
    ctx.fill();
    drawCategoryIcon(ctx, c.key, x + 30, y + 31, 20, c.color);

    ctx.textAlign = "left";
    ctx.textBaseline = "alphabetic";
    ctx.fillStyle = pal.title;
    ctx.font = `bold 19px ${FONT}`;
    ctx.fillText(c.label, x + 58, y + 28);
    ctx.fillStyle = pal.muted;
    ctx.font = `15px ${FONT}`;
    ctx.fillText(`${countOf(c)} commands`, x + 58, y + 49);
  });

  return canvas.toBuffer("image/png");
}

// ==========================================
// CATEGORY CARD
// ==========================================

async function createCategoryCard({
  cat,
  page = 0,
  prefix = "~",
  logoURL = null,
  themeName = "dark",
}) {
  const pal = getPalette(themeName);
  const { canvas, ctx } = newCanvas(pal);
  const pages = pagesOf(cat);

  ctx.textBaseline = "alphabetic";
  ctx.textAlign = "left";
  ctx.fillStyle = pal.title;
  ctx.font = `bold 46px ${FONT}`;
  ctx.fillText(cat.label, 133, 62);
  ctx.fillStyle = pal.sub;
  ctx.font = `bold 21px ${FONT}`;
  ctx.fillText("Commands", 133, 87);

  ctx.fillStyle = cat.color;
  roundRect(ctx, 936, 34, 150, 36, 18);
  ctx.fill();
  ctx.fillStyle = "#fff";
  ctx.font = `bold 17px ${FONT}`;
  ctx.textAlign = "center";
  ctx.fillText(`${countOf(cat)} commands`, 1011, 58);

  await drawLogo(ctx, pal, logoURL);
  drawSidebar(ctx, pal, cat.key);

  infoBar(
    ctx,
    pal,
    103,
    `Use "${prefix}help [command]" for detailed information`,
  );

  const list = cat.commands.slice(page * PER_PAGE, page * PER_PAGE + PER_PAGE);
  const colX = [133, 455, 778];
  const cardW = 309;
  const cardH = 58;

  if (!list.length) {
    ctx.fillStyle = pal.muted;
    ctx.font = `20px ${FONT}`;
    ctx.textAlign = "center";
    ctx.fillText("Is category ki commands jaldi aa rahi hain.", 609, 420);
  }

  list.forEach(([usage, desc], i) => {
    const x = colX[i % 3];
    const y = 158 + Math.floor(i / 3) * 72.6;
    themedBox(ctx, pal, x, y, cardW, cardH, 16);

    ctx.textAlign = "left";
    ctx.textBaseline = "alphabetic";
    ctx.fillStyle = pal.title;
    ctx.font = `bold 18px ${FONT}`;
    ctx.fillText(fitText(ctx, cmdName(usage), cardW - 30), x + 15, y + 26);

    ctx.fillStyle = pal.muted;
    ctx.font = `15px ${FONT}`;
    ctx.fillText(fitText(ctx, desc, cardW - 30), x + 15, y + 47);
  });

  infoBar(
    ctx,
    pal,
    811,
    `Page ${page + 1}/${pages} · Use buttons below to navigate`,
  );
  return canvas.toBuffer("image/png");
}

// ==========================================
// DROPDOWN + BUTTONS
// ==========================================

function optionEmoji(key, fallback) {
  const custom = CUSTOM_DROPDOWN_EMOJIS[key];
  return custom && custom.trim() ? custom.trim() : fallback;
}

function buildMenu(ownerId) {
  const menu = new StringSelectMenuBuilder()
    .setCustomId(`help_select:${ownerId}`)
    .setPlaceholder("Select a category...")
    .addOptions([
      {
        label: "Home",
        value: "home",
        description: "Return to the main help menu",
      },
      ...CATEGORIES.map((c) => ({
        label: c.label,
        value: c.key,
        description: `View ${c.label} commands`,
      })),
    ]);
  return new ActionRowBuilder().addComponents(menu);
}

function buildButtons(page, pages) {
  return new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId("help_prev")
      .setEmoji("◀️")
      .setStyle(ButtonStyle.Primary)
      .setDisabled(page <= 0),
    new ButtonBuilder()
      .setCustomId("help_search")
      .setLabel("Search")
      .setEmoji("🔍")
      .setStyle(ButtonStyle.Success),
    new ButtonBuilder()
      .setCustomId("help_home")
      .setLabel("Home")
      .setEmoji("🏠")
      .setStyle(ButtonStyle.Secondary),
    new ButtonBuilder()
      .setCustomId("help_next")
      .setEmoji("▶️")
      .setStyle(ButtonStyle.Primary)
      .setDisabled(page >= pages - 1),
  );
}

// ==========================================
// HELP COMMAND HANDLER
// ==========================================

async function handleHelp(message, args = [], prefix = "~") {
  const themeName = readGuildHelpTheme(message.guild?.id);
  const pal = getPalette(themeName);

  if (args[0]) {
    const found = findCommand(args[0]);
    if (!found) {
      return message.reply(
        `❌ \`${args[0]}\` naam ki koi command nahi mili. \`${prefix}help\` likh kar poori list dekhein.`,
      );
    }
    return message.reply({
      embeds: [
        new EmbedBuilder()
          .setColor(pal.embedColor)
          .setTitle(`${found.cat.emoji} ${prefix}${found.usage}`)
          .setDescription(found.desc)
          .addFields({
            name: "Category",
            value: found.cat.label,
            inline: true,
          }),
      ],
    });
  }

  const ownerId = message.author.id;
  const logoURL = message.client.user.displayAvatarURL({
    extension: "png",
    size: 128,
  });

  let view = "home";
  let page = 0;
  const cache = new Map();

  async function getBuffer() {
    const cacheKey = `${themeName}:${view}:${page}`;
    if (cache.has(cacheKey)) return cache.get(cacheKey);
    const buffer =
      view === "home"
        ? await createHomeCard({ prefix, logoURL, themeName })
        : await createCategoryCard({
            cat: CATEGORIES.find((c) => c.key === view),
            page,
            prefix,
            logoURL,
            themeName,
          });
    cache.set(cacheKey, buffer);
    return buffer;
  }

  async function renderPayload() {
    const buffer = await getBuffer();
    const name = `zenith-help-${view}-${page + 1}.png`;
    if (view === "home") {
      return {
        embeds: [],
        attachments: [],
        files: [{ attachment: buffer, name }],
        components: [buildMenu(ownerId)],
      };
    }
    const cat = CATEGORIES.find((c) => c.key === view);
    return {
      embeds: [],
      attachments: [],
      files: [{ attachment: buffer, name }],
      components: [buildMenu(ownerId), buildButtons(page, pagesOf(cat))],
    };
  }

  const first = await renderPayload();
  const sent = await message.reply({
    files: first.files,
    components: first.components,
  });

  const collector = sent.createMessageComponentCollector({
    filter: (i) => i.customId.startsWith("help_"),
    time: MENU_LIFETIME_MS,
  });

  collector.on("collect", async (interaction) => {
    if (interaction.user.id !== ownerId) {
      return interaction
        .reply({
          content: `❌ Yeh menu aapke liye nahi hai. Apna \`${prefix}help\` chalayein.`,
          flags: MessageFlags.Ephemeral,
        })
        .catch(() => {});
    }

    try {
      if (interaction.customId === "help_search") {
        const modalId = `help_search_modal:${interaction.id}`;
        const modal = new ModalBuilder()
          .setCustomId(modalId)
          .setTitle("Search Command")
          .addComponents(
            new ActionRowBuilder().addComponents(
              new TextInputBuilder()
                .setCustomId("query")
                .setLabel("Command ka naam likhein")
                .setStyle(TextInputStyle.Short)
                .setPlaceholder("e.g. crash")
                .setRequired(true),
            ),
          );
        await interaction.showModal(modal);

        const submit = await interaction
          .awaitModalSubmit({
            time: 60_000,
            filter: (m) => m.customId === modalId && m.user.id === ownerId,
          })
          .catch(() => null);
        if (!submit) return;

        const query = submit.fields.getTextInputValue("query");
        const result = searchCommand(query);
        if (!result) {
          return submit
            .reply({
              content: `❌ \`${query}\` naam ki koi command nahi mili.`,
              flags: MessageFlags.Ephemeral,
            })
            .catch(() => {});
        }

        view = result.cat.key;
        page = Math.floor(result.index / PER_PAGE);
        await submit.deferUpdate();
        return await submit.editReply(await renderPayload());
      }

      if (interaction.isStringSelectMenu()) {
        const value = interaction.values[0];
        view = value === "home" ? "home" : value;
        page = 0;
      } else if (interaction.customId === "help_home") {
        view = "home";
        page = 0;
      } else if (interaction.customId === "help_prev") {
        page = Math.max(0, page - 1);
      } else if (interaction.customId === "help_next") {
        const cat = CATEGORIES.find((c) => c.key === view);
        page = cat ? Math.min(pagesOf(cat) - 1, page + 1) : 0;
      }

      await interaction.deferUpdate();
      return await interaction.editReply(await renderPayload());
    } catch (error) {
      console.error("Help menu interaction failed:", error);
    }
  });

  collector.on("end", async () => {
    await sent.edit({ components: [] }).catch(() => {});
  });
}

module.exports = { handleHelp, createHomeCard, createCategoryCard };
