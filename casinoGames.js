"use strict";

// ==========================================
// ZENITH CASINO GAMES (Snitch-style)
//  - ~crash <bet>
//  - ~limbo <bet> <target>
//  Uses commandDeffins economy (getBalance/removeBalance/addBalance)
// ==========================================

const fs = require("node:fs");
const path = require("node:path");
const { createCanvas } = require("@napi-rs/canvas");
const {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  MessageFlags,
} = require("discord.js");

const HISTORY_FILE = path.join(__dirname, "data", "casinoHistory.json");
const FONT = '"Montserrat","Poppins","Segoe UI",Arial,sans-serif';
const HOUSE_EDGE = 0.04; // 4% house edge
const CRASH_TICK_MS = 1400; // Rate-limit safe live updates
const MAX_HISTORY_PILLS = 5;

const activeCrashGames = new Map();

// ==========================================
// PERSISTENCE (History Pills)
// ==========================================

function ensureDataDir() {
  const dir = path.dirname(HISTORY_FILE);
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
}

function readHistoryStore() {
  try {
    if (!fs.existsSync(HISTORY_FILE)) return {};
    const raw = fs.readFileSync(HISTORY_FILE, "utf8").trim();
    const parsed = raw ? JSON.parse(raw) : {};
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

function writeHistoryStore(store) {
  try {
    ensureDataDir();
    const tmp = `${HISTORY_FILE}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(store, null, 2), "utf8");
    fs.renameSync(tmp, HISTORY_FILE);
  } catch {}
}

function getUserHistory(userId, game) {
  const store = readHistoryStore();
  const list = store?.[String(userId)]?.[game];
  return Array.isArray(list) ? list.slice(-MAX_HISTORY_PILLS) : [];
}

function pushUserHistory(userId, game, mult) {
  const store = readHistoryStore();
  const key = String(userId);
  if (!store[key] || typeof store[key] !== "object") store[key] = {};
  const arr = Array.isArray(store[key][game]) ? store[key][game] : [];
  arr.push(Number(mult.toFixed(2)));
  store[key][game] = arr.slice(-MAX_HISTORY_PILLS);
  writeHistoryStore(store);
  return store[key][game];
}

// ==========================================
// ECONOMY BRIDGE
// ==========================================

function getEco() {
  return require("./commandDeffins");
}

function parseBet(raw, balance) {
  if (!raw) return null;
  const s = String(raw).trim().toLowerCase().replace(/[$,]/g, "");
  if (s === "all" || s === "max") return balance > 0 ? balance : null;
  if (s === "half") return balance >= 2 ? Math.floor(balance / 2) : null;
  const m = s.match(/^(\d+(?:\.\d+)?)(k|m|b)?$/);
  if (!m) return null;
  let num = Number(m[1]);
  if (m[2] === "k") num *= 1_000;
  if (m[2] === "m") num *= 1_000_000;
  if (m[2] === "b") num *= 1_000_000_000;
  num = Math.floor(num);
  return Number.isFinite(num) && num >= 1 ? num : null;
}

function rollMultiplier(maxCap = 100) {
  const r = Math.random();
  if (r < HOUSE_EDGE) return 1.0;
  const val = (1 - HOUSE_EDGE) / (1 - r);
  return Math.max(1.01, Math.min(maxCap, Math.floor(val * 100) / 100));
}

function crashMultAt(elapsedSec) {
  // Smooth exponential climb similar to Snitch (~1.5x around 5-6s, ~2.8x around 14s)
  return Math.max(1.0, Math.floor(Math.exp(0.075 * elapsedSec) * 100) / 100);
}

// ==========================================
// CANVAS HELPERS
// ==========================================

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

function drawPills(ctx, history, x, y, greenThreshold = 2.0) {
  let px = x;
  for (const val of history.slice(-MAX_HISTORY_PILLS)) {
    const label = `${Number(val).toFixed(2)}x`;
    ctx.font = `700 15px ${FONT}`;
    const tw = ctx.measureText(label).width;
    const pw = Math.max(66, tw + 26);
    const ph = 30;
    const isGreen = val >= greenThreshold;

    ctx.fillStyle = isGreen ? "#22c55e" : "#2f4150";
    roundRect(ctx, px, y, pw, ph, 15);
    ctx.fill();

    ctx.fillStyle = isGreen ? "#06210f" : "#eaf1f7";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(label, px + pw / 2, y + ph / 2 + 1);
    px += pw + 10;
  }
}

// ==========================================
// CRASH CARD RENDERER
// ==========================================

function renderCrashCard({
  multiplier = 1.0,
  elapsedSec = 0,
  status = "live", // "live" | "won" | "lost"
  amount = 0,
  history = [],
}) {
  const W = 900;
  const H = 460;
  const canvas = createCanvas(W, H);
  const ctx = canvas.getContext("2d");

  // Background
  ctx.fillStyle = "#0e1d28";
  roundRect(ctx, 0, 0, W, H, 18);
  ctx.fill();

  // Top history pills
  drawPills(ctx, history, 76, 18, 2.0);

  // Chart bounds
  const gx = 76;
  const gy = 64;
  const gw = 782;
  const gh = 338;

  const maxY = Math.max(2.8, Math.ceil(multiplier * 1.35 * 10) / 10);
  const minY = 1.0;
  const maxSec = Math.max(11, Math.ceil(elapsedSec * 1.25));

  // Grid border & lines
  ctx.strokeStyle = "rgba(180,205,225,0.10)";
  ctx.lineWidth = 1.2;

  const rows = 5;
  for (let i = 0; i <= rows; i++) {
    const yy = gy + (gh / rows) * i;
    ctx.beginPath();
    ctx.moveTo(gx, yy);
    ctx.lineTo(gx + gw, yy);
    ctx.stroke();

    const yVal = maxY - ((maxY - minY) / rows) * i;
    ctx.fillStyle = "#7e95a8";
    ctx.font = `600 15px ${FONT}`;
    ctx.textAlign = "right";
    ctx.textBaseline = "middle";
    ctx.fillText(`${yVal.toFixed(1)}x`, gx - 12, yy);
  }

  const cols = 4;
  for (let i = 0; i <= cols; i++) {
    const xx = gx + (gw / cols) * i;
    ctx.beginPath();
    ctx.moveTo(xx, gy);
    ctx.lineTo(xx, gy + gh);
    ctx.stroke();

    const sVal = Math.round((maxSec / cols) * i);
    ctx.fillStyle = "#7e95a8";
    ctx.font = `600 15px ${FONT}`;
    ctx.textAlign = "center";
    ctx.textBaseline = "top";
    ctx.fillText(`${sVal}s`, xx, gy + gh + 10);
  }

  // Curve points
  const pts = [];
  const steps = 40;
  const plotSec = Math.max(0.15, elapsedSec);
  for (let i = 0; i <= steps; i++) {
    const t = (plotSec / steps) * i;
    const m = Math.min(multiplier, Math.exp(0.075 * t));
    const px = gx + (t / maxSec) * gw;
    const py = gy + gh - ((m - minY) / (maxY - minY)) * gh;
    pts.push([px, Math.max(gy + 4, Math.min(gy + gh, py))]);
  }
  const last = pts[pts.length - 1];

  // Fill beneath curve
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(pts[0][0], gy + gh);
  for (const [px, py] of pts) ctx.lineTo(px, py);
  ctx.lineTo(last[0], gy + gh);
  ctx.closePath();

  const fillGrad = ctx.createLinearGradient(0, last[1], 0, gy + gh);
  if (status === "won") {
    fillGrad.addColorStop(0, "rgba(34,197,94,0.34)");
    fillGrad.addColorStop(1, "rgba(34,197,94,0.03)");
  } else {
    fillGrad.addColorStop(0, "rgba(210,168,108,0.30)");
    fillGrad.addColorStop(1, "rgba(210,168,108,0.03)");
  }
  ctx.fillStyle = fillGrad;
  ctx.fill();
  ctx.restore();

  // Glowing white line
  ctx.save();
  ctx.strokeStyle = "#ffffff";
  ctx.lineWidth = 6;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.shadowColor = status === "won" ? "#22c55e" : "#ffffff";
  ctx.shadowBlur = 10;
  ctx.beginPath();
  pts.forEach(([px, py], i) => {
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  });
  ctx.stroke();
  ctx.restore();

  // Tip dot
  ctx.save();
  ctx.fillStyle = "#ffffff";
  ctx.shadowColor = "#ffffff";
  ctx.shadowBlur = 14;
  ctx.beginPath();
  ctx.arc(last[0], last[1], 8.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // Big centered multiplier
  const mainColor =
    status === "won" ? "#22c55e" : status === "lost" ? "#ef4444" : "#ffffff";

  ctx.save();
  ctx.font = `800 94px ${FONT}`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillStyle = mainColor;
  ctx.shadowColor =
    status === "won"
      ? "rgba(34,197,94,0.5)"
      : status === "lost"
        ? "rgba(239,68,68,0.4)"
        : "rgba(255,255,255,0.22)";
  ctx.shadowBlur = 22;
  ctx.fillText(`${multiplier.toFixed(2)}x`, gx + gw / 2, gy + gh * 0.48);
  ctx.restore();

  // Subtitle
  const { formatExact } = getEco();
  const subText =
    status === "won"
      ? `Won ${formatExact(amount)}`
      : status === "lost"
        ? `Lost ${formatExact(amount)}`
        : `Bet: ${formatExact(amount)}`;

  ctx.font = `700 30px ${FONT}`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillStyle =
    status === "won" ? "#22c55e" : status === "lost" ? "#ef4444" : "#9db1c2";
  ctx.fillText(subText, gx + gw / 2, gy + gh * 0.72);

  return canvas.toBuffer("image/png");
}

// ==========================================
// LIMBO CARD RENDERER
// ==========================================

function renderLimboCard({
  rolled = 1.0,
  target = 2.0,
  won = false,
  amount = 0,
  history = [],
}) {
  const W = 900;
  const H = 440;
  const canvas = createCanvas(W, H);
  const ctx = canvas.getContext("2d");

  // Background
  ctx.fillStyle = "#0e1d28";
  roundRect(ctx, 0, 0, W, H, 18);
  ctx.fill();

  // Top history pills (green if >= target)
  drawPills(ctx, history, 76, 20, target);

  const mainColor = won ? "#22c55e" : "#ef4444";
  const glowColor = won ? "rgba(34,197,94,0.38)" : "rgba(239,68,68,0.38)";

  // Soft center aura
  const rg = ctx.createRadialGradient(W / 2, 180, 15, W / 2, 180, 210);
  rg.addColorStop(0, glowColor);
  rg.addColorStop(1, "rgba(0,0,0,0)");
  ctx.fillStyle = rg;
  ctx.fillRect(0, 0, W, H);

  // Big centered multiplier
  ctx.save();
  ctx.font = `800 112px ${FONT}`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillStyle = mainColor;
  ctx.shadowColor = glowColor;
  ctx.shadowBlur = 32;
  ctx.fillText(`${rolled.toFixed(2)}x`, W / 2, 178);
  ctx.restore();

  // Won / Lost subtitle
  const { formatExact } = getEco();
  ctx.font = `700 34px ${FONT}`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillStyle = mainColor;
  ctx.fillText(
    won ? `Won ${formatExact(amount)}` : `Lost ${formatExact(amount)}`,
    W / 2,
    264,
  );

  // Progress bar
  const bx = 92;
  const by = 312;
  const bw = W - 184;
  const bh = 26;

  ctx.fillStyle = "#1f3241";
  roundRect(ctx, bx, by, bw, bh, 13);
  ctx.fill();

  const fillRatio = won ? 1 : Math.max(0.08, Math.min(0.95, rolled / target));
  ctx.fillStyle = mainColor;
  roundRect(ctx, bx, by, bw * fillRatio, bh, 13);
  ctx.fill();

  // Bottom TARGET label
  ctx.font = `700 28px ${FONT}`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillStyle = "#889db0";
  ctx.fillText(`TARGET: ${target.toFixed(2)}x`, W / 2, 384);

  return canvas.toBuffer("image/png");
}

function crashButton(ownerId, mult, status = "live") {
  const style = status === "won" ? ButtonStyle.Success : ButtonStyle.Danger;
  const label =
    status === "won"
      ? `CASHED OUT (${mult.toFixed(2)}x)`
      : status === "lost"
        ? `CASH OUT (${mult.toFixed(2)}x)`
        : `CASH OUT (${mult.toFixed(2)}x)`;

  return new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId(`casino_cashout:${ownerId}`)
      .setLabel(label)
      .setStyle(style)
      .setDisabled(status !== "live"),
  );
}

// ==========================================
// START CRASH (~crash <bet>)
// ==========================================

async function startCrash(message, args = []) {
  const { getBalance, removeBalance, formatExact } = getEco();
  const userId = message.author.id;
  const balance = getBalance(userId);
  const bet = parseBet(args[0], balance);

  if (!bet) {
    return message.reply(
      `❌ Usage: \`~crash <amount|all|half>\`\nExample: \`~crash 100\` • Balance: **${formatExact(balance)}**`,
    );
  }
  if (balance < bet) {
    return message.reply(
      `❌ Itne paise nahi hain! Wallet: **${formatExact(balance)}**`,
    );
  }

  // Prevent multiple concurrent crash games by same user
  for (const g of activeCrashGames.values()) {
    if (g.ownerId === userId && !g.ended) {
      return message.reply("❌ Aapki ek Crash game pehle se chal rahi hai!");
    }
  }

  const deducted = removeBalance(userId, bet);
  if (!deducted.ok) {
    return message.reply(
      `❌ Balance kam hai. Wallet: **${formatExact(deducted.balance)}**`,
    );
  }

  const crashPoint = rollMultiplier(100);
  const history = getUserHistory(userId, "crash");
  const startTime = Date.now();

  const initBuf = renderCrashCard({
    multiplier: 1.0,
    elapsedSec: 0,
    status: "live",
    amount: bet,
    history,
  });

  const sent = await message.reply({
    files: [{ attachment: initBuf, name: "crash.png" }],
    components: [crashButton(userId, 1.0, "live")],
  });

  const game = {
    ownerId: userId,
    bet,
    currentMult: 1.0,
    crashPoint,
    startTime,
    history,
    ended: false,
    message: sent,
    timer: null,
  };
  activeCrashGames.set(sent.id, game);

  game.timer = setInterval(async () => {
    if (game.ended) {
      clearInterval(game.timer);
      return;
    }

    const elapsedSec = (Date.now() - game.startTime) / 1000;
    const nextMult = crashMultAt(elapsedSec);

    if (nextMult >= game.crashPoint || elapsedSec >= 65) {
      game.ended = true;
      clearInterval(game.timer);
      const finalMult = game.crashPoint;
      game.currentMult = finalMult;
      const newHist = pushUserHistory(userId, "crash", finalMult);
      activeCrashGames.delete(sent.id);

      try {
        const lostBuf = renderCrashCard({
          multiplier: finalMult,
          elapsedSec: Math.min(elapsedSec, 65),
          status: "lost",
          amount: bet,
          history: newHist,
        });
        await sent.edit({
          attachments: [],
          files: [{ attachment: lostBuf, name: "crash.png" }],
          components: [crashButton(userId, finalMult, "lost")],
        });
      } catch (err) {
        console.error("[Crash] Final edit error:", err.message);
      }
      return;
    }

    game.currentMult = nextMult;
    try {
      const liveBuf = renderCrashCard({
        multiplier: nextMult,
        elapsedSec,
        status: "live",
        amount: bet,
        history: game.history,
      });
      await sent.edit({
        attachments: [],
        files: [{ attachment: liveBuf, name: "crash.png" }],
        components: [crashButton(userId, nextMult, "live")],
      });
    } catch {
      // Ignore transient edit failures
    }
  }, CRASH_TICK_MS);

  if (typeof game.timer.unref === "function") game.timer.unref();
  return sent;
}

// ==========================================
// START LIMBO (~limbo <bet> <target>)
// ==========================================

async function startLimbo(message, args = []) {
  const { getBalance, removeBalance, addBalance, formatExact } = getEco();
  const userId = message.author.id;
  const balance = getBalance(userId);
  const bet = parseBet(args[0], balance);
  const target =
    Math.floor(Number(String(args[1] || "").replace(/x$/i, "")) * 100) / 100;

  if (!bet || !Number.isFinite(target) || target < 1.01 || target > 1000) {
    return message.reply(
      `❌ Usage: \`~limbo <amount|all|half> <target 1.01-1000>\`\nExample: \`~limbo 500 2\` • Balance: **${formatExact(balance)}**`,
    );
  }
  if (balance < bet) {
    return message.reply(
      `❌ Itne paise nahi hain! Wallet: **${formatExact(balance)}**`,
    );
  }

  const deducted = removeBalance(userId, bet);
  if (!deducted.ok) {
    return message.reply(
      `❌ Balance kam hai. Wallet: **${formatExact(deducted.balance)}**`,
    );
  }

  const rolled = rollMultiplier(1000);
  const won = rolled >= target;
  const payout = won ? Math.floor(bet * target) : 0;
  if (won) addBalance(userId, payout);

  const history = pushUserHistory(userId, "limbo", rolled);
  const buf = renderLimboCard({
    rolled,
    target,
    won,
    amount: won ? payout : bet,
    history,
  });

  return message.reply({
    files: [{ attachment: buf, name: "limbo.png" }],
  });
}

// ==========================================
// CASINO BUTTON HANDLER
// ==========================================

async function handleCasinoInteraction(interaction) {
  if (!interaction.isButton()) return false;
  if (!interaction.customId.startsWith("casino_cashout:")) return false;

  const ownerId = interaction.customId.split(":")[1];
  const game = activeCrashGames.get(interaction.message.id);

  if (interaction.user.id !== ownerId) {
    await interaction.reply({
      content: "❌ Yeh aapki Crash game nahi hai!",
      flags: MessageFlags.Ephemeral,
    });
    return true;
  }

  if (!game || game.ended) {
    await interaction.reply({
      content: "❌ Yeh round khatam ho chuka hai.",
      flags: MessageFlags.Ephemeral,
    });
    return true;
  }

  game.ended = true;
  clearInterval(game.timer);
  activeCrashGames.delete(interaction.message.id);

  const cashMult = game.currentMult;
  const elapsedSec = (Date.now() - game.startTime) / 1000;
  const payout = Math.floor(game.bet * cashMult);
  const { addBalance } = getEco();
  addBalance(ownerId, payout);
  const newHist = pushUserHistory(ownerId, "crash", cashMult);

  const wonBuf = renderCrashCard({
    multiplier: cashMult,
    elapsedSec,
    status: "won",
    amount: payout,
    history: newHist,
  });

  await interaction.update({
    attachments: [],
    files: [{ attachment: wonBuf, name: "crash.png" }],
    components: [crashButton(ownerId, cashMult, "won")],
  });
  return true;
}

module.exports = {
  startCrash,
  startLimbo,
  handleCasinoInteraction,
};
