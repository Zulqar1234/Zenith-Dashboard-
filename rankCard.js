const { createCanvas } = require("canvas");
const { encodePng, loadCachedImage } = require("./cardImageUtils");

const WIDTH = 900;
const HEIGHT = 320;

function getAvatarDecorationUrl(user, member) {
  try {
    // Prefer direct static PNG preset URL (works with animated decorations in node-canvas)
    const asset =
      member?.avatarDecorationData?.asset || user?.avatarDecorationData?.asset;
    if (asset) {
      return `https://cdn.discordapp.com/avatar-decoration-presets/${asset}.png?size=256&passthrough=false`;
    }
    const raw =
      (member && typeof member.avatarDecorationURL === "function"
        ? member.avatarDecorationURL({ size: 256 })
        : null) ||
      (user && typeof user.avatarDecorationURL === "function"
        ? user.avatarDecorationURL({ size: 256 })
        : null);
    if (raw) {
      return raw.includes("?")
        ? `${raw}&passthrough=false`
        : `${raw}?size=256&passthrough=false`;
    }
  } catch (err) {
    console.error("[RankCard] Decoration URL error:", err.message);
  }
  return null;
}

async function createRankCard({
  user,
  member = null,
  textXP = 0,
  textRequiredXP = 100,
  textLevel = 0,
  textMaxLevel = false,
  textRank = 1,
  voiceXP = 0,
  voiceRequiredXP = 100,
  voiceLevel = 0,
  voiceMaxLevel = false,
  voiceRank = 1,
  wallpaperPath = null,
}) {
  if (!user) {
    throw new Error("Rank card requires a Discord user.");
  }

  const canvas = createCanvas(WIDTH, HEIGHT);
  const ctx = canvas.getContext("2d");

  const avatarURL =
    member && typeof member.displayAvatarURL === "function"
      ? member.displayAvatarURL({ extension: "png", size: 256 })
      : user.displayAvatarURL({ extension: "png", size: 256 });

  const decorationURL = getAvatarDecorationUrl(user, member);

  const wallpaperPromise = wallpaperPath
    ? loadCachedImage(wallpaperPath).catch((error) => {
        console.error(
          `Rank card wallpaper failed to load; using the default background: ${wallpaperPath}`,
          error,
        );
        return null;
      })
    : Promise.resolve(null);

  const decorationPromise = decorationURL
    ? loadCachedImage(decorationURL).catch((err) => {
        console.error(
          "[RankCard] Decoration load failed:",
          decorationURL,
          err.message,
        );
        return null;
      })
    : Promise.resolve(null);

  const [wallpaper, avatar, decoration] = await Promise.all([
    wallpaperPromise,
    loadCachedImage(avatarURL),
    decorationPromise,
  ]);

  if (wallpaper) {
    const scale = Math.max(WIDTH / wallpaper.width, HEIGHT / wallpaper.height);
    const drawWidth = wallpaper.width * scale;
    const drawHeight = wallpaper.height * scale;
    ctx.drawImage(
      wallpaper,
      (WIDTH - drawWidth) / 2,
      (HEIGHT - drawHeight) / 2,
      drawWidth,
      drawHeight,
    );
    ctx.fillStyle = "rgba(5, 6, 12, 0.42)";
  } else {
    ctx.fillStyle = "#090a0f";
  }
  ctx.fillRect(0, 0, WIDTH, HEIGHT);

  // Avatar circle — 100% proportional match to reference card (550x196 -> 900x320)
  const avatarCenterX = 92;
  const avatarCenterY = 160;
  const avatarSize = 116;

  // Subtle white-silver ring behind avatar (matches reference look)
  ctx.save();
  ctx.beginPath();
  ctx.arc(avatarCenterX, avatarCenterY, avatarSize / 2 + 2.5, 0, Math.PI * 2);
  ctx.fillStyle = "rgba(255, 255, 255, 0.85)";
  ctx.fill();
  ctx.restore();

  ctx.save();
  ctx.beginPath();
  ctx.arc(avatarCenterX, avatarCenterY, avatarSize / 2, 0, Math.PI * 2);
  ctx.clip();
  ctx.drawImage(
    avatar,
    avatarCenterX - avatarSize / 2,
    avatarCenterY - avatarSize / 2,
    avatarSize,
    avatarSize,
  );
  ctx.restore();

  // Draw Discord Avatar Decoration (cat ears hood, frames, etc.) ON TOP outside clip
  if (decoration) {
    const decoSize = Math.round(avatarSize * 1.28); // Exact hood fit with clean margin
    ctx.drawImage(
      decoration,
      avatarCenterX - decoSize / 2,
      avatarCenterY - decoSize / 2,
      decoSize,
      decoSize,
    );
  }

  // Preserve exact original display name & fancy Unicode fonts (removed NFKD stripping!)
  const displayName =
    member?.displayName || user.globalName || user.displayName || user.username;

  ctx.fillStyle = "#ffffff";
  ctx.font = "bold 31px 'Segoe UI Symbol', 'Cambria Math', 'Georgia', serif";
  const sparkleIndex = displayName.indexOf("✧");
  if (sparkleIndex === -1) {
    ctx.fillText(displayName, 174, 47);
  } else {
    const prefix = displayName.slice(0, sparkleIndex).trimEnd();
    const suffix = displayName.slice(sparkleIndex + 1).trimStart();
    ctx.fillText(prefix, 174, 47);

    const centerX = 174 + ctx.measureText(prefix).width + 11;
    const centerY = 36;
    ctx.beginPath();
    ctx.moveTo(centerX, centerY - 7);
    ctx.lineTo(centerX + 2, centerY - 2);
    ctx.lineTo(centerX + 7, centerY);
    ctx.lineTo(centerX + 2, centerY + 2);
    ctx.lineTo(centerX, centerY + 7);
    ctx.lineTo(centerX - 2, centerY + 2);
    ctx.lineTo(centerX - 7, centerY);
    ctx.lineTo(centerX - 2, centerY - 2);
    ctx.closePath();
    ctx.fill();

    ctx.fillText(suffix, centerX + 14, 47);
  }

  ctx.fillStyle = "#9999a8";
  ctx.font = "20px Arial";
  ctx.fillText(`@${user.username}`, 174, 72);

  function drawProgress(x, y, width, xp, required, color, isMaxLevel) {
    const safeRequired = Math.max(1, Number(required) || 1);
    const safeXP = Math.max(0, Number(xp) || 0);
    const progress = isMaxLevel ? 1 : Math.min(safeXP / safeRequired, 1);
    const height = 20;
    const indicatorX = Math.max(
      x + height / 2,
      Math.min(x + width - height / 2, x + width * progress),
    );

    ctx.fillStyle = "#29292d";
    ctx.beginPath();
    ctx.roundRect(x, y, width, height, height / 2);
    ctx.fill();

    if (progress > 0) {
      const gradient = ctx.createLinearGradient(x, y, indicatorX, y);
      gradient.addColorStop(0, color);
      gradient.addColorStop(1, "#b8a5ff");
      ctx.fillStyle = gradient;
      ctx.beginPath();
      ctx.roundRect(x, y, indicatorX - x, height, height / 2);
      ctx.fill();
    }

    ctx.save();
    ctx.shadowColor = color;
    ctx.shadowBlur = 9;
    ctx.beginPath();
    ctx.arc(indicatorX, y + height / 2, height / 2 - 1, 0, Math.PI * 2);
    ctx.fillStyle = "#ffffff";
    ctx.fill();
    ctx.restore();
  }

  const barX = 174;
  const barWidth = 696;

  ctx.fillStyle = "#c5c5c9";
  ctx.font = "bold 17px Arial";
  ctx.fillText("TEXT", barX, 102);

  ctx.textAlign = "right";
  ctx.fillStyle = "#ffffff";
  ctx.font = "bold 23px Arial";
  ctx.fillText(`LVL ${textLevel}`, barX + barWidth, 104);
  ctx.textAlign = "left";

  drawProgress(
    barX,
    110,
    barWidth,
    textXP,
    textRequiredXP,
    "#5865f2",
    textMaxLevel,
  );

  ctx.fillStyle = "#ffffff";
  ctx.font = "bold 15px Arial";
  ctx.fillText(`Rank #${textRank}`, barX, 140);

  ctx.textAlign = "right";
  ctx.fillStyle = "#929298";
  ctx.font = "16px Arial";
  ctx.fillText(
    textMaxLevel ? "MAX LEVEL" : `${textXP} / ${textRequiredXP} XP`,
    barX + barWidth,
    149,
  );
  ctx.textAlign = "left";

  ctx.fillStyle = "#c5c5c9";
  ctx.font = "bold 17px Arial";
  ctx.fillText("VOICE", barX, 202);

  ctx.textAlign = "right";
  ctx.fillStyle = "#ffffff";
  ctx.font = "bold 23px Arial";
  ctx.fillText(`LVL ${voiceLevel}`, barX + barWidth, 204);
  ctx.textAlign = "left";

  drawProgress(
    barX,
    210,
    barWidth,
    voiceXP,
    voiceRequiredXP,
    "#35c98b",
    voiceMaxLevel,
  );

  ctx.fillStyle = "#ffffff";
  ctx.font = "bold 15px Arial";
  ctx.fillText(`Rank #${voiceRank}`, barX, 240);

  ctx.textAlign = "right";
  ctx.fillStyle = "#929298";
  ctx.font = "16px Arial";
  ctx.fillText(
    voiceMaxLevel ? "MAX LEVEL" : `${voiceXP} / ${voiceRequiredXP} XP`,
    barX + barWidth,
    249,
  );
  ctx.textAlign = "left";

  return encodePng(canvas);
}

module.exports = { createRankCard };
