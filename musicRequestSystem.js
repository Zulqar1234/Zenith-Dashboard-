"use strict";

const fs = require("node:fs");
const path = require("node:path");
const { Events } = require("discord.js");
const dashboardSync = require("./dashboardSync");

const CONFIG_FILE = path.join(__dirname, "music-request-config.json");
const DELETE_DELAY_MS = 10000;

function readConfig() {
  if (!fs.existsSync(CONFIG_FILE)) return {};
  const parsed = JSON.parse(fs.readFileSync(CONFIG_FILE, "utf8"));
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new Error("music-request-config.json must contain a JSON object.");
  }
  return parsed;
}

function getGuildConfig(guildId) {
  const liveConfig = dashboardSync.getCachedGuildConfig(guildId)?.musicRequest;
  if (liveConfig && typeof liveConfig === "object") return liveConfig;
  const config = readConfig()[guildId];
  if (!config || typeof config !== "object" || Array.isArray(config)) return null;
  return config;
}

function scheduleDelete(message) {
  const timer = setTimeout(() => {
    if (!message.deletable) return;
    message.delete().catch((error) => {
      if (error.code !== 10008) {
        console.error("[Music Request] Could not clean a request message:", error);
      }
    });
  }, DELETE_DELAY_MS);
  timer.unref();
}

function isMusicCard(message) {
  const hasNowPlayingImage = message.attachments?.some((attachment) =>
    /^np-/i.test(attachment.name || ""),
  );
  const hasNowPlayingEmbed = message.embeds?.some((embed) =>
    /now playing/i.test(embed.title || ""),
  );
  return Boolean(hasNowPlayingImage || hasNowPlayingEmbed);
}

function setupMusicRequestCleanup(client) {
  client.on(Events.MessageCreate, (message) => {
    if (!message.guild || !message.author?.bot) return;
    try {
      const config = getGuildConfig(message.guild.id);
      if (
        config?.enabled &&
        config.cleanAllMessages &&
        config.channelId === message.channel.id &&
        !isMusicCard(message)
      ) {
        scheduleDelete(message);
      }
    } catch (error) {
      console.error("[Music Request] Could not load cleanup settings:", error);
    }
  });
}

async function handleMusicRequest(message, prefix, musicHandler) {
  if (!message.guild || message.author?.bot || message.webhookId) return false;
  let config;
  try {
    config = getGuildConfig(message.guild.id);
  } catch (error) {
    console.error("[Music Request] Could not load request settings:", error);
    return false;
  }
  if (
    !config?.enabled ||
    !config.channelId ||
    config.channelId !== message.channel.id
  ) {
    return false;
  }

  if (config.cleanAllMessages) scheduleDelete(message);
  const content = String(message.content || "").trim();
  const activePrefix = String(prefix || "~");
  if (
    content.startsWith(activePrefix) ||
    content.startsWith("~") ||
    content.startsWith(".")
  ) {
    return false;
  }
  if (!content) return true;
  if (typeof musicHandler !== "function") {
    await message.reply(
      "Music requests are temporarily unavailable because the music system is offline.",
    );
    return true;
  }
  await musicHandler(message, {
    prefix: activePrefix,
    requestQuery: content,
  });
  return true;
}

module.exports = {
  handleMusicRequest,
  setupMusicRequestCleanup,
};
