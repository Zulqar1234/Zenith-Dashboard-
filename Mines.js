"use strict";

const { createCanvas } = require("canvas");
const { ActionRowBuilder, ButtonBuilder, ButtonStyle } = require("discord.js");

const TOTAL_TILES = 24; // 5x5 grid minus bottom-right slot (used by Cash Out button)
const COLS = 5;
const ROWS = 5;
const MIN_BET = 10;
const DEFAULT_MINES = 3;
const HOUSE_EDGE = 0.99;

const activeGames = new Map();

// Exact Stake / Snitch palette
const COLORS = {
  bg: "#0f212e",
  tile: "#213743",
  tileDim: "#1b2e39",
  overlayBg: "rgba(21, 37, 48, 0.94)",
  winGreen: "#00e701",
  loseRed: "#ef4444",
  divider: "rgba(255, 255, 255, 0.14)",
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

// Exact multiplier formula matching Snitch:
// 0 gems = 0.99x | 1 gem = 1.13x | 2 gems = 1.30x | 3 gems = 1.51x
function calculateMultiplier(gemsFound, mineCount = DEFAULT_MINES) {
  if (gemsFound <= 0) return HOUSE_EDGE;
  let mult = HOUSE_EDGE;
  for (let i = 0; i < gemsFound; i++) {
    const remainingTiles = TOTAL_TILES - i;
    const remainingSafe = TOTAL_TILES - mineCount - i;
    if (remainingSafe <= 0) break;
    mult *= remainingTiles / remainingSafe;
  }
  return mult;
}

function generateMines(mineCount) {
  const set = new Set();
  while (set.size < mineCount) {
    set.add(Math.floor(Math.random() * TOTAL_TILES));
  }
  return set;
}

// ==========================================
// VECTOR GEM & BOMB ICONS (zero broken boxes)
// ==========================================

function drawGem(ctx, cx, cy, size, alpha = 1) {
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.translate(cx, cy);
  const s = size / 2;

  // Top flat trapezoid
  const topY = -s * 0.62;
  const midY = -s * 0.18;
  const botY = s * 0.72;
  const topW = s * 0.56;
  const midW = s * 0.96;

  // Top bright cyan facet
  ctx.beginPath();
  ctx.moveTo(-topW, topY);
  ctx.lineTo(topW, topY);
  ctx.lineTo(midW * 0.45, midY);
  ctx.lineTo(-midW * 0.45, midY);
  ctx.closePath();
  ctx.fillStyle = "#48f0ff";
  ctx.fill();

  // Top-left facet
  ctx.beginPath();
  ctx.moveTo(-topW, topY);
  ctx.lineTo(-midW * 0.45, midY);
  ctx.lineTo(-midW, midY);
  ctx.closePath();
  ctx.fillStyle = "#29c7ff";
  ctx.fill();

  // Top-right facet
  ctx.beginPath();
  ctx.moveTo(topW, topY);
  ctx.lineTo(midW, midY);
  ctx.lineTo(midW * 0.45, midY);
  ctx.closePath();
  ctx.fillStyle = "#199ee6";
  ctx.fill();

  // Bottom-left facet
  ctx.beginPath();
  ctx.moveTo(-midW, midY);
  ctx.lineTo(-midW * 0.45, midY);
  ctx.lineTo(0, botY);
  ctx.closePath();
  ctx.fillStyle = "#1677d2";
  ctx.fill();

  // Bottom-center facet
  ctx.beginPath();
  ctx.moveTo(-midW * 0.45, midY);
  ctx.lineTo(midW * 0.45, midY);
  ctx.lineTo(0, botY);
  ctx.closePath();
  ctx.fillStyle = "#3aa6ff";
  ctx.fill();

  // Bottom-right facet
  ctx.beginPath();
  ctx.moveTo(midW * 0.45, midY);
  ctx.lineTo(midW, midY);
  ctx.lineTo(0, botY);
  ctx.closePath();
  ctx.fillStyle = "#2684e8";
  ctx.fill();

  ctx.restore();
}

function drawBomb(ctx, cx, cy, size, alpha = 1) {
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.translate(cx, cy + size * 0.06);
  const r = size * 0.36;

  // Fuse stem
  ctx.strokeStyle = "#b5b9c4";
  ctx.lineWidth = Math.max(2, size * 0.06);
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.moveTo(r * 0.55, -r * 0.65);
  ctx.quadraticCurveTo(r * 0.95, -r * 1.15, r * 1.25, -r * 0.95);
  ctx.stroke();

  // Spark glow
  const sx = r * 1.25;
  const sy = -r * 1.02;
  ctx.fillStyle = "#ff9d00";
  for (let i = 0; i < 8; i++) {
    const ang = (i * Math.PI) / 4;
    ctx.beginPath();
    ctx.moveTo(sx, sy);
    ctx.lineTo(sx + Math.cos(ang) * r * 0.42, sy + Math.sin(ang) * r * 0.42);
    ctx.strokeStyle = i % 2 === 0 ? "#ffcc00" : "#ff6600";
    ctx.lineWidth = Math.max(1.5, size * 0.045);
    ctx.stroke();
  }
  ctx.beginPath();
  ctx.arc(sx, sy, r * 0.17, 0, Math.PI * 2);
  ctx.fillStyle = "#fff176";
  ctx.fill();

  // Main bomb sphere (deep purple glossy gradient)
  const grad = ctx.createRadialGradient(
    -r * 0.32,
    -r * 0.32,
    r * 0.12,
    0,
    0,
    r,
  );
  grad.addColorStop(0, "#7c2ae8");
  grad.addColorStop(0.55, "#42157d");
  grad.addColorStop(1, "#1e0d3d");
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, Math.PI * 2);
  ctx.fillStyle = grad;
  ctx.fill();

  // Specular highlight
  ctx.beginPath();
  ctx.arc(-r * 0.3, -r * 0.3, r * 0.18, 0, Math.PI * 2);
  ctx.fillStyle = "rgba(255, 255, 255, 0.25)";
  ctx.fill();

  ctx.restore();
}

// ==========================================
// CANVAS BOARD RENDERER
// ==========================================

function createMinesBoard(game) {
  const tileSize = 110;
  const gap = 14;
  const pad = 44;
  const width = pad * 2 + COLS * tileSize + (COLS - 1) * gap;
  const height = pad * 2 + ROWS * tileSize + (ROWS - 1) * gap;

  const canvas = createCanvas(width, height);
  const ctx = canvas.getContext("2d");

  // Background
  ctx.fillStyle = COLORS.bg;
  ctx.fillRect(0, 0, width, height);

  const isEnded = game.status !== "playing";

  for (let idx = 0; idx < TOTAL_TILES; idx++) {
    const col = idx % COLS;
    const row = Math.floor(idx / COLS);
    const x = pad + col * (tileSize + gap);
    const y = pad + row * (tileSize + gap);
    const cx = x + tileSize / 2;
    const cy = y + tileSize / 2;

    const isRevealed = game.revealed.has(idx);
    const isMine = game.mines.has(idx);

    roundRect(ctx, x, y, tileSize, tileSize, 8);
    ctx.fillStyle = isRevealed
      ? COLORS.tile
      : isEnded
        ? COLORS.tileDim
        : COLORS.tile;
    ctx.fill();

    if (isRevealed) {
      if (isMine) {
        drawBomb(ctx, cx, cy, tileSize * 0.72, 1);
      } else {
        drawGem(ctx, cx, cy, tileSize * 0.62, 1);
      }
    } else if (isEnded) {
      if (isMine) {
        drawBomb(ctx, cx, cy, tileSize * 0.72, 0.3);
      } else {
        drawGem(ctx, cx, cy, tileSize * 0.62, 0.28);
      }
    }
  }

  // Center Overlay Card on Cash Out or BOOM!
  if (game.status === "won" || game.status === "lost") {
    const boxW = 206;
    const boxH = game.status === "won" ? 114 : 68;
    const bx = (width - boxW) / 2;
    const by = (height - boxH) / 2;

    ctx.save();
    roundRect(ctx, bx, by, boxW, boxH, 12);
    ctx.fillStyle = COLORS.overlayBg;
    ctx.shadowColor =
      game.status === "won"
        ? "rgba(0, 231, 1, 0.45)"
        : "rgba(239, 68, 68, 0.45)";
    ctx.shadowBlur = 18;
    ctx.fill();
    ctx.shadowBlur = 0;

    ctx.lineWidth = 3.5;
    ctx.strokeStyle = game.status === "won" ? COLORS.winGreen : COLORS.loseRed;
    ctx.stroke();

    ctx.textAlign = "center";
    ctx.textBaseline = "middle";

    if (game.status === "won") {
      const mult = calculateMultiplier(game.revealed.size, game.mineCount);
      const payout = Math.floor(game.bet * mult);

      ctx.fillStyle = COLORS.winGreen;
      ctx.font = "700 32px Sans";
      ctx.fillText(`${mult.toFixed(2)}x`, width / 2, by + 39);

      // Divider
      ctx.strokeStyle = COLORS.divider;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(bx + 28, by + 68);
      ctx.lineTo(bx + boxW - 28, by + 68);
      ctx.stroke();

      ctx.fillStyle = COLORS.winGreen;
      ctx.font = "700 20px Sans";
      ctx.fillText(`$${payout}`, width / 2, by + 91);
    } else {
      ctx.fillStyle = COLORS.loseRed;
      ctx.font = "700 26px Sans";
      ctx.fillText("BOOM!", width / 2, by + boxH / 2 + 1);
    }
    ctx.restore();
  }

  return canvas.toBuffer("image/png");
}

// ==========================================
// 5x5 DISCORD BUTTON GRID
// Slots 0..23 = Tiles | Slot 24 = Cash Out
// ==========================================

function createMinesButtons(game) {
  const rows = [];
  const isEnded = game.status !== "playing";

  for (let r = 0; r < ROWS; r++) {
    const row = new ActionRowBuilder();
    for (let c = 0; c < COLS; c++) {
      const idx = r * COLS + c;

      // Bottom-right button: Cash Out (X.XXx)
      if (idx === TOTAL_TILES) {
        const mult = calculateMultiplier(game.revealed.size, game.mineCount);
        row.addComponents(
          new ButtonBuilder()
            .setCustomId(`mines_cashout:${game.id}`)
            .setLabel(`Cash Out (${mult.toFixed(2)}x)`)
            .setStyle(ButtonStyle.Primary)
            .setDisabled(isEnded),
        );
        continue;
      }

      const isRevealed = game.revealed.has(idx);
      const isMine = game.mines.has(idx);
      const btn = new ButtonBuilder().setCustomId(
        `mines_tile:${game.id}:${idx}`,
      );

      if (isRevealed && isMine) {
        btn.setEmoji("💣").setStyle(ButtonStyle.Danger).setDisabled(true);
      } else if (isRevealed) {
        btn.setEmoji("💎").setStyle(ButtonStyle.Success).setDisabled(true);
      } else {
        btn
          .setLabel("\u200b")
          .setStyle(ButtonStyle.Secondary)
          .setDisabled(isEnded);
      }

      row.addComponents(btn);
    }
    rows.push(row);
  }

  return rows;
}

function buildMinesMessage(game) {
  const buffer = createMinesBoard(game);
  const mult = calculateMultiplier(game.revealed.size, game.mineCount);
  const payout = Math.floor(game.bet * mult);

  let content;
  if (game.status === "playing") {
    if (game.revealed.size === 0) {
      content = `**Mines Game Started!** Find the gems. (${game.mineCount} Mines)`;
    } else {
      content = `💎 **Gem Found!** Multiplier is now **${mult.toFixed(2)}x**`;
    }
  } else if (game.status === "won") {
    content = `🏆 **CASHED OUT!** You won **$${payout}** (${mult.toFixed(2)}x)!`;
  } else {
    content = `💥 **BOOM!** You hit a mine and lost **$${game.bet}**!`;
  }

  return {
    content,
    files: [{ attachment: buffer, name: "mines.png" }],
    components: createMinesButtons(game),
  };
}

// ==========================================
// COMMAND HANDLER: ~mines <bet> [mines]
// ==========================================

async function startMines(message, args) {
  const bet = Number(args[0]);
  if (!Number.isInteger(bet) || bet < MIN_BET) {
    return message.reply(`Minimum bet is **$${MIN_BET}**!`);
  }

  const rawMines = args[1] !== undefined ? Number(args[1]) : DEFAULT_MINES;
  const mineCount =
    Number.isInteger(rawMines) && rawMines >= 1 && rawMines < TOTAL_TILES
      ? rawMines
      : DEFAULT_MINES;

  const gameId = `${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
  const game = {
    id: gameId,
    userId: message.author.id,
    bet,
    mineCount,
    mines: generateMines(mineCount),
    revealed: new Set(),
    status: "playing", // "playing" | "won" | "lost"
  };

  activeGames.set(gameId, game);

  // Auto-cleanup after 15 minutes
  setTimeout(() => activeGames.delete(gameId), 15 * 60 * 1000).unref?.();

  return message.reply(buildMinesMessage(game));
}

// ==========================================
// BUTTON INTERACTION HANDLER
// ==========================================

async function handleMinesInteraction(interaction) {
  if (!interaction.isButton()) return false;
  if (
    !interaction.customId.startsWith("mines_tile:") &&
    !interaction.customId.startsWith("mines_cashout:")
  ) {
    return false;
  }

  const parts = interaction.customId.split(":");
  const action = parts[0];
  const gameId = parts[1];
  const game = activeGames.get(gameId);

  if (!game || game.status !== "playing") {
    await interaction
      .reply({ content: "❌ This Mines game has already ended.", flags: 64 })
      .catch(() => {});
    return true;
  }

  if (interaction.user.id !== game.userId) {
    await interaction
      .reply({ content: "❌ This is not your Mines game!", flags: 64 })
      .catch(() => {});
    return true;
  }

  if (action === "mines_cashout") {
    game.status = "won";
    activeGames.delete(gameId);
    await interaction.deferUpdate();
    await interaction.editReply(buildMinesMessage(game));
    return true;
  }

  const idx = Number(parts[2]);
  if (
    !Number.isInteger(idx) ||
    idx < 0 ||
    idx >= TOTAL_TILES ||
    game.revealed.has(idx)
  ) {
    await interaction.deferUpdate().catch(() => {});
    return true;
  }

  game.revealed.add(idx);

  if (game.mines.has(idx)) {
    game.status = "lost";
    activeGames.delete(gameId);
  } else if (game.revealed.size >= TOTAL_TILES - game.mineCount) {
    // Auto cash out if every gem is found
    game.status = "won";
    activeGames.delete(gameId);
  }

  await interaction.deferUpdate();
  await interaction.editReply(buildMinesMessage(game));
  return true;
}

module.exports = {
  startMines,
  handleMinesInteraction,
  createMinesBoard,
  calculateMultiplier,
};
