"use strict";

// ==========================================
// ZENITH™ — SOLO ANIMATED GAMES (NO TEAM NEEDED)
// Uses personal wallet (./commandDeffins / economy.json)
// Minimum bet: $10
//
// Commands:
//   ~penalty <bet>   (aliases: ~pen, ~football)
//   ~box <bet>       (aliases: ~mysterybox, ~mystery)
// ==========================================

const crypto = require("node:crypto");
const {
  EmbedBuilder,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  MessageFlags,
} = require("discord.js");
const {
  getBalance,
  addBalance,
  removeBalance,
  formatExact,
  formatCompact,
} = require("./commandDeffins");

const MIN_BET = 10;

let _canvasMod = null;
function getCanvasLib() {
  if (_canvasMod !== null) return _canvasMod;
  try {
    _canvasMod = require("@napi-rs/canvas");
  } catch {
    try {
      _canvasMod = require("canvas");
    } catch {
      _canvasMod = false;
    }
  }
  return _canvasMod;
}

const activeSoloPenalty = new Map();
const activeSoloBox = new Map();

function uid(prefix = "sg") {
  return `${prefix}_${Date.now().toString(36)}_${crypto.randomBytes(3).toString("hex")}`;
}

function parseBet(raw, available) {
  if (raw === undefined || raw === null) return null;
  const s = String(raw).trim().toLowerCase().replace(/[$,_]/g, "");
  if (!s) return null;
  if (s === "all" || s === "max")
    return available >= MIN_BET ? Math.floor(available) : null;
  if (s === "half")
    return Math.floor(available / 2) >= MIN_BET
      ? Math.floor(available / 2)
      : null;
  const m = s.match(/^(\d+(?:\.\d+)?)(k|m|b)?$/);
  if (!m) return null;
  let v = Number(m[1]);
  if (m[2] === "k") v *= 1_000;
  if (m[2] === "m") v *= 1_000_000;
  if (m[2] === "b") v *= 1_000_000_000;
  v = Math.floor(v);
  return Number.isFinite(v) && v > 0 ? v : null;
}

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

// ==========================================
// CANVAS RENDERER 1: PENALTY STADIUM (720x380)
// ==========================================

function renderPenaltyFrame({
  shot = null,
  keeper = null,
  phase = "idle",
  isGoal = false,
  streak = 0,
  mult = 1,
  username = "PLAYER",
}) {
  const lib = getCanvasLib();
  if (!lib || typeof lib.createCanvas !== "function") return null;
  const W = 720;
  const H = 380;
  const canvas = lib.createCanvas(W, H);
  const ctx = canvas.getContext("2d");

  // Night stadium sky
  const sky = ctx.createLinearGradient(0, 0, 0, 150);
  sky.addColorStop(0, "#090f1d");
  sky.addColorStop(1, "#1e293b");
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, W, 150);

  // Spotlights
  for (const lx of [110, 610]) {
    const glow = ctx.createRadialGradient(lx, 18, 4, lx, 18, 165);
    glow.addColorStop(0, "rgba(255,250,210,0.60)");
    glow.addColorStop(1, "rgba(255,250,210,0)");
    ctx.fillStyle = glow;
    ctx.fillRect(lx - 165, 0, 330, 190);
    ctx.fillStyle = "#fef9c3";
    ctx.beginPath();
    ctx.arc(lx, 18, 7, 0, Math.PI * 2);
    ctx.fill();
  }

  // Crowd
  ctx.fillStyle = "#0f172a";
  ctx.fillRect(0, 102, W, 52);
  for (let i = 0; i < 66; i++) {
    ctx.fillStyle =
      i % 3 === 0 ? "#334155" : i % 2 === 0 ? "#475569" : "#1e293b";
    ctx.beginPath();
    ctx.arc(i * 11.2 + 5, 116 + (i % 3) * 10, 5, 0, Math.PI * 2);
    ctx.fill();
  }

  // Turf stripes
  const turfTop = 148;
  for (let i = 0; i < 8; i++) {
    ctx.fillStyle = i % 2 === 0 ? "#15803d" : "#166534";
    ctx.fillRect(0, turfTop + i * 30, W, 30);
  }
  ctx.strokeStyle = "rgba(255,255,255,0.75)";
  ctx.lineWidth = 3;
  ctx.strokeRect(110, turfTop + 20, 500, 185);
  ctx.beginPath();
  ctx.arc(360, 315, 7, 0, Math.PI * 2);
  ctx.fillStyle = "#ffffff";
  ctx.fill();

  // Goal frame & net
  const gx = 165;
  const gy = 86;
  const gw = 390;
  const gh = 112;
  ctx.fillStyle = "rgba(255,255,255,0.10)";
  ctx.fillRect(gx, gy, gw, gh);
  ctx.strokeStyle = "rgba(255,255,255,0.35)";
  ctx.lineWidth = 1;
  for (let nx = gx + 20; nx < gx + gw; nx += 20) {
    ctx.beginPath();
    ctx.moveTo(nx, gy);
    ctx.lineTo(nx, gy + gh);
    ctx.stroke();
  }
  for (let ny = gy + 18; ny < gy + gh; ny += 18) {
    ctx.beginPath();
    ctx.moveTo(gx, ny);
    ctx.lineTo(gx + gw, ny);
    ctx.stroke();
  }
  ctx.strokeStyle = "#f8fafc";
  ctx.lineWidth = 7;
  ctx.strokeRect(gx, gy, gw, gh);

  const posX = { left: 225, center: 360, right: 495 };

  // Goalkeeper
  let kx = 360;
  let ky = 162;
  let kTilt = 0;
  if (keeper && phase !== "idle") {
    const t = phase === "mid" ? 0.55 : 1.0;
    kx = 360 + (posX[keeper] - 360) * t;
    ky = 162 + (keeper === "center" ? -8 : 10) * t;
    kTilt = keeper === "left" ? -0.45 * t : keeper === "right" ? 0.45 * t : 0;
  }

  ctx.save();
  ctx.translate(kx, ky);
  ctx.rotate(kTilt);
  ctx.fillStyle = "#f59e0b";
  ctx.fillRect(-16, -24, 32, 34);
  ctx.strokeStyle = "#f59e0b";
  ctx.lineWidth = 8;
  ctx.beginPath();
  ctx.moveTo(-16, -14);
  ctx.lineTo(-34, keeper && phase !== "idle" ? -28 : -2);
  ctx.moveTo(16, -14);
  ctx.lineTo(34, keeper && phase !== "idle" ? -28 : -2);
  ctx.stroke();
  ctx.fillStyle = "#22c55e";
  ctx.beginPath();
  ctx.arc(-36, keeper && phase !== "idle" ? -30 : -1, 7, 0, Math.PI * 2);
  ctx.arc(36, keeper && phase !== "idle" ? -30 : -1, 7, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#fde68a";
  ctx.beginPath();
  ctx.arc(0, -36, 12, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#0f172a";
  ctx.fillRect(-14, 10, 12, 22);
  ctx.fillRect(2, 10, 12, 22);
  ctx.restore();

  // Football
  let bx = 360;
  let by = 315;
  let br = 15;
  if (shot && phase === "mid") {
    bx = 360 + (posX[shot] - 360) * 0.52;
    by = 228;
    br = 12;
  } else if (shot && phase === "end") {
    bx = posX[shot];
    by = isGoal ? 128 : 165;
    br = 10;
  }
  ctx.fillStyle = "rgba(0,0,0,0.4)";
  ctx.beginPath();
  ctx.ellipse(
    bx,
    Math.min(325, by + br + 5),
    br * 0.9,
    br * 0.35,
    0,
    0,
    Math.PI * 2,
  );
  ctx.fill();
  ctx.fillStyle = "#ffffff";
  ctx.beginPath();
  ctx.arc(bx, by, br, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = "#0f172a";
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.fillStyle = "#0f172a";
  ctx.beginPath();
  ctx.arc(bx, by, br * 0.38, 0, Math.PI * 2);
  ctx.fill();

  // HUD
  ctx.fillStyle = "rgba(15,23,42,0.85)";
  ctx.fillRect(16, 12, 290, 34);
  ctx.fillStyle = "#f8fafc";
  ctx.font = "bold 16px sans-serif";
  ctx.fillText(
    `⚽ ${username.slice(0, 12).toUpperCase()}  |  ${mult}x  (${streak}/4)`,
    26,
    35,
  );

  if (phase === "end") {
    ctx.fillStyle = isGoal ? "rgba(34,197,94,0.94)" : "rgba(239,68,68,0.94)";
    ctx.fillRect(190, 210, 340, 58);
    ctx.fillStyle = "#ffffff";
    ctx.font = "bold 30px sans-serif";
    ctx.textAlign = "center";
    ctx.fillText(isGoal ? "⚽ GOAL!!" : "🧤 SAVED!", 360, 250);
    ctx.textAlign = "left";
  }

  return canvas.toBuffer("image/png");
}

// ==========================================
// CANVAS RENDERER 2: MYSTERY BOX (720x320)
// ==========================================

function renderMysteryBoxFrame({
  prizes = null,
  pickedIdx = -1,
  phase = "idle", // idle | opening | reveal
  username = "PLAYER",
  bet = 10,
}) {
  const lib = getCanvasLib();
  if (!lib || typeof lib.createCanvas !== "function") return null;
  const W = 720;
  const H = 320;
  const canvas = lib.createCanvas(W, H);
  const ctx = canvas.getContext("2d");

  // Dark neon studio background
  const bg = ctx.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, "#120c28");
  bg.addColorStop(0.65, "#1e1240");
  bg.addColorStop(1, "#0b0816");
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  // Stage floor
  ctx.fillStyle = "#16112b";
  ctx.fillRect(0, 232, W, 88);
  ctx.strokeStyle = "rgba(168,85,247,0.45)";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(0, 232);
  ctx.lineTo(W, 232);
  ctx.stroke();

  // Header
  ctx.fillStyle = "#f8fafc";
  ctx.font = "bold 22px sans-serif";
  ctx.textAlign = "center";
  ctx.fillText("🎁 MYSTERY BOX — PICK A BOX", W / 2, 42);
  ctx.fillStyle = "#cbd5e1";
  ctx.font = "15px sans-serif";
  ctx.fillText(
    `${username}  •  Bet: ${formatExact(bet)}  •  Inside: 0x, 0x, 2x, 5x, 20x`,
    W / 2,
    68,
  );

  const boxW = 104;
  const boxH = 92;
  const startX = 48;
  const gap = 26;
  const baseY = 140;

  for (let i = 0; i < 5; i++) {
    const x = startX + i * (boxW + gap);
    const isPicked = i === pickedIdx;
    const wobbleY = phase === "opening" && isPicked ? -12 : 0;
    const y = baseY + wobbleY;

    // Spotlight on picked box
    if (isPicked && (phase === "opening" || phase === "reveal")) {
      const m = prizes ? prizes[i] : 0;
      const gColor =
        phase === "opening"
          ? "rgba(250,204,21,0.55)"
          : m === 20
            ? "rgba(250,204,21,0.75)"
            : m > 0
              ? "rgba(34,197,94,0.60)"
              : "rgba(239,68,68,0.55)";
      const rad = ctx.createRadialGradient(
        x + boxW / 2,
        y + 20,
        8,
        x + boxW / 2,
        y + 20,
        95,
      );
      rad.addColorStop(0, gColor);
      rad.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = rad;
      ctx.fillRect(x - 45, y - 65, boxW + 90, boxH + 110);
    }

    // Shadow
    ctx.fillStyle = "rgba(0,0,0,0.45)";
    ctx.beginPath();
    ctx.ellipse(x + boxW / 2, 240, boxW * 0.45, 9, 0, 0, Math.PI * 2);
    ctx.fill();

    // Box body
    let bodyCol = isPicked ? "#a855f7" : "#4c1d95";
    let borderCol = isPicked ? "#facc15" : "#8b5cf6";
    if (phase === "reveal" && prizes) {
      const m = prizes[i];
      if (m === 20) {
        bodyCol = "#ca8a04";
        borderCol = "#fef08a";
      } else if (m > 0) {
        bodyCol = "#15803d";
        borderCol = "#86efac";
      } else {
        bodyCol = "#334155";
        borderCol = "#94a3b8";
      }
    }

    ctx.fillStyle = bodyCol;
    ctx.fillRect(x, y, boxW, boxH);
    ctx.strokeStyle = borderCol;
    ctx.lineWidth = isPicked ? 4 : 2;
    ctx.strokeRect(x, y, boxW, boxH);

    // Lid
    if (phase === "reveal") {
      // Opened lid tilted above
      ctx.save();
      ctx.translate(x + boxW / 2, y - 18);
      ctx.rotate(isPicked ? -0.22 : -0.1);
      ctx.fillStyle = borderCol;
      ctx.fillRect(-boxW / 2 - 4, -10, boxW + 8, 16);
      ctx.restore();
    } else if (phase === "opening" && isPicked) {
      // Lid popping up!
      ctx.fillStyle = "#facc15";
      ctx.fillRect(x - 5, y - 22, boxW + 10, 18);
    } else {
      // Closed lid + ribbon
      ctx.fillStyle = borderCol;
      ctx.fillRect(x - 4, y - 12, boxW + 8, 18);
      ctx.fillStyle = "#facc15";
      ctx.fillRect(x + boxW / 2 - 6, y - 12, 12, boxH + 12);
    }

    // Center text inside box
    ctx.fillStyle = "#ffffff";
    if (phase === "reveal" && prizes) {
      const m = prizes[i];
      ctx.font = "bold 24px sans-serif";
      ctx.fillText(m === 0 ? "0x" : `${m}x`, x + boxW / 2, y + 48);
      ctx.font = "bold 12px sans-serif";
      ctx.fillStyle = m === 20 ? "#fef08a" : m > 0 ? "#dcfce7" : "#cbd5e1";
      ctx.fillText(
        m === 20 ? "JACKPOT!" : m > 0 ? formatCompact(bet * m) : "EMPTY",
        x + boxW / 2,
        y + 72,
      );
    } else if (phase === "opening" && isPicked) {
      ctx.font = "bold 28px sans-serif";
      ctx.fillText("✨", x + boxW / 2, y + 54);
    } else {
      ctx.font = "bold 30px sans-serif";
      ctx.fillText("?", x + boxW / 2, y + 56);
    }

    // Label below box
    ctx.fillStyle = isPicked ? "#facc15" : "#e2e8f0";
    ctx.font = "bold 14px sans-serif";
    ctx.fillText(`BOX ${i + 1}`, x + boxW / 2, 268);
  }

  // Bottom result banner
  if (phase === "reveal" && prizes && pickedIdx >= 0) {
    const m = prizes[pickedIdx];
    ctx.fillStyle = m === 20 ? "#ca8a04" : m > 0 ? "#16a34a" : "#dc2626";
    ctx.fillRect(160, 282, 400, 28);
    ctx.fillStyle = "#ffffff";
    ctx.font = "bold 15px sans-serif";
    ctx.fillText(
      m === 20
        ? `👑 JACKPOT! WON ${formatExact(bet * m)} (20x)!`
        : m > 0
          ? `🎉 WON ${formatExact(bet * m)} (${m}x)!`
          : `💨 EMPTY BOX — LOST ${formatExact(bet)}`,
      W / 2,
      301,
    );
  }

  ctx.textAlign = "left";
  return canvas.toBuffer("image/png");
}

// ==========================================
// BUTTON BUILDERS
// ==========================================

function buildPenaltyButtons(penId, streak, payout, disabled = false) {
  const row = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId(`solo_pen_kick:${penId}:left`)
      .setLabel("⬅️ Left")
      .setStyle(ButtonStyle.Primary)
      .setDisabled(disabled),
    new ButtonBuilder()
      .setCustomId(`solo_pen_kick:${penId}:center`)
      .setLabel("⬆️ Center")
      .setStyle(ButtonStyle.Primary)
      .setDisabled(disabled),
    new ButtonBuilder()
      .setCustomId(`solo_pen_kick:${penId}:right`)
      .setLabel("➡️ Right")
      .setStyle(ButtonStyle.Primary)
      .setDisabled(disabled),
  );
  if (streak > 0) {
    row.addComponents(
      new ButtonBuilder()
        .setCustomId(`solo_pen_cash:${penId}`)
        .setLabel(`💰 Cash Out (${formatCompact(payout)})`)
        .setStyle(ButtonStyle.Success)
        .setDisabled(disabled),
    );
  }
  return [row];
}

function buildBoxButtons(boxId, prizes = null, pickedIdx = -1) {
  const row = new ActionRowBuilder();
  for (let i = 0; i < 5; i++) {
    if (!prizes) {
      row.addComponents(
        new ButtonBuilder()
          .setCustomId(`solo_box_pick:${boxId}:${i}`)
          .setLabel(`📦 Box ${i + 1}`)
          .setStyle(ButtonStyle.Primary),
      );
    } else {
      const m = prizes[i];
      const lbl = m === 0 ? "💨 0x" : m === 20 ? "👑 20x" : `💰 ${m}x`;
      const st =
        i === pickedIdx
          ? m > 0
            ? ButtonStyle.Success
            : ButtonStyle.Danger
          : ButtonStyle.Secondary;
      row.addComponents(
        new ButtonBuilder()
          .setCustomId(`solo_box_done:${boxId}:${i}`)
          .setLabel(lbl)
          .setStyle(st)
          .setDisabled(true),
      );
    }
  }
  return [row];
}

// ==========================================
// START COMMANDS (NO TEAM REQUIRED, MIN $10)
// ==========================================

async function startSoloPenalty(message, args = []) {
  const userId = message.author.id;
  const wallet = getBalance(userId);
  const bet = parseBet(args[0], wallet);
  if (!bet) {
    return message.reply(
      `❌ Usage: \`~penalty <amount>\` (Min: **$${MIN_BET}**)\nWallet: **${formatExact(wallet)}**`,
    );
  }
  if (bet < MIN_BET) {
    return message.reply(`❌ Kam se kam **$${MIN_BET}** lagana zaroori hai!`);
  }
  const removed = removeBalance(userId, bet);
  if (!removed.ok) {
    return message.reply(
      `❌ Wallet me itne paise nahi hain. Balance: **${formatExact(removed.balance)}**`,
    );
  }

  const penId = uid("spen");
  activeSoloPenalty.set(penId, {
    id: penId,
    userId,
    username: message.author.username,
    bet,
    streak: 0,
    multiplier: 1,
    active: true,
    busy: false,
  });

  const frame = renderPenaltyFrame({
    phase: "idle",
    streak: 0,
    mult: 1,
    username: message.author.username,
  });
  const eb = new EmbedBuilder()
    .setColor(0x22c55e)
    .setTitle("⚽ PENALTY SHOOTOUT — LIVE STADIUM")
    .setDescription(
      `<@${userId}> ne **${formatExact(bet)}** lagaye hain!\n` +
        `🎯 **Goal Streak:** \`2x → 4x → 8x → 16x\`\n` +
        `Kick chuno: **Left**, **Center**, ya **Right**!`,
    )
    .setFooter({ text: "Solo Mode • Min Bet: $10 • No Team Needed!" });

  const payload = {
    embeds: [eb],
    components: buildPenaltyButtons(penId, 0, bet),
  };
  if (frame) {
    eb.setImage("attachment://penalty.png");
    payload.files = [{ attachment: frame, name: "penalty.png" }];
  }
  return message.reply(payload);
}

async function startSoloBox(message, args = []) {
  const userId = message.author.id;
  const wallet = getBalance(userId);
  const bet = parseBet(args[0], wallet);
  if (!bet) {
    return message.reply(
      `❌ Usage: \`~box <amount>\` (Min: **$${MIN_BET}**)\nWallet: **${formatExact(wallet)}**`,
    );
  }
  if (bet < MIN_BET) {
    return message.reply(`❌ Kam se kam **$${MIN_BET}** lagana zaroori hai!`);
  }
  const removed = removeBalance(userId, bet);
  if (!removed.ok) {
    return message.reply(
      `❌ Wallet me itne paise nahi hain. Balance: **${formatExact(removed.balance)}**`,
    );
  }

  const prizes = [0, 0, 2, 5, 20];
  for (let i = prizes.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [prizes[i], prizes[j]] = [prizes[j], prizes[i]];
  }

  const boxId = uid("sbox");
  activeSoloBox.set(boxId, {
    id: boxId,
    userId,
    username: message.author.username,
    bet,
    prizes,
    active: true,
    busy: false,
  });

  const frame = renderMysteryBoxFrame({
    phase: "idle",
    username: message.author.username,
    bet,
  });
  const eb = new EmbedBuilder()
    .setColor(0xa855f7)
    .setTitle("🎁 MYSTERY BOX — LIVE REVEAL")
    .setDescription(
      `<@${userId}> ne **${formatExact(bet)}** lagaye hain!\n` +
        `Inside 5 boxes: \`0x\` • \`0x\` • \`2x\` • \`5x\` • **\`20x JACKPOT\`**\n` +
        `Niche ek box button dabao!`,
    )
    .setFooter({ text: "Solo Mode • Min Bet: $10 • No Team Needed!" });

  const payload = { embeds: [eb], components: buildBoxButtons(boxId) };
  if (frame) {
    eb.setImage("attachment://box.png");
    payload.files = [{ attachment: frame, name: "box.png" }];
  }
  return message.reply(payload);
}

// ==========================================
// BUTTON INTERACTION HANDLER
// ==========================================

async function handleSoloGamesInteraction(interaction) {
  if (!interaction.isButton()) return false;
  const id = interaction.customId || "";

  // ---- SOLO MYSTERY BOX ----
  if (id.startsWith("solo_box_pick:")) {
    const [, boxId, idxRaw] = id.split(":");
    const idx = Number(idxRaw);
    const game = activeSoloBox.get(boxId);
    if (!game || !game.active) {
      await interaction.reply({
        content: "❌ Yeh Mystery Box khatam ho chuka hai.",
        flags: MessageFlags.Ephemeral,
      });
      return true;
    }
    if (interaction.user.id !== game.userId) {
      await interaction.reply({
        content: "❌ Sirf jisne game start kiya wahi box khol sakta hai.",
        flags: MessageFlags.Ephemeral,
      });
      return true;
    }
    if (game.busy) {
      await interaction.reply({
        content: "⏳ Box khul raha hai...",
        flags: MessageFlags.Ephemeral,
      });
      return true;
    }

    game.busy = true;
    // Frame 1: Box glowing/opening!
    const openFrame = renderMysteryBoxFrame({
      prizes: game.prizes,
      pickedIdx: idx,
      phase: "opening",
      username: game.username,
      bet: game.bet,
    });
    const openEb = new EmbedBuilder()
      .setColor(0xfacc15)
      .setTitle(`✨ OPENING BOX ${idx + 1}...`)
      .setDescription(`Box hil raha hai... dekhte hain andar kya hai! 🎁`);
    const openUpd = {
      embeds: [openEb],
      components: buildBoxButtons(boxId),
      attachments: [],
    };
    if (openFrame) {
      openEb.setImage("attachment://box.png");
      openUpd.files = [{ attachment: openFrame, name: "box.png" }];
    }
    await interaction.update(openUpd);
    await sleep(900);

    // Frame 2: Reveal ALL 5 boxes!
    game.active = false;
    game.busy = false;
    activeSoloBox.delete(boxId);

    const mult = game.prizes[idx];
    const payout = Math.floor(game.bet * mult);
    let newBal = getBalance(game.userId);
    if (mult > 0) newBal = addBalance(game.userId, payout);

    const revFrame = renderMysteryBoxFrame({
      prizes: game.prizes,
      pickedIdx: idx,
      phase: "reveal",
      username: game.username,
      bet: game.bet,
    });
    const revEb = new EmbedBuilder()
      .setColor(mult === 20 ? 0xfacc15 : mult > 0 ? 0x22c55e : 0xef4444)
      .setTitle(
        mult === 20
          ? "👑 20x MEGA JACKPOT!!"
          : mult > 0
            ? `🎉 YOU WON ${mult}x!`
            : "💨 EMPTY BOX — 0x!",
      )
      .setDescription(
        (mult > 0
          ? `<@${game.userId}> ne **Box ${idx + 1}** se **${formatExact(payout)} (${mult}x)** jeeta!`
          : `<@${game.userId}> ne **Box ${idx + 1}** khola — khali nikla! Lost **${formatExact(game.bet)}**.`) +
          `\n💰 **Wallet Balance:** \`${formatExact(newBal)}\``,
      )
      .setTimestamp();
    const revUpd = {
      embeds: [revEb],
      components: buildBoxButtons(boxId, game.prizes, idx),
      attachments: [],
    };
    if (revFrame) {
      revEb.setImage("attachment://box.png");
      revUpd.files = [{ attachment: revFrame, name: "box.png" }];
    }
    await interaction.editReply(revUpd).catch(() => {});
    return true;
  }

  // ---- SOLO PENALTY SHOOTOUT ----
  if (id.startsWith("solo_pen_kick:") || id.startsWith("solo_pen_cash:")) {
    const parts = id.split(":");
    const isCash = id.startsWith("solo_pen_cash:");
    const penId = parts[1];
    const shot = parts[2];
    const game = activeSoloPenalty.get(penId);
    if (!game || !game.active) {
      await interaction.reply({
        content: "❌ Yeh Penalty game khatam ho chuka hai.",
        flags: MessageFlags.Ephemeral,
      });
      return true;
    }
    if (interaction.user.id !== game.userId) {
      await interaction.reply({
        content: "❌ Sirf jisne game start kiya wahi kick kar sakta hai.",
        flags: MessageFlags.Ephemeral,
      });
      return true;
    }
    if (game.busy) {
      await interaction.reply({
        content: "⏳ Kick replay chal raha hai...",
        flags: MessageFlags.Ephemeral,
      });
      return true;
    }

    if (isCash) {
      game.active = false;
      activeSoloPenalty.delete(penId);
      const payout = Math.floor(game.bet * game.multiplier);
      const newBal = addBalance(game.userId, payout);
      const frame = renderPenaltyFrame({
        phase: "idle",
        streak: game.streak,
        mult: game.multiplier,
        username: game.username,
      });
      const eb = new EmbedBuilder()
        .setColor(0x22c55e)
        .setTitle(`💰 CASHED OUT — ${game.multiplier}x!`)
        .setDescription(
          `<@${game.userId}> ne **${game.streak} goal(s)** ke saath **${formatExact(payout)}** jeeta!\n💰 **Wallet:** \`${formatExact(newBal)}\``,
        )
        .setTimestamp();
      const upd = { embeds: [eb], components: [], attachments: [] };
      if (frame) {
        eb.setImage("attachment://penalty.png");
        upd.files = [{ attachment: frame, name: "penalty.png" }];
      }
      await interaction.update(upd);
      return true;
    }

    game.busy = true;
    const dirs = ["left", "center", "right"];
    const keeper = dirs[Math.floor(Math.random() * dirs.length)];
    const isGoal = shot !== keeper;

    // Frame 1: Ball flying mid-air + keeper diving
    const midFrame = renderPenaltyFrame({
      shot,
      keeper,
      phase: "mid",
      isGoal,
      streak: game.streak,
      mult: game.multiplier,
      username: game.username,
    });
    const midEb = new EmbedBuilder()
      .setColor(0xf59e0b)
      .setTitle(`⚽ KICKING ${shot.toUpperCase()}...`)
      .setDescription("Ball hawa mein hai... keeper dive kar raha hai! 🧤");
    const midUpd = {
      embeds: [midEb],
      components: buildPenaltyButtons(
        penId,
        game.streak,
        Math.floor(game.bet * game.multiplier),
        true,
      ),
      attachments: [],
    };
    if (midFrame) {
      midEb.setImage("attachment://penalty.png");
      midUpd.files = [{ attachment: midFrame, name: "penalty.png" }];
    }
    await interaction.update(midUpd);
    await sleep(800);

    // Frame 2: Result!
    if (!isGoal) {
      game.active = false;
      game.busy = false;
      activeSoloPenalty.delete(penId);
      const loseFrame = renderPenaltyFrame({
        shot,
        keeper,
        phase: "end",
        isGoal: false,
        streak: game.streak,
        mult: game.multiplier,
        username: game.username,
      });
      const loseEb = new EmbedBuilder()
        .setColor(0xef4444)
        .setTitle("🧤 SAVED! KEEPER NE ROK LIYA!")
        .setDescription(
          `Shot: **${shot.toUpperCase()}** • Keeper dived: **${keeper.toUpperCase()}**\n❌ **Lost:** \`${formatExact(game.bet)}\`\n💰 **Wallet:** \`${formatExact(getBalance(game.userId))}\``,
        )
        .setTimestamp();
      const loseUpd = { embeds: [loseEb], components: [], attachments: [] };
      if (loseFrame) {
        loseEb.setImage("attachment://penalty.png");
        loseUpd.files = [{ attachment: loseFrame, name: "penalty.png" }];
      }
      await interaction.editReply(loseUpd).catch(() => {});
      return true;
    }

    game.streak += 1;
    game.multiplier = Math.pow(2, game.streak); // 2x -> 4x -> 8x -> 16x
    const payout = Math.floor(game.bet * game.multiplier);
    game.busy = false;

    if (game.streak >= 4) {
      game.active = false;
      activeSoloPenalty.delete(penId);
      const newBal = addBalance(game.userId, payout);
      const maxFrame = renderPenaltyFrame({
        shot,
        keeper,
        phase: "end",
        isGoal: true,
        streak: game.streak,
        mult: game.multiplier,
        username: game.username,
      });
      const maxEb = new EmbedBuilder()
        .setColor(0xfacc15)
        .setTitle("👑 4/4 GOALS! 16x MAX JACKPOT!!")
        .setDescription(
          `<@${game.userId}> ne **${formatExact(payout)} (16x)** jeet liya!\n💰 **Wallet:** \`${formatExact(newBal)}\``,
        )
        .setTimestamp();
      const maxUpd = { embeds: [maxEb], components: [], attachments: [] };
      if (maxFrame) {
        maxEb.setImage("attachment://penalty.png");
        maxUpd.files = [{ attachment: maxFrame, name: "penalty.png" }];
      }
      await interaction.editReply(maxUpd).catch(() => {});
      return true;
    }

    const goalFrame = renderPenaltyFrame({
      shot,
      keeper,
      phase: "end",
      isGoal: true,
      streak: game.streak,
      mult: game.multiplier,
      username: game.username,
    });
    const goalEb = new EmbedBuilder()
      .setColor(0x22c55e)
      .setTitle(`⚽ GOAL!! — ${game.multiplier}x (${game.streak}/4)!`)
      .setDescription(
        `Shot: **${shot.toUpperCase()}** • Keeper dived: **${keeper.toUpperCase()}**\n` +
          `💰 **Current Prize:** **\`${formatExact(payout)}\`** (\`${game.multiplier}x\`)\n` +
          `**Cash Out** dabao ya next kick maar kar **\`${Math.pow(2, game.streak + 1)}x\`** jeeto!`,
      );
    const goalUpd = {
      embeds: [goalEb],
      components: buildPenaltyButtons(penId, game.streak, payout),
      attachments: [],
    };
    if (goalFrame) {
      goalEb.setImage("attachment://penalty.png");
      goalUpd.files = [{ attachment: goalFrame, name: "penalty.png" }];
    }
    await interaction.editReply(goalUpd).catch(() => {});
    return true;
  }

  return false;
}

module.exports = {
  MIN_BET,
  startSoloPenalty,
  startSoloBox,
  handleSoloGamesInteraction,
};
