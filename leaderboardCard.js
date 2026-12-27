"use strict";

const { createCanvas } = require("canvas");
const { ActionRowBuilder, ButtonBuilder, ButtonStyle } = require("discord.js");
const { encodePng, loadCachedImage } = require("./cardImageUtils");

const WIDTH = 755;
const HEIGHT = 876;
const SCALE = WIDTH / 1155;
const PER_PAGE = 5;

function readableName(value) {
  return String(value || "")
    .normalize("NFKD")
    .replace(/\u{1D51D}/gu, "Z")
    .replace(/\u2128/g, "Z")
    .replace(/\u2727/g, "*");
}

function roundedRect(ctx, x, y, w, h, r, color) {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
  ctx.fill();
}

function drawMedal(ctx, x, y, rank) {
  const colors = {
    1: "#FFD700",
    2: "#D9DDE5",
    3: "#D88935",
  };

  if (rank > 3) {
    ctx.fillStyle = "#9A8BAA";
    ctx.font = "bold 25px Arial";
    ctx.textAlign = "center";
    ctx.fillText(String(rank), x, y + 8);
    return;
  }

  const color = colors[rank];

  // Medal ribbons
  ctx.fillStyle = "#D92738";
  ctx.beginPath();
  ctx.moveTo(x - 13, y + 18);
  ctx.lineTo(x - 5, y + 38);
  ctx.lineTo(x + 1, y + 31);
  ctx.lineTo(x + 7, y + 38);
  ctx.lineTo(x + 13, y + 18);
  ctx.closePath();
  ctx.fill();

  // Medal circle
  ctx.beginPath();
  ctx.arc(x, y, 23, 0, Math.PI * 2);
  ctx.fillStyle = color;
  ctx.fill();

  ctx.strokeStyle = "rgba(255,255,255,0.3)";
  ctx.lineWidth = 2;
  ctx.stroke();

  ctx.fillStyle = rank === 2 ? "#555" : "#fff";
  ctx.font = "bold 19px Arial";
  ctx.textAlign = "center";
  ctx.fillText(String(rank), x, y + 7);
}

function drawStar(ctx, x, y, size) {
  ctx.save();
  ctx.translate(x, y);
  ctx.fillStyle = "#FFFFFF";
  ctx.shadowColor = "#FFFFFF";
  ctx.shadowBlur = 9;

  ctx.beginPath();
  for (let i = 0; i < 8; i++) {
    const angle = (Math.PI / 4) * i;
    const radius = i % 2 === 0 ? size : size * 0.22;
    const px = Math.cos(angle) * radius;
    const py = Math.sin(angle) * radius;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function drawAvatar(ctx, avatar, x, y, size) {
  ctx.save();

  // Avatar outer ring
  ctx.beginPath();
  ctx.arc(x + size / 2, y + size / 2, size / 2 + 3, 0, Math.PI * 2);
  ctx.fillStyle = "#514064";
  ctx.fill();

  // Avatar clipping
  ctx.beginPath();
  ctx.arc(x + size / 2, y + size / 2, size / 2, 0, Math.PI * 2);
  ctx.clip();

  if (avatar) {
    ctx.drawImage(avatar, x, y, size, size);
  } else {
    ctx.fillStyle = "#514064";
    ctx.fillRect(x, y, size, size);

    ctx.fillStyle = "#FFFFFF";
    ctx.font = "bold 22px Arial";
    ctx.textAlign = "center";
    ctx.fillText("?", x + size / 2, y + size / 2 + 8);
  }

  ctx.restore();
}

async function loadAvatars(users) {
  return Promise.all(
    users.slice(0, PER_PAGE).map((user) => {
      if (!user || !user.avatarURL) return null;
      return loadCachedImage(user.avatarURL).catch(() => null);
    }),
  );
}

function drawSection(ctx, title, users, startY, avatars, startRank = 1) {
  ctx.textAlign = "left";
  ctx.fillStyle = "#82718F";
  ctx.font = "bold 15px Arial";
  ctx.fillText(title, 180, startY);

  const rowStart = startY + 70;
  if (users.length === 0) {
    ctx.fillStyle = "#AFA0BA";
    ctx.font = "18px Arial";
    ctx.fillText("No XP recorded yet", 302, rowStart + 9);
    return;
  }

  for (let i = 0; i < PER_PAGE; i++) {
    const user = users[i];
    const y = rowStart + i * 93;

    if (!user) continue;

    // Row separator
    if (i < PER_PAGE - 1) {
      ctx.beginPath();
      ctx.moveTo(135, y + 47);
      ctx.lineTo(1025, y + 47);
      ctx.strokeStyle = "rgba(255,255,255,0.055)";
      ctx.lineWidth = 1;
      ctx.stroke();
    }

    drawMedal(ctx, 155, y, startRank + i);
    drawAvatar(ctx, avatars[i], 220, y - 28, 55);

    ctx.textAlign = "left";
    ctx.fillStyle = "#FFFFFF";
    ctx.font = "bold 23px Arial";

    let username = readableName(user.username || "Unknown User");
    while (ctx.measureText(username).width > 565 && username.length > 8) {
      username = username.slice(0, -2) + "...";
    }
    ctx.fillText(username, 302, y + 9);

    ctx.textAlign = "right";
    ctx.fillStyle = "#FFFFFF";
    ctx.font = "bold 23px Arial";
    ctx.fillText(`Lvl ${user.level ?? 0}`, 1025, y + 9);
  }
}

function createLeaderboardButtons(page = 1, totalPages = 1, ownerId = "") {
  const safeTotal = Math.max(1, Math.floor(Number(totalPages) || 1));
  const safePage = Math.max(
    1,
    Math.min(safeTotal, Math.floor(Number(page) || 1)),
  );
  const safeOwner = String(ownerId || "");

  return new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId(`lb_prev:${safePage}:${safeOwner}`)
      .setLabel("Previous")
      .setEmoji("◀️")
      .setStyle(ButtonStyle.Secondary)
      .setDisabled(safePage <= 1),
    new ButtonBuilder()
      .setCustomId(`lb_page:${safePage}:${safeOwner}`)
      .setLabel(`Page ${safePage} / ${safeTotal}`)
      .setStyle(ButtonStyle.Primary)
      .setDisabled(true),
    new ButtonBuilder()
      .setCustomId(`lb_next:${safePage}:${safeOwner}`)
      .setLabel("Next")
      .setEmoji("▶️")
      .setStyle(ButtonStyle.Secondary)
      .setDisabled(safePage >= safeTotal),
  );
}

async function createLeaderboardCard({
  textUsers = [],
  voiceUsers = [],
  page = 1,
  guildName = "Zenith",
  period = "All-Time",
} = {}) {
  const safePage = Math.max(1, Math.floor(Number(page) || 1));
  const startIndex = (safePage - 1) * PER_PAGE;
  const pageTextUsers = textUsers.slice(startIndex, startIndex + PER_PAGE);
  const pageVoiceUsers = voiceUsers.slice(startIndex, startIndex + PER_PAGE);

  const canvas = createCanvas(WIDTH, HEIGHT);
  const ctx = canvas.getContext("2d");

  // Purple diagonal background
  const bg = ctx.createLinearGradient(0, 0, WIDTH, HEIGHT);
  bg.addColorStop(0, "#310A48");
  bg.addColorStop(0.5, "#4C0752");
  bg.addColorStop(1, "#28063F");

  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, WIDTH, HEIGHT);

  ctx.scale(SCALE, SCALE);

  // Diagonal stripes
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 0, WIDTH / SCALE, HEIGHT / SCALE);
  ctx.clip();

  ctx.strokeStyle = "rgba(145, 35, 125, 0.20)";
  ctx.lineWidth = 75;

  for (let x = -900; x < 1500; x += 190) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x - 450, HEIGHT);
    ctx.stroke();
  }
  ctx.restore();

  // Main dark panel
  roundedRect(ctx, 64, 120, 1027, 1140, 28, "#210B32");

  // Golden border
  ctx.strokeStyle = "#D9AA71";
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.roundRect(64, 120, 1027, 1140, 28);
  ctx.stroke();

  // Title background
  const titleGradient = ctx.createLinearGradient(0, 0, 0, 70);
  titleGradient.addColorStop(0, "#E9449B");
  titleGradient.addColorStop(1, "#B51B70");

  roundedRect(ctx, 356, 61 / SCALE, 439, 67, 15, titleGradient);

  ctx.strokeStyle = "#F47BB9";
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.roundRect(356, 61 / SCALE, 439, 67, 15);
  ctx.stroke();

  // Title
  ctx.fillStyle = "#FFFFFF";
  ctx.font = "bold 37px Arial";
  ctx.textAlign = "center";
  ctx.fillText("LEADERBOARD", WIDTH / (2 * SCALE), 92 / SCALE);

  // Subtitle
  ctx.fillStyle = "#AFA0BA";
  ctx.font = "15px Arial";
  ctx.fillText(
    readableName(`${period} · Text & Voice · Page ${safePage} · ${guildName}`),
    WIDTH / (2 * SCALE),
    122 / SCALE,
    (WIDTH - 100) / SCALE,
  );

  // Decorative stars
  drawStar(ctx, 81, 135, 13);
  drawStar(ctx, 1074, 137, 23);
  drawStar(ctx, 80, 691, 19);
  drawStar(ctx, 1073, 1250, 15);

  const [textAvatars, voiceAvatars] = await Promise.all([
    loadAvatars(pageTextUsers),
    loadAvatars(pageVoiceUsers),
  ]);

  drawSection(
    ctx,
    "TEXT LEADERBOARD",
    pageTextUsers,
    222,
    textAvatars,
    startIndex + 1,
  );

  drawSection(
    ctx,
    "VOICE LEADERBOARD",
    pageVoiceUsers,
    770,
    voiceAvatars,
    startIndex + 1,
  );

  return encodePng(canvas);
}

module.exports = {
  createLeaderboardCard,
  createLeaderboardButtons,
  PER_PAGE,
};
