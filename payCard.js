"use strict";

const { createCanvas, loadImage } = require("@napi-rs/canvas");

function formatMoney(amount) {
  const num = Math.max(0, Math.floor(Number(amount) || 0));
  return `$${num.toLocaleString("en-US")}`;
}

function generateTxnId() {
  return String(Math.floor(1000000000 + Math.random() * 9000000000));
}

async function createPayCard({
  amount,
  fromUsername,
  toUsername,
  txnId = null,
  seconds = null,
  remarks = "NO REMARKS",
}) {
  const width = 520;
  const height = 720;
  const canvas = createCanvas(width, height);
  const ctx = canvas.getContext("2d");

  // Background white
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, width, height);

  // ========== GREEN HEADER ==========
  ctx.fillStyle = "#16a34a";
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(width, 0);
  ctx.lineTo(width, 280);
  ctx.quadraticCurveTo(width / 2, 320, 0, 280);
  ctx.closePath();
  ctx.fill();

  // Title
  ctx.fillStyle = "#ffffff";
  ctx.font = "bold 18px sans-serif";
  ctx.textAlign = "center";
  ctx.fillText("SPS - Snitch's Payment Service", width / 2, 50);

  // White circle with check
  ctx.fillStyle = "#ffffff";
  ctx.beginPath();
  ctx.arc(width / 2, 120, 38, 0, Math.PI * 2);
  ctx.fill();

  // Green checkmark
  ctx.strokeStyle = "#16a34a";
  ctx.lineWidth = 6;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.beginPath();
  ctx.moveTo(width / 2 - 16, 120);
  ctx.lineTo(width / 2 - 4, 132);
  ctx.lineTo(width / 2 + 18, 108);
  ctx.stroke();

  // Paid text
  ctx.fillStyle = "#ffffff";
  ctx.font = "600 20px sans-serif";
  ctx.fillText("Paid", width / 2, 180);

  // Amount
  ctx.font = "bold 48px sans-serif";
  ctx.fillText(formatMoney(amount), width / 2, 240);

  // ========== PAID IN X SECONDS BADGE ==========
  const badgeText = `⚡ Paid in ${(seconds || Math.random() * 1.5 + 0.4).toFixed(2)} Seconds`;
  ctx.font = "600 14px sans-serif";
  const badgeWidth = ctx.measureText(badgeText).width + 36;
  const badgeX = (width - badgeWidth) / 2;
  const badgeY = 300;

  ctx.fillStyle = "#16a34a";
  roundRect(ctx, badgeX, badgeY, badgeWidth, 32, 16);
  ctx.fill();

  ctx.fillStyle = "#ffffff";
  ctx.textAlign = "center";
  ctx.fillText(badgeText, width / 2, badgeY + 21);

  // ========== DETAILS SECTION ==========
  let y = 370;
  const leftX = 40;
  const rightX = width - 40;

  function drawField(label, value, x, align = "left") {
    ctx.fillStyle = "#9ca3af";
    ctx.font = "13px sans-serif";
    ctx.textAlign = align;
    ctx.fillText(label, x, y);

    ctx.fillStyle = "#111827";
    ctx.font = "600 16px sans-serif";
    ctx.fillText(value, x, y + 24);
  }

  // Banking Name (full width)
  drawField("Banking Name", "Reserved Bank Of Snitch (RBS)", leftX, "left");
  y += 70;

  // Transaction ID + Date
  const now = new Date();
  const dateStr = now
    .toLocaleDateString("en-GB", {
      day: "2-digit",
      month: "short",
      year: "2-digit",
    })
    .replace(/ /g, " ");
  const timeStr = now.toLocaleTimeString("en-US", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
  });

  drawField("Transaction ID", txnId || generateTxnId(), leftX, "left");
  drawField(
    "Date & Time(GMT +5:30)",
    `${dateStr}, ${timeStr}`,
    rightX,
    "right",
  );
  y += 70;

  // To + From
  drawField("To", toUsername.toLowerCase(), leftX, "left");
  drawField("From", fromUsername.toLowerCase(), rightX, "right");
  y += 70;

  // Remarks + Payment instrument
  drawField("Remarks", remarks, leftX, "left");
  drawField("Payment instrument", "Snitch Wallet", rightX, "right");

  // ========== FOOTER ==========
  ctx.fillStyle = "#9ca3af";
  ctx.font = "12px sans-serif";
  ctx.textAlign = "center";
  ctx.fillText("SPS SECURE TRANSACTION • SNITCH", width / 2, height - 30);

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

module.exports = { createPayCard, generateTxnId };
