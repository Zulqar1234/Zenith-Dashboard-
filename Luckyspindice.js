"use strict";

// ==========================================
// ZENITH CASINO GAMES: LUCKY SPIN & DICE
//  - ~luckyspin <bet> / .luckyspin <bet> / ~spin <bet>
//  - ~dice <bet> / .dice <bet>
//
// Uses wallet helpers from ./commandDeffins
// Renders exact Snitch-style cards via @napi-rs/canvas
// ==========================================

const { createCanvas } = require("@napi-rs/canvas");
const {
  ActionRowBuilder,
  AttachmentBuilder,
  ButtonBuilder,
  ButtonStyle,
  EmbedBuilder,
  MessageFlags,
} = require("discord.js");
const {
  getBalance,
  addBalance,
  removeBalance,
  formatExact,
} = require("./commandDeffins");

const FONT =
  '"Segoe UI","Poppins","Segoe UI Emoji","Noto Color Emoji",Arial,sans-serif';

// ==========================================
// 1. LUCKY SPIN GAME
// ==========================================

const LUCKY_MIN_BET = 100;
const LUCKY_MAX_BET = 10000;

// Exact 12-segment layout from screenshot (clockwise starting from right pointer = 0 rad)
const SPIN_SEGMENTS = [
  { label: "x0", mult: 0, color: "#1c202c", weight: 32 },
  { label: "x0.5", mult: 0.5, color: "#c8101c", weight: 22 },
  { label: "x1.5", mult: 1.5, color: "#1c202c", weight: 10 },
  { label: "x2", mult: 2, color: "#c8101c", weight: 6 },
  { label: "x4", mult: 4, color: "#1c202c", weight: 3 },
  { label: "x10", mult: 10, color: "#c8101c", weight: 1 },
  { label: "0x", mult: 0, color: "#1c202c", weight: 32 },
  { label: "x0.5", mult: 0.5, color: "#c8101c", weight: 22 },
  { label: "x1.5", mult: 1.5, color: "#1c202c", weight: 10 },
  { label: "x2", mult: 2, color: "#c8101c", weight: 6 },
  { label: "x4", mult: 4, color: "#1c202c", weight: 3 },
  { label: "x10", mult: 10, color: "#c8101c", weight: 1 },
];

function pickSpinIndex() {
  const totalWeight = SPIN_SEGMENTS.reduce((sum, seg) => sum + seg.weight, 0);
  let r = Math.random() * totalWeight;
  for (let i = 0; i < SPIN_SEGMENTS.length; i++) {
    r -= SPIN_SEGMENTS[i].weight;
    if (r <= 0) return i;
  }
  return 0;
}

function drawStar(ctx, cx, cy, spikes, outerR, innerR, color) {
  let rot = (Math.PI / 2) * 3;
  const step = Math.PI / spikes;
  ctx.beginPath();
  ctx.moveTo(cx, cy - outerR);
  for (let i = 0; i < spikes; i++) {
    ctx.lineTo(cx + Math.cos(rot) * outerR, cy + Math.sin(rot) * outerR);
    rot += step;
    ctx.lineTo(cx + Math.cos(rot) * innerR, cy + Math.sin(rot) * innerR);
    rot += step;
  }
  ctx.closePath();
  ctx.fillStyle = color;
  ctx.fill();
}

function renderLuckySpinWheel(winIndex) {
  const W = 600;
  const H = 600;
  const canvas = createCanvas(W, H);
  const ctx = canvas.getContext("2d");

  const cx = W / 2;
  const cy = H / 2 + 18;
  const outerR = 232;
  const wheelR = 204;
  const slice = (Math.PI * 2) / SPIN_SEGMENTS.length;

  // Background (deep dark warm red-black with subtle sparkles)
  const bg = ctx.createRadialGradient(cx, cy, 40, cx, cy, 380);
  bg.addColorStop(0, "#240a0a");
  bg.addColorStop(0.55, "#120606");
  bg.addColorStop(1, "#080303");
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  // Subtle background dust dots
  ctx.fillStyle = "rgba(255, 200, 100, 0.14)";
  for (let i = 0; i < 45; i++) {
    const px = (i * 137.5) % W;
    const py = (i * 97.3) % H;
    ctx.beginPath();
    ctx.arc(px, py, (i % 3) * 0.7 + 0.8, 0, Math.PI * 2);
    ctx.fill();
  }

  // Stand / Base at the bottom
  ctx.save();
  const baseGrad = ctx.createLinearGradient(
    cx - 120,
    cy + 190,
    cx + 120,
    cy + 250,
  );
  baseGrad.addColorStop(0, "#9b7217");
  baseGrad.addColorStop(0.5, "#f5d061");
  baseGrad.addColorStop(1, "#8c6512");
  ctx.fillStyle = baseGrad;
  ctx.beginPath();
  ctx.moveTo(cx - 130, cy + 242);
  ctx.lineTo(cx + 130, cy + 242);
  ctx.lineTo(cx + 92, cy + 185);
  ctx.lineTo(cx - 92, cy + 185);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = "#7a0c12";
  ctx.beginPath();
  ctx.moveTo(cx - 108, cy + 234);
  ctx.lineTo(cx + 108, cy + 234);
  ctx.lineTo(cx + 76, cy + 192);
  ctx.lineTo(cx - 76, cy + 192);
  ctx.closePath();
  ctx.fill();

  // Small gold bulbs on base
  for (const bx of [-95, -55, 0, 55, 95]) {
    ctx.fillStyle = "#facc15";
    ctx.beginPath();
    ctx.arc(cx + bx, cy + 220, 4.5, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();

  // Golden crown at top
  ctx.save();
  const crownY = cy - outerR + 10;
  const crownGrad = ctx.createLinearGradient(
    cx - 60,
    crownY - 60,
    cx + 60,
    crownY,
  );
  crownGrad.addColorStop(0, "#c29225");
  crownGrad.addColorStop(0.5, "#fde073");
  crownGrad.addColorStop(1, "#a67916");
  ctx.fillStyle = crownGrad;
  ctx.beginPath();
  ctx.moveTo(cx - 42, crownY);
  ctx.lineTo(cx - 60, crownY - 40);
  ctx.lineTo(cx - 20, crownY - 22);
  ctx.lineTo(cx, crownY - 58);
  ctx.lineTo(cx + 20, crownY - 22);
  ctx.lineTo(cx + 60, crownY - 40);
  ctx.lineTo(cx + 42, crownY);
  ctx.closePath();
  ctx.fill();

  // Red ruby jewel in crown
  ctx.fillStyle = "#f42c4c";
  ctx.beginPath();
  ctx.arc(cx, crownY - 24, 9, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // Outer golden glow
  ctx.save();
  ctx.shadowColor = "rgba(245, 200, 75, 0.65)";
  ctx.shadowBlur = 28;
  const rimGrad = ctx.createLinearGradient(
    cx - outerR,
    cy - outerR,
    cx + outerR,
    cy + outerR,
  );
  rimGrad.addColorStop(0, "#a87918");
  rimGrad.addColorStop(0.3, "#ffe47c");
  rimGrad.addColorStop(0.5, "#c99622");
  rimGrad.addColorStop(0.8, "#f7d466");
  rimGrad.addColorStop(1, "#8c6512");
  ctx.fillStyle = rimGrad;
  ctx.beginPath();
  ctx.arc(cx, cy, outerR, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // Dark inner bevel ring
  ctx.fillStyle = "#2b210e";
  ctx.beginPath();
  ctx.arc(cx, cy, wheelR + 8, 0, Math.PI * 2);
  ctx.fill();

  // Rotate so winIndex center aligns with right pointer (angle = 0)
  const rotation = -winIndex * slice;

  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(rotation);

  for (let i = 0; i < SPIN_SEGMENTS.length; i++) {
    const seg = SPIN_SEGMENTS[i];
    const startA = i * slice - slice / 2;
    const endA = startA + slice;

    // Segment wedge
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.arc(0, 0, wheelR, startA, endA);
    ctx.closePath();
    ctx.fillStyle = seg.color;
    ctx.fill();

    // Gold divider border
    ctx.strokeStyle = "#f2c94c";
    ctx.lineWidth = 3.2;
    ctx.stroke();

    // Segment label badge + text
    const midA = i * slice;
    const labelDist = wheelR * 0.68;
    ctx.save();
    ctx.rotate(midA);
    ctx.translate(labelDist, 0);

    // Subtle circular pill behind multiplier
    ctx.fillStyle = "rgba(255,255,255,0.09)";
    ctx.beginPath();
    ctx.arc(0, 0, 22, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = "rgba(255,255,255,0.16)";
    ctx.lineWidth = 1.2;
    ctx.stroke();

    ctx.fillStyle = "#ffffff";
    ctx.font = `800 18px ${FONT}`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(seg.label, 0, 1);
    ctx.restore();
  }
  ctx.restore();

  // White glowing rim lights (12 bulbs around golden rim)
  for (let i = 0; i < 12; i++) {
    const a = i * ((Math.PI * 2) / 12) + Math.PI / 12;
    const lx = cx + Math.cos(a) * (outerR - 10);
    const ly = cy + Math.sin(a) * (outerR - 10);
    ctx.save();
    ctx.shadowColor = "#ffffff";
    ctx.shadowBlur = 10;
    ctx.fillStyle = "#ffffff";
    ctx.beginPath();
    ctx.arc(lx, ly, 4.8, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // Thin white highlight inner ring
  ctx.strokeStyle = "rgba(255,255,255,0.5)";
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.arc(cx, cy, outerR - 4, 0, Math.PI * 2);
  ctx.stroke();

  // Center hub (gold rim + glossy black orb + gold star)
  ctx.save();
  const hubGrad = ctx.createRadialGradient(cx - 10, cy - 10, 4, cx, cy, 48);
  hubGrad.addColorStop(0, "#ffe47c");
  hubGrad.addColorStop(1, "#a67916");
  ctx.fillStyle = hubGrad;
  ctx.beginPath();
  ctx.arc(cx, cy, 46, 0, Math.PI * 2);
  ctx.fill();

  const orbGrad = ctx.createRadialGradient(cx - 12, cy - 12, 4, cx, cy, 38);
  orbGrad.addColorStop(0, "#4b5563");
  orbGrad.addColorStop(0.45, "#111827");
  orbGrad.addColorStop(1, "#030712");
  ctx.fillStyle = orbGrad;
  ctx.beginPath();
  ctx.arc(cx, cy, 36, 0, Math.PI * 2);
  ctx.fill();

  drawStar(ctx, cx, cy, 5, 16, 7.5, "#facc15");
  ctx.restore();

  // Right-side red pointer arrow pointing left into winning slice
  ctx.save();
  const px = cx + outerR - 18;
  const py = cy;
  ctx.fillStyle = "#f41c3c";
  ctx.strokeStyle = "#fde073";
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.moveTo(px - 10, py);
  ctx.lineTo(px + 24, py - 15);
  ctx.lineTo(px + 24, py + 15);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.restore();

  return canvas.toBuffer("image/png");
}

function timeLabel() {
  return new Date().toLocaleTimeString("en-US", {
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  });
}

async function startLuckySpin(message, args = []) {
  const bet = Math.floor(Number(args[0]));
  if (!Number.isFinite(bet) || bet < LUCKY_MIN_BET || bet > LUCKY_MAX_BET) {
    return message.reply(
      `❌ Please enter a valid bet amount between **$${LUCKY_MIN_BET}** and **$${LUCKY_MAX_BET}**.`,
    );
  }

  const deducted = removeBalance(message.author.id, bet);
  if (!deducted.ok) {
    return message.reply(
      `❌ Aapke wallet mein itne paise nahi hain.\nWallet: **${formatExact(deducted.balance)}**`,
    );
  }

  const winIndex = pickSpinIndex();
  const seg = SPIN_SEGMENTS[winIndex];
  const payout = Math.floor(bet * seg.mult);

  if (payout > 0) {
    addBalance(message.author.id, payout);
  }

  const fileName = `luckyspin-${Date.now()}.png`;
  const imgBuf = renderLuckySpinWheel(winIndex);
  const file = new AttachmentBuilder(imgBuf, { name: fileName });

  let color = 0xef4444;
  let title = "📉 Bad Luck!";
  let desc = `💥 Oops! You landed on ${seg.label}. You lost **${formatExact(bet)}**!`;

  if (seg.mult > 0 && seg.mult < 1) {
    color = 0xf97316;
    title = "😅 Partial Return!";
    const lost = bet - payout;
    desc = `You landed on **${seg.label}**. You got back **${formatExact(payout)}** (lost **${formatExact(lost)}**).`;
  } else if (seg.mult >= 10) {
    color = 0xfacc15;
    title = "👑 JACKPOT!";
    desc = `🔥 INCREDIBLE! You landed on **${seg.label}** and won **${formatExact(payout)}**!`;
  } else if (seg.mult > 1) {
    color = 0x22c55e;
    title = "🎉 Big Win!";
    desc = `✨ You landed on **${seg.label}**! You won **${formatExact(payout)}**!`;
  }

  const embed = new EmbedBuilder()
    .setColor(color)
    .setTitle(title)
    .setDescription(desc)
    .setImage(`attachment://${fileName}`)
    .setFooter({
      text: `Bet: ${formatExact(bet)} | Lucky Spin • Today at ${timeLabel()}`,
    });

  return message.reply({
    embeds: [embed],
    files: [file],
  });
}

// ==========================================
// 2. DICE GAME (Stake / Snitch Style)
// ==========================================

const DICE_MIN_BET = 100;
const DICE_MAX_BET = 10000;
const HOUSE_EDGE = 0.99; // 99 / winChance multiplier (matches 30.50 -> 3.2459x!)

const diceSessions = new Map();

function calcDiceStats(target, mode) {
  const safeTarget = Math.max(2, Math.min(98, Number(target) || 50));
  const winChance = mode === "under" ? safeTarget : 100 - safeTarget;
  const multiplier = HOUSE_EDGE * (100 / winChance);
  return {
    target: safeTarget,
    winChance,
    multiplier,
  };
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

function renderDiceCard({
  target = 50,
  mode = "under",
  rolled = null,
  won = null,
}) {
  const W = 800;
  const H = 390;
  const canvas = createCanvas(W, H);
  const ctx = canvas.getContext("2d");

  const { winChance, multiplier } = calcDiceStats(target, mode);

  // Dark teal-navy background (exact Stake / Snitch Dice look)
  ctx.fillStyle = "#0e202b";
  ctx.fillRect(0, 0, W, H);

  // Bar layout
  const barX = 100;
  const barW = 600;
  const barY = 102;
  const barH = 38;

  // Scale labels (0, 25, 50, 75, 100) + ticks
  ctx.fillStyle = "#a3b5c4";
  ctx.font = `700 18px ${FONT}`;
  ctx.textAlign = "center";
  ctx.textBaseline = "bottom";
  for (const tick of [0, 25, 50, 75, 100]) {
    const tx = barX + (tick / 100) * barW;
    ctx.fillText(String(tick), tx, barY - 22);
    ctx.fillStyle = "#2b4352";
    ctx.fillRect(tx - 1, barY - 16, 2, 10);
    ctx.fillStyle = "#a3b5c4";
  }

  // Outer capsule track
  ctx.fillStyle = "#172d3b";
  roundRect(ctx, barX - 12, barY - 10, barW + 24, barH + 20, 29);
  ctx.fill();

  const splitX = barX + (target / 100) * barW;
  const leftColor = mode === "under" ? "#1fd660" : "#f24848";
  const rightColor = mode === "under" ? "#f24848" : "#1fd660";

  ctx.save();
  roundRect(ctx, barX, barY, barW, barH, barH / 2);
  ctx.clip();
  ctx.fillStyle = leftColor;
  ctx.fillRect(barX, barY, Math.max(0, splitX - barX), barH);
  ctx.fillStyle = rightColor;
  ctx.fillRect(splitX, barY, Math.max(0, barX + barW - splitX), barH);
  ctx.restore();

  // Slider handle (indigo/purple vertical pill with 3 grip lines)
  const handleW = 36;
  const handleH = 58;
  const hx = Math.max(
    barX - 4,
    Math.min(barX + barW - handleW + 4, splitX - handleW / 2),
  );
  const hy = barY - (handleH - barH) / 2;

  ctx.fillStyle = "#5252f5";
  roundRect(ctx, hx, hy, handleW, handleH, 8);
  ctx.fill();

  ctx.fillStyle = "rgba(255,255,255,0.45)";
  for (const offset of [-6, 0, 6]) {
    ctx.fillRect(hx + handleW / 2 + offset - 0.8, hy + 18, 1.8, handleH - 36);
  }

  // Rolled result indicator circle + number
  if (rolled !== null && Number.isFinite(rolled)) {
    const rx = barX + (Math.max(0, Math.min(100, rolled)) / 100) * barW;
    const ry = barY + barH / 2;

    ctx.save();
    ctx.fillStyle = "#000000";
    ctx.beginPath();
    ctx.arc(rx, ry, 14, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#ffffff";
    ctx.beginPath();
    ctx.arc(rx, ry, 10.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    ctx.fillStyle = won ? "#22c55e" : "#ef4444";
    ctx.font = `800 24px ${FONT}`;
    ctx.textAlign = "center";
    ctx.textBaseline = "top";
    ctx.fillText(rolled.toFixed(2), rx, barY + barH + 22);
  }

  // Bottom 3 stat cards
  const cardsY = 270;
  const cardH = 74;
  const cardW = 182;
  const gap = 27;
  const totalW = cardW * 3 + gap * 2;
  const startX = (W - totalW) / 2;

  const stats = [
    { label: "Multiplier", value: `${multiplier.toFixed(4)}x` },
    {
      label: mode === "under" ? "Roll Under" : "Roll Over",
      value: target.toFixed(2),
    },
    { label: "Win Chance", value: `${winChance.toFixed(4)}%` },
  ];

  stats.forEach((st, idx) => {
    const sx = startX + idx * (cardW + gap);
    ctx.fillStyle = "#142733";
    roundRect(ctx, sx, cardsY, cardW, cardH, 11);
    ctx.fill();
    ctx.strokeStyle = "#263f4f";
    ctx.lineWidth = 1.6;
    roundRect(ctx, sx, cardsY, cardW, cardH, 11);
    ctx.stroke();

    ctx.fillStyle = "#8ea3b5";
    ctx.font = `600 13px ${FONT}`;
    ctx.textAlign = "left";
    ctx.textBaseline = "top";
    ctx.fillText(st.label, sx + 16, cardsY + 14);

    ctx.fillStyle = "#ffffff";
    ctx.font = `800 21px ${FONT}`;
    ctx.fillText(st.value, sx + 16, cardsY + 36);
  });

  return canvas.toBuffer("image/png");
}

function buildDiceComponents(sessionId, target, mode) {
  const { multiplier } = calcDiceStats(target, mode);

  const row1 = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId(`dice_adj:${sessionId}:-10`)
      .setLabel("-10")
      .setStyle(ButtonStyle.Secondary),
    new ButtonBuilder()
      .setCustomId(`dice_adj:${sessionId}:-1`)
      .setLabel("-1")
      .setStyle(ButtonStyle.Secondary),
    new ButtonBuilder()
      .setCustomId(`dice_mode:${sessionId}`)
      .setLabel(mode === "under" ? "ROLL UNDER" : "ROLL OVER")
      .setStyle(ButtonStyle.Primary),
    new ButtonBuilder()
      .setCustomId(`dice_adj:${sessionId}:1`)
      .setLabel("+1")
      .setStyle(ButtonStyle.Secondary),
    new ButtonBuilder()
      .setCustomId(`dice_adj:${sessionId}:10`)
      .setLabel("+10")
      .setStyle(ButtonStyle.Secondary),
  );

  const row2 = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId(`dice_roll:${sessionId}`)
      .setLabel(`ROLL (${multiplier.toFixed(4)}x)`)
      .setStyle(ButtonStyle.Success),
  );

  return [row1, row2];
}

async function startDice(message, args = []) {
  const bet = Math.floor(Number(args[0]));
  if (!Number.isFinite(bet) || bet < DICE_MIN_BET || bet > DICE_MAX_BET) {
    return message.reply(
      `❌ Please enter a valid bet amount between **$${DICE_MIN_BET}** and **$${DICE_MAX_BET}**.`,
    );
  }

  const bal = getBalance(message.author.id);
  if (bal < bet) {
    return message.reply(
      `❌ Aapke wallet mein itne paise nahi hain.\nWallet: **${formatExact(bal)}**`,
    );
  }

  const sessionId = `${message.author.id}_${Date.now()}`;
  const state = {
    ownerId: message.author.id,
    bet,
    target: 50,
    mode: "under",
    rolled: null,
    won: null,
  };
  diceSessions.set(sessionId, state);

  // Auto-clean session after 15 minutes
  setTimeout(() => diceSessions.delete(sessionId), 15 * 60 * 1000).unref?.();

  const fileName = `dice-${Date.now()}.png`;
  const imgBuf = renderDiceCard(state);

  return message.reply({
    content: `🎲 **Dice** — Bet: **${formatExact(bet)}** | Set your target and press **ROLL**.`,
    files: [new AttachmentBuilder(imgBuf, { name: fileName })],
    components: buildDiceComponents(sessionId, state.target, state.mode),
  });
}

async function handleDiceInteraction(interaction) {
  if (!interaction.isButton()) return false;
  const id = interaction.customId || "";
  if (!id.startsWith("dice_")) return false;

  const [action, sessionId, deltaRaw] = id.split(":");
  const state = diceSessions.get(sessionId);

  if (!state) {
    await interaction.reply({
      content:
        "❌ Yeh Dice game expire ho chuka hai. Naya `~dice <bet>` start karein.",
      flags: MessageFlags.Ephemeral,
    });
    return true;
  }

  if (interaction.user.id !== state.ownerId) {
    await interaction.reply({
      content:
        "❌ Yeh aapka Dice game nahi hai. Apna `~dice <bet>` start karein.",
      flags: MessageFlags.Ephemeral,
    });
    return true;
  }

  if (action === "dice_adj") {
    const delta = Number(deltaRaw) || 0;
    state.target = Math.max(2, Math.min(98, state.target + delta));
    state.rolled = null;
    state.won = null;

    await interaction.deferUpdate();
    const imgBuf = renderDiceCard(state);
    await interaction.editReply({
      content: `🎲 **Dice** — Bet: **${formatExact(state.bet)}**`,
      attachments: [],
      files: [
        new AttachmentBuilder(imgBuf, { name: `dice-${Date.now()}.png` }),
      ],
      components: buildDiceComponents(sessionId, state.target, state.mode),
    });
    return true;
  }

  if (action === "dice_mode") {
    state.mode = state.mode === "under" ? "over" : "under";
    state.rolled = null;
    state.won = null;

    await interaction.deferUpdate();
    const imgBuf = renderDiceCard(state);
    await interaction.editReply({
      content: `🎲 **Dice** — Bet: **${formatExact(state.bet)}**`,
      attachments: [],
      files: [
        new AttachmentBuilder(imgBuf, { name: `dice-${Date.now()}.png` }),
      ],
      components: buildDiceComponents(sessionId, state.target, state.mode),
    });
    return true;
  }

  if (action === "dice_roll") {
    const deducted = removeBalance(state.ownerId, state.bet);
    if (!deducted.ok) {
      await interaction.reply({
        content: `❌ Insufficient balance! Wallet: **${formatExact(deducted.balance)}**`,
        flags: MessageFlags.Ephemeral,
      });
      return true;
    }

    const rolled = Math.floor(Math.random() * 10000) / 100; // 0.00 to 99.99
    const { multiplier } = calcDiceStats(state.target, state.mode);
    const won =
      state.mode === "under" ? rolled < state.target : rolled > state.target;

    state.rolled = rolled;
    state.won = won;

    let content = `❌ **YOU LOST!** You lost **${formatExact(state.bet)}**.`;
    if (won) {
      const payout = Math.floor(state.bet * multiplier);
      addBalance(state.ownerId, payout);
      content = `✅ **YOU WON!** You won **${formatExact(payout)}**!`;
    }

    await interaction.deferUpdate();
    const imgBuf = renderDiceCard(state);
    await interaction.editReply({
      content,
      attachments: [],
      files: [
        new AttachmentBuilder(imgBuf, { name: `dice-${Date.now()}.png` }),
      ],
      components: buildDiceComponents(sessionId, state.target, state.mode),
    });
    return true;
  }

  return false;
}

module.exports = {
  startLuckySpin,
  startDice,
  handleDiceInteraction,
};
