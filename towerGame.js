"use strict";

const crypto = require("node:crypto");
const {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  AttachmentBuilder,
  MessageFlags,
} = require("discord.js");
const { createCanvas } = require("@napi-rs/canvas");
const {
  getBalance,
  removeBalance,
  addBalance,
  formatExact,
} = require("./commandDeffins");

const ROWS = 8;
const COLS = 3;
const HOUSE_EDGE = 0.04; // 4% house edge (matches crash/limbo)
const GAME_TIMEOUT_MS = 5 * 60 * 1000;
const MIN_BET = 1;
const MAX_BET = 1_000_000;

const activeGames = new Map();
const activeUserGames = new Map();

// ==========================================
// MATH & HELPERS
// ==========================================

function getMultiplierForLevel(level) {
  if (level <= 0) return 1.0;
  return Number(((1 - HOUSE_EDGE) * Math.pow(3 / 2, level)).toFixed(2));
}

function getPayout(bet, level) {
  if (level <= 0) return bet;
  return Math.floor(bet * getMultiplierForLevel(level));
}

function parseBet(raw, userId) {
  const balance = getBalance(userId);
  const input = String(raw || "")
    .trim()
    .toLowerCase()
    .replace(/,/g, "")
    .replace(/^\$/, "");

  if (!input) return { error: "Usage: `~tower <bet>` (Example: `~tower 12`)" };
  if (input === "all" || input === "max") {
    const bet = Math.min(balance, MAX_BET);
    return bet >= MIN_BET
      ? { bet }
      : {
          error: `❌ Insufficient balance! Wallet: **${formatExact(balance)}**`,
        };
  }
  if (input === "half") {
    const bet = Math.min(Math.floor(balance / 2), MAX_BET);
    return bet >= MIN_BET
      ? { bet }
      : {
          error: `❌ Insufficient balance! Wallet: **${formatExact(balance)}**`,
        };
  }

  const suffixMatch = input.match(/^(\d+(?:\.\d+)?)(k|m)?$/i);
  if (!suffixMatch) {
    return { error: "❌ Valid bet amount dalein. Example: `~tower 12`" };
  }

  let amount = Number(suffixMatch[1]);
  const suffix = (suffixMatch[2] || "").toLowerCase();
  if (suffix === "k") amount *= 1000;
  if (suffix === "m") amount *= 1_000_000;
  amount = Math.floor(amount);

  if (!Number.isFinite(amount) || amount < MIN_BET) {
    return { error: `❌ Minimum bet **${formatExact(MIN_BET)}** hai.` };
  }
  if (amount > MAX_BET) {
    return { error: `❌ Maximum bet **${formatExact(MAX_BET)}** hai.` };
  }
  if (balance < amount) {
    return {
      error: `❌ Wallet mein itne paise nahi hain! Balance: **${formatExact(balance)}**`,
    };
  }
  return { bet: amount };
}

function roundRectPath(ctx, x, y, w, h, r) {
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

function drawDiamond(ctx, cx, cy, size, bright) {
  const w = size * 0.62;
  const topY = cy - size * 0.56;
  const midY = cy - size * 0.14;
  const botY = cy + size * 0.58;

  ctx.save();
  // Outer glow for picked safe tile
  if (bright) {
    ctx.shadowColor = "rgba(56, 189, 248, 0.7)";
    ctx.shadowBlur = 12;
  }

  // Main diamond silhouette
  ctx.beginPath();
  ctx.moveTo(cx - w * 0.55, topY);
  ctx.lineTo(cx + w * 0.55, topY);
  ctx.lineTo(cx + w, midY);
  ctx.lineTo(cx, botY);
  ctx.lineTo(cx - w, midY);
  ctx.closePath();

  const grad = ctx.createLinearGradient(cx, topY, cx, botY);
  if (bright) {
    grad.addColorStop(0, "#7dd3fc");
    grad.addColorStop(0.4, "#38bdf8");
    grad.addColorStop(1, "#0284c7");
  } else {
    grad.addColorStop(0, "rgba(56, 130, 170, 0.52)");
    grad.addColorStop(1, "rgba(28, 72, 102, 0.45)");
  }
  ctx.fillStyle = grad;
  ctx.fill();

  // Inner facet highlights
  ctx.shadowBlur = 0;
  ctx.beginPath();
  ctx.moveTo(cx - w * 0.55, topY);
  ctx.lineTo(cx + w * 0.55, topY);
  ctx.lineTo(cx + w * 0.3, midY);
  ctx.lineTo(cx - w * 0.3, midY);
  ctx.closePath();
  ctx.fillStyle = bright
    ? "rgba(224, 242, 254, 0.45)"
    : "rgba(125, 211, 252, 0.16)";
  ctx.fill();

  ctx.beginPath();
  ctx.moveTo(cx - w * 0.3, midY);
  ctx.lineTo(cx + w * 0.3, midY);
  ctx.lineTo(cx, botY);
  ctx.closePath();
  ctx.fillStyle = bright
    ? "rgba(14, 165, 233, 0.45)"
    : "rgba(56, 130, 170, 0.18)";
  ctx.fill();

  ctx.restore();
}

function drawBombStar(ctx, cx, cy, size, bright) {
  const outerR = size * 0.66;
  const innerR = size * 0.24;
  const spikes = 8;

  ctx.save();
  if (bright) {
    ctx.shadowColor = "rgba(239, 68, 68, 0.75)";
    ctx.shadowBlur = 14;
  }

  ctx.beginPath();
  for (let i = 0; i < spikes * 2; i++) {
    const angle = (Math.PI * i) / spikes - Math.PI / 2;
    const r = i % 2 === 0 ? (i % 4 === 0 ? outerR : outerR * 0.76) : innerR;
    const x = cx + Math.cos(angle) * r;
    const y = cy + Math.sin(angle) * r;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();

  const grad = ctx.createRadialGradient(cx, cy, 2, cx, cy, outerR);
  if (bright) {
    grad.addColorStop(0, "#fda4af");
    grad.addColorStop(0.45, "#f43f5e");
    grad.addColorStop(1, "#be123c");
  } else {
    grad.addColorStop(0, "rgba(244, 63, 94, 0.55)");
    grad.addColorStop(1, "rgba(136, 19, 55, 0.38)");
  }
  ctx.fillStyle = grad;
  ctx.fill();

  // Inner core dot
  ctx.shadowBlur = 0;
  ctx.beginPath();
  ctx.arc(cx, cy, size * 0.13, 0, Math.PI * 2);
  ctx.fillStyle = bright ? "#fff1f2" : "rgba(255, 228, 230, 0.38)";
  ctx.fill();

  ctx.restore();
}

// ==========================================
// CANVAS RENDERER (Snitch Tower Exact Style)
// ==========================================

function renderTowerCard(game) {
  const W = 520;
  const H = 660;
  const canvas = createCanvas(W, H);
  const ctx = canvas.getContext("2d");

  // Dark navy background
  const bg = ctx.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, "#081721");
  bg.addColorStop(1, "#091b27");
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  // Outer tower geometry
  const frameColor = "#4e6270";
  const towerX = 76;
  const towerY = 92;
  const towerW = 368;
  const towerH = 518;
  const frameThickness = 9;

  // Roof ledge + center peak + left/right wing horns
  const roofTopY = towerY - 9;
  ctx.fillStyle = frameColor;
  ctx.fillRect(towerX + 52, roofTopY, towerW - 104, 12);

  // Center triangle spire
  ctx.beginPath();
  ctx.moveTo(W / 2 - 29, roofTopY + 2);
  ctx.lineTo(W / 2, roofTopY - 34);
  ctx.lineTo(W / 2 + 29, roofTopY + 2);
  ctx.closePath();
  ctx.fillStyle = frameColor;
  ctx.fill();

  // Left horn spike
  ctx.beginPath();
  ctx.moveTo(towerX + 56, roofTopY + 2);
  ctx.lineTo(towerX - 8, roofTopY - 19);
  ctx.lineTo(towerX + 44, roofTopY + 9);
  ctx.lineTo(towerX + 58, roofTopY + 9);
  ctx.closePath();
  ctx.fillStyle = frameColor;
  ctx.fill();

  // Right horn spike
  ctx.beginPath();
  ctx.moveTo(towerX + towerW - 56, roofTopY + 2);
  ctx.lineTo(towerX + towerW + 8, roofTopY - 19);
  ctx.lineTo(towerX + towerW - 44, roofTopY + 9);
  ctx.lineTo(towerX + towerW - 58, roofTopY + 9);
  ctx.closePath();
  ctx.fillStyle = frameColor;
  ctx.fill();

  // Outer rounded tower border
  roundRectPath(ctx, towerX, towerY, towerW, towerH, 13);
  ctx.fillStyle = "#0b1f2c";
  ctx.fill();
  ctx.lineWidth = frameThickness;
  ctx.strokeStyle = frameColor;
  ctx.stroke();

  // Grid measurements
  const padX = 14;
  const padY = 14;
  const gapX = 10;
  const gapY = 8;
  const tileW = (towerW - padX * 2 - gapX * 2) / COLS;
  const tileH = (towerH - padY * 2 - gapY * (ROWS - 1)) / ROWS;

  for (let row = 0; row < ROWS; row++) {
    const y = towerY + padY + (ROWS - 1 - row) * (tileH + gapY);
    const bombCol = game.bombs[row];
    const pickedCol = game.picks[row];
    const isRevealed = pickedCol !== undefined;
    const isActiveRow = game.status === "playing" && row === game.level;

    for (let col = 0; col < COLS; col++) {
      const x = towerX + padX + col * (tileW + gapX);
      const isBomb = col === bombCol;
      const isPicked = col === pickedCol;

      let fill = "#203644";
      let border = "#172a36";

      if (isRevealed) {
        if (isBomb) {
          fill = isPicked ? "#47202b" : "#3a222c";
          border = isPicked ? "#ef4444" : "#5a2b36";
        } else {
          fill = isPicked ? "#1d445d" : "#182f3e";
          border = isPicked ? "#38bdf8" : "#1e3a4c";
        }
      } else if (isActiveRow) {
        fill = "#264355";
        border = "#3d6a85";
      }

      roundRectPath(ctx, x, y, tileW, tileH, 6);
      ctx.fillStyle = fill;
      ctx.fill();
      ctx.lineWidth = isPicked || isActiveRow ? 2 : 1;
      ctx.strokeStyle = border;
      ctx.stroke();

      if (isRevealed) {
        const cx = x + tileW / 2;
        const cy = y + tileH / 2;
        if (isBomb) {
          drawBombStar(ctx, cx, cy, 24, isPicked);
        } else {
          drawDiamond(ctx, cx, cy, 24, isPicked);
        }
      } else {
        // Subtle diagonal sheen line matching Snitch empty tile
        ctx.save();
        roundRectPath(ctx, x + 1, y + 1, tileW - 2, tileH - 2, 5);
        ctx.clip();
        ctx.beginPath();
        ctx.moveTo(x + 8, y + 8);
        ctx.lineTo(x + tileW - 8, y + tileH - 8);
        ctx.strokeStyle = isActiveRow
          ? "rgba(255, 255, 255, 0.1)"
          : "rgba(255, 255, 255, 0.05)";
        ctx.lineWidth = 1.2;
        ctx.stroke();
        ctx.restore();
      }
    }
  }

  // Dim overlay + center result popup on loss / cashout / win
  if (game.status === "lost" || game.status === "won") {
    roundRectPath(ctx, towerX + 4, towerY + 4, towerW - 8, towerH - 8, 9);
    ctx.fillStyle = "rgba(4, 12, 18, 0.42)";
    ctx.fill();

    const isWin = game.status === "won";
    const accent = isWin ? "#22c55e" : "#ef4444";
    const boxW = 216;
    const boxH = 104;
    const boxX = (W - boxW) / 2;
    const boxY = towerY + (towerH - boxH) / 2;

    ctx.save();
    ctx.shadowColor = "rgba(0, 0, 0, 0.65)";
    ctx.shadowBlur = 22;
    roundRectPath(ctx, boxX, boxY, boxW, boxH, 12);
    ctx.fillStyle = "#0e1d26";
    ctx.fill();
    ctx.restore();

    roundRectPath(ctx, boxX, boxY, boxW, boxH, 12);
    ctx.lineWidth = 4;
    ctx.strokeStyle = accent;
    ctx.stroke();

    const mult = getMultiplierForLevel(isWin ? game.level : game.level);
    const amount = isWin ? getPayout(game.bet, game.level) : game.bet;

    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillStyle = accent;
    ctx.font = "bold 35px Sans";
    ctx.fillText(`${mult.toFixed(2)}x`, W / 2, boxY + 42);

    ctx.fillStyle = "#22c55e";
    ctx.font = "bold 19px Sans";
    ctx.fillText(formatExact(amount), W / 2, boxY + 75);
  }

  return canvas.toBuffer("image/png");
}

function buildTowerButtons(game) {
  if (game.status !== "playing") return [];

  const payout = getPayout(game.bet, game.level);

  const row1 = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId(`tower:pick:${game.id}:0`)
      .setLabel("Left")
      .setStyle(ButtonStyle.Primary),
    new ButtonBuilder()
      .setCustomId(`tower:pick:${game.id}:1`)
      .setLabel("Middle")
      .setStyle(ButtonStyle.Primary),
    new ButtonBuilder()
      .setCustomId(`tower:pick:${game.id}:2`)
      .setLabel("Right")
      .setStyle(ButtonStyle.Primary),
  );

  const row2 = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId(`tower:cashout:${game.id}`)
      .setLabel(`Cash Out (${formatExact(payout)})`)
      .setStyle(ButtonStyle.Success)
      .setDisabled(game.level === 0),
  );

  return [row1, row2];
}

function clearGame(game) {
  if (game.timeout) {
    clearTimeout(game.timeout);
    game.timeout = null;
  }
  activeGames.delete(game.id);
  if (activeUserGames.get(game.userId) === game.id) {
    activeUserGames.delete(game.userId);
  }
}

function scheduleTimeout(game) {
  if (game.timeout) clearTimeout(game.timeout);
  game.timeout = setTimeout(async () => {
    if (game.status !== "playing") return;
    game.status = "won";
    const payout = game.level > 0 ? getPayout(game.bet, game.level) : game.bet;
    addBalance(game.userId, payout);
    game.step += 1;

    try {
      const buffer = renderTowerCard(game);
      const file = new AttachmentBuilder(buffer, {
        name: `tower-${game.id}-${game.step}.png`,
      });
      if (game.message) {
        await game.message.edit({
          content:
            game.level > 0
              ? `⏱️ **Time Out!** Auto cashed out at level **${game.level}/${ROWS}** for **${formatExact(payout)}**.`
              : `⏱️ **Time Out!** Your bet of **${formatExact(game.bet)}** was refunded.`,
          files: [file],
          attachments: [],
          components: [],
        });
      }
    } catch {}
    clearGame(game);
  }, GAME_TIMEOUT_MS);

  if (typeof game.timeout.unref === "function") {
    game.timeout.unref();
  }
}

// ==========================================
// START COMMAND (~tower <bet> / .tower <bet>)
// ==========================================

async function startTower(message, args = []) {
  const userId = message.author.id;

  const existingId = activeUserGames.get(userId);
  if (existingId && activeGames.has(existingId)) {
    return message.reply({
      content:
        "❌ Aapka ek Tower game pehle se chal raha hai. Pehle use finish ya Cash Out karein.",
    });
  }

  const parsed = parseBet(args[0], userId);
  if (parsed.error) {
    return message.reply({ content: parsed.error });
  }

  const bet = parsed.bet;
  const charge = removeBalance(userId, bet);
  if (!charge.ok) {
    return message.reply({
      content: `❌ Insufficient balance! Wallet: **${formatExact(charge.balance)}**`,
    });
  }

  const id = crypto.randomBytes(5).toString("hex");
  const bombs = Array.from({ length: ROWS }, () => crypto.randomInt(0, COLS));

  const game = {
    id,
    userId,
    guildId: message.guild.id,
    bet,
    bombs,
    picks: {},
    level: 0,
    step: 0,
    status: "playing",
    busy: false,
    message: null,
    timeout: null,
  };

  activeGames.set(id, game);
  activeUserGames.set(userId, id);

  const buffer = renderTowerCard(game);
  const file = new AttachmentBuilder(buffer, {
    name: `tower-${game.id}-0.png`,
  });

  const sent = await message.reply({
    content: "**Tower Game Started!** Pick a tile to climb the tower.",
    files: [file],
    components: buildTowerButtons(game),
  });

  game.message = sent;
  scheduleTimeout(game);
  return sent;
}

// ==========================================
// BUTTON INTERACTION HANDLER
// ==========================================

async function handleTowerInteraction(interaction) {
  if (!interaction.isButton()) return false;
  if (!interaction.customId.startsWith("tower:")) return false;

  const parts = interaction.customId.split(":");
  const action = parts[1];
  const gameId = parts[2];
  const game = activeGames.get(gameId);

  if (!game || game.status !== "playing") {
    await interaction.reply({
      content: "❌ Yeh Tower game khatam ho chuka hai.",
      flags: MessageFlags.Ephemeral,
    });
    return true;
  }

  if (interaction.user.id !== game.userId) {
    await interaction.reply({
      content:
        "❌ Yeh aapka game nahi hai! Apna game `~tower <bet>` se shuru karein.",
      flags: MessageFlags.Ephemeral,
    });
    return true;
  }

  if (game.busy) {
    await interaction.deferUpdate().catch(() => {});
    return true;
  }
  game.busy = true;

  try {
    await interaction.deferUpdate();

    if (action === "cashout") {
      if (game.level === 0) return true;
      game.status = "won";
      const payout = getPayout(game.bet, game.level);
      const mult = getMultiplierForLevel(game.level);
      addBalance(game.userId, payout);
      game.step += 1;

      const buffer = renderTowerCard(game);
      const file = new AttachmentBuilder(buffer, {
        name: `tower-${game.id}-${game.step}.png`,
      });

      await interaction.editReply({
        content: `💎 **Cashed Out!** You climbed to level **${game.level}/${ROWS}** and won **${formatExact(payout)}** (**${mult.toFixed(2)}x**).`,
        files: [file],
        attachments: [],
        components: [],
      });
      clearGame(game);
      return true;
    }

    if (action === "pick") {
      const col = Number(parts[3]);
      if (!Number.isInteger(col) || col < 0 || col >= COLS) return true;

      const row = game.level;
      game.picks[row] = col;
      game.step += 1;

      if (col === game.bombs[row]) {
        // Hit a bomb!
        game.status = "lost";
        const hitLevel = row + 1;

        const buffer = renderTowerCard(game);
        const file = new AttachmentBuilder(buffer, {
          name: `tower-${game.id}-${game.step}.png`,
        });

        await interaction.editReply({
          content: `💥 **BOOM!** You hit a bomb at level ${hitLevel} and lost **${formatExact(game.bet)}**.`,
          files: [file],
          attachments: [],
          components: [],
        });
        clearGame(game);
        return true;
      }

      // Safe tile cleared!
      game.level += 1;

      if (game.level >= ROWS) {
        // Top level conquered — auto win!
        game.status = "won";
        const payout = getPayout(game.bet, game.level);
        const mult = getMultiplierForLevel(game.level);
        addBalance(game.userId, payout);

        const buffer = renderTowerCard(game);
        const file = new AttachmentBuilder(buffer, {
          name: `tower-${game.id}-${game.step}.png`,
        });

        await interaction.editReply({
          content: `🏆 **TOWER CONQUERED!** You reached level **${ROWS}/${ROWS}** and won **${formatExact(payout)}** (**${mult.toFixed(2)}x**)!`,
          files: [file],
          attachments: [],
          components: [],
        });
        clearGame(game);
        return true;
      }

      // Continue climbing
      const mult = getMultiplierForLevel(game.level);
      const payout = getPayout(game.bet, game.level);
      const buffer = renderTowerCard(game);
      const file = new AttachmentBuilder(buffer, {
        name: `tower-${game.id}-${game.step}.png`,
      });

      scheduleTimeout(game);
      await interaction.editReply({
        content: `**Level ${game.level}/${ROWS} Cleared!** Multiplier: **${mult.toFixed(2)}x** (**${formatExact(payout)}**) — Pick a tile to climb higher.`,
        files: [file],
        attachments: [],
        components: buildTowerButtons(game),
      });
      return true;
    }

    return false;
  } finally {
    game.busy = false;
  }
}

module.exports = {
  startTower,
  handleTowerInteraction,
};
