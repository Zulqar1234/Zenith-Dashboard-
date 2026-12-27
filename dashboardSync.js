"use strict";

const { PermissionFlagsBits } = require("discord.js");
const cache = new Map();
const refreshes = new Map();
const REQUEST_TIMEOUT_MS = 10000;
const REFRESH_INTERVAL_MS = 30000;
const GUILD_ID_PATTERN = /^\d{10,22}$/;
let refreshTimer = null;
let baseUrlWarningLogged = false;

function getBaseUrl() {
  const value = String(process.env.DASHBOARD_API_URL || "").trim();
  if (!value) return null;

  let url;
  try {
    url = new URL(value);
  } catch {
    if (!baseUrlWarningLogged) {
      baseUrlWarningLogged = true;
      console.error(
        "[Dashboard] DASHBOARD_API_URL must be an absolute HTTP(S) URL; using local config.",
      );
    }
    return null;
  }
  if (!["http:", "https:"].includes(url.protocol)) {
    if (!baseUrlWarningLogged) {
      baseUrlWarningLogged = true;
      console.error(
        "[Dashboard] DASHBOARD_API_URL must use HTTP or HTTPS; using local config.",
      );
    }
    return null;
  }
  return url.toString().replace(/\/+$/, "");
}

function isEnabled() {
  return Boolean(getBaseUrl());
}

function getCachedGuildConfig(guildId) {
  return cache.get(String(guildId))?.config || null;
}

function getCachedGuildSummary(guildId) {
  return cache.get(String(guildId))?.guild || null;
}

function isCommandEnabled(guildId, commandName) {
  const config = getCachedGuildConfig(guildId);
  if (!Array.isArray(config?.commands)) return true;

  const normalizedName = String(commandName || "").toLowerCase();
  const bypasses = Array.isArray(config.commandBypassCommands)
    ? config.commandBypassCommands.map((name) => String(name).toLowerCase())
    : [];
  if (bypasses.includes(normalizedName)) return true;

  const configured = config.commands.find((command) => {
    const name = String(command?.name || "").toLowerCase();
    const aliases = String(command?.aliases || "")
      .split(/[,\s]+/)
      .map((alias) => alias.toLowerCase())
      .filter(Boolean);
    return name === normalizedName || aliases.includes(normalizedName);
  });
  return configured?.enabled !== false;
}

function isTicketSystemEnabled(guildId) {
  return getCachedGuildConfig(guildId)?.tickets?.enabled !== false;
}

function getTicketSettings(guildId) {
  const tickets = getCachedGuildConfig(guildId)?.tickets;
  if (!tickets || typeof tickets !== "object") return null;
  return {
    ...tickets,
    panels: Array.isArray(tickets.panels) ? tickets.panels : [],
    global:
      tickets.global && typeof tickets.global === "object"
        ? tickets.global
        : {},
  };
}

async function collectGuildSummary(guild, rankStore) {
  if (!guild) throw new TypeError("A Discord guild is required.");
  let members = [...guild.members.cache.values()];
  if (typeof guild.members.fetch === "function") {
    try {
      const fetched = await guild.members.fetch();
      members = [...fetched.values()];
    } catch (error) {
      console.error(
        `[Dashboard] Could not fetch all members for ${guild.id}:`,
        error,
      );
    }
  }

  const topMembers = rankStore
    ? rankStore.getLeaderboard(guild.id, "text", 3).map((member) => ({
        id: member.userId,
        username: member.username,
        xp: member.xp,
        level: member.level,
        avatarUrl: member.avatarURL,
      }))
    : [];
  const admins = members
    .filter(
      (member) =>
        member.id === guild.ownerId ||
        member.permissions?.has(PermissionFlagsBits.Administrator),
    )
    .map((member) => ({
      id: member.id,
      isOwner: member.id === guild.ownerId,
      isAdmin:
        member.permissions?.has(PermissionFlagsBits.Administrator) || false,
    }));

  return {
    id: guild.id,
    name: guild.name,
    iconUrl: guild.iconURL?.({ size: 256 }) || null,
    memberCount: guild.memberCount,
    onlineCount: members.filter(
      (member) => member.presence && member.presence.status !== "offline",
    ).length,
    channelCount: guild.channels.cache.size,
    roleCount: guild.roles.cache.size,
    botCount: members.filter((member) => member.user.bot).length,
    ownerId: guild.ownerId,
    admins,
    topMembers,
  };
}

function resolveAssetUrl(value) {
  const baseUrl = getBaseUrl();
  if (!baseUrl || typeof value !== "string" || !value.trim()) return null;
  try {
    const url = new URL(value, `${baseUrl}/`);
    return url.protocol === "https:" ? url.toString() : null;
  } catch {
    return null;
  }
}

async function request(pathname, options = {}) {
  const baseUrl = getBaseUrl();
  if (!baseUrl) return null;

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    const response = await fetch(`${baseUrl}${pathname}`, {
      ...options,
      headers: {
        Accept: "application/json",
        ...(options.body ? { "Content-Type": "application/json" } : {}),
        ...options.headers,
      },
      signal: controller.signal,
    });
    const contentType = response.headers.get("content-type") || "";
    if (!response.ok) {
      const body = contentType.includes("application/json")
        ? await response.json().catch(() => ({}))
        : {};
      const error = new Error(
        body.error || `Dashboard request failed (${response.status}).`,
      );
      error.status = response.status;
      throw error;
    }
    return contentType.includes("application/json")
      ? response.json()
      : response.arrayBuffer();
  } finally {
    clearTimeout(timeout);
  }
}

function unwrapGuildConfig(payload, guildId) {
  const config =
    payload?.config && typeof payload.config === "object"
      ? payload.config
      : payload;
  if (!config || typeof config !== "object" || Array.isArray(config)) {
    throw new Error(
      `Dashboard returned an invalid config for guild ${guildId}.`,
    );
  }
  return config;
}

async function getHealth() {
  return request("/api/health");
}

async function getGuilds() {
  return request("/api/guilds");
}

async function getGuild(guildId) {
  validateGuildId(guildId);
  return request(`/api/guilds/${encodeURIComponent(guildId)}`);
}

function validateGuildId(guildId) {
  if (!GUILD_ID_PATTERN.test(String(guildId))) {
    throw new TypeError("A valid Discord guild ID is required.");
  }
}

async function fetchGuildConfig(guildId) {
  validateGuildId(guildId);
  if (!isEnabled()) return null;

  const secret = process.env.BOT_API_SECRET || process.env.DISCORD_TOKEN || "";
  const payload = await request(
    `/api/bot-bridge/${encodeURIComponent(guildId)}/config`,
    { headers: { "X-Zenith-Secret": secret } },
  );
  if (!payload) return null;

  const config = unwrapGuildConfig(payload, guildId);
  const previous = cache.get(String(guildId));
  cache.set(String(guildId), {
    guild: previous?.guild || null,
    config,
    syncedAt: Date.now(),
  });
  return config;
}

async function refreshGuild(guildId) {
  validateGuildId(guildId);
  if (!isEnabled()) return null;

  const key = String(guildId);
  const existing = refreshes.get(key);
  if (existing) return existing;

  const pending = (async () => {
    const configResult = await Promise.allSettled([fetchGuildConfig(key)]);
    const previous = cache.get(key);
    if (configResult[0].status === "rejected") {
      console.error(
        `[Dashboard] Could not refresh config for ${key}:`,
        configResult[0].reason,
      );
      return previous?.config || null;
    }
    if (!configResult[0].value) return previous?.config || null;

    cache.set(key, {
      guild: previous?.guild || null,
      config: configResult[0].value,
      syncedAt: Date.now(),
    });
    return configResult[0].value;
  })();
  refreshes.set(key, pending);
  try {
    return await pending;
  } finally {
    if (refreshes.get(key) === pending) refreshes.delete(key);
  }
}

async function putGuildConfig(guildId, config, moduleName, summary) {
  validateGuildId(guildId);
  const result = await request(
    `/api/guilds/${encodeURIComponent(guildId)}/config`,
    {
      method: "PUT",
      body: JSON.stringify({ config, moduleName, summary }),
    },
  );
  if (result?.config) {
    const previous = cache.get(String(guildId));
    cache.set(String(guildId), {
      guild: previous?.guild || null,
      config: result.config,
      syncedAt: Date.now(),
    });
  }
  return result;
}

async function postModlog(guildId, { userTag, userId, action, reason }) {
  validateGuildId(guildId);
  if (!["Warn", "Mute", "Kick", "Ban"].includes(action)) {
    throw new TypeError(
      "Dashboard modlog action must be Warn, Mute, Kick, or Ban.",
    );
  }
  const secret = process.env.BOT_API_SECRET || process.env.DISCORD_TOKEN || "";
  return request(
    `/api/bot-bridge/${encodeURIComponent(guildId)}/modlogs`,
    {
      method: "POST",
      headers: { "X-Zenith-Secret": secret },
      body: JSON.stringify({ userTag, userId, action, reason }),
    },
  );
}

async function postWelcomePreview(guildId, welcomeCard) {
  validateGuildId(guildId);
  const baseUrl = getBaseUrl();
  if (!baseUrl) return null;

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    const response = await fetch(
      `${baseUrl}/api/guilds/${encodeURIComponent(guildId)}/welcome-preview`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "image/png" },
        body: JSON.stringify({ welcomeCard }),
        signal: controller.signal,
      },
    );
    if (!response.ok) {
      throw new Error(`Dashboard welcome preview failed (${response.status}).`);
    }
    return Buffer.from(await response.arrayBuffer());
  } finally {
    clearTimeout(timeout);
  }
}

async function syncClientGuild(client, guild, onGuildConfig) {
  const config = await refreshGuild(guild.id);
  if (config && typeof onGuildConfig === "function") {
    await onGuildConfig(guild, config);
  }
  return Boolean(config);
}

async function startDashboardSync(client, onGuildConfig) {
  if (!isEnabled()) {
    console.log("[Dashboard] DASHBOARD_API_URL is unset; using local config.");
    console.log(
      `[Dashboard] Startup sync complete: 0/${client.guilds.cache.size} guilds synced successfully.`,
    );
    return { enabled: false, synced: 0, total: client.guilds.cache.size };
  }

  try {
    await getHealth();
  } catch (error) {
    console.error(
      "[Dashboard] Health check failed; local config remains active:",
      error,
    );
  }
  const guilds = [...client.guilds.cache.values()];
  const results = await Promise.allSettled(
    guilds.map((guild) => syncClientGuild(client, guild, onGuildConfig)),
  );
  const synced = results.filter(
    (result) => result.status === "fulfilled" && result.value,
  ).length;
  console.log(
    `[Dashboard] Startup sync complete: ${synced}/${guilds.length} guilds synced successfully.`,
  );

  if (!refreshTimer) {
    client.on("guildCreate", (guild) => {
      syncClientGuild(client, guild, onGuildConfig).catch((error) => {
        console.error(
          `[Dashboard] Could not sync new guild ${guild.id}:`,
          error,
        );
      });
    });
    client.on("guildDelete", (guild) => cache.delete(String(guild.id)));
    refreshTimer = setInterval(() => {
      for (const guild of client.guilds.cache.values()) {
        syncClientGuild(client, guild, onGuildConfig).catch((error) => {
          console.error(
            `[Dashboard] Scheduled sync failed for ${guild.id}:`,
            error,
          );
        });
      }
    }, REFRESH_INTERVAL_MS);
    refreshTimer.unref?.();
  }

  return { enabled: true, synced, total: guilds.length };
}

module.exports = {
  fetchGuildConfig,
  getCachedGuildConfig,
  getCachedGuildSummary,
  getGuild,
  getGuilds,
  getTicketSettings,
  getHealth,
  isEnabled,
  isCommandEnabled,
  isTicketSystemEnabled,
  collectGuildSummary,
  postModlog,
  postWelcomePreview,
  putGuildConfig,
  refreshGuild,
  resolveAssetUrl,
  startDashboardSync,
};
