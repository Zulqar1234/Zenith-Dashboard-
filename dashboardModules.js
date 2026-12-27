"use strict";

const { ActivityType, ChannelType } = require("discord.js");
const path = require("node:path");
const dashboardSync = require("./dashboardSync");

const lastUpdate = new Map();
const tempVoiceRooms = new Map();
const appliedProfileImages = new WeakMap();

function resolveBotImage(value, field) {
  if (typeof value !== "string" || !value) return null;
  if (value === "/assets/aistudio/zenith_logo_512.png") {
    return path.join(
      __dirname,
      "Zenith Dashbord",
      "public",
      "assets",
      "aistudio",
      "zenith_logo_512.png",
    );
  }
  if (
    value.length <= 4 * 1024 * 1024 &&
    /^data:image\/(?:png|jpe?g|webp|gif);base64,[A-Za-z0-9+/]+={0,2}$/i.test(
      value,
    )
  ) {
    return value;
  }
  throw new Error(
    `${field} must be an uploaded PNG, JPG, WebP, or GIF image. Remote image URLs are not fetched by the bot.`,
  );
}

async function pushGuildSummary(guild, rankStore) {
  const summary = await dashboardSync.collectGuildSummary(guild, rankStore);
  const baseUrl = dashboardSync.getBaseUrl();
  if (!baseUrl) return;
  return fetch(
    `${baseUrl}/api/bot-bridge/${encodeURIComponent(guild.id)}/summary`,
    {
      method: "POST",
      headers: {
        ...dashboardSync.getAuthHeaders(),
        "Content-Type": "application/json",
      },
      body: JSON.stringify(summary),
    },
  ).catch((err) =>
    console.error(`[Dashboard] Summary push failed: ${err.message}`),
  );
}

async function applyCustomBotConfig(
  client,
  guild,
  config,
  { applyProfile = true } = {},
) {
  const result = {
    ok: true,
    appliedFields: [],
    failedFields: [],
    unsupportedFields: [],
  };
  const apply = async (field, action) => {
    try {
      await action();
      result.appliedFields.push(field);
      return true;
    } catch (error) {
      const message =
        error instanceof Error ? error.message : "Discord rejected the change.";
      result.ok = false;
      result.failedFields.push({ field, error: message });
      console.error(
        `[CustomBot] Could not apply ${field} in guild ${guild?.id || "unknown"}: ${message}`,
      );
      return false;
    }
  };

  if (!client?.user) {
    result.ok = false;
    result.failedFields.push({
      field: "bot",
      error: "The Discord client is not ready.",
    });
    return result;
  }

  const nickname = String(config?.botNickname || "").trim();
  if (guild?.members?.me && nickname && guild.members.me.nickname !== nickname) {
    await apply("serverNickname", () =>
      guild.members.me.setNickname(nickname, "Updated from Zenith dashboard"),
    );
  }

  if (!applyProfile) return result;
  const bot = config?.customBot;
  if (!bot) {
    result.ok = false;
    result.failedFields.push({
      field: "profile",
      error: "Custom Bot settings are missing.",
    });
    return result;
  }

  const username = String(bot.name || "").trim();
  if (username && client.user.username !== username) {
    if (username.length < 2 || username.length > 32) {
      result.ok = false;
      result.failedFields.push({
        field: "name",
        error: "Discord bot usernames must be between 2 and 32 characters.",
      });
    } else {
      await apply("name", () => client.user.setUsername(username));
    }
  } else if (username) {
    result.appliedFields.push("name");
  }

  let imageCache = appliedProfileImages.get(client);
  if (!imageCache) {
    imageCache = {};
    appliedProfileImages.set(client, imageCache);
  }
  if (bot.avatarUrl) {
    try {
      const avatar = resolveBotImage(bot.avatarUrl, "Bot avatar");
      if (imageCache.avatar !== bot.avatarUrl) {
        if (await apply("avatar", () => client.user.setAvatar(avatar))) {
          imageCache.avatar = bot.avatarUrl;
        }
      } else {
        result.appliedFields.push("avatar");
      }
    } catch (error) {
      const message =
        error instanceof Error ? error.message : "The avatar image is invalid.";
      result.ok = false;
      result.failedFields.push({ field: "avatar", error: message });
    }
  }

  if (bot.bannerUrl) {
    try {
      const banner = resolveBotImage(bot.bannerUrl, "Profile banner");
      if (imageCache.banner !== bot.bannerUrl) {
        if (await apply("banner", () => client.user.setBanner(banner))) {
          imageCache.banner = bot.bannerUrl;
        }
      } else {
        result.appliedFields.push("banner");
      }
    } catch (error) {
      const message =
        error instanceof Error ? error.message : "The profile banner is invalid.";
      result.ok = false;
      result.failedFields.push({ field: "banner", error: message });
    }
  } else if (client.user.banner || imageCache.banner) {
    if (await apply("banner", () => client.user.setBanner(null))) {
      imageCache.banner = "";
    }
  }

  const statuses = new Set(["online", "idle", "dnd"]);
  const activityTypes = {
    Playing: ActivityType.Playing,
    Listening: ActivityType.Listening,
    Watching: ActivityType.Watching,
    Competing: ActivityType.Competing,
  };
  const status = statuses.has(bot.status) ? bot.status : "online";
  const activityType = activityTypes[bot.activityType];
  if (bot.status && !statuses.has(bot.status)) {
    result.ok = false;
    result.failedFields.push({
      field: "status",
      error: `Unsupported Discord presence status "${bot.status}".`,
    });
  } else if (activityType === undefined) {
    result.ok = false;
    result.failedFields.push({
      field: "activityType",
      error: `Unsupported activity type "${bot.activityType}".`,
    });
  } else {
    const activityText = String(bot.activityText || "").trim().slice(0, 128);
    try {
      client.user.setPresence({
        activities: activityText
          ? [{ name: activityText, type: activityType }]
          : [],
        status,
      });
      result.appliedFields.push("presence");
    } catch (error) {
      const message =
        error instanceof Error ? error.message : "Discord rejected the bot presence.";
      result.ok = false;
      result.failedFields.push({ field: "presence", error: message });
      console.error(
        `[CustomBot] Could not apply presence in guild ${guild?.id || "unknown"}: ${message}`,
      );
    }
  }

  result.unsupportedFields = ["bio", "accentColor"];
  result.ok = result.ok && result.unsupportedFields.length === 0;
  return result;
}

async function updateStatsCounters(guild, config) {
  const stats = config.statsTracker;
  if (!stats?.enabled || !Array.isArray(stats.counters)) return;
  const now = Date.now();
  const refreshMinutes = Math.max(
    1,
    Math.min(1440, Number(stats.refreshMinutes) || 10),
  );
  if (now - (lastUpdate.get(guild.id) || 0) < refreshMinutes * 60000) return;

  const counts = {
    members: Number(guild.memberCount) || 0,
    online: [...guild.members.cache.values()].filter(
      (member) => member.presence?.status && member.presence.status !== "offline",
    ).length,
    bots: [...guild.members.cache.values()].filter(
      (member) => member.user.bot,
    ).length,
    channels: guild.channels.cache.size,
    roles: guild.roles.cache.size,
    boosts: Number(guild.premiumSubscriptionCount) || 0,
  };
  for (const counter of stats.counters.filter((item) => item.enabled)) {
    const channel = guild.channels.cache.get(counter.channelId);
    if (!channel || typeof counter.template !== "string") continue;
    const newName = counter.template
      .replace(/\{(\w+)\}/g, (_, key) =>
        String(counts[key] ?? counts.members),
      )
      .slice(0, 100);
    if (channel.name === newName) continue;
    try {
      await channel.setName(newName);
    } catch (error) {
      console.error(
        `[Dashboard] Could not update stats channel ${channel.id} in ${guild.id}:`,
        error,
      );
    }
  }
  lastUpdate.set(guild.id, now);
}

function getNotificationTargets(guildId, platform) {
  const cfg = dashboardSync.getCachedGuildConfig(guildId);
  return (Array.isArray(cfg?.notifications) ? cfg.notifications : []).filter(
    (item) =>
      item.enabled &&
      String(item.platform).toLowerCase() === String(platform).toLowerCase(),
  );
}

function getEventsConfig(guildId) {
  const events = dashboardSync.getCachedGuildConfig(guildId)?.events;
  return Array.isArray(events) ? events : [];
}

async function handleTempVoiceStateUpdate(oldState, newState, config) {
  const guild = newState.guild || oldState.guild;
  const settings = config?.tempVoice;
  if (!guild || !settings?.enabled) return;

  const leftChannel = oldState.channel;
  const rooms = tempVoiceRooms.get(guild.id);
  if (leftChannel && rooms?.has(leftChannel.id) && leftChannel.members.size === 0) {
    rooms.delete(leftChannel.id);
    await leftChannel.delete("Temporary voice channel is empty");
  }

  const member = newState.member;
  const joinedChannel = newState.channel;
  if (
    !member ||
    member.user.bot ||
    !joinedChannel ||
    oldState.channelId === newState.channelId
  ) {
    return;
  }
  const generators = Array.isArray(settings.generators)
    ? settings.generators.filter((generator) => generator.enabled)
    : [];
  const generator = generators.find((item) => {
    const triggerId =
      item.voiceChannelId === "auto"
        ? settings.hubChannelId
        : item.voiceChannelId;
    return triggerId === joinedChannel.id;
  });
  if (!generator) return;

  const displayName = String(member.displayName || member.user.username || "Member");
  const name = String(generator.nameTemplate || "{user}'s Channel")
    .replace(/\{user\}/gi, displayName)
    .replace(/\{username\}/gi, String(member.user.username || displayName))
    .slice(0, 100);
  const requestedBitrate = Math.max(8, Number(generator.bitrate) || 64) * 1000;
  const tierMaxBitrate = [64000, 128000, 256000, 384000][
    Math.max(0, Math.min(3, Number(guild.premiumTier) || 0))
  ];
  const parent =
    generator.targetCategoryId && generator.targetCategoryId !== "default"
      ? generator.targetCategoryId
      : joinedChannel.parentId || settings.categoryId || undefined;
  const room = await guild.channels.create({
    name,
    type: ChannelType.GuildVoice,
    ...(parent ? { parent } : {}),
    userLimit: Math.max(0, Math.min(99, Number(generator.defaultLimit) || 0)),
    bitrate: Math.min(requestedBitrate, tierMaxBitrate),
    reason: `Temporary voice channel for ${member.user.tag}`,
  });

  let guildRooms = tempVoiceRooms.get(guild.id);
  if (!guildRooms) {
    guildRooms = new Map();
    tempVoiceRooms.set(guild.id, guildRooms);
  }
  guildRooms.set(room.id, { ownerId: member.id });
  try {
    await member.voice.setChannel(room, "Joined a temporary voice generator");
  } catch (error) {
    guildRooms.delete(room.id);
    try {
      await room.delete("Could not move member to temporary voice channel");
    } catch (cleanupError) {
      console.error(
        `[Dashboard] Could not clean up temporary voice channel ${room.id}:`,
        cleanupError,
      );
    }
    throw error;
  }
}

function setupDashboardModules(client) {
  client.on("voiceStateUpdate", (oldState, newState) => {
    const guildId = newState.guild?.id || oldState.guild?.id;
    const config = dashboardSync.getCachedGuildConfig(guildId);
    handleTempVoiceStateUpdate(oldState, newState, config).catch((error) => {
      console.error(`[Dashboard] TempVoice update failed in ${guildId}:`, error);
    });
  });

  const statsTimer = setInterval(() => {
    for (const guild of client.guilds.cache.values()) {
      const cfg = dashboardSync.getCachedGuildConfig(guild.id);
      if (cfg) {
        updateStatsCounters(guild, cfg).catch((error) => {
          console.error(`[Dashboard] Stats update failed for ${guild.id}:`, error);
        });
      }
    }
  }, 60000);
  statsTimer.unref?.();
  return () => clearInterval(statsTimer);
}

module.exports = {
  pushGuildSummary,
  applyCustomBotConfig,
  updateStatsCounters,
  setupDashboardModules,
  handleTempVoiceStateUpdate,
  getNotificationTargets,
  getEventsConfig,
};
