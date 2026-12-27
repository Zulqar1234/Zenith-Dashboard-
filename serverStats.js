"use strict";

// ==========================================
// ZENITH TOP STATISTICS CARD (~st / .st)
//  - Exact Snitch "Overview" card:
//    (# Messages: top 3 members + top 3 channels,
//     Voice Activity: top 3 members + top 3 channels)
//  - Always renders full 10 rows (1-5 left, 6-10 right)
//    with N/A / #N/A and 0 / 0 h placeholders
//  - Dropdown views: Overview, Top Messages, Top Voice,
//    Top Message Channels, Top Voice Channels,
//    Top Inviters, Top Invite Links
// ==========================================

const fs = require("node:fs");
const path = require("node:path");
const { createCanvas, loadImage } = require("@napi-rs/canvas");
const {
  ActionRowBuilder,
  AttachmentBuilder,
  ButtonBuilder,
  ButtonStyle,
  MessageFlags,
  ModalBuilder,
  PermissionFlagsBits,
  StringSelectMenuBuilder,
  TextInputBuilder,
  TextInputStyle,
} = require("discord.js");
const rankStore = require("./rankStore");

const STATS_FILE = path.join(__dirname, "data", "serverStats.json");
const PER_PAGE = 10;
const DEFAULT_DAYS = 14;
const FONT =
  '"Segoe UI","Poppins","Segoe UI Emoji","Noto Color Emoji",Arial,sans-serif';

const CATEGORIES = [
  {
    value: "overview",
    label: "Overview",
    description: "Overview statistics dashboard",
  },
  {
    value: "top_messages",
    label: "Top Messages",
    description: "Top message sending members",
  },
  {
    value: "top_voice",
    label: "Top Voice",
    description: "Top voice speaking members",
  },
  {
    value: "top_msg_channels",
    label: "Top Message Channels",
    description: "Top message volume channels",
  },
  {
    value: "top_vc_channels",
    label: "Top Voice Channels",
    description: "Top voice activity channels",
  },
  {
    value: "top_inviters",
    label: "Top Inviters",
    description: "Top valid inviters in the server",
  },
  {
    value: "top_invite_links",
    label: "Top Invite Links",
    description: "Top utilized server invite links",
  },
];

const TITLES = {
  top_messages: "# Top Message Members",
  top_voice: "# Top Voice Members",
  top_msg_channels: "# Top Message Channels",
  top_vc_channels: "# Top Voice Channels",
  top_inviters: "# Top Inviters",
  top_invite_links: "# Top Invite Links",
};

const EMPTY_DEFAULTS = {
  top_messages: { label: "N/A", value: "0" },
  top_voice: { label: "N/A", value: "0 h" },
  top_msg_channels: { label: "#N/A", value: "0" },
  top_vc_channels: { label: "N/A", value: "0 h" },
  top_inviters: { label: "N/A", value: "0" },
  top_invite_links: { label: "N/A", value: "0" },
};

function ensureDir() {
  const dir = path.dirname(STATS_FILE);
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
}

function readStore() {
  try {
    if (!fs.existsSync(STATS_FILE)) return {};
    const raw = fs.readFileSync(STATS_FILE, "utf8").trim();
    const parsed = raw ? JSON.parse(raw) : {};
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

function writeStore(data) {
  try {
    ensureDir();
    const tmp = `${STATS_FILE}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(data), "utf8");
    fs.renameSync(tmp, STATS_FILE);
  } catch {}
}

function todayKey() {
  return new Date().toISOString().slice(0, 10);
}

function recordMessage(guildId, channelId, userId) {
  if (!guildId || !channelId || !userId) return;
  const store = readStore();
  const g = (store[guildId] ||= {});
  const d = todayKey();
  g.msgUsers ||= {};
  g.msgUsers[d] ||= {};
  g.msgUsers[d][userId] = (g.msgUsers[d][userId] || 0) + 1;
  g.msgChannels ||= {};
  g.msgChannels[d] ||= {};
  g.msgChannels[d][channelId] = (g.msgChannels[d][channelId] || 0) + 1;
  writeStore(store);
}

function recordVoiceSeconds(guildId, channelId, userId, seconds) {
  const sec = Math.floor(Number(seconds) || 0);
  if (!guildId || !channelId || !userId || sec <= 0) return;
  const store = readStore();
  const g = (store[guildId] ||= {});
  const d = todayKey();
  g.vcUsers ||= {};
  g.vcUsers[d] ||= {};
  g.vcUsers[d][userId] = (g.vcUsers[d][userId] || 0) + sec;
  g.vcChannels ||= {};
  g.vcChannels[d] ||= {};
  g.vcChannels[d][channelId] = (g.vcChannels[d][channelId] || 0) + sec;
  writeStore(store);
}

function sumBuckets(bucketMap, days) {
  const totals = {};
  if (!bucketMap) return totals;
  const cutoff = new Date();
  cutoff.setDate(cutoff.getDate() - Math.max(1, days) + 1);
  const cutoffStr = cutoff.toISOString().slice(0, 10);

  for (const [dateStr, entries] of Object.entries(bucketMap)) {
    if (dateStr < cutoffStr) continue;
    for (const [id, val] of Object.entries(entries || {})) {
      totals[id] = (totals[id] || 0) + (Number(val) || 0);
    }
  }
  return totals;
}

function fmtNum(n) {
  return Math.floor(Number(n) || 0).toLocaleString("en-US");
}

function fmtVoiceShort(sec) {
  const s = Math.max(0, Number(sec) || 0);
  if (s === 0) return "0 h";
  if (s >= 3600) return `${(s / 3600).toFixed(1)} h`;
  if (s >= 60) return `${(s / 60).toFixed(1)} m`;
  return `${Math.floor(s)} s`;
}

function fitText(ctx, str, maxW) {
  const t = String(str ?? "");
  if (ctx.measureText(t).width <= maxW) return t;
  let s = t;
  while (s.length > 1 && ctx.measureText(`${s}...`).width > maxW) {
    s = s.slice(0, -1);
  }
  return `${s.trimEnd()}...`;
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

function drawTrophy(ctx, x, y, s) {
  ctx.save();
  ctx.fillStyle = "#facc15";
  ctx.beginPath();
  ctx.moveTo(x - s * 0.42, y - s * 0.4);
  ctx.lineTo(x + s * 0.42, y - s * 0.4);
  ctx.lineTo(x + s * 0.25, y + s * 0.14);
  ctx.lineTo(x - s * 0.25, y + s * 0.14);
  ctx.closePath();
  ctx.fill();
  ctx.fillRect(x - s * 0.1, y + s * 0.12, s * 0.2, s * 0.22);
  ctx.fillRect(x - s * 0.28, y + s * 0.32, s * 0.56, s * 0.12);
  ctx.restore();
}

function drawSpeakerIcon(ctx, cx, cy, s) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.fillStyle = "#b8c7d9";
  ctx.strokeStyle = "#7dd3fc";
  ctx.lineWidth = 2.6;
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.moveTo(-s * 0.45, -s * 0.18);
  ctx.lineTo(-s * 0.18, -s * 0.18);
  ctx.lineTo(s * 0.12, -s * 0.44);
  ctx.lineTo(s * 0.12, s * 0.44);
  ctx.lineTo(-s * 0.18, s * 0.18);
  ctx.lineTo(-s * 0.45, s * 0.18);
  ctx.closePath();
  ctx.fill();
  ctx.beginPath();
  ctx.arc(s * 0.16, 0, s * 0.24, -0.75, 0.75);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(s * 0.16, 0, s * 0.44, -0.75, 0.75);
  ctx.stroke();
  ctx.restore();
}

async function resolveUserName(guild, userId, fallback) {
  if (fallback) return fallback;
  const cached = guild.members.cache.get(userId);
  if (cached) return cached.displayName || cached.user.username;
  const user = await guild.client.users.fetch(userId).catch(() => null);
  return user?.username || `User ${String(userId).slice(-4)}`;
}

async function fetchCategoryEntries(guild, category, days) {
  const store = readStore();
  const g = store[guild.id] || {};

  if (category === "top_messages") {
    const totals = sumBuckets(g.msgUsers, days);
    let pairs = Object.entries(totals)
      .map(([id, value]) => ({ id, value }))
      .filter((x) => x.value > 0);
    if (!pairs.length && typeof rankStore.getLeaderboard === "function") {
      const lb = rankStore.getLeaderboard(guild.id, "text") || [];
      pairs = lb.map((u) => ({
        id: u.userId || u.id,
        name: u.username || u.name,
        value: Number(u.messages ?? u.messageCount ?? u.xp ?? 0),
      }));
    }
    pairs.sort((a, b) => b.value - a.value);
    const out = [];
    for (const p of pairs.slice(0, 50)) {
      out.push({
        label: await resolveUserName(guild, p.id, p.name),
        valueText: fmtNum(p.value),
      });
    }
    return out;
  }

  if (category === "top_voice") {
    const totals = sumBuckets(g.vcUsers, days);
    let pairs = Object.entries(totals)
      .map(([id, value]) => ({ id, value }))
      .filter((x) => x.value > 0);
    if (!pairs.length && typeof rankStore.getLeaderboard === "function") {
      const lb = rankStore.getLeaderboard(guild.id, "voice") || [];
      pairs = lb.map((u) => ({
        id: u.userId || u.id,
        name: u.username || u.name,
        value: Number(u.voiceSeconds ?? u.voiceTime ?? u.xp ?? 0),
      }));
    }
    pairs.sort((a, b) => b.value - a.value);
    const out = [];
    for (const p of pairs.slice(0, 50)) {
      out.push({
        label: await resolveUserName(guild, p.id, p.name),
        valueText: fmtVoiceShort(p.value),
      });
    }
    return out;
  }

  if (category === "top_msg_channels") {
    const totals = sumBuckets(g.msgChannels, days);
    return Object.entries(totals)
      .map(([id, value]) => ({ id, value }))
      .filter((x) => x.value > 0)
      .sort((a, b) => b.value - a.value)
      .slice(0, 50)
      .map((p) => ({
        label: `#${guild.channels.cache.get(p.id)?.name || "deleted-channel"}`,
        valueText: fmtNum(p.value),
      }));
  }

  if (category === "top_vc_channels") {
    const totals = sumBuckets(g.vcChannels, days);
    return Object.entries(totals)
      .map(([id, value]) => ({ id, value }))
      .filter((x) => x.value > 0)
      .sort((a, b) => b.value - a.value)
      .slice(0, 50)
      .map((p) => ({
        label: guild.channels.cache.get(p.id)?.name || "Deleted VC",
        valueText: fmtVoiceShort(p.value),
      }));
  }

  if (category === "top_inviters" || category === "top_invite_links") {
    if (!guild.members.me?.permissions?.has(PermissionFlagsBits.ManageGuild)) {
      return [{ label: "Need 'Manage Server' permission", valueText: "!" }];
    }
    const invites = await guild.invites.fetch().catch(() => null);
    if (!invites) return [];

    if (category === "top_invite_links") {
      return [...invites.values()]
        .filter((inv) => (inv.uses || 0) > 0)
        .sort((a, b) => b.uses - a.uses)
        .slice(0, 50)
        .map((inv) => ({
          label: `discord.gg/${inv.code}`,
          valueText: fmtNum(inv.uses),
        }));
    }

    const byUser = new Map();
    for (const inv of invites.values()) {
      if (!inv.inviter || !inv.uses) continue;
      const cur = byUser.get(inv.inviter.id) || {
        name: inv.inviter.username,
        uses: 0,
      };
      cur.uses += inv.uses;
      byUser.set(inv.inviter.id, cur);
    }
    return [...byUser.values()]
      .sort((a, b) => b.uses - a.uses)
      .slice(0, 50)
      .map((u) => ({ label: u.name, valueText: fmtNum(u.uses) }));
  }

  return [];
}

async function drawHeader(ctx, W, H, guildName, guildIconURL) {
  const bg = ctx.createLinearGradient(0, 0, W, H);
  bg.addColorStop(0, "#101116");
  bg.addColorStop(0.55, "#15171d");
  bg.addColorStop(1, "#0d0e12");
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  // Subtle diagonal sheen lines like Snitch background
  ctx.save();
  ctx.fillStyle = "rgba(255,255,255,0.015)";
  ctx.beginPath();
  ctx.moveTo(W * 0.25, 0);
  ctx.lineTo(W * 0.42, 0);
  ctx.lineTo(W * 0.14, H);
  ctx.lineTo(0, H);
  ctx.closePath();
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(W * 0.65, 0);
  ctx.lineTo(W * 0.85, 0);
  ctx.lineTo(W * 0.55, H);
  ctx.lineTo(W * 0.35, H);
  ctx.closePath();
  ctx.fill();
  ctx.restore();

  const ix = 54;
  const iy = 38;
  const isz = 92;
  let iconImg = null;
  if (guildIconURL) {
    try {
      iconImg = await loadImage(guildIconURL);
    } catch {}
  }

  ctx.save();
  ctx.beginPath();
  ctx.arc(ix + isz / 2, iy + isz / 2, isz / 2, 0, Math.PI * 2);
  ctx.closePath();
  ctx.fillStyle = "#1d1f27";
  ctx.fill();
  ctx.clip();
  if (iconImg) ctx.drawImage(iconImg, ix, iy, isz, isz);
  ctx.restore();

  // Subtle indigo ring border around server icon (matches Snitch)
  ctx.save();
  ctx.strokeStyle = "#4b55b8";
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.arc(ix + isz / 2, iy + isz / 2, isz / 2 + 1.5, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();

  ctx.textAlign = "left";
  ctx.textBaseline = "alphabetic";
  ctx.fillStyle = "#ffffff";
  ctx.font = `800 38px ${FONT}`;
  ctx.fillText(fitText(ctx, guildName || "Zenith Server", 900), 168, 78);

  drawTrophy(ctx, 180, 108, 22);
  ctx.fillStyle = "#9ba3b2";
  ctx.font = `600 22px ${FONT}`;
  ctx.fillText("Top Statistics", 200, 115);
}

function drawFooter(ctx, W, H, days) {
  ctx.textBaseline = "alphabetic";
  ctx.fillStyle = "#565d6b";
  ctx.font = `500 18px ${FONT}`;
  ctx.textAlign = "left";
  ctx.fillText(
    `Server Lookback: Last ${days} days — Timezone: UTC`,
    54,
    H - 24,
  );
  ctx.textAlign = "right";
  ctx.fillText("Powered by Zenith Stats", W - 54, H - 24);
}

function drawStatRow(
  ctx,
  rx,
  ry,
  colW,
  rowH,
  rankNum,
  item,
  emptyLabel = "N/A",
  emptyValue = "0",
) {
  const empty = !item;
  ctx.fillStyle = empty ? "#17191f" : "#1b1d24";
  roundRect(ctx, rx, ry, colW, rowH, 10);
  ctx.fill();
  ctx.strokeStyle = empty ? "#22252e" : "#2d313d";
  ctx.lineWidth = 1.4;
  roundRect(ctx, rx, ry, colW, rowH, 10);
  ctx.stroke();

  // Rank box
  const boxSize = Math.min(38, rowH - 18);
  const boxY = ry + (rowH - boxSize) / 2;
  ctx.fillStyle = "#262932";
  roundRect(ctx, rx + 12, boxY, 40, boxSize, 7);
  ctx.fill();
  ctx.fillStyle = "#ffffff";
  ctx.font = `800 19px ${FONT}`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(String(rankNum), rx + 32, ry + rowH / 2 + 1);

  // Value (right side)
  const valueText = empty ? emptyValue : item.valueText;
  ctx.font = `700 20px ${FONT}`;
  const valueWidth = ctx.measureText(valueText).width;
  const vx = rx + colW - 22;
  ctx.fillStyle = empty ? "#5a606e" : "#e8ebf0";
  ctx.textAlign = "right";
  ctx.textBaseline = "middle";
  ctx.fillText(valueText, vx, ry + rowH / 2 + 1);

  // Label
  const label = empty ? emptyLabel : item.label;
  ctx.fillStyle = empty ? "#555b69" : "#e8ebf0";
  ctx.font = `600 22px ${FONT}`;
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  const maxLabelW = vx - valueWidth - (rx + 70) - 18;
  ctx.fillText(fitText(ctx, label, maxLabelW), rx + 68, ry + rowH / 2 + 1);
}

// Exact Snitch Overview card (top 3 members + top 3 channels for Messages & Voice)
async function createOverviewStatsCard({
  guildName,
  guildIconURL,
  topMsgUsers,
  topMsgChannels,
  topVcUsers,
  topVcChannels,
  days = DEFAULT_DAYS,
}) {
  const W = 1400;
  const H = 690;
  const canvas = createCanvas(W, H);
  const ctx = canvas.getContext("2d");

  await drawHeader(ctx, W, H, guildName, guildIconURL);

  const colX = [54, 718];
  const colW = 628;
  const rowH = 56;
  const rowGap = 11;

  // Section 1: # Messages
  ctx.textAlign = "left";
  ctx.textBaseline = "alphabetic";
  ctx.fillStyle = "#ffffff";
  ctx.font = `800 32px ${FONT}`;
  ctx.fillText("# Messages", 54, 178);

  for (let i = 0; i < 3; i++) {
    const ry = 198 + i * (rowH + rowGap);
    drawStatRow(
      ctx,
      colX[0],
      ry,
      colW,
      rowH,
      i + 1,
      topMsgUsers[i],
      "N/A",
      "0",
    );
    drawStatRow(
      ctx,
      colX[1],
      ry,
      colW,
      rowH,
      i + 1,
      topMsgChannels[i],
      "#N/A",
      "0",
    );
  }

  // Section 2: Voice Activity
  drawSpeakerIcon(ctx, 72, 424, 34);
  ctx.fillStyle = "#ffffff";
  ctx.font = `800 32px ${FONT}`;
  ctx.textAlign = "left";
  ctx.textBaseline = "alphabetic";
  ctx.fillText("Voice Activity", 102, 434);

  for (let i = 0; i < 3; i++) {
    const ry = 454 + i * (rowH + rowGap);
    drawStatRow(
      ctx,
      colX[0],
      ry,
      colW,
      rowH,
      i + 1,
      topVcUsers[i],
      "N/A",
      "0 h",
    );
    drawStatRow(
      ctx,
      colX[1],
      ry,
      colW,
      rowH,
      i + 1,
      topVcChannels[i],
      "N/A",
      "0 h",
    );
  }

  drawFooter(ctx, W, H, days);
  return canvas.toBuffer("image/png");
}

// Exact Snitch 10-row Paginated Top Leaderboard Card (1-5 left, 6-10 right)
async function createTopStatsCard({
  guildName,
  guildIconURL,
  category = "top_messages",
  items = [],
  page = 0,
  days = DEFAULT_DAYS,
}) {
  const W = 1400;
  const H = 690;
  const canvas = createCanvas(W, H);
  const ctx = canvas.getContext("2d");

  await drawHeader(ctx, W, H, guildName, guildIconURL);

  ctx.fillStyle = "#ffffff";
  ctx.font = `800 36px ${FONT}`;
  ctx.textAlign = "left";
  ctx.fillText(TITLES[category] || "# Top Statistics", 54, 184);

  const emptyDef = EMPTY_DEFAULTS[category] || { label: "N/A", value: "0" };
  const slice = items.slice(page * PER_PAGE, page * PER_PAGE + PER_PAGE);
  const colX = [54, 718];
  const colW = 628;
  const startY = 216;
  const rowH = 62;
  const rowGap = 15;

  // Always render all 10 slots (1-5 left column, 6-10 right column)
  for (let idx = 0; idx < PER_PAGE; idx++) {
    const col = idx < 5 ? 0 : 1;
    const row = idx % 5;
    drawStatRow(
      ctx,
      colX[col],
      startY + row * (rowH + rowGap),
      colW,
      rowH,
      page * PER_PAGE + idx + 1,
      slice[idx] || null,
      emptyDef.label,
      emptyDef.value,
    );
  }

  drawFooter(ctx, W, H, days);
  return canvas.toBuffer("image/png");
}

function buildComponents(ownerId, category, page, totalPages, days) {
  const rows = [];

  if (category !== "overview") {
    const safePages = Math.max(1, totalPages);
    const safePage = Math.max(0, Math.min(safePages - 1, page));
    rows.push(
      new ActionRowBuilder().addComponents(
        new ButtonBuilder()
          .setCustomId(`topst_first:${ownerId}:${category}:${safePage}:${days}`)
          .setLabel("First")
          .setStyle(ButtonStyle.Success)
          .setDisabled(safePage <= 0),
        new ButtonBuilder()
          .setCustomId(`topst_prev:${ownerId}:${category}:${safePage}:${days}`)
          .setLabel("Previous")
          .setStyle(ButtonStyle.Success)
          .setDisabled(safePage <= 0),
        new ButtonBuilder()
          .setCustomId(`topst_page:${ownerId}`)
          .setLabel(`${safePage + 1}/${safePages}`)
          .setStyle(ButtonStyle.Secondary)
          .setDisabled(true),
        new ButtonBuilder()
          .setCustomId(`topst_next:${ownerId}:${category}:${safePage}:${days}`)
          .setLabel("Next")
          .setStyle(ButtonStyle.Success)
          .setDisabled(safePage >= safePages - 1),
        new ButtonBuilder()
          .setCustomId(`topst_last:${ownerId}:${category}:${safePage}:${days}`)
          .setLabel("Last")
          .setStyle(ButtonStyle.Success)
          .setDisabled(safePage >= safePages - 1),
      ),
    );
  }

  rows.push(
    new ActionRowBuilder().addComponents(
      new StringSelectMenuBuilder()
        .setCustomId(`topst_select:${ownerId}:${days}`)
        .setPlaceholder("Select category...")
        .addOptions(
          CATEGORIES.map((c) => ({
            ...c,
            default: c.value === category,
          })),
        ),
    ),
  );

  rows.push(
    new ActionRowBuilder().addComponents(
      new ButtonBuilder()
        .setCustomId(`topst_clock:${ownerId}:${category}:${page}:${days}`)
        .setEmoji("🕒")
        .setStyle(ButtonStyle.Secondary),
      new ButtonBuilder()
        .setCustomId(`topst_refresh:${ownerId}:${category}:${page}:${days}`)
        .setEmoji("🔄")
        .setStyle(ButtonStyle.Secondary),
    ),
  );

  return rows;
}

async function renderPayload(
  guild,
  ownerId,
  category = "overview",
  page = 0,
  days = DEFAULT_DAYS,
) {
  const iconURL = guild.iconURL({ extension: "png", size: 256 });
  const fileName = `zenith-st-${category}-${Date.now()}.png`;

  if (category === "overview") {
    const [topMsgUsers, topMsgChannels, topVcUsers, topVcChannels] =
      await Promise.all([
        fetchCategoryEntries(guild, "top_messages", days),
        fetchCategoryEntries(guild, "top_msg_channels", days),
        fetchCategoryEntries(guild, "top_voice", days),
        fetchCategoryEntries(guild, "top_vc_channels", days),
      ]);
    const buf = await createOverviewStatsCard({
      guildName: guild.name,
      guildIconURL: iconURL,
      topMsgUsers: topMsgUsers.slice(0, 3),
      topMsgChannels: topMsgChannels.slice(0, 3),
      topVcUsers: topVcUsers.slice(0, 3),
      topVcChannels: topVcChannels.slice(0, 3),
      days,
    });
    return {
      attachments: [],
      files: [new AttachmentBuilder(buf, { name: fileName })],
      components: buildComponents(ownerId, "overview", 0, 1, days),
    };
  }

  const items = await fetchCategoryEntries(guild, category, days);
  const totalPages = Math.max(1, Math.ceil(items.length / PER_PAGE));
  const safePage = Math.max(0, Math.min(totalPages - 1, page));
  const buf = await createTopStatsCard({
    guildName: guild.name,
    guildIconURL: iconURL,
    category,
    items,
    page: safePage,
    days,
  });
  return {
    attachments: [],
    files: [new AttachmentBuilder(buf, { name: fileName })],
    components: buildComponents(ownerId, category, safePage, totalPages, days),
  };
}

async function handleTopStats(message, args = []) {
  const days = Math.max(
    1,
    Math.min(365, Math.floor(Number(args[0]) || DEFAULT_DAYS)),
  );
  const payload = await renderPayload(
    message.guild,
    message.author.id,
    "overview",
    0,
    days,
  );
  return message.reply({
    files: payload.files,
    components: payload.components,
  });
}

async function handleTopStatsInteraction(interaction) {
  const id = interaction.customId || "";
  if (!id.startsWith("topst_")) return false;

  if (interaction.isModalSubmit() && id.startsWith("topst_days_modal:")) {
    const [, ownerId, category] = id.split(":");
    if (interaction.user.id !== ownerId) {
      await interaction.reply({
        content: "❌ Yeh aapka panel nahi hai.",
        flags: MessageFlags.Ephemeral,
      });
      return true;
    }
    const raw = Number(interaction.fields.getTextInputValue("days").trim());
    if (!Number.isInteger(raw) || raw < 1 || raw > 365) {
      await interaction.reply({
        content: "❌ 1 se 365 ke beech number daalein.",
        flags: MessageFlags.Ephemeral,
      });
      return true;
    }
    await interaction.deferUpdate();
    await interaction.editReply(
      await renderPayload(interaction.guild, ownerId, category, 0, raw),
    );
    return true;
  }

  const parts = id.split(":");
  const action = parts[0];
  const ownerId = parts[1];

  if (interaction.user.id !== ownerId) {
    await interaction.reply({
      content: "❌ Apna `~st` command chalayein.",
      flags: MessageFlags.Ephemeral,
    });
    return true;
  }

  if (interaction.isStringSelectMenu() && action === "topst_select") {
    const days = Number(parts[2]) || DEFAULT_DAYS;
    const picked = interaction.values[0];
    await interaction.deferUpdate();
    await interaction.editReply(
      await renderPayload(interaction.guild, ownerId, picked, 0, days),
    );
    return true;
  }

  if (interaction.isButton()) {
    const category = parts[2] || "overview";
    const page = Number(parts[3]) || 0;
    const days = Number(parts[4]) || DEFAULT_DAYS;

    if (action === "topst_clock") {
      const modal = new ModalBuilder()
        .setCustomId(`topst_days_modal:${ownerId}:${category}`)
        .setTitle("Lookback Time Range")
        .addComponents(
          new ActionRowBuilder().addComponents(
            new TextInputBuilder()
              .setCustomId("days")
              .setLabel("Kitne din ka data? (1 - 365)")
              .setStyle(TextInputStyle.Short)
              .setPlaceholder("14")
              .setRequired(true),
          ),
        );
      await interaction.showModal(modal);
      return true;
    }

    let nextPage = page;
    if (action === "topst_first") nextPage = 0;
    else if (action === "topst_prev") nextPage = Math.max(0, page - 1);
    else if (action === "topst_next") nextPage = page + 1;
    else if (action === "topst_last") nextPage = 9999;

    await interaction.deferUpdate();
    await interaction.editReply(
      await renderPayload(interaction.guild, ownerId, category, nextPage, days),
    );
    return true;
  }

  return false;
}

module.exports = {
  recordMessage,
  recordVoiceSeconds,
  createOverviewStatsCard,
  createTopStatsCard,
  handleTopStats,
  handleTopStatsInteraction,
};
