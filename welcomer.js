"use strict";

const fs = require("node:fs");
const path = require("node:path");
const { createCanvas, loadImage } = require("@napi-rs/canvas");
const {
  ActionRowBuilder,
  AttachmentBuilder,
  ButtonBuilder,
  ButtonStyle,
  EmbedBuilder,
} = require("discord.js");
const dashboardSync = require("./dashboardSync");

const CONFIG_FILE = path.join(__dirname, "welcomer-config.json");
const DEFAULT_MESSAGE = "👋 Welcome {user} to **{server}**!";
const ID_PATTERN = /^\d{15,22}$/;
const CARD_WIDTH = 1024;
const CARD_HEIGHT = 420;
let welcomeConfigCache = null;

function isRecord(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function readWelcomeConfigDatabase() {
  let stat;
  try {
    stat = fs.statSync(CONFIG_FILE);
  } catch (error) {
    if (error.code === "ENOENT") return {};
    throw error;
  }
  if (
    welcomeConfigCache &&
    welcomeConfigCache.modifiedAt === stat.mtimeMs &&
    welcomeConfigCache.size === stat.size
  ) {
    return welcomeConfigCache.database;
  }

  const raw = fs.readFileSync(CONFIG_FILE, "utf8").trim();
  const database = raw ? JSON.parse(raw) : {};
  if (!isRecord(database)) {
    throw new Error(
      "welcomer-config.json must contain an object keyed by guild ID.",
    );
  }
  welcomeConfigCache = {
    modifiedAt: stat.mtimeMs,
    size: stat.size,
    database,
  };
  return database;
}

function readGuildConfig(guildId) {
  const defaults = {
    enabled: true,
    channelId: null,
    message: DEFAULT_MESSAGE,
  };
  const database = readWelcomeConfigDatabase();
  const config = database[guildId];
  if (config === undefined) return defaults;
  if (
    !isRecord(config) ||
    typeof config.enabled !== "boolean" ||
    (config.channelId !== null &&
      (typeof config.channelId !== "string" ||
        !ID_PATTERN.test(config.channelId))) ||
    typeof config.message !== "string" ||
    !config.message.trim() ||
    config.message.length > 2000
  ) {
    throw new Error(`Welcomer config for guild ${guildId} is invalid.`);
  }

  return {
    enabled: config.enabled,
    channelId: config.channelId,
    message: config.message,
  };
}

function formatWelcomeMessage(template, member) {
  const replacements = {
    user: `<@${member.id}>`,
    "user.mention": `<@${member.id}>`,
    "user.name":
      member.displayName ||
      member.user?.globalName ||
      member.user?.username ||
      "Member",
    "user.avatar":
      member.user?.displayAvatarURL?.({ extension: "png", size: 256 }) || "",
    username: member.user?.username || member.displayName || "Member",
    server: member.guild.name,
    "server.name": member.guild.name,
    "server.icon":
      member.guild.iconURL?.({ extension: "png", size: 256 }) || "",
    membercount: String(member.guild.memberCount),
    ordinal: ordinal(member.guild.memberCount),
  };
  return String(template).replace(/\{([^{}]+)\}/g, (placeholder, key) => {
    const normalized = key.trim().toLowerCase();
    if (Object.prototype.hasOwnProperty.call(replacements, normalized)) {
      return replacements[normalized];
    }
    const channelMatch = /^channel:\s*#?(.+)$/i.exec(key);
    if (channelMatch) {
      const name = channelMatch[1].trim();
      const channel = member.guild.channels?.cache?.find(
        (candidate) => candidate.name?.toLowerCase() === name.toLowerCase(),
      );
      return channel ? `<#${channel.id}>` : `#${name}`;
    }
    const roleMatch = /^role:\s*@?(.+)$/i.exec(key);
    if (roleMatch) {
      const name = roleMatch[1].trim();
      const role = member.guild.roles?.cache?.find(
        (candidate) => candidate.name.toLowerCase() === name.toLowerCase(),
      );
      return role ? `<@&${role.id}>` : `@${name}`;
    }
    return placeholder;
  });
}

function ordinal(value) {
  const count = Number(value) || 0;
  const remainder100 = count % 100;
  if (remainder100 >= 11 && remainder100 <= 13) return `${count}th`;
  switch (count % 10) {
    case 1:
      return `${count}st`;
    case 2:
      return `${count}nd`;
    case 3:
      return `${count}rd`;
    default:
      return `${count}th`;
  }
}

function safeColor(value, fallback) {
  return /^#[\da-f]{6}$/i.test(String(value || "")) ? value : fallback;
}

function drawFallbackBackground(ctx) {
  ctx.save();
  ctx.strokeStyle = "rgba(168, 85, 247, 0.32)";
  ctx.lineWidth = 2;
  for (let offset = -280; offset < 620; offset += 46) {
    ctx.beginPath();
    ctx.moveTo(0, offset);
    ctx.lineTo(170, offset + 170);
    ctx.lineTo(0, offset + 340);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(CARD_WIDTH, offset);
    ctx.lineTo(CARD_WIDTH - 170, offset + 170);
    ctx.lineTo(CARD_WIDTH, offset + 340);
    ctx.stroke();
  }
  ctx.restore();
}

async function loadHttpsImage(url) {
  url = dashboardSync.resolveAssetUrl(url) || url;
  if (typeof url !== "string" || !url.trim()) return null;
  let parsed;
  try {
    parsed = new URL(url);
  } catch {
    return null;
  }
  if (parsed.protocol !== "https:" || !parsed.hostname) return null;

  const response = await fetch(parsed, {
    redirect: "error",
    signal: AbortSignal.timeout(8000),
  });
  if (
    !response.ok ||
    !/^image\/(?:png|jpe?g|webp|gif)$/i.test(
      response.headers.get("content-type") || "",
    )
  ) {
    throw new Error(
      "Configured welcome-card image is not a supported HTTPS image.",
    );
  }
  const bytes = Buffer.from(await response.arrayBuffer());
  if (!bytes.length || bytes.length > 8 * 1024 * 1024) {
    throw new Error("Configured welcome-card image exceeds the 8 MB limit.");
  }
  return loadImage(bytes);
}

async function renderWelcomeCard(member, cardConfig = {}) {
  const canvas = createCanvas(CARD_WIDTH, CARD_HEIGHT);
  const ctx = canvas.getContext("2d");
  let background;

  if (cardConfig.bgType === "image" && cardConfig.bgImageUrl) {
    try {
      background = await loadHttpsImage(cardConfig.bgImageUrl);
    } catch (error) {
      console.warn(
        "[Welcomer] Configured background could not be loaded:",
        error.message,
      );
    }
  }
  if (background) {
    const scale = Math.max(
      CARD_WIDTH / background.width,
      CARD_HEIGHT / background.height,
    );
    const width = background.width * scale;
    const height = background.height * scale;
    ctx.drawImage(
      background,
      (CARD_WIDTH - width) / 2,
      (CARD_HEIGHT - height) / 2,
      width,
      height,
    );
    ctx.fillStyle = "rgba(17, 13, 27, 0.42)";
    ctx.fillRect(0, 0, CARD_WIDTH, CARD_HEIGHT);
  } else if (cardConfig.bgType === "gradient") {
    const gradient = ctx.createLinearGradient(0, 0, CARD_WIDTH, CARD_HEIGHT);
    gradient.addColorStop(0, safeColor(cardConfig.bgColor1, "#110d1b"));
    gradient.addColorStop(1, safeColor(cardConfig.bgColor2, "#26103d"));
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, CARD_WIDTH, CARD_HEIGHT);
  } else {
    ctx.fillStyle = safeColor(cardConfig.bgColor1, "#110d1b");
    ctx.fillRect(0, 0, CARD_WIDTH, CARD_HEIGHT);
  }
  drawFallbackBackground(ctx);

  if (cardConfig.showAvatar !== false) {
    try {
      const avatar = await loadHttpsImage(
        member.user.displayAvatarURL({ extension: "png", size: 256 }),
      );
      const size = Math.max(
        72,
        Math.min(196, Number(cardConfig.avatarSize) || 144),
      );
      const x = (CARD_WIDTH - size) / 2;
      const y = 52;
      const shape = cardConfig.avatarShape;
      ctx.save();
      ctx.shadowColor = safeColor(cardConfig.glowColor, "#a855f7");
      ctx.shadowBlur = 28;
      ctx.beginPath();
      if (shape === "square") {
        ctx.rect(x, y, size, size);
      } else if (shape === "rounded") {
        ctx.roundRect(x, y, size, size, 22);
      } else {
        ctx.arc(CARD_WIDTH / 2, y + size / 2, size / 2, 0, Math.PI * 2);
      }
      ctx.clip();
      ctx.drawImage(avatar, x, y, size, size);
      ctx.restore();

      ctx.beginPath();
      ctx.arc(CARD_WIDTH / 2, y + size / 2, size / 2 + 5, 0, Math.PI * 2);
      ctx.strokeStyle = safeColor(cardConfig.glowColor, "#a855f7");
      ctx.lineWidth = 4;
      ctx.shadowColor = ctx.strokeStyle;
      ctx.shadowBlur = 14;
      ctx.stroke();
      ctx.shadowBlur = 0;
    } catch (error) {
      console.warn(
        `[Welcomer] Member avatar could not be rendered: ${error.message}`,
      );
    }
  }

  const replacements = (text) => formatWelcomeMessage(text, member);
  const lines = [
    {
      config: cardConfig.line1 || {},
      fallback: "{username}",
      y: 272,
      size: 44,
      weight: 700,
    },
    {
      config: cardConfig.line2 || {},
      fallback: "Welcome to the server!",
      y: 326,
      size: 29,
      weight: 500,
    },
    {
      config: cardConfig.line3 || {},
      fallback: "{ordinal} member!",
      y: 369,
      size: 23,
      weight: 500,
    },
  ];
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  for (const line of lines) {
    const text = replacements(line.config.text || line.fallback);
    const size = Math.max(
      14,
      Math.min(64, Number(line.config.size) || line.size),
    );
    ctx.font = `${line.weight === 700 ? "700" : "500"} ${size}px Arial`;
    ctx.fillStyle = safeColor(line.config.color, "#ffffff");
    ctx.shadowColor = "rgba(0, 0, 0, 0.55)";
    ctx.shadowBlur = 5;
    ctx.fillText(text, CARD_WIDTH / 2, line.y, CARD_WIDTH - 80);
  }
  return canvas.toBuffer("image/png");
}

function getDashboardWelcomeConfig(config, kind = "welcome") {
  const welcomer = config?.welcomer;
  if (!welcomer) return null;
  const isWelcome = kind === "welcome";
  const messageType = welcomer[`${kind}MessageType`] || "simple";
  const templateId = welcomer[`${kind}TemplateId`];
  const template = (config.savedTemplates || []).find(
    (item) => item.id === templateId,
  );
  const simpleMessage = welcomer[isWelcome ? "welcomeMessage" : "leaveMessage"];
  const templateMessage = template?.draft?.content;
  const message =
    messageType === "template"
      ? templateMessage || simpleMessage || DEFAULT_MESSAGE
      : messageType === "both"
        ? [simpleMessage, templateMessage].filter(Boolean).join("\n")
        : simpleMessage || DEFAULT_MESSAGE;
  const dmType = welcomer[`${kind}DmType`] || "simple";
  const dmTemplateId = welcomer[`${kind}DmTemplateId`];
  const dmTemplate = (config.savedTemplates || []).find(
    (item) => item.id === dmTemplateId,
  );
  const dmTemplateMessage =
    dmTemplate?.draft?.content || dmTemplate?.draft?.description || "";
  const simpleDmMessage = welcomer[`${kind}DmText`] || "";
  const dmMessage =
    dmType === "template"
      ? dmTemplateMessage || simpleDmMessage
      : dmType === "both"
        ? [simpleDmMessage, dmTemplateMessage].filter(Boolean).join("\n")
        : simpleDmMessage;
  const channelIds = welcomer[
    isWelcome ? "welcomeChannelIds" : "leaveChannelIds"
  ];
  const legacyChannelId =
    welcomer[isWelcome ? "welcomeChannelId" : "leaveChannelId"];
  return {
    enabled: welcomer[isWelcome ? "welcomeEnabled" : "leaveEnabled"] === true,
    channelIds: Array.isArray(channelIds)
      ? [...new Set(channelIds.map(String).filter(Boolean))]
      : legacyChannelId
        ? [String(legacyChannelId)]
        : [],
    channelId: legacyChannelId || channelIds?.[0] || null,
    message,
    title: isWelcome ? welcomer.welcomeTitle : "",
    color: welcomer.welcomeColor,
    draft: template?.draft || config.messageBuilder || {},
    card: isWelcome
      ? template?.draft?.welcomeCard || config.messageBuilder?.welcomeCard || {}
      : {},
    bannerEnabled:
      isWelcome &&
      template?.draft?.welcomeBannerEnabled !== false &&
      config.messageBuilder?.welcomeBannerEnabled !== false,
    delaySec:
      Number(welcomer[isWelcome ? "welcomeDelaySec" : "leaveDelaySec"]) || 0,
    deleteAfterSec:
      Number(
        welcomer[isWelcome ? "welcomeDeleteAfterSec" : "leaveDeleteAfterSec"],
      ) || 0,
    dmEnabled: welcomer[`${kind}DmEnabled`] === true,
    dmMessage,
    dmDelaySec: Number(welcomer[`${kind}DmDelaySec`]) || 0,
    dmDeleteAfterSec: Number(welcomer[`${kind}DmDeleteAfterSec`]) || 0,
  };
}

function waitSeconds(seconds) {
  const delay = Math.max(0, Math.min(3600, Number(seconds) || 0));
  return delay
    ? new Promise((resolve) => setTimeout(resolve, delay * 1000))
    : Promise.resolve();
}

function deleteLater(message, seconds, label) {
  const delay = Math.max(0, Math.min(86400, Number(seconds) || 0));
  if (!delay) return;
  const timer = setTimeout(() => {
    message.delete().catch((error) => {
      if (error.code !== 10008) {
        console.error(`[Welcomer] Could not delete the ${label} message:`, error);
      }
    });
  }, delay * 1000);
  timer.unref?.();
}

function buildWelcomeButtons(buttons, member) {
  const validButtons = (Array.isArray(buttons) ? buttons : [])
    .filter((button) => {
      try {
        const url = new URL(button?.url);
        return Boolean(
          button?.label && url.protocol === "https:" && url.hostname,
        );
      } catch {
        return false;
      }
    })
    .slice(0, 25);
  const rows = [];
  for (let index = 0; index < validButtons.length; index += 5) {
    const row = new ActionRowBuilder();
    for (const button of validButtons.slice(index, index + 5)) {
      row.addComponents(
        new ButtonBuilder()
          .setLabel(formatWelcomeMessage(button.label, member).slice(0, 80))
          .setStyle(ButtonStyle.Link)
          .setURL(button.url),
      );
    }
    rows.push(row);
  }
  return rows;
}

async function sendWelcome(member) {
  try {
    if (
      dashboardSync.isEnabled() &&
      !dashboardSync.getCachedGuildConfig(member.guild.id)
    ) {
      await dashboardSync.refreshGuild(member.guild.id);
    }
    const live = getDashboardWelcomeConfig(
      dashboardSync.getCachedGuildConfig(member.guild.id),
    );
    const config = live || readGuildConfig(member.guild.id);
    if (!config.enabled) return;

    const channels = config.channelIds?.length
      ? config.channelIds
          .map((channelId) => member.guild.channels.cache.get(channelId))
          .filter(Boolean)
      : [member.guild.systemChannel].filter(Boolean);
    const validChannels = channels.filter(
      (channel) =>
        channel?.isTextBased?.() && typeof channel.send === "function",
    );
    if (validChannels.length === 0) {
      console.warn(
        `[Welcomer] No valid welcome text channel is available for guild ${member.guild.id}.`,
      );
    }
    await waitSeconds(config.delaySec);

    const draft = config.draft || {};
    const embed = new EmbedBuilder()
      .setColor(safeColor(config.color || draft.color, "#a855f7"))
      .setTitle(
        formatWelcomeMessage(config.title || draft.title || "", member) ||
          "Welcome!",
      )
      .setDescription(
        formatWelcomeMessage(draft.description || config.message, member).slice(
          0,
          4000,
        ),
      );
    const files = [];
    if (config.bannerEnabled !== false) {
      const buffer = await renderWelcomeCard(member, config.card);
      files.push(new AttachmentBuilder(buffer, { name: "welcome-card.png" }));
      embed.setImage("attachment://welcome-card.png");
    }
    if (draft.thumbnailUrl) {
      const thumbnail = formatWelcomeMessage(draft.thumbnailUrl, member);
      if (/^https:\/\//i.test(thumbnail)) embed.setThumbnail(thumbnail);
    }
    const payload = {
      content: formatWelcomeMessage(config.message, member),
      embeds: [embed],
      components: buildWelcomeButtons(draft.buttons, member),
      files,
      allowedMentions: {
        parse: [],
        users: [member.id],
        roles: [],
      },
    };
    for (const channel of validChannels) {
      const sent = await channel.send(payload);
      deleteLater(sent, config.deleteAfterSec, "welcome");
    }

    if (config.dmEnabled && config.dmMessage) {
      try {
        await waitSeconds(config.dmDelaySec);
        const sent = await member.send({
          content: formatWelcomeMessage(config.dmMessage, member),
          allowedMentions: { parse: [], users: [member.id], roles: [] },
        });
        deleteLater(sent, config.dmDeleteAfterSec, "welcome DM");
      } catch (error) {
        console.error(
          `[Welcomer] Could not send welcome DM to ${member.id}:`,
          error,
        );
      }
    }
  } catch (error) {
    console.error(
      `[Welcomer] Could not send welcome message: ${error.message}`,
    );
    throw error;
  }
}

async function sendLeave(member) {
  try {
    if (
      dashboardSync.isEnabled() &&
      !dashboardSync.getCachedGuildConfig(member.guild.id)
    ) {
      await dashboardSync.refreshGuild(member.guild.id);
    }
    const config = getDashboardWelcomeConfig(
      dashboardSync.getCachedGuildConfig(member.guild.id),
      "leave",
    );
    if (!config?.enabled) return;

    const channels = config.channelIds?.length
      ? config.channelIds
          .map((channelId) => member.guild.channels.cache.get(channelId))
          .filter(Boolean)
      : [member.guild.systemChannel].filter(Boolean);
    const validChannels = channels.filter(
      (channel) =>
        channel?.isTextBased?.() && typeof channel.send === "function",
    );
    if (validChannels.length === 0) {
      console.warn(
        `[Welcomer] No valid leave text channel is available for guild ${member.guild.id}.`,
      );
    }
    await waitSeconds(config.delaySec);

    const content = formatWelcomeMessage(config.message, member);
    for (const channel of validChannels) {
      const sent = await channel.send({
        content,
        allowedMentions: { parse: [], users: [], roles: [] },
      });
      deleteLater(sent, config.deleteAfterSec, "leave");
    }

    if (config.dmEnabled && config.dmMessage) {
      try {
        await waitSeconds(config.dmDelaySec);
        const sent = await member.send({
          content: formatWelcomeMessage(config.dmMessage, member),
          allowedMentions: { parse: [], users: [], roles: [] },
        });
        deleteLater(sent, config.dmDeleteAfterSec, "leave DM");
      } catch (error) {
        console.error(
          `[Welcomer] Could not send leave DM to ${member.id}:`,
          error,
        );
      }
    }
  } catch (error) {
    console.error(`[Welcomer] Could not send leave message: ${error.message}`);
  }
}

module.exports = {
  DEFAULT_MESSAGE,
  formatWelcomeMessage,
  ordinal,
  renderWelcomeCard,
  sendLeave,
  sendWelcome,
};
