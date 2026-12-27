"use strict";

let createCanvas, loadImage;
try {
  ({ createCanvas, loadImage } = require("@napi-rs/canvas"));
} catch {
  ({ createCanvas, loadImage } = require("canvas"));
}
const { ActionRowBuilder, ButtonBuilder, ButtonStyle } = require("discord.js");

const COLORS = {
  bg: "#141518",
  card: "#191a1e",
  cardBorder: "#24262b",
  pill: "#1e2025",
  pillBorder: "#282a30",
  row: "#23252b",
  rowBorder: "#2a2d35",
  textPrimary: "#f2f3f5",
  textMuted: "#9ca3af",
  textSubtle: "#7c828d",
  footer: "#6f747e",
  green: "#4ee37a",
  greenSoft: "rgba(78, 227, 122, 0.22)",
  pink: "#e0489e",
  pinkSoft: "rgba(224, 72, 158, 0.22)",
  yellow: "#f2c94c",
  blue: "#4a9eff",
  grid: "rgba(255, 255, 255, 0.06)",
};

// Your exact custom Discord emoji IDs for the 3 bottom buttons
const DEFAULT_BUTTON_EMOJIS = {
  chart: { id: "1579098623038460075", name: "zs_chart" },
  refresh: { id: "1579098624997204067", name: "zs_refresh" },
  clock: { id: "1579098628037935195", name: "zs_clock" },
};

function roundRect(ctx, x, y, w, h, r) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function drawPanel(
  ctx,
  x,
  y,
  w,
  h,
  r = 12,
  fill = COLORS.card,
  border = COLORS.cardBorder,
) {
  roundRect(ctx, x, y, w, h, r);
  ctx.fillStyle = fill;
  ctx.fill();
  ctx.lineWidth = 1;
  ctx.strokeStyle = border;
  ctx.stroke();
}

// Converts fancy Unicode bold/italic fonts (e.g. 𝑰𝒕𝒔𝒁𝑵𝑮𝒂𝒎𝒆𝒓) into
// clean normal characters (ItsZNGamer) so Canvas never renders hex boxes.
function normalizeDisplayText(text, fallback = "User") {
  const normalized = String(text ?? "")
    .normalize("NFKC")
    .replace(/[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}\uFE0E\uFE0F]/gu, "")
    .replace(/\s+/g, " ")
    .trim();
  return (
    normalized ||
    String(text ?? "")
      .normalize("NFKC")
      .trim() ||
    fallback
  );
}

function truncateText(ctx, text, maxWidth) {
  const str = String(text ?? "");
  if (ctx.measureText(str).width <= maxWidth) return str;
  let out = str;
  while (out.length > 0 && ctx.measureText(`${out}...`).width > maxWidth) {
    out = out.slice(0, -1);
  }
  return `${out}...`;
}

function formatAxisSeconds(sec) {
  if (sec >= 3600) return `${(sec / 3600).toFixed(1)}h`;
  if (sec >= 60) return `${(sec / 60).toFixed(1)}m`;
  return `${sec.toFixed(1)}s`;
}

function buildDateLabels(days = 14) {
  const labels = [];
  const now = new Date();
  const count = Math.max(2, days);
  for (let i = count - 1; i >= 0; i--) {
    const d = new Date(now);
    d.setDate(now.getDate() - i);
    labels.push(
      d.toLocaleDateString("en-US", { month: "short", day: "numeric" }),
    );
  }
  return labels;
}

// ==========================================
// VECTOR ICONS (zero broken emoji boxes)
// ==========================================

function drawTrophyIcon(ctx, cx, cy, size = 18) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(size / 20, size / 20);
  ctx.fillStyle = "#b58b3a";
  ctx.strokeStyle = "#8a6829";
  ctx.lineWidth = 1.2;

  ctx.beginPath();
  ctx.arc(-5.5, -3, 3.2, Math.PI * 0.5, Math.PI * 1.5);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(5.5, -3, 3.2, -Math.PI * 0.5, Math.PI * 0.5);
  ctx.stroke();

  ctx.beginPath();
  ctx.moveTo(-5.5, -7);
  ctx.lineTo(5.5, -7);
  ctx.quadraticCurveTo(5.2, 2.5, 0, 3.5);
  ctx.quadraticCurveTo(-5.2, 2.5, -5.5, -7);
  ctx.closePath();
  ctx.fill();

  ctx.fillRect(-1.4, 3.2, 2.8, 3.2);
  roundRect(ctx, -4.5, 6.2, 9, 2.4, 1);
  ctx.fill();
  ctx.restore();
}

function drawChatBubbleIcon(ctx, cx, cy, size = 18) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(size / 20, size / 20);
  ctx.fillStyle = "#6c7079";
  ctx.beginPath();
  ctx.ellipse(0, -1, 8, 6.3, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(-2.5, 4.2);
  ctx.lineTo(-6.2, 8);
  ctx.lineTo(1.2, 4.6);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = COLORS.card;
  for (const dx of [-3.2, 0, 3.2]) {
    ctx.beginPath();
    ctx.arc(dx, -1, 1.1, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function drawSpeakerIcon(
  ctx,
  cx,
  cy,
  size = 18,
  color = "#6c7079",
  accent = "#4f86b8",
) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(size / 20, size / 20);
  ctx.rotate(-0.42);

  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(-7.5, -2.5);
  ctx.lineTo(-3, -2.5);
  ctx.lineTo(2.5, -6.5);
  ctx.lineTo(2.5, 6.5);
  ctx.lineTo(-3, 2.5);
  ctx.lineTo(-7.5, 2.5);
  ctx.closePath();
  ctx.fill();

  ctx.strokeStyle = accent;
  ctx.lineWidth = 1.6;
  ctx.lineCap = "round";
  for (const r of [4.8, 7.6]) {
    ctx.beginPath();
    ctx.arc(2.8, 0, r, -0.75, 0.75);
    ctx.stroke();
  }
  ctx.restore();
}

function drawChartBoxIcon(ctx, cx, cy, size = 18) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(size / 20, size / 20);
  ctx.fillStyle = "#5f636d";
  roundRect(ctx, -8.5, -8.5, 17, 17, 2.5);
  ctx.fill();

  ctx.strokeStyle = "rgba(255,255,255,0.22)";
  ctx.lineWidth = 0.8;
  ctx.beginPath();
  ctx.moveTo(-8.5, -2.5);
  ctx.lineTo(8.5, -2.5);
  ctx.moveTo(-8.5, 3);
  ctx.lineTo(8.5, 3);
  ctx.moveTo(-2.5, -8.5);
  ctx.lineTo(-2.5, 8.5);
  ctx.moveTo(3, -8.5);
  ctx.lineTo(3, 8.5);
  ctx.stroke();

  ctx.strokeStyle = "#b54b4b";
  ctx.lineWidth = 1.9;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.beginPath();
  ctx.moveTo(-6.2, 5.2);
  ctx.lineTo(-2.2, 0.8);
  ctx.lineTo(1.6, 2.8);
  ctx.lineTo(6.4, -4.8);
  ctx.stroke();
  ctx.restore();
}

function drawMemoIcon(ctx, cx, cy, size = 16) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(size / 20, size / 20);
  ctx.fillStyle = "#e8eaed";
  roundRect(ctx, -7, -8, 12.5, 16, 1.5);
  ctx.fill();
  ctx.strokeStyle = "#9aa0a6";
  ctx.lineWidth = 1.2;
  for (const ly of [-4, -1, 2, 5]) {
    ctx.beginPath();
    ctx.moveTo(-4.5, ly);
    ctx.lineTo(3, ly);
    ctx.stroke();
  }
  ctx.save();
  ctx.translate(4.5, 1);
  ctx.rotate(0.65);
  ctx.fillStyle = "#f2c94c";
  ctx.fillRect(-1.8, -6.5, 3.6, 11);
  ctx.fillStyle = "#3c4043";
  ctx.beginPath();
  ctx.moveTo(-1.8, 4.5);
  ctx.lineTo(1.8, 4.5);
  ctx.lineTo(0, 7.5);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
  ctx.restore();
}

function drawGamepadIcon(ctx, cx, cy, size = 17) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(size / 20, size / 20);
  ctx.fillStyle = "#6c727f";
  ctx.beginPath();
  ctx.roundRect(-8.5, -5, 17, 10, 4.8);
  ctx.fill();

  ctx.fillStyle = "#23252b";
  ctx.fillRect(-5.8, -0.8, 4.2, 1.6);
  ctx.fillRect(-4.5, -2.1, 1.6, 4.2);

  ctx.fillStyle = "#c5c9d1";
  ctx.beginPath();
  ctx.arc(3.8, -1.3, 1.05, 0, Math.PI * 2);
  ctx.arc(5.5, 0.8, 1.05, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

// ==========================================
// SMOOTH SPLINE CHART (clamped to baseline)
// ==========================================

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function traceSmoothPath(ctx, points, minY, maxY) {
  if (!points.length) return;
  ctx.beginPath();
  ctx.moveTo(points[0].x, points[0].y);
  if (points.length === 1) return;

  for (let i = 0; i < points.length - 1; i++) {
    const p0 = points[i - 1] || points[i];
    const p1 = points[i];
    const p2 = points[i + 1];
    const p3 = points[i + 2] || p2;

    const tension = 0.22;
    const cp1x = p1.x + (p2.x - p0.x) * tension;
    const cp1y = clamp(p1.y + (p2.y - p0.y) * tension, minY, maxY);
    const cp2x = p2.x - (p3.x - p1.x) * tension;
    const cp2y = clamp(p2.y - (p3.y - p1.y) * tension, minY, maxY);

    ctx.bezierCurveTo(cp1x, cp1y, cp2x, cp2y, p2.x, p2.y);
  }
}

function drawSeries(ctx, points, topY, baseBottomY, color, fillTopColor) {
  if (!points.length) return;

  const areaGrad = ctx.createLinearGradient(0, topY, 0, baseBottomY);
  areaGrad.addColorStop(0, fillTopColor);
  areaGrad.addColorStop(1, "rgba(0,0,0,0)");

  ctx.save();
  traceSmoothPath(ctx, points, topY, baseBottomY);
  ctx.lineTo(points[points.length - 1].x, baseBottomY);
  ctx.lineTo(points[0].x, baseBottomY);
  ctx.closePath();
  ctx.fillStyle = areaGrad;
  ctx.fill();
  ctx.restore();

  ctx.save();
  traceSmoothPath(ctx, points, topY, baseBottomY);
  ctx.strokeStyle = color;
  ctx.lineWidth = 2.4;
  ctx.lineJoin = "round";
  ctx.lineCap = "round";
  ctx.stroke();
  ctx.restore();

  for (const pt of points) {
    ctx.save();
    ctx.beginPath();
    ctx.arc(pt.x, pt.y, 4.4, 0, Math.PI * 2);
    ctx.fillStyle =
      color === COLORS.green
        ? "rgba(78,227,122,0.28)"
        : "rgba(224,72,158,0.28)";
    ctx.fill();

    ctx.beginPath();
    ctx.arc(pt.x, pt.y, 2.3, 0, Math.PI * 2);
    ctx.fillStyle = color;
    ctx.fill();
    ctx.restore();
  }
}

async function drawCircularAvatar(ctx, avatarURL, x, y, size) {
  const cx = x + size / 2;
  const cy = y + size / 2;
  try {
    if (!avatarURL) throw new Error("No avatarURL");
    const avatar = await loadImage(avatarURL);
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, size / 2, 0, Math.PI * 2);
    ctx.closePath();
    ctx.clip();
    ctx.drawImage(avatar, x, y, size, size);
    ctx.restore();
  } catch {
    ctx.beginPath();
    ctx.arc(cx, cy, size / 2, 0, Math.PI * 2);
    ctx.fillStyle = "#2b2d34";
    ctx.fill();
  }
}

// ==========================================
// 1. MAIN OVERVIEW STATS CARD (.su / ~su)
// ==========================================

async function createStatsCard(data) {
  const width = 1100;
  const height = 560;
  const canvas = createCanvas(width, height);
  const ctx = canvas.getContext("2d");

  roundRect(ctx, 0, 0, width, height, 18);
  ctx.fillStyle = COLORS.bg;
  ctx.fill();
  ctx.clip();

  await drawCircularAvatar(ctx, data.avatarURL, 34, 28, 84);

  const safeDisplayName = normalizeDisplayText(
    data.displayName || data.username || "User",
  );
  const safeUsername = normalizeDisplayText(data.username || "user", "user");

  ctx.textBaseline = "alphabetic";
  ctx.fillStyle = "#ffffff";
  ctx.font = "700 31px Sans";
  ctx.fillText(truncateText(ctx, safeDisplayName, 315), 134, 63);

  ctx.fillStyle = COLORS.textMuted;
  ctx.font = "500 15px Sans";
  ctx.fillText(truncateText(ctx, `@${safeUsername}`, 315), 134, 86);

  const pills = [
    {
      label: "Messages",
      value: String(data.totalMessages ?? "0"),
      color: COLORS.green,
      w: 112,
    },
    {
      label: "Voice Time",
      value: String(data.voiceTime ?? "0 secs"),
      color: COLORS.pink,
      w: 116,
    },
    {
      label: "Invites",
      value: String(data.invites ?? "0"),
      color: COLORS.yellow,
      w: 92,
    },
    {
      label: "Created",
      value: String(data.createdAt ?? "N/A"),
      color: COLORS.blue,
      w: 126,
    },
    {
      label: "Joined",
      value: String(data.joinedAt ?? "N/A"),
      color: COLORS.pink,
      w: 126,
    },
  ];
  const pillGap = 10;
  const totalPillsW =
    pills.reduce((sum, p) => sum + p.w, 0) + pillGap * (pills.length - 1);
  let px = width - 34 - totalPillsW;
  const py = 36;
  const ph = 66;

  for (const pill of pills) {
    drawPanel(ctx, px, py, pill.w, ph, 10, COLORS.pill, COLORS.pillBorder);
    ctx.textAlign = "center";
    ctx.fillStyle = COLORS.textMuted;
    ctx.font = "500 12px Sans";
    ctx.fillText(pill.label, px + pill.w / 2, py + 24);

    ctx.fillStyle = pill.color;
    ctx.font = "700 17px Sans";
    ctx.fillText(
      truncateText(ctx, pill.value, pill.w - 14),
      px + pill.w / 2,
      py + 47,
    );
    px += pill.w + pillGap;
  }

  ctx.textAlign = "left";

  const midY = 132;
  const midH = 148;
  const padX = 34;
  const colGap = 20;
  const midW = (width - padX * 2 - colGap * 2) / 3;

  const drawCompactRow = (x, y, w, h, left, right, rightBold = false) => {
    drawPanel(ctx, x, y, w, h, 7, COLORS.row, COLORS.rowBorder);
    ctx.textBaseline = "middle";
    ctx.fillStyle = "#c9cdd4";
    ctx.font = "600 14px Sans";
    ctx.fillText(left, x + 14, y + h / 2);

    ctx.textAlign = "right";
    ctx.fillStyle = rightBold ? "#ffffff" : "#b8bcc4";
    ctx.font = `${rightBold ? "700" : "600"} 14px Sans`;
    ctx.fillText(right, x + w - 14, y + h / 2);
    ctx.textAlign = "left";
    ctx.textBaseline = "alphabetic";
  };

  // Server Rank
  const rankX = padX;
  drawPanel(ctx, rankX, midY, midW, midH);
  ctx.fillStyle = COLORS.textPrimary;
  ctx.font = "700 19px Sans";
  ctx.fillText("Server Rank", rankX + 18, midY + 32);
  drawTrophyIcon(ctx, rankX + midW - 28, midY + 26, 20);
  drawCompactRow(
    rankX + 14,
    midY + 48,
    midW - 28,
    36,
    "Messages",
    `#${data.messageRank ?? "-"}`,
    true,
  );
  drawCompactRow(
    rankX + 14,
    midY + 94,
    midW - 28,
    36,
    "Voice",
    `#${data.voiceRank ?? "-"}`,
    true,
  );

  // Messages
  const msgX = rankX + midW + colGap;
  drawPanel(ctx, msgX, midY, midW, midH);
  ctx.fillStyle = COLORS.textPrimary;
  ctx.font = "700 19px Sans";
  ctx.fillText("Messages", msgX + 18, midY + 32);
  drawChatBubbleIcon(ctx, msgX + midW - 28, midY + 26, 18);
  drawCompactRow(
    msgX + 14,
    midY + 48,
    midW - 28,
    24,
    "Today",
    data.messagesToday ?? "0 messages",
  );
  drawCompactRow(
    msgX + 14,
    midY + 79,
    midW - 28,
    24,
    "7d",
    data.messages7d ?? "0 messages",
  );
  drawCompactRow(
    msgX + 14,
    midY + 110,
    midW - 28,
    24,
    "14d",
    data.messages14d ?? "0 messages",
  );

  // Voice Activity
  const vcX = msgX + midW + colGap;
  drawPanel(ctx, vcX, midY, midW, midH);
  ctx.fillStyle = COLORS.textPrimary;
  ctx.font = "700 19px Sans";
  ctx.fillText("Voice Activity", vcX + 18, midY + 32);
  drawSpeakerIcon(ctx, vcX + midW - 28, midY + 26, 19);
  drawCompactRow(
    vcX + 14,
    midY + 48,
    midW - 28,
    24,
    "Today",
    data.voiceToday ?? "0 secs",
  );
  drawCompactRow(
    vcX + 14,
    midY + 79,
    midW - 28,
    24,
    "7d",
    data.voice7d ?? "0 secs",
  );
  drawCompactRow(
    vcX + 14,
    midY + 110,
    midW - 28,
    24,
    "14d",
    data.voice14d ?? "0 secs",
  );

  // Bottom Row
  const botY = 302;
  const botH = 208;
  const leftW = 492;
  const rightX = padX + leftW + colGap;
  const rightW = width - padX - rightX;

  drawPanel(ctx, padX, botY, leftW, botH);
  ctx.fillStyle = COLORS.textPrimary;
  ctx.font = "700 19px Sans";
  ctx.fillText("Top Channels & Applications", padX + 18, botY + 34);
  drawChartBoxIcon(ctx, padX + leftW - 28, botY + 27, 20);

  const topItems = [
    {
      icon: "memo",
      label: normalizeDisplayText(
        data.topChannelName || "# general-chat",
        "# general-chat",
      ),
      value: data.topChannelValue || "0 messages",
    },
    {
      icon: "speaker",
      label: normalizeDisplayText(
        data.topVoiceName || "No Voice Session",
        "No Voice Session",
      ),
      value: data.topVoiceValue || "0 secs",
    },
    {
      icon: "gamepad",
      label: normalizeDisplayText(
        data.topAppName || "No Activity",
        "No Activity",
      ),
      value: data.topAppValue || "0 mins",
    },
  ];

  let ry = botY + 52;
  for (const item of topItems) {
    drawPanel(
      ctx,
      padX + 14,
      ry,
      leftW - 28,
      42,
      8,
      COLORS.row,
      COLORS.rowBorder,
    );
    if (item.icon === "memo") {
      drawMemoIcon(ctx, padX + 34, ry + 21, 18);
    } else if (item.icon === "speaker") {
      drawSpeakerIcon(ctx, padX + 34, ry + 21, 18, "#8c929c", "#5ca8e6");
    } else {
      drawGamepadIcon(ctx, padX + 34, ry + 21, 19);
    }

    ctx.textBaseline = "middle";
    ctx.fillStyle = "#ffffff";
    ctx.font = "700 14.5px Sans";
    const valW = ctx.measureText(item.value).width;
    ctx.fillText(
      truncateText(ctx, item.label, leftW - 115 - valW),
      padX + 52,
      ry + 21,
    );

    ctx.textAlign = "right";
    ctx.fillStyle = COLORS.textMuted;
    ctx.font = "500 13.5px Sans";
    ctx.fillText(item.value, padX + leftW - 28, ry + 21);
    ctx.textAlign = "left";
    ctx.textBaseline = "alphabetic";
    ry += 50;
  }

  // Mini Charts Card
  drawPanel(ctx, rightX, botY, rightW, botH);
  ctx.fillStyle = COLORS.textPrimary;
  ctx.font = "700 19px Sans";
  ctx.fillText("Charts", rightX + 20, botY + 34);

  ctx.textBaseline = "middle";
  ctx.font = "500 13px Sans";
  const legY = botY + 28;
  const voiceLegX = rightX + rightW - 20;
  ctx.textAlign = "right";
  ctx.fillStyle = "#b5b9c2";
  ctx.fillText("Voice", voiceLegX, legY);
  ctx.beginPath();
  ctx.arc(
    voiceLegX - ctx.measureText("Voice").width - 9,
    legY,
    3.8,
    0,
    Math.PI * 2,
  );
  ctx.fillStyle = COLORS.pink;
  ctx.fill();

  const msgLegX = voiceLegX - ctx.measureText("Voice").width - 28;
  ctx.fillStyle = "#b5b9c2";
  ctx.fillText("Message", msgLegX, legY);
  ctx.beginPath();
  ctx.arc(
    msgLegX - ctx.measureText("Message").width - 9,
    legY,
    3.8,
    0,
    Math.PI * 2,
  );
  ctx.fillStyle = COLORS.green;
  ctx.fill();
  ctx.textAlign = "left";
  ctx.textBaseline = "alphabetic";

  const chartX = rightX + 20;
  const chartY = botY + 56;
  const chartW = rightW - 40;
  const chartH = 128;
  const baseBottomY = chartY + chartH;

  ctx.strokeStyle = COLORS.grid;
  ctx.lineWidth = 1;
  for (let i = 0; i <= 4; i++) {
    const gy = chartY + (chartH / 4) * i;
    ctx.beginPath();
    ctx.moveTo(chartX, gy);
    ctx.lineTo(chartX + chartW, gy);
    ctx.stroke();
  }

  const msgSeries =
    Array.isArray(data.messageSeries) && data.messageSeries.length > 1
      ? data.messageSeries
      : Array(14).fill(0);
  const vcSeries =
    Array.isArray(data.voiceSeries) && data.voiceSeries.length > 1
      ? data.voiceSeries
      : Array(14).fill(0);

  const toPoints = (series) => {
    const maxVal = Math.max(1, ...series);
    return series.map((val, idx) => ({
      x: chartX + (chartW / (series.length - 1)) * idx,
      y: baseBottomY - (Math.max(0, val) / maxVal) * (chartH - 12),
    }));
  };

  drawSeries(
    ctx,
    toPoints(msgSeries),
    chartY,
    baseBottomY,
    COLORS.green,
    COLORS.greenSoft,
  );
  drawSeries(
    ctx,
    toPoints(vcSeries),
    chartY,
    baseBottomY,
    COLORS.pink,
    COLORS.pinkSoft,
  );

  const lookbackDays = data.days || 14;
  ctx.fillStyle = COLORS.footer;
  ctx.font = "500 13px Sans";
  ctx.fillText(
    data.footerLeft ||
      `Server Lookback: Last ${lookbackDays} days — Timezone: IST`,
    padX,
    height - 20,
  );
  ctx.textAlign = "right";
  ctx.fillText(
    data.footerRight || "Powered by Zenith Stats",
    width - padX,
    height - 20,
  );
  ctx.textAlign = "left";

  return canvas.toBuffer("image/png");
}

// ==========================================
// 2. USER ACTIVITY TIMELINE CARD (Chart Button)
// Matches screenshot image_eaba0c.png 100%!
// ==========================================

async function createTimelineCard(data) {
  const width = 1100;
  const height = 560;
  const canvas = createCanvas(width, height);
  const ctx = canvas.getContext("2d");

  roundRect(ctx, 0, 0, width, height, 18);
  ctx.fillStyle = COLORS.bg;
  ctx.fill();
  ctx.clip();

  // Header Left: Avatar + Name + Subtitle
  await drawCircularAvatar(ctx, data.avatarURL, 34, 24, 74);
  const safeDisplayName = normalizeDisplayText(
    data.displayName || data.username || "User",
  );

  ctx.textBaseline = "alphabetic";
  ctx.fillStyle = "#ffffff";
  ctx.font = "700 30px Sans";
  ctx.fillText(truncateText(ctx, safeDisplayName, 540), 124, 58);

  ctx.fillStyle = COLORS.textSubtle;
  ctx.font = "500 16px Sans";
  ctx.fillText(data.subtitle || "User Activity Timeline", 124, 82);

  // Header Right: 2 Pills (MESSAGES | VOICE DURATION)
  const pillH = 60;
  const pillY = 30;
  const voicePillW = 152;
  const msgPillW = 148;
  const voicePillX = width - 34 - voicePillW;
  const msgPillX = voicePillX - 14 - msgPillW;

  drawPanel(
    ctx,
    msgPillX,
    pillY,
    msgPillW,
    pillH,
    10,
    COLORS.pill,
    COLORS.pillBorder,
  );
  ctx.fillStyle = COLORS.textSubtle;
  ctx.font = "600 11px Sans";
  ctx.fillText("MESSAGES", msgPillX + 14, pillY + 21);
  ctx.fillStyle = COLORS.green;
  ctx.font = "700 22px Sans";
  ctx.fillText(String(data.totalMessages ?? "0"), msgPillX + 14, pillY + 47);

  drawPanel(
    ctx,
    voicePillX,
    pillY,
    voicePillW,
    pillH,
    10,
    COLORS.pill,
    COLORS.pillBorder,
  );
  ctx.fillStyle = COLORS.textSubtle;
  ctx.font = "600 11px Sans";
  ctx.fillText("VOICE DURATION", voicePillX + 14, pillY + 21);
  ctx.fillStyle = COLORS.pink;
  ctx.font = "700 22px Sans";
  ctx.fillText(String(data.voiceTime ?? "0 secs"), voicePillX + 14, pillY + 47);

  // Main Full-Width Dual-Axis Chart
  const chartX = 64;
  const chartY = 126;
  const chartW = width - 128;
  const chartH = 344;
  const baseBottomY = chartY + chartH;

  const days = data.days || 14;
  const msgSeries =
    Array.isArray(data.messageSeries) && data.messageSeries.length > 1
      ? data.messageSeries
      : Array(Math.max(2, days)).fill(0);
  const vcSeries =
    Array.isArray(data.voiceSeries) && data.voiceSeries.length > 1
      ? data.voiceSeries
      : Array(Math.max(2, days)).fill(0);
  const labels =
    Array.isArray(data.dateLabels) &&
    data.dateLabels.length === msgSeries.length
      ? data.dateLabels
      : buildDateLabels(msgSeries.length);

  const maxMsg = Math.max(1, ...msgSeries);
  const msgScaleMax = Math.max(7, Math.ceil(maxMsg * 1.1));
  const maxVc = Math.max(0, ...vcSeries);
  const vcScaleMax = Math.max(2.0, Math.ceil(maxVc * 1.1));

  // Horizontal grid lines + Left/Right Y-axis labels
  const steps = 5;
  ctx.strokeStyle = COLORS.grid;
  ctx.lineWidth = 1;
  ctx.textBaseline = "middle";
  ctx.font = "500 12.5px Sans";

  for (let i = 0; i <= steps; i++) {
    const gy = chartY + (chartH / steps) * i;
    const ratio = 1 - i / steps;

    ctx.beginPath();
    ctx.moveTo(chartX, gy);
    ctx.lineTo(chartX + chartW, gy);
    ctx.stroke();

    // Left axis (green messages)
    ctx.textAlign = "right";
    ctx.fillStyle = COLORS.green;
    ctx.fillText(String(Math.round(msgScaleMax * ratio)), chartX - 10, gy);

    // Right axis (pink voice duration)
    ctx.textAlign = "left";
    ctx.fillStyle = COLORS.pink;
    ctx.fillText(
      formatAxisSeconds(vcScaleMax * ratio),
      chartX + chartW + 10,
      gy,
    );
  }

  // Tilted X-axis date labels
  const labelStride = Math.max(1, Math.ceil(labels.length / 8));
  ctx.fillStyle = COLORS.textSubtle;
  ctx.font = "500 12px Sans";
  ctx.textAlign = "center";
  labels.forEach((lbl, idx) => {
    if (idx % labelStride !== 0 && idx !== labels.length - 1) return;
    const lx = chartX + (chartW / (labels.length - 1)) * idx;
    ctx.save();
    ctx.translate(lx, baseBottomY + 18);
    ctx.rotate(-0.42);
    ctx.fillText(lbl, 0, 0);
    ctx.restore();
  });
  ctx.textAlign = "left";
  ctx.textBaseline = "alphabetic";

  const msgPts = msgSeries.map((val, idx) => ({
    x: chartX + (chartW / (msgSeries.length - 1)) * idx,
    y: baseBottomY - (Math.max(0, val) / msgScaleMax) * chartH,
  }));
  const vcPts = vcSeries.map((val, idx) => ({
    x: chartX + (chartW / (vcSeries.length - 1)) * idx,
    y: baseBottomY - (Math.max(0, val) / vcScaleMax) * chartH,
  }));

  drawSeries(ctx, msgPts, chartY, baseBottomY, COLORS.green, COLORS.greenSoft);
  drawSeries(ctx, vcPts, chartY, baseBottomY, COLORS.pink, COLORS.pinkSoft);

  // Footer
  ctx.fillStyle = COLORS.footer;
  ctx.font = "500 13px Sans";
  ctx.fillText(
    data.footerLeft || `Server Lookback: Last ${days} days — Timezone: IST`,
    34,
    height - 20,
  );
  ctx.textAlign = "right";
  ctx.fillText(
    data.footerRight || "Powered by Zenith Stats",
    width - 34,
    height - 20,
  );
  ctx.textAlign = "left";

  return canvas.toBuffer("image/png");
}

// ==========================================
// BUTTON ROWS (matches Snitch 100%)
// ==========================================

// Main 3-button row: Grey Chart | Green Refresh | Grey Clock
function createStatsButtons(userId, emojis = DEFAULT_BUTTON_EMOJIS) {
  return new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId(`stats_chart:${userId}`)
      .setStyle(ButtonStyle.Secondary)
      .setEmoji(emojis.chart),
    new ButtonBuilder()
      .setCustomId(`stats_refresh:${userId}`)
      .setStyle(ButtonStyle.Success)
      .setEmoji(emojis.refresh),
    new ButtonBuilder()
      .setCustomId(`stats_clock:${userId}`)
      .setStyle(ButtonStyle.Secondary)
      .setEmoji(emojis.clock),
  );
}

// Timeline view 3-button row: Toggle back | Green Refresh | Grey Clock
function createTimelineButtons(
  userId,
  days = 14,
  emojis = DEFAULT_BUTTON_EMOJIS,
) {
  return new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId(`stats_overview:${userId}:${days}`)
      .setStyle(ButtonStyle.Secondary)
      .setEmoji(emojis.chart),
    new ButtonBuilder()
      .setCustomId(`stats_refresh_tl:${userId}:${days}`)
      .setStyle(ButtonStyle.Success)
      .setEmoji(emojis.refresh),
    new ButtonBuilder()
      .setCustomId(`stats_clock:${userId}:${days}`)
      .setStyle(ButtonStyle.Secondary)
      .setEmoji(emojis.clock),
  );
}

// Clock menu 5-button row: 1d | 7d | 30d | Custom (blue) | Back (red)
function createTimeButtons(userId, view = "overview") {
  return new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId(`stats_range:${userId}:${view}:1`)
      .setLabel("1d")
      .setStyle(ButtonStyle.Secondary),
    new ButtonBuilder()
      .setCustomId(`stats_range:${userId}:${view}:7`)
      .setLabel("7d")
      .setStyle(ButtonStyle.Secondary),
    new ButtonBuilder()
      .setCustomId(`stats_range:${userId}:${view}:30`)
      .setLabel("30d")
      .setStyle(ButtonStyle.Secondary),
    new ButtonBuilder()
      .setCustomId(`stats_custom:${userId}:${view}`)
      .setLabel("Custom")
      .setStyle(ButtonStyle.Primary),
    new ButtonBuilder()
      .setCustomId(`stats_back:${userId}:${view}`)
      .setLabel("Back")
      .setStyle(ButtonStyle.Danger),
  );
}

module.exports = {
  createStatsCard,
  createTimelineCard,
  createStatsButtons,
  createTimelineButtons,
  createTimeButtons,
  DEFAULT_BUTTON_EMOJIS,
};
