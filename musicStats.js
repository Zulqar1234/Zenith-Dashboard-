"use strict";

const fs = require("node:fs");
const path = require("node:path");
const {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  AttachmentBuilder,
  MessageFlags,
} = require("discord.js");
const { createCanvas, loadImage } = require("@napi-rs/canvas");

const DATA_DIR = path.join(__dirname, "data");
const STATS_FILE = path.join(DATA_DIR, "musicStats.json");
const MUSIC_DATA_FILE = path.join(DATA_DIR, "music.json");

// ==========================================
// CUSTOM BUTTON EMOJIS (Optional)
// Upload PNG icons to your Discord server and paste "<:name:id>" here
// for 100% identical monochrome/pixel icons across every device.
// ==========================================
const MUSICSTATS_EMOJIS = {
  home: "🏠",
  fav: "💜",
  history: "🎵",
  chart: "📈",
  clock: "🕒",
};

const SOURCE_LABELS = {
  youtube: "YouTube",
  spotify: "Spotify",
  deezer: "Deezer",
  jiosaavn: "JioSaavn",
  soundcloud: "SoundCloud",
};

// ==========================================
// JSON HELPERS
// ==========================================

function ensureDataDir() {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
}

function readJsonSafe(filePath, fallback = {}) {
  try {
    if (!fs.existsSync(filePath)) return fallback;
    const raw = fs.readFileSync(filePath, "utf8").trim();
    if (!raw) return fallback;
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" ? parsed : fallback;
  } catch {
    return fallback;
  }
}

function writeJsonSafe(filePath, data) {
  try {
    ensureDataDir();
    const tmp = `${filePath}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(data, null, 2), "utf8");
    fs.renameSync(tmp, filePath);
  } catch (err) {
    console.error("[musicStats] Save failed:", err.message);
  }
}

function getDateKey(date = new Date()) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function normalizeSource(source) {
  const s = String(source || "youtube").toLowerCase();
  if (s.includes("spotify")) return "spotify";
  if (s.includes("deezer")) return "deezer";
  if (s.includes("saavn")) return "jiosaavn";
  if (s.includes("soundcloud")) return "soundcloud";
  return "youtube";
}

function songKey(track) {
  const title = String(track?.title || "Unknown Track")
    .trim()
    .toLowerCase();
  const author = String(track?.author || "Unknown Artist")
    .trim()
    .toLowerCase();
  return `${title}::${author}`;
}

function formatDuration(totalSec) {
  const sec = Math.max(0, Math.floor(Number(totalSec) || 0));
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = sec % 60;
  if (h > 0) return `${h}h ${m}m`;
  if (m > 0) return `${m}m ${s}s`;
  return `${s}s`;
}

function formatShortDate(date) {
  return date.toLocaleDateString("en-US", { month: "short", day: "numeric" });
}

function getGreeting() {
  const h = new Date().getHours();
  if (h < 12) return "Good morning";
  if (h < 17) return "Good afternoon";
  return "Good evening";
}

// ==========================================
// DATA RECORDING (Called from Music.js)
// ==========================================

function ensureStatsBucket(data, dateKey, guildId, userId) {
  data.days ||= {};
  data.days[dateKey] ||= {};
  data.days[dateKey][guildId] ||= {};
  data.days[dateKey][guildId][userId] ||= {
    listenSec: 0,
    requests: 0,
    songsHeard: 0,
    sources: {},
  };
  return data.days[dateKey][guildId][userId];
}

function ensureSongEntry(map, track) {
  const k = songKey(track);
  map[k] ||= {
    title: String(track?.title || "Unknown Track"),
    author: String(track?.author || "Unknown Artist"),
    source: normalizeSource(track?.source),
    listenSec: 0,
    plays: 0,
    lastPlayedAt: 0,
  };
  return map[k];
}

function recordMusicRequest(guildId, userId, track = {}) {
  if (!guildId || !userId) return;
  const data = readJsonSafe(STATS_FILE, { days: {}, songs: {} });
  const dateKey = getDateKey();
  const src = normalizeSource(track.source);

  const bucket = ensureStatsBucket(
    data,
    dateKey,
    String(guildId),
    String(userId),
  );
  bucket.requests += 1;
  bucket.songsHeard += 1;
  bucket.sources[src] = (bucket.sources[src] || 0) + 1;

  data.songs ||= { global: {}, guilds: {}, users: {} };
  data.songs.global ||= {};
  data.songs.guilds ||= {};
  data.songs.guilds[guildId] ||= {};
  data.songs.users ||= {};
  data.songs.users[userId] ||= {};

  const now = Date.now();
  for (const map of [
    data.songs.global,
    data.songs.guilds[guildId],
    data.songs.users[userId],
  ]) {
    const entry = ensureSongEntry(map, track);
    entry.plays += 1;
    entry.lastPlayedAt = now;
  }

  writeJsonSafe(STATS_FILE, data);
}

function recordMusicListen(guildId, userId, listenSeconds, track = {}) {
  const sec = Math.max(0, Math.floor(Number(listenSeconds) || 0));
  if (!guildId || !userId || sec <= 0) return;

  const data = readJsonSafe(STATS_FILE, { days: {}, songs: {} });
  const dateKey = getDateKey();
  const bucket = ensureStatsBucket(
    data,
    dateKey,
    String(guildId),
    String(userId),
  );
  bucket.listenSec += sec;

  data.songs ||= { global: {}, guilds: {}, users: {} };
  data.songs.global ||= {};
  data.songs.guilds ||= {};
  data.songs.guilds[guildId] ||= {};
  data.songs.users ||= {};
  data.songs.users[userId] ||= {};

  const now = Date.now();
  for (const map of [
    data.songs.global,
    data.songs.guilds[guildId],
    data.songs.users[userId],
  ]) {
    const entry = ensureSongEntry(map, track);
    entry.listenSec += sec;
    entry.lastPlayedAt = now;
  }

  writeJsonSafe(STATS_FILE, data);
}

// ==========================================
// DATA AGGREGATION
// ==========================================

function getRangeDays(range) {
  if (range === "month") return 30;
  if (range === "year") return 365;
  return 7;
}

function getRangeLabel(range) {
  if (range === "month") return "This Month";
  if (range === "year") return "This Year";
  return "This Week";
}

function aggregateStats({ guildId, userId, scope = "user", range = "week" }) {
  const data = readJsonSafe(STATS_FILE, { days: {}, songs: {} });
  const dayCount = getRangeDays(range);
  const now = new Date();
  now.setHours(0, 0, 0, 0);

  let totalListenSec = 0;
  let totalRequests = 0;
  let activeDays = 0;
  const sources = {};
  const series = [];

  for (let i = dayCount - 1; i >= 0; i--) {
    const d = new Date(now);
    d.setDate(d.getDate() - i);
    const dk = getDateKey(d);
    const guildMap = data.days?.[dk] || {};

    let dayListen = 0;
    let dayReq = 0;

    if (scope === "server") {
      const users = guildMap[guildId] || {};
      for (const u of Object.values(users)) {
        dayListen += Number(u.listenSec) || 0;
        dayReq += Number(u.requests) || 0;
        for (const [sk, sv] of Object.entries(u.sources || {})) {
          sources[sk] = (sources[sk] || 0) + (Number(sv) || 0);
        }
      }
    } else {
      // Global user profile across tracked servers
      for (const gUsers of Object.values(guildMap)) {
        const u = gUsers?.[userId];
        if (!u) continue;
        dayListen += Number(u.listenSec) || 0;
        dayReq += Number(u.requests) || 0;
        for (const [sk, sv] of Object.entries(u.sources || {})) {
          sources[sk] = (sources[sk] || 0) + (Number(sv) || 0);
        }
      }
    }

    totalListenSec += dayListen;
    totalRequests += dayReq;
    if (dayListen > 0 || dayReq > 0) activeDays += 1;

    series.push({
      date: d,
      listenSec: dayListen,
      requests: dayReq,
    });
  }

  let topSourceKey = "youtube";
  let topSourceVal = -1;
  for (const [sk, sv] of Object.entries(sources)) {
    if (sv > topSourceVal) {
      topSourceVal = sv;
      topSourceKey = sk;
    }
  }

  const songMap =
    scope === "server"
      ? data.songs?.guilds?.[guildId] || {}
      : data.songs?.users?.[userId] || {};

  const topSongs = Object.values(songMap)
    .sort(
      (a, b) =>
        (b.listenSec || 0) - (a.listenSec || 0) ||
        (b.plays || 0) - (a.plays || 0),
    )
    .slice(0, 3);

  return {
    totalListenSec,
    totalRequests,
    activeDays,
    topSource: SOURCE_LABELS[topSourceKey] || "YouTube",
    series,
    topSongs,
    dayCount,
    rangeLabel: getRangeLabel(range),
  };
}

function getSavedListForCard({
  guildId,
  userId,
  scope = "user",
  collection = "history",
}) {
  const musicData = readJsonSafe(MUSIC_DATA_FILE, {});
  const guildBuckets = musicData?.[collection]?.[guildId] || {};
  let raw = [];

  if (scope === "server") {
    for (const list of Object.values(guildBuckets)) {
      if (Array.isArray(list)) raw.push(...list);
    }
    raw.sort((a, b) => (Number(b.savedAt) || 0) - (Number(a.savedAt) || 0));
  } else {
    raw = Array.isArray(guildBuckets[userId]) ? [...guildBuckets[userId]] : [];
  }

  return raw.slice(0, 10).map((item) => {
    const info = item?.info || {};
    const durationSec = Math.max(
      0,
      Math.floor((Number(info.length) || 0) / 1000),
    );
    return {
      title: String(info.title || "Unknown Track"),
      author: String(info.author || "Unknown Artist"),
      durationText: durationSec > 0 ? formatDuration(durationSec) : "LIVE",
    };
  });
}

// ==========================================
// CANVAS DRAWING HELPERS
// ==========================================

function roundRect(ctx, x, y, w, h, r) {
  const rad = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.lineTo(x + w - rad, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rad);
  ctx.lineTo(x + w, y + h - rad);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
  ctx.lineTo(x + rad, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rad);
  ctx.lineTo(x, y + rad);
  ctx.quadraticCurveTo(x, y, x + rad, y);
  ctx.closePath();
}

function truncateText(ctx, text, maxWidth) {
  const str = String(text || "");
  if (ctx.measureText(str).width <= maxWidth) return str;
  let out = str;
  while (out.length > 0 && ctx.measureText(`${out}...`).width > maxWidth) {
    out = out.slice(0, -1);
  }
  return `${out}...`;
}

async function drawAvatar(ctx, url, x, y, size, radius, fallbackChar = "Z") {
  ctx.save();
  roundRect(ctx, x, y, size, size, radius);
  ctx.clip();
  try {
    if (url) {
      const img = await loadImage(url);
      ctx.drawImage(img, x, y, size, size);
    } else {
      throw new Error("no url");
    }
  } catch {
    ctx.fillStyle = "#1f2937";
    ctx.fillRect(x, y, size, size);
    ctx.fillStyle = "#ffffff";
    ctx.font = `bold ${Math.round(size * 0.45)}px Sans`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(
      String(fallbackChar).toUpperCase(),
      x + size / 2,
      y + size / 2 + 1,
    );
  }
  ctx.restore();
}

function drawSidebar(ctx, view) {
  const x = 44;
  const size = 40;
  const startY = 148;
  const gap = 12;

  const drawTile = (idx, active = false) => {
    const y = startY + idx * (size + gap);
    ctx.save();
    ctx.shadowColor = "rgba(0,0,0,0.04)";
    ctx.shadowBlur = 8;
    ctx.shadowOffsetY = 2;
    roundRect(ctx, x, y, size, size, 12);
    ctx.fillStyle = active ? "#111111" : "#ffffff";
    ctx.fill();
    ctx.restore();
    return { cx: x + size / 2, cy: y + size / 2, y };
  };

  // 1. Home icon
  const h = drawTile(0, view === "overview");
  ctx.fillStyle = view === "overview" ? "#ffffff" : "#1f2937";
  ctx.beginPath();
  ctx.moveTo(h.cx, h.cy - 9);
  ctx.lineTo(h.cx + 9, h.cy - 1);
  ctx.lineTo(h.cx + 6, h.cy - 1);
  ctx.lineTo(h.cx + 6, h.cy + 8);
  ctx.lineTo(h.cx + 2, h.cy + 8);
  ctx.lineTo(h.cx + 2, h.cy + 2);
  ctx.lineTo(h.cx - 2, h.cy + 2);
  ctx.lineTo(h.cx - 2, h.cy + 8);
  ctx.lineTo(h.cx - 6, h.cy + 8);
  ctx.lineTo(h.cx - 6, h.cy - 1);
  ctx.lineTo(h.cx - 9, h.cy - 1);
  ctx.closePath();
  ctx.fill();

  // 2. YouTube icon
  const yt = drawTile(1, false);
  roundRect(ctx, yt.cx - 10, yt.cy - 7, 20, 14, 4);
  ctx.fillStyle = "#ff0000";
  ctx.fill();
  ctx.fillStyle = "#ffffff";
  ctx.beginPath();
  ctx.moveTo(yt.cx - 2.5, yt.cy - 3.5);
  ctx.lineTo(yt.cx + 4, yt.cy);
  ctx.lineTo(yt.cx - 2.5, yt.cy + 3.5);
  ctx.closePath();
  ctx.fill();

  // 3. Spotify icon
  const sp = drawTile(2, false);
  ctx.fillStyle = "#1db954";
  ctx.beginPath();
  ctx.arc(sp.cx, sp.cy, 9.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = "#ffffff";
  ctx.lineWidth = 1.6;
  ctx.lineCap = "round";
  for (let i = 0; i < 3; i++) {
    const oy = sp.cy - 3 + i * 3;
    const hw = 5.5 - i * 1.1;
    ctx.beginPath();
    ctx.moveTo(sp.cx - hw, oy + 1);
    ctx.quadraticCurveTo(sp.cx, oy - 1.5, sp.cx + hw, oy + 1);
    ctx.stroke();
  }

  // 4. Apple/Music icon
  const am = drawTile(3, view === "history" || view === "favorites");
  ctx.fillStyle = "#fa2d48";
  ctx.beginPath();
  ctx.arc(am.cx, am.cy, 9.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = "#ffffff";
  ctx.lineWidth = 1.7;
  ctx.beginPath();
  ctx.moveTo(am.cx - 2, am.cy + 3.5);
  ctx.lineTo(am.cx - 2, am.cy - 4.5);
  ctx.lineTo(am.cx + 4.5, am.cy - 5.5);
  ctx.lineTo(am.cx + 4.5, am.cy + 2);
  ctx.stroke();
  ctx.fillStyle = "#ffffff";
  ctx.beginPath();
  ctx.arc(am.cx - 3.5, am.cy + 4, 2, 0, Math.PI * 2);
  ctx.arc(am.cx + 3, am.cy + 2.5, 2, 0, Math.PI * 2);
  ctx.fill();

  // 5. SoundCloud icon
  const sc = drawTile(4, false);
  roundRect(ctx, sc.cx - 10, sc.cy - 10, 20, 20, 6);
  ctx.fillStyle = "#ff5500";
  ctx.fill();
  ctx.fillStyle = "#ffffff";
  for (let i = 0; i < 5; i++) {
    const bh = [4, 7, 10, 8, 5][i];
    roundRect(ctx, sc.cx - 6.5 + i * 3, sc.cy + 5 - bh, 2, bh, 1);
    ctx.fill();
  }

  // 6. Equalizer / bar chart icon
  const eq = drawTile(5, false);
  const eqColors = ["#22c55e", "#f59e0b", "#3b82f6", "#ef4444"];
  const eqHeights = [6, 11, 8, 13];
  for (let i = 0; i < 4; i++) {
    ctx.fillStyle = eqColors[i];
    roundRect(
      ctx,
      eq.cx - 7.5 + i * 4.2,
      eq.cy + 7 - eqHeights[i],
      2.8,
      eqHeights[i],
      1,
    );
    ctx.fill();
  }

  // 7. Teal dot
  const dot = drawTile(6, false);
  ctx.fillStyle = "#14b8a6";
  ctx.beginPath();
  ctx.arc(dot.cx, dot.cy, 4, 0, Math.PI * 2);
  ctx.fill();
}

function drawTopBar(ctx, scope) {
  // Center pill container
  const pillX = 330;
  const pillY = 44;
  roundRect(ctx, pillX, pillY, 224, 42, 21);
  ctx.fillStyle = "#f2eae6";
  ctx.fill();

  // User Stats pill
  roundRect(ctx, pillX + 3, pillY + 3, 108, 36, 18);
  ctx.fillStyle = scope === "user" ? "#141414" : "transparent";
  ctx.fill();
  ctx.font = "bold 13.5px Sans";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillStyle = scope === "user" ? "#ffffff" : "#6b7280";
  ctx.fillText("User Stats", pillX + 57, pillY + 21);

  // Server Stats pill
  roundRect(ctx, pillX + 113, pillY + 3, 108, 36, 18);
  ctx.fillStyle = scope === "server" ? "#141414" : "transparent";
  ctx.fill();
  ctx.fillStyle = scope === "server" ? "#ffffff" : "#6b7280";
  ctx.fillText("Server Stats", pillX + 167, pillY + 21);

  // Right utility circles (Search & Bell)
  ctx.fillStyle = "#ffffff";
  ctx.beginPath();
  ctx.arc(858, 65, 18, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = "#1f2937";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(856, 63, 5.5, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(860, 67);
  ctx.lineTo(864, 71);
  ctx.stroke();

  ctx.fillStyle = "#ffffff";
  ctx.beginPath();
  ctx.arc(898, 65, 18, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#1f2937";
  ctx.beginPath();
  ctx.arc(898, 62, 5, Math.PI, 0);
  ctx.lineTo(904, 68);
  ctx.lineTo(892, 68);
  ctx.closePath();
  ctx.fill();
  ctx.beginPath();
  ctx.arc(898, 70, 2, 0, Math.PI * 2);
  ctx.fill();
}

function drawOverviewContent(
  ctx,
  stats,
  { displayName, guildName, scope, range },
) {
  // Heading & subtitle
  ctx.textAlign = "left";
  ctx.textBaseline = "alphabetic";
  ctx.fillStyle = "#1f1f1f";
  ctx.font = "36px Sans";
  const heading =
    scope === "server"
      ? `${truncateText(ctx, guildName || "Server", 26)}  +`
      : `${getGreeting()}, ${truncateText(ctx, displayName || "User", 22)}  +`;
  ctx.fillText(heading, 108, 128);

  ctx.fillStyle = "#9a9592";
  ctx.font = "14px Sans";
  ctx.fillText(
    scope === "server"
      ? `Server-wide music activity in ${guildName || "this server"}.`
      : "Global music profile across every tracked server.",
    108,
    152,
  );

  // ==========================================
  // LEFT TOP: Listening Chart
  // ==========================================
  const cx = 108;
  const cy = 176;
  const cw = 556;
  const ch = 250;
  roundRect(ctx, cx, cy, cw, ch, 20);
  ctx.fillStyle = "#ffffff";
  ctx.fill();

  ctx.fillStyle = "#18181b";
  ctx.font = "bold 20px Sans";
  ctx.fillText("Listening Chart", cx + 22, cy + 34);

  ctx.fillStyle = "#9ca3af";
  ctx.font = "12px Sans";
  ctx.fillText(
    `Real listening activity from the last ${stats.dayCount} days.`,
    cx + 22,
    cy + 52,
  );

  // Week / Month / Year pills
  const ranges = [
    { key: "week", label: "Week", x: cx + 382 },
    { key: "month", label: "Month", x: cx + 440 },
    { key: "year", label: "Year", x: cx + 500 },
  ];
  ctx.font = "bold 11.5px Sans";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  for (const r of ranges) {
    if (range === r.key) {
      roundRect(ctx, r.x, cy + 16, 52, 26, 13);
      ctx.fillStyle = "#141414";
      ctx.fill();
      ctx.fillStyle = "#ffffff";
    } else {
      ctx.fillStyle = "#6b7280";
    }
    ctx.fillText(r.label, r.x + 26, cy + 29);
  }

  // Legend
  ctx.textAlign = "left";
  ctx.textBaseline = "alphabetic";
  const legendItems = [
    { color: "#f59e0b", label: "Listen Time", x: cx + 22 },
    { color: "#fb923c", label: "Requests", x: cx + 112 },
    { color: "#ef4444", label: "Songs Heard", x: cx + 190 },
  ];
  for (const item of legendItems) {
    ctx.fillStyle = item.color;
    ctx.fillRect(item.x, cy + 68, 5, 5);
    ctx.font = "bold 11px Sans";
    ctx.fillText(item.label, item.x + 9, cy + 74);
  }

  // Chart grid
  const gx = cx + 22;
  const gy = cy + 92;
  const gw = cw - 44;
  const gh = 92;
  ctx.strokeStyle = "#f3f4f6";
  ctx.lineWidth = 1;
  for (let i = 0; i < 4; i++) {
    const ly = gy + (i / 3) * gh;
    ctx.beginPath();
    ctx.moveTo(gx, ly);
    ctx.lineTo(gx + gw, ly);
    ctx.stroke();
  }

  // Smooth curve
  const maxVal = Math.max(
    1,
    ...stats.series.map((p) => p.listenSec || p.requests * 10 || 0),
  );
  const points = stats.series.map((p, idx) => {
    const ratio = stats.series.length > 1 ? idx / (stats.series.length - 1) : 1;
    const val = p.listenSec || p.requests * 10 || 0;
    return {
      x: gx + ratio * gw,
      y: gy + gh - (val / maxVal) * (gh - 20),
    };
  });

  if (points.length >= 2) {
    // Highlight bar on latest day
    const last = points[points.length - 1];
    roundRect(ctx, last.x - 4, last.y, 8, gy + gh - last.y, 4);
    ctx.fillStyle = "rgba(255, 90, 54, 0.22)";
    ctx.fill();

    ctx.beginPath();
    ctx.moveTo(points[0].x, points[0].y);
    for (let i = 1; i < points.length; i++) {
      const prev = points[i - 1];
      const curr = points[i];
      const mx = (prev.x + curr.x) / 2;
      ctx.bezierCurveTo(mx, prev.y, mx, curr.y, curr.x, curr.y);
    }
    ctx.strokeStyle = "#ff5a36";
    ctx.lineWidth = 2.8;
    ctx.stroke();
  }

  // Floating tooltip pill
  const tipW = 104;
  const tipH = 44;
  const tipX = gx + gw - tipW + 6;
  const tipY = gy + 2;
  roundRect(ctx, tipX, tipY, tipW, tipH, 12);
  ctx.fillStyle = "#faeae4";
  ctx.fill();
  ctx.textAlign = "center";
  ctx.fillStyle = "#18181b";
  ctx.font = "bold 14.5px Sans";
  ctx.fillText(
    formatDuration(stats.totalListenSec),
    tipX + tipW / 2,
    tipY + 20,
  );
  ctx.fillStyle = "#8a817e";
  ctx.font = "10.5px Sans";
  ctx.fillText(stats.rangeLabel, tipX + tipW / 2, tipY + 34);

  // X-axis date ticks
  ctx.textAlign = "left";
  ctx.fillStyle = "#9ca3af";
  ctx.font = "10.5px Sans";
  const tickCount = 4;
  for (let i = 0; i < tickCount; i++) {
    const idx = Math.floor((i / (tickCount - 1)) * (stats.series.length - 1));
    const entry = stats.series[idx];
    if (!entry) continue;
    const tx = gx + (i / (tickCount - 1)) * gw;
    ctx.textAlign = i === tickCount - 1 ? "right" : i === 0 ? "left" : "center";
    ctx.fillText(formatShortDate(entry.date), tx, gy + gh + 16);
  }

  // Bottom mini metrics
  ctx.textAlign = "left";
  const metrics = [
    { label: "REQUESTS", val: String(stats.totalRequests), x: cx + 22 },
    { label: "TOP SOURCE", val: stats.topSource, x: cx + 190 },
    { label: "ACTIVE DAYS", val: String(stats.activeDays), x: cx + 360 },
  ];
  for (const m of metrics) {
    ctx.fillStyle = "#9ca3af";
    ctx.font = "bold 9px Sans";
    ctx.fillText(m.label, m.x, cy + ch - 26);
    ctx.fillStyle = "#18181b";
    ctx.font = "bold 13.5px Sans";
    ctx.fillText(m.val, m.x, cy + ch - 11);
  }

  // ==========================================
  // LEFT BOTTOM: Music Progress
  // ==========================================
  const px = 108;
  const py = 442;
  const pw = 556;
  const ph = 132;
  roundRect(ctx, px, py, pw, ph, 20);
  ctx.fillStyle = "#ffffff";
  ctx.fill();

  ctx.fillStyle = "#18181b";
  ctx.font = "bold 18px Sans";
  ctx.fillText("Music Progress", px + 22, py + 30);

  ctx.fillStyle = "#9ca3af";
  ctx.font = "11.5px Sans";
  ctx.fillText(
    scope === "server"
      ? "Server listening activity"
      : "Global listening activity",
    px + 22,
    py + 46,
  );

  // Listening Time Bar
  const barX = px + 22;
  const barW = pw - 44;
  ctx.fillStyle = "#6b7280";
  ctx.font = "12px Sans";
  ctx.fillText("Listening Time", barX, py + 68);
  ctx.textAlign = "right";
  ctx.fillStyle = "#18181b";
  ctx.font = "bold 12px Sans";
  ctx.fillText(formatDuration(stats.totalListenSec), barX + barW, py + 68);

  roundRect(ctx, barX, py + 74, barW, 6, 3);
  ctx.fillStyle = "#e5e7eb";
  ctx.fill();
  const listenRatio =
    stats.totalListenSec > 0
      ? Math.min(1, Math.max(0.18, stats.totalListenSec / 600))
      : 0.04;
  roundRect(ctx, barX, py + 74, barW * listenRatio, 6, 3);
  ctx.fillStyle = "#4f6ef7";
  ctx.fill();

  // Requests Bar
  ctx.textAlign = "left";
  ctx.fillStyle = "#6b7280";
  ctx.font = "12px Sans";
  ctx.fillText("Requests", barX, py + 102);
  ctx.textAlign = "right";
  ctx.fillStyle = "#18181b";
  ctx.font = "bold 12px Sans";
  ctx.fillText(String(stats.totalRequests), barX + barW, py + 102);

  roundRect(ctx, barX, py + 108, barW, 6, 3);
  ctx.fillStyle = "#e5e7eb";
  ctx.fill();
  const reqRatio =
    stats.totalRequests > 0
      ? Math.min(1, Math.max(0.18, stats.totalRequests / 12))
      : 0.04;
  roundRect(ctx, barX, py + 108, barW * reqRatio, 6, 3);
  ctx.fillStyle = "#ff5a36";
  ctx.fill();

  // ==========================================
  // RIGHT: Most Listened Songs
  // ==========================================
  const rx = 682;
  const ry = 176;
  const rw = 266;
  const rh = 398;
  roundRect(ctx, rx, ry, rw, rh, 20);
  ctx.fillStyle = "#ffffff";
  ctx.fill();

  ctx.textAlign = "left";
  ctx.fillStyle = "#18181b";
  ctx.font = "bold 19px Sans";
  ctx.fillText("Most Listened Songs", rx + 20, ry + 34);

  ctx.fillStyle = "#9ca3af";
  ctx.font = "11.5px Sans";
  ctx.fillText(
    scope === "server"
      ? "Most listened in this server"
      : "Most listened globally",
    rx + 20,
    ry + 52,
  );

  if (!stats.topSongs.length) {
    ctx.textAlign = "center";
    ctx.fillStyle = "#8a817e";
    ctx.font = "13px Sans";
    ctx.fillText("No songs tracked yet.", rx + rw / 2, ry + 190);
    ctx.fillText("Play music with ~play!", rx + rw / 2, ry + 212);
    return;
  }

  const cardBg = ["#fdeee9", "#fdf5e6", "#fdeee9"];
  stats.topSongs.forEach((song, i) => {
    const sy = ry + 70 + i * 98;
    roundRect(ctx, rx + 18, sy, rw - 36, 86, 15);
    ctx.fillStyle = cardBg[i % cardBg.length];
    ctx.fill();

    // Rank badge circle
    ctx.fillStyle = "#ffffff";
    ctx.beginPath();
    ctx.arc(rx + rw - 42, sy + 28, 15, 0, Math.PI * 2);
    ctx.fill();
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillStyle = "#18181b";
    ctx.font = "bold 11.5px Sans";
    ctx.fillText(`#${i + 1}`, rx + rw - 42, sy + 28);

    // Title & Artist
    ctx.textAlign = "left";
    ctx.textBaseline = "alphabetic";
    ctx.fillStyle = "#18181b";
    ctx.font = "bold 13.5px Sans";
    ctx.fillText(truncateText(ctx, song.title, rw - 102), rx + 32, sy + 28);

    ctx.fillStyle = "#8a817e";
    ctx.font = "11px Sans";
    ctx.fillText(truncateText(ctx, song.author, rw - 102), rx + 32, sy + 46);

    // Duration pill
    roundRect(ctx, rx + 32, sy + 56, 68, 20, 10);
    ctx.fillStyle = "#ffffff";
    ctx.fill();
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillStyle = "#18181b";
    ctx.font = "bold 10.5px Sans";
    ctx.fillText(formatDuration(song.listenSec), rx + 66, sy + 66);

    ctx.textAlign = "left";
    ctx.fillStyle = "#8a817e";
    ctx.font = "10.5px Sans";
    ctx.fillText("listened", rx + 108, sy + 66);
  });
}

function drawTrackGridContent(
  ctx,
  { heading, subtitle, items, emptyLine1, emptyLine2 },
) {
  // Title & subtitle
  ctx.textAlign = "left";
  ctx.textBaseline = "alphabetic";
  ctx.fillStyle = "#1f1f1f";
  ctx.font = "36px Sans";
  ctx.fillText(heading, 108, 128);

  ctx.fillStyle = "#9a9592";
  ctx.font = "14px Sans";
  ctx.fillText(subtitle, 108, 152);

  // Outer white container
  const boxX = 108;
  const boxY = 172;
  const boxW = 840;
  const boxH = 404;
  roundRect(ctx, boxX, boxY, boxW, boxH, 22);
  ctx.fillStyle = "#ffffff";
  ctx.fill();

  if (!items.length) {
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillStyle = "#8a817e";
    ctx.font = "bold 18px Sans";
    ctx.fillText(emptyLine1, boxX + boxW / 2, boxY + boxH / 2 - 14);
    ctx.font = "13.5px Sans";
    ctx.fillText(emptyLine2, boxX + boxW / 2, boxY + boxH / 2 + 16);
    return;
  }

  // 2 columns x 5 rows = 10 songs (exact match to Snitch Listening History)
  const padX = 20;
  const padY = 18;
  const gapX = 16;
  const gapY = 11;
  const cardW = (boxW - padX * 2 - gapX) / 2;
  const cardH = (boxH - padY * 2 - gapY * 4) / 5;

  const rowColors = ["#fdeee9", "#fdf5e6", "#fdeee9", "#fdeee9", "#fdf5e6"];

  items.slice(0, 10).forEach((song, idx) => {
    const col = idx % 2;
    const row = Math.floor(idx / 2);
    const x = boxX + padX + col * (cardW + gapX);
    const y = boxY + padY + row * (cardH + gapY);

    roundRect(ctx, x, y, cardW, cardH, 14);
    ctx.fillStyle = rowColors[row % rowColors.length];
    ctx.fill();

    // Rank badge circle
    const badgeX = x + cardW - 28;
    const badgeY = y + 24;
    ctx.fillStyle = "#ffffff";
    ctx.beginPath();
    ctx.arc(badgeX, badgeY, 14, 0, Math.PI * 2);
    ctx.fill();
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillStyle = "#18181b";
    ctx.font = "bold 10.5px Sans";
    ctx.fillText(`#${idx + 1}`, badgeX, badgeY);

    // Song title
    ctx.textAlign = "left";
    ctx.textBaseline = "alphabetic";
    ctx.fillStyle = "#18181b";
    ctx.font = "bold 12.5px Sans";
    ctx.fillText(truncateText(ctx, song.title, cardW - 72), x + 16, y + 22);

    // Artist
    ctx.fillStyle = "#8a817e";
    ctx.font = "10.5px Sans";
    ctx.fillText(truncateText(ctx, song.author, cardW - 72), x + 16, y + 37);

    // Duration pill
    roundRect(ctx, x + 16, y + 44, 62, 16, 8);
    ctx.fillStyle = "#ffffff";
    ctx.fill();
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillStyle = "#18181b";
    ctx.font = "bold 9.5px Sans";
    ctx.fillText(song.durationText || "0s", x + 47, y + 52);
  });
}

// ==========================================
// MAIN CARD GENERATOR
// ==========================================

async function createMusicStatsCard({
  guildId,
  userId,
  displayName,
  avatarURL,
  guildName,
  guildIconURL,
  scope = "user",
  range = "week",
  view = "overview",
}) {
  const W = 1000;
  const H = 620;
  const canvas = createCanvas(W, H);
  const ctx = canvas.getContext("2d");

  // Outer peach/cream gradient backdrop
  const bg = ctx.createLinearGradient(0, 0, W, H);
  bg.addColorStop(0, "#ffeede");
  bg.addColorStop(0.5, "#fff2e8");
  bg.addColorStop(1, "#fceded");
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  // Inner rounded card frame
  roundRect(ctx, 22, 24, W - 44, H - 48, 28);
  ctx.fillStyle = "#fdf2ee";
  ctx.fill();

  // Top avatars
  const leftAvatar = scope === "server" ? guildIconURL || avatarURL : avatarURL;
  await drawAvatar(ctx, leftAvatar, 44, 42, 44, 12, displayName?.[0] || "Z");
  await drawAvatar(ctx, avatarURL, 922, 48, 34, 8, displayName?.[0] || "Z");

  // Top pill toggle + Utility buttons
  drawTopBar(ctx, scope);

  // Sidebar
  drawSidebar(ctx, view);

  if (view === "history") {
    const items = getSavedListForCard({
      guildId,
      userId,
      scope,
      collection: "history",
    });
    drawTrackGridContent(ctx, {
      heading: "Listening History",
      subtitle:
        scope === "server"
          ? `Recently played songs in ${guildName || "this server"}.`
          : "Your recently played songs.",
      items,
      emptyLine1: "No listening history yet.",
      emptyLine2: "Play songs with ~play to fill your history!",
    });
  } else if (view === "favorites") {
    const items = getSavedListForCard({
      guildId,
      userId,
      scope,
      collection: "favorites",
    });
    drawTrackGridContent(ctx, {
      heading: "Favorite Songs",
      subtitle:
        scope === "server"
          ? `Favorite tracks saved in ${guildName || "this server"}.`
          : "Your saved favorite songs.",
      items,
      emptyLine1: "No favorite songs saved yet.",
      emptyLine2: "Press the 💜 button on the music player to save a song!",
    });
  } else {
    const stats = aggregateStats({ guildId, userId, scope, range });
    drawOverviewContent(ctx, stats, { displayName, guildName, scope, range });
  }

  return canvas.toBuffer("image/png");
}

// ==========================================
// DISCORD BUTTONS (Exact Snitch Layout)
// ==========================================

function buildButtons(userId, scope, range, view) {
  const row = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId(`mstats:home:${userId}:${scope}:${range}:${view}`)
      .setEmoji(MUSICSTATS_EMOJIS.home)
      .setStyle(
        view === "overview" ? ButtonStyle.Success : ButtonStyle.Secondary,
      ),
    new ButtonBuilder()
      .setCustomId(`mstats:fav:${userId}:${scope}:${range}:${view}`)
      .setEmoji(MUSICSTATS_EMOJIS.fav)
      .setStyle(
        view === "favorites" ? ButtonStyle.Success : ButtonStyle.Secondary,
      ),
    new ButtonBuilder()
      .setCustomId(`mstats:history:${userId}:${scope}:${range}:${view}`)
      .setEmoji(MUSICSTATS_EMOJIS.history)
      .setStyle(
        view === "history" ? ButtonStyle.Success : ButtonStyle.Secondary,
      ),
    new ButtonBuilder()
      .setCustomId(`mstats:scope:${userId}:${scope}:${range}:${view}`)
      .setEmoji(MUSICSTATS_EMOJIS.chart)
      .setStyle(ButtonStyle.Danger),
    new ButtonBuilder()
      .setCustomId(`mstats:range:${userId}:${scope}:${range}:${view}`)
      .setEmoji(MUSICSTATS_EMOJIS.clock)
      .setStyle(ButtonStyle.Secondary),
  );
  return [row];
}

async function buildPayload({
  guild,
  user,
  scope = "user",
  range = "week",
  view = "overview",
}) {
  const buffer = await createMusicStatsCard({
    guildId: guild.id,
    userId: user.id,
    displayName: user.username,
    avatarURL: user.displayAvatarURL({ extension: "png", size: 128 }),
    guildName: guild.name,
    guildIconURL: guild.iconURL({ extension: "png", size: 128 }),
    scope,
    range,
    view,
  });

  const file = new AttachmentBuilder(buffer, {
    name: `musicstats-${view}-${scope}-${range}-${Date.now()}.png`,
  });

  return {
    files: [file],
    components: buildButtons(user.id, scope, range, view),
  };
}

// ==========================================
// COMMAND & INTERACTION HANDLERS
// ==========================================

async function handleMusicStats(message) {
  const target = message.mentions?.users?.first() || message.author;
  const payload = await buildPayload({
    guild: message.guild,
    user: target,
    scope: "user",
    range: "week",
    view: "overview",
  });
  return message.reply(payload);
}

async function handleMusicStatsInteraction(interaction) {
  if (!interaction.isButton()) return false;
  if (!interaction.customId.startsWith("mstats:")) return false;

  const [, action, targetUserId, curScope, curRange, curView] =
    interaction.customId.split(":");

  let nextScope = curScope === "server" ? "server" : "user";
  let nextRange = ["week", "month", "year"].includes(curRange)
    ? curRange
    : "week";
  let nextView = ["overview", "favorites", "history"].includes(curView)
    ? curView
    : "overview";

  if (action === "home") {
    nextView = "overview";
  } else if (action === "fav") {
    nextView = "favorites";
  } else if (action === "history") {
    nextView = "history";
  } else if (action === "scope") {
    nextScope = nextScope === "user" ? "server" : "user";
  } else if (action === "range") {
    const order = ["week", "month", "year"];
    nextRange = order[(order.indexOf(nextRange) + 1) % order.length];
  } else {
    return false;
  }

  await interaction.deferUpdate();

  const targetUser =
    (await interaction.client.users.fetch(targetUserId).catch(() => null)) ||
    interaction.user;

  const payload = await buildPayload({
    guild: interaction.guild,
    user: targetUser,
    scope: nextScope,
    range: nextRange,
    view: nextView,
  });

  await interaction.editReply({
    ...payload,
    embeds: [],
    attachments: [],
  });
  return true;
}

module.exports = {
  recordMusicRequest,
  recordMusicListen,
  createMusicStatsCard,
  handleMusicStats,
  handleMusicStatsInteraction,
};
