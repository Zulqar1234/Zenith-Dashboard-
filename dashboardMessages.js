"use strict";

const { createCanvas, loadImage } = require("@napi-rs/canvas");
const { EmbedBuilder, MessageFlags } = require("discord.js");
const { renderWelcomeCard } = require("./welcomer");

const MAX_COMPONENTS = 40;
const MAX_IMAGE_BYTES = 8 * 1024 * 1024;

function safeHttpsUrl(value) {
  if (typeof value !== "string" || !value.trim()) return null;
  try {
    const url = new URL(value);
    if (url.protocol !== "https:" || !url.hostname) return null;
    return url.toString();
  } catch {
    return null;
  }
}

function colorValue(value, fallback = 0x7c3aed) {
  const parsed = Number.parseInt(String(value || "").replace(/^#/, ""), 16);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function validateHttpsUrls(value, key = "") {
  if (!value || typeof value !== "object") {
    if (/url$/i.test(key) && value && !safeHttpsUrl(value)) {
      throw new TypeError(`${key} must be a valid HTTPS URL.`);
    }
    return;
  }
  if (Array.isArray(value)) {
    for (const entry of value) {
      if (key === "images" && entry && !safeHttpsUrl(entry)) {
        throw new TypeError("Image gallery URLs must use HTTPS.");
      }
      validateHttpsUrls(entry, key);
    }
    return;
  }
  for (const [childKey, childValue] of Object.entries(value)) {
    validateHttpsUrls(childValue, childKey);
  }
}

function variableText(value, guild, member) {
  const user = member?.user || member;
  const displayName =
    member?.displayName || user?.globalName || user?.username || "";
  return String(value || "")
    .replace(/\{user\.mention\}|\{user\}/gi, user?.id ? `<@${user.id}>` : "")
    .replace(/\{user\.name\}|\{username\}/gi, displayName)
    .replace(
      /\{user\.avatar\}/gi,
      user?.displayAvatarURL?.({ extension: "png" }) || "",
    )
    .replace(/\{server\.name\}|\{server\}/gi, guild?.name || "")
    .replace(/\{server\.icon\}/gi, guild?.iconURL?.() || "")
    .replace(/\{membercount\}/gi, String(guild?.memberCount || 0));
}

async function loadHttpsAsset(value) {
  const url = safeHttpsUrl(value);
  if (!url) return null;
  const response = await fetch(url, { signal: AbortSignal.timeout(8000) });
  if (!response.ok) throw new Error(`Image fetch failed (${response.status}).`);
  const contentType = response.headers.get("content-type") || "";
  const buffer = Buffer.from(await response.arrayBuffer());
  if (!contentType.startsWith("image/") || buffer.length > MAX_IMAGE_BYTES) {
    throw new Error("Image URL returned an unsupported or oversized asset.");
  }
  return loadImage(buffer);
}

function linkButton(button) {
  const url = safeHttpsUrl(button?.url);
  if (!url) return null;
  return {
    type: 2,
    style: 5,
    label: String(button.label || "Open link").slice(0, 80),
    url,
    ...(button.emoji
      ? { emoji: { name: String(button.emoji).slice(0, 32) } }
      : {}),
  };
}

function renderBlock(block, guild, member) {
  if (!block || typeof block !== "object") return null;
  const content = variableText(
    block.content || block.title || "",
    guild,
    member,
  );
  switch (block.type) {
    case "heading":
    case "text":
    case "banner":
      return content ? { type: 10, content: content.slice(0, 4000) } : null;
    case "divider":
    case "separator":
      return {
        type: 14,
        divider: true,
        spacing: block.spacing === "large" ? 2 : 1,
      };
    case "container": {
      const components = (Array.isArray(block.children) ? block.children : [])
        .map((child) => renderBlock(child, guild, member))
        .filter(Boolean)
        .slice(0, MAX_COMPONENTS);
      if (!components.length) return null;
      return {
        type: 17,
        components,
        ...(block.accentColor
          ? { accent_color: colorValue(block.accentColor) }
          : {}),
        ...(block.spoiler ? { spoiler: true } : {}),
      };
    }
    case "section": {
      const text = content
        ? { type: 10, content: content.slice(0, 4000) }
        : null;
      const button = (block.buttons || []).map(linkButton).find(Boolean);
      if (!text) return null;
      return {
        type: 9,
        components: [text],
        ...(button ? { accessory: button } : {}),
      };
    }
    case "media-gallery": {
      const urls = [
        ...(block.imageUrl ? [block.imageUrl] : []),
        ...(Array.isArray(block.images) ? block.images : []),
      ]
        .map(safeHttpsUrl)
        .filter(Boolean)
        .slice(0, 10);
      if (!urls.length) return null;
      return {
        type: 12,
        items: urls.map((url) => ({
          media: { url },
          ...(block.spoiler ? { spoiler: true } : {}),
        })),
      };
    }
    case "buttons": {
      const buttons = (Array.isArray(block.buttons) ? block.buttons : [])
        .map(linkButton)
        .filter(Boolean)
        .slice(0, 5);
      return buttons.length ? { type: 1, components: buttons } : null;
    }
    case "select-menu": {
      const options = (Array.isArray(block.options) ? block.options : [])
        .slice(0, 25)
        .map((option) => ({
          label: String(option.label || "Option").slice(0, 100),
          value: String(option.id || option.label || "option").slice(0, 100),
          ...(option.description
            ? { description: String(option.description).slice(0, 100) }
            : {}),
          ...(option.emoji
            ? { emoji: { name: String(option.emoji).slice(0, 32) } }
            : {}),
        }));
      if (!options.length) return null;
      return {
        type: 3,
        custom_id: `zenith-builder-${String(block.id || "select")
          .replace(/[^a-zA-Z0-9_-]/g, "")
          .slice(0, 80)}`,
        placeholder: String(block.placeholder || "Choose an option").slice(
          0,
          150,
        ),
        min_values: 1,
        max_values: 1,
        options,
      };
    }
    default:
      return null;
  }
}

async function renderVisualCanvas(draft, guild, member) {
  const config = draft.canvas || {};
  const width = Math.max(320, Math.min(1024, Number(config.width) || 1024));
  const height = Math.max(180, Math.min(1024, Number(config.height) || 420));
  const canvas = createCanvas(width, height);
  const context = canvas.getContext("2d");
  if (config.bgType === "image" && safeHttpsUrl(config.bgImageUrl)) {
    const image = await loadHttpsAsset(config.bgImageUrl);
    context.drawImage(image, 0, 0, width, height);
    context.fillStyle = "rgba(10, 8, 18, 0.45)";
    context.fillRect(0, 0, width, height);
  } else if (config.bgType === "gradient") {
    const gradient = context.createLinearGradient(0, 0, width, height);
    gradient.addColorStop(0, config.bgColor1 || "#110d1b");
    gradient.addColorStop(1, config.bgColor2 || "#24133d");
    context.fillStyle = gradient;
    context.fillRect(0, 0, width, height);
  } else {
    context.fillStyle = config.bgColor1 || "#110d1b";
    context.fillRect(0, 0, width, height);
  }

  const user = member?.user || member;
  if (config.showAvatar && user?.displayAvatarURL) {
    const avatarUrl = safeHttpsUrl(
      user.displayAvatarURL({ extension: "png", size: 256 }),
    );
    if (avatarUrl) {
      const avatar = await loadHttpsAsset(avatarUrl);
      const size = Math.max(
        48,
        Math.min(256, Number(config.avatarSize) || 128),
      );
      const x = Math.max(
        0,
        Math.min(width - size, Number(config.avatarX) || (width - size) / 2),
      );
      const y = Math.max(
        0,
        Math.min(height - size, Number(config.avatarY) || 40),
      );
      context.save();
      if (config.avatarShape === "circle") {
        context.beginPath();
        context.arc(x + size / 2, y + size / 2, size / 2, 0, Math.PI * 2);
        context.clip();
      }
      context.drawImage(avatar, x, y, size, size);
      context.restore();
    }
  }

  context.fillStyle = config.textColor || "#ffffff";
  context.textAlign = "center";
  context.font = "700 36px sans-serif";
  context.fillText(
    variableText(config.titleText || draft.title, guild, member),
    width / 2,
    height * 0.66,
    width - 48,
  );
  context.font = "500 22px sans-serif";
  context.fillText(
    variableText(config.subtitleText || draft.description, guild, member),
    width / 2,
    height * 0.78,
    width - 48,
  );
  context.font = "400 16px sans-serif";
  context.fillText(
    variableText(config.footerText || draft.footerText, guild, member),
    width / 2,
    height * 0.9,
    width - 48,
  );
  return canvas.toBuffer("image/png");
}

function buildEmbed(draft, guild, member) {
  const embed = new EmbedBuilder();
  if (draft.authorName) {
    embed.setAuthor({
      name: variableText(draft.authorName, guild, member).slice(0, 256),
      ...(safeHttpsUrl(draft.authorIconUrl || draft.authorAvatarUrl)
        ? {
            iconURL: safeHttpsUrl(draft.authorIconUrl || draft.authorAvatarUrl),
          }
        : {}),
    });
  }
  if (draft.title)
    embed.setTitle(variableText(draft.title, guild, member).slice(0, 256));
  if (safeHttpsUrl(draft.titleUrl)) embed.setURL(safeHttpsUrl(draft.titleUrl));
  if (draft.description) {
    embed.setDescription(
      variableText(draft.description, guild, member).slice(0, 4096),
    );
  }
  embed.setColor(colorValue(draft.color));
  if (draft.footerText) {
    embed.setFooter({
      text: variableText(draft.footerText, guild, member).slice(0, 2048),
      ...(safeHttpsUrl(draft.footerIconUrl)
        ? { iconURL: safeHttpsUrl(draft.footerIconUrl) }
        : {}),
    });
  }
  if (draft.includeTimestamp) embed.setTimestamp();
  if (safeHttpsUrl(draft.thumbnailUrl))
    embed.setThumbnail(safeHttpsUrl(draft.thumbnailUrl));
  if (safeHttpsUrl(draft.imageUrl))
    embed.setImage(safeHttpsUrl(draft.imageUrl));
  const fields = (Array.isArray(draft.fields) ? draft.fields : [])
    .filter((field) => field?.name && field?.value)
    .slice(0, 25)
    .map((field) => ({
      name: variableText(field.name, guild, member).slice(0, 256),
      value: variableText(field.value, guild, member).slice(0, 1024),
      inline: Boolean(field.inline),
    }));
  if (fields.length) embed.addFields(fields);
  return embed;
}

async function buildMessagePayload(
  draft,
  guild,
  member,
  allowMentions = false,
) {
  validateHttpsUrls(draft);
  const structure = draft.structureType || "embed";
  const payload = {
    allowedMentions: allowMentions
      ? { parse: ["users", "roles"] }
      : { parse: [] },
  };

  if (structure === "cv2") {
    const components = (Array.isArray(draft.cv2Blocks) ? draft.cv2Blocks : [])
      .map((block) => renderBlock(block, guild, member))
      .filter(Boolean)
      .slice(0, MAX_COMPONENTS);
    if (components.length === 0) {
      throw new Error("CV2 message contains no renderable components.");
    }
    payload.flags = MessageFlags.IsComponentsV2;
    payload.components = components;
    return payload;
  }

  if (structure === "canvas" || structure === "embed-canvas") {
    const buffer =
      structure === "embed-canvas"
        ? await renderWelcomeCard(member, draft.welcomeCard || {})
        : await renderVisualCanvas(draft, guild, member);
    const embed = buildEmbed(draft, guild, member);
    if (draft.welcomeBannerEnabled !== false || structure === "canvas") {
      payload.files = [{ attachment: buffer, name: "welcome-card.png" }];
      embed.setImage("attachment://welcome-card.png");
    }
    payload.embeds = [embed];
  } else {
    payload.embeds = [buildEmbed(draft, guild, member)];
  }

  const buttons = (Array.isArray(draft.buttons) ? draft.buttons : [])
    .map(linkButton)
    .filter(Boolean);
  if (buttons.length) {
    payload.components = [];
    for (let index = 0; index < buttons.length; index += 5) {
      payload.components.push({
        type: 1,
        components: buttons.slice(index, index + 5),
      });
    }
  }
  if (draft.content)
    payload.content = variableText(draft.content, guild, member);
  return payload;
}

async function sendDashboardMessage(client, guildId, record) {
  const traceId = String(record?.traceId || "untracked");
  const mode = record?.mode || "send";
  let stage = "guild.resolve";
  let channelId = String(record?.channelId || record?.draft?.channelId || "");
  try {
    const guild = client.guilds.cache.get(String(guildId));
    if (!guild) throw new Error("The requested Discord guild is not available.");
    const draft = record?.draft;
    if (!draft || typeof draft !== "object") {
      throw new TypeError("Dashboard message payload is missing its draft.");
    }
    console.info(
      `[MessageSend] stage=bot.guild.resolve trace=${traceId} guild=${guildId} result=found`,
    );
    stage = "channel.resolve";
    const channel =
      mode === "test-dm"
        ? await guild.members
            .fetch(guild.ownerId)
            .then((owner) => owner.user.createDM())
        : mode === "welcome-test" && !channelId
          ? guild.systemChannel
          : await guild.channels.fetch(channelId);
    channelId = String(channel?.id || channelId || "system");
    if (!channel?.isTextBased?.()) {
      throw new Error("Target message channel is unavailable.");
    }
    console.info(
      `[MessageSend] stage=bot.channel.resolve trace=${traceId} guild=${guildId} channel=${channelId} result=found`,
    );
    const allowMentions =
      record.allowedMentions?.parse?.length > 0 || draft.allowMentions === true;
    let member = guild.members.me;
    if (mode === "test-dm") {
      member = await guild.members.fetch(guild.ownerId);
    } else if (mode === "welcome-test") {
      if (!/^\d{15,22}$/.test(String(record.memberId || ""))) {
        throw new Error("The dashboard user could not be resolved for the welcome test.");
      }
      member = await guild.members.fetch(String(record.memberId));
    }
    stage = "message.build";
    const payload = await buildMessagePayload(
      draft,
      guild,
      member,
      allowMentions,
    );
    console.info(
      `[MessageSend] stage=bot.message.build trace=${traceId} guild=${guildId} channel=${channelId} result=ready`,
    );

    stage = mode === "update" && record.targetMessageId
      ? "discord.edit"
      : "discord.send";
    console.info(
      `[MessageSend] stage=bot.${stage} trace=${traceId} guild=${guildId} channel=${channelId} result=started`,
    );
    const sent =
      mode === "update" && record.targetMessageId
        ? await channel.messages
            .fetch(String(record.targetMessageId))
            .then((existing) => existing.edit(payload))
        : await channel.send(payload);
    if (!/^\d{15,22}$/.test(String(sent?.id || ""))) {
      throw new Error("Discord did not return a valid message ID.");
    }
    console.info(
      `[MessageSend] stage=bot.${stage} trace=${traceId} guild=${guildId} channel=${channelId} message=${sent.id} result=delivered`,
    );
    return sent;
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Unknown Discord send error.";
    console.error(
      `[MessageSend] stage=bot.${stage} trace=${traceId} guild=${guildId} channel=${channelId || "unknown"} result=failed error=${message}`,
    );
    throw error;
  }
}

module.exports = {
  buildMessagePayload,
  safeHttpsUrl,
  sendDashboardMessage,
};
