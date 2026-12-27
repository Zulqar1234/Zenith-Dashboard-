"use strict";

const { createCanvas, loadImage, registerFont } = require("@napi-rs/canvas");
const path = require("node:path");

// Optional: agar aapke paas custom font hai to register kar sakte ho
// registerFont(path.join(__dirname, "fonts", "Inter-Bold.ttf"), { family: "Inter" });

function formatMoney(amount) {
  const num = Math.max(0, Math.floor(Number(amount) || 0));
  if (num >= 1_000_000_000) return `$${(num / 1_000_000_000).toFixed(1)}B`;
  if (num >= 1_000_000) return `$${(num / 1_000_000).toFixed(1)}M`;
  if (num >= 1_000) return `$${(num / 1_000).toFixed(1)}K`;
  return `$${num.toLocaleString("en-US")}`;
}

async function createEcoTopCard({
  topUsers = [],
  requester = null,
  requesterRank = null,
}) {
  const width = 720;
  const height = 920;
  const canvas = createCanvas(width, height);
  const ctx = canvas.getContext("2d");

  // ========== BACKGROUND ==========
  const bg = ctx.createLinearGradient(0, 0, width, height);
  bg.addColorStop(0, "#3b0a6e");
  bg.addColorStop(0.5, "#2a0850");
  bg.addColorStop(1, "#1a0438");
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, width, height);

  // soft glow circles
  ctx.fillStyle = "rgba(168, 85, 247, 0.15)";
  ctx.beginPath();
  ctx.arc(100, 150, 180, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(620, 700, 220, 0, Math.PI * 2);
  ctx.fill();

  // ========== MAIN CARD ==========
  const cardX = 40;
  const cardY = 50;
  const cardW = width - 80;
  const cardH = height - 100;
  const radius = 28;

  // card shadow
  ctx.shadowColor = "rgba(0,0,0,0.5)";
  ctx.shadowBlur = 30;
  ctx.shadowOffsetY = 10;

  // card background
  ctx.fillStyle = "#1e0b3a";
  roundRect(ctx, cardX, cardY, cardW, cardH, radius);
  ctx.fill();

  // gold border
  ctx.shadowColor = "transparent";
  ctx.strokeStyle = "#e8b923";
  ctx.lineWidth = 3;
  roundRect(ctx, cardX, cardY, cardW, cardH, radius);
  ctx.stroke();

  // ========== MONEY TOP BANNER ==========
  const bannerW = 280;
  const bannerH = 48;
  const bannerX = (width - bannerW) / 2;
  const bannerY = cardY - 10;

  // banner shadow
  ctx.shadowColor = "rgba(236, 72, 153, 0.5)";
  ctx.shadowBlur = 15;

  ctx.fillStyle = "#ec4899";
  roundRect(ctx, bannerX, bannerY, bannerW, bannerH, 16);
  ctx.fill();

  ctx.shadowColor = "transparent";

  // banner text
  ctx.fillStyle = "#ffffff";
  ctx.font = "bold 26px sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText("MONEY TOP", width / 2, bannerY + bannerH / 2);

  // ========== HEADER LABELS ==========
  ctx.fillStyle = "rgba(255,255,255,0.55)";
  ctx.font = "13px sans-serif";
  ctx.textAlign = "left";
  ctx.fillText("TOP PLAYERS", cardX + 35, cardY + 55);

  ctx.textAlign = "right";
  ctx.fillText("Wealthiest users", cardX + cardW - 35, cardY + 55);

  // divider line
  ctx.strokeStyle = "rgba(255,255,255,0.08)";
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(cardX + 30, cardY + 70);
  ctx.lineTo(cardX + cardW - 30, cardY + 70);
  ctx.stroke();

  // ========== TOP 10 LIST ==========
  const startY = cardY + 95;
  const rowH = 58;

  for (let i = 0; i < Math.min(10, topUsers.length); i++) {
    const user = topUsers[i];
    const y = startY + i * rowH;
    const rank = i + 1;

    // rank number / medal
    if (rank <= 3) {
      // medal circle
      const medalColors = ["#fbbf24", "#94a3b8", "#cd7f32"];
      const medalBg = ["#f59e0b", "#64748b", "#b45309"];

      ctx.fillStyle = medalBg[rank - 1];
      ctx.beginPath();
      ctx.arc(cardX + 48, y + 22, 18, 0, Math.PI * 2);
      ctx.fill();

      // ribbon effect (simple)
      ctx.fillStyle = medalColors[rank - 1];
      ctx.beginPath();
      ctx.moveTo(cardX + 38, y + 36);
      ctx.lineTo(cardX + 48, y + 48);
      ctx.lineTo(cardX + 58, y + 36);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = "#ffffff";
      ctx.font = "bold 15px sans-serif";
      ctx.textAlign = "center";
      ctx.fillText(String(rank), cardX + 48, y + 23);
    } else {
      ctx.fillStyle = "rgba(255,255,255,0.7)";
      ctx.font = "bold 16px sans-serif";
      ctx.textAlign = "center";
      ctx.fillText(String(rank), cardX + 48, y + 24);
    }

    // avatar circle
    const avX = cardX + 95;
    const avY = y + 22;
    const avR = 20;

    try {
      if (user.avatarURL) {
        const img = await loadImage(user.avatarURL);
        ctx.save();
        ctx.beginPath();
        ctx.arc(avX, avY, avR, 0, Math.PI * 2);
        ctx.closePath();
        ctx.clip();
        ctx.drawImage(img, avX - avR, avY - avR, avR * 2, avR * 2);
        ctx.restore();
      } else {
        // fallback
        ctx.fillStyle = "#4c1d95";
        ctx.beginPath();
        ctx.arc(avX, avY, avR, 0, Math.PI * 2);
        ctx.fill();
      }
    } catch {
      ctx.fillStyle = "#4c1d95";
      ctx.beginPath();
      ctx.arc(avX, avY, avR, 0, Math.PI * 2);
      ctx.fill();
    }

    // avatar border
    ctx.strokeStyle = "rgba(255,255,255,0.25)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(avX, avY, avR, 0, Math.PI * 2);
    ctx.stroke();

    // username
    ctx.fillStyle = "#ffffff";
    ctx.font = "600 16px sans-serif";
    ctx.textAlign = "left";
    const name =
      user.username.length > 18
        ? user.username.slice(0, 17) + "…"
        : user.username;
    ctx.fillText(name, cardX + 130, y + 25);

    // balance
    ctx.fillStyle = "#e9d5ff";
    ctx.font = "bold 16px sans-serif";
    ctx.textAlign = "right";
    ctx.fillText(formatMoney(user.balance), cardX + cardW - 35, y + 25);
  }

  // ========== YOUR RANKING SECTION ==========
  const yourY = cardY + cardH - 95;

  // separator
  ctx.strokeStyle = "rgba(255,255,255,0.1)";
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(cardX + 30, yourY - 20);
  ctx.lineTo(cardX + cardW - 30, yourY - 20);
  ctx.stroke();

  ctx.fillStyle = "rgba(255,255,255,0.5)";
  ctx.font = "12px sans-serif";
  ctx.textAlign = "left";
  ctx.fillText("YOUR RANKING", cardX + 35, yourY - 5);

  // your ranking box
  ctx.fillStyle = "rgba(88, 28, 135, 0.6)";
  roundRect(ctx, cardX + 25, yourY + 10, cardW - 50, 55, 14);
  ctx.fill();

  ctx.strokeStyle = "rgba(232, 185, 35, 0.4)";
  ctx.lineWidth = 1.5;
  roundRect(ctx, cardX + 25, yourY + 10, cardW - 50, 55, 14);
  ctx.stroke();

  if (requester) {
    // rank number
    ctx.fillStyle = "#f0abfc";
    ctx.font = "bold 18px sans-serif";
    ctx.textAlign = "center";
    ctx.fillText(String(requesterRank || "—"), cardX + 60, yourY + 40);

    // avatar
    const avX = cardX + 110;
    const avY = yourY + 37;
    const avR = 18;

    try {
      if (requester.avatarURL) {
        const img = await loadImage(requester.avatarURL);
        ctx.save();
        ctx.beginPath();
        ctx.arc(avX, avY, avR, 0, Math.PI * 2);
        ctx.closePath();
        ctx.clip();
        ctx.drawImage(img, avX - avR, avY - avR, avR * 2, avR * 2);
        ctx.restore();
      }
    } catch {}

    // name
    ctx.fillStyle = "#ffffff";
    ctx.font = "600 16px sans-serif";
    ctx.textAlign = "left";
    const reqName =
      requester.username.length > 18
        ? requester.username.slice(0, 17) + "…"
        : requester.username;
    ctx.fillText(reqName, cardX + 145, yourY + 40);

    // balance
    ctx.fillStyle = "#f0abfc";
    ctx.font = "bold 16px sans-serif";
    ctx.textAlign = "right";
    ctx.fillText(
      formatMoney(requester.balance),
      cardX + cardW - 50,
      yourY + 40,
    );
  }

  // small sparkles
  drawSparkle(ctx, 70, 90, 8);
  drawSparkle(ctx, width - 70, 90, 8);
  drawSparkle(ctx, 80, height - 80, 6);
  drawSparkle(ctx, width - 80, height - 80, 6);

  return canvas.toBuffer("image/png");
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

function drawSparkle(ctx, x, y, size) {
  ctx.fillStyle = "rgba(255, 255, 255, 0.7)";
  ctx.beginPath();
  ctx.moveTo(x, y - size);
  ctx.lineTo(x + size * 0.3, y - size * 0.3);
  ctx.lineTo(x + size, y);
  ctx.lineTo(x + size * 0.3, y + size * 0.3);
  ctx.lineTo(x, y + size);
  ctx.lineTo(x - size * 0.3, y + size * 0.3);
  ctx.lineTo(x - size, y);
  ctx.lineTo(x - size * 0.3, y - size * 0.3);
  ctx.closePath();
  ctx.fill();
}

module.exports = { createEcoTopCard };
