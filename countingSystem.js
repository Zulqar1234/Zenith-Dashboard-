// countingSystem.js — discord.js v14 | Zenith™ Counting System (24h cooldown + Webhook APP anti-delete/anti-edit)
const fs = require("fs");
const path = require("path");
const { EmbedBuilder, PermissionFlagsBits, Events } = require("discord.js");

const CONFIG_PATH = path.join(__dirname, "counting-config.json");
const ORANGE = 0xf05a28;
const GREEN = 0x57f287;
const RED = 0xed4245;

// Purple checkmark emoji from user's server (falls back to ✅ if unavailable)
const DEFAULT_REACT_EMOJI = "1585624447476432988";
const WEBHOOK_NAME = "Zenith Counting";
const MAX_TRACKED_PER_CHANNEL = 250;

// In-memory map: channelId -> Map(messageId -> { number, userId, username, avatarURL, isWebhookRepost })
const trackedCountMessages = new Map();
// Cached webhooks per channel: channelId -> Webhook
const webhookCache = new Map();

function loadConfig() {
  try {
    if (!fs.existsSync(CONFIG_PATH)) return {};
    const raw = fs.readFileSync(CONFIG_PATH, "utf8");
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch (err) {
    console.error("[CountingSystem] Config load failed:", err.message);
    return {};
  }
}

function saveConfig(data) {
  try {
    const tmp = `${CONFIG_PATH}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(data, null, 2), "utf8");
    fs.renameSync(tmp, CONFIG_PATH);
  } catch (err) {
    console.error("[CountingSystem] Config save failed:", err.message);
  }
}

const DB = loadConfig();

function getGuildData(guildId) {
  if (!DB[guildId] || typeof DB[guildId] !== "object") {
    DB[guildId] = { channels: {} };
  }
  if (!DB[guildId].channels || typeof DB[guildId].channels !== "object") {
    DB[guildId].channels = {};
  }
  return DB[guildId];
}

function trackCountMessage(channelId, messageId, entry) {
  if (!channelId || !messageId) return;
  let chMap = trackedCountMessages.get(channelId);
  if (!chMap) {
    chMap = new Map();
    trackedCountMessages.set(channelId, chMap);
  }
  chMap.set(messageId, entry);
  if (chMap.size > MAX_TRACKED_PER_CHANNEL) {
    const oldestKey = chMap.keys().next().value;
    if (oldestKey) chMap.delete(oldestKey);
  }
}

function getTrackedCountMessage(channelId, messageId, cfg) {
  const chMap = trackedCountMessages.get(channelId);
  if (chMap && chMap.has(messageId)) {
    return chMap.get(messageId);
  }
  // Fallback for the latest count message across bot restarts
  if (cfg?.lastCountMessage && cfg.lastCountMessage.messageId === messageId) {
    return cfg.lastCountMessage;
  }
  return null;
}

function removeTrackedCountMessage(channelId, messageId) {
  const chMap = trackedCountMessages.get(channelId);
  if (chMap) chMap.delete(messageId);
}

async function reactWithCheck(message, cfg) {
  const preferred = cfg?.reactEmoji || DEFAULT_REACT_EMOJI;
  try {
    await message.react(preferred);
  } catch {
    await message.react("✅").catch(() => {});
  }
}

async function getOrCreateCountingWebhook(channel) {
  if (!channel || typeof channel.fetchWebhooks !== "function") return null;

  const cached = webhookCache.get(channel.id);
  if (cached) return cached;

  try {
    const webhooks = await channel.fetchWebhooks();
    let hook = webhooks.find(
      (wh) =>
        wh.name === WEBHOOK_NAME && wh.owner?.id === channel.client.user.id,
    );
    if (!hook) {
      hook = await channel.createWebhook({
        name: WEBHOOK_NAME,
        avatar: channel.client.user.displayAvatarURL({
          extension: "png",
          size: 256,
        }),
        reason: "Zenith Counting System anti-delete impersonation",
      });
    }
    webhookCache.set(channel.id, hook);
    return hook;
  } catch (err) {
    console.error("[CountingSystem] Webhook error:", err.message);
    return null;
  }
}

async function repostCountAsUser(channel, entry, cfg) {
  if (!channel || !entry) return null;
  const hook = await getOrCreateCountingWebhook(channel);
  if (!hook) {
    // Fallback if bot lacks Manage Webhooks permission
    return channel
      .send({
        content: `**${entry.username}**: ${entry.number}`,
        allowedMentions: { parse: [] },
      })
      .catch(() => null);
  }

  let sent = null;
  try {
    sent = await hook.send({
      content: String(entry.number),
      username: String(entry.username || "Member").slice(0, 80),
      avatarURL: entry.avatarURL || undefined,
      allowedMentions: { parse: [] },
    });
  } catch (err) {
    // If cached webhook was deleted, clear cache and retry once
    webhookCache.delete(channel.id);
    const freshHook = await getOrCreateCountingWebhook(channel);
    if (!freshHook) return null;
    sent = await freshHook
      .send({
        content: String(entry.number),
        username: String(entry.username || "Member").slice(0, 80),
        avatarURL: entry.avatarURL || undefined,
        allowedMentions: { parse: [] },
      })
      .catch(() => null);
  }

  if (sent) {
    // Track reposted message without reacting on the webhook copy (or react if desired)
    const newEntry = {
      messageId: sent.id,
      number: entry.number,
      userId: entry.userId,
      username: entry.username,
      avatarURL: entry.avatarURL,
      isWebhookRepost: true,
    };
    trackCountMessage(channel.id, sent.id, newEntry);
    if (cfg?.lastCountMessage?.number === entry.number) {
      cfg.lastCountMessage = newEntry;
      saveConfig(DB);
    }
  }
  return sent;
}

function canManage(message) {
  if (!message.guild || !message.member) return false;
  if (message.author.id === message.guild.ownerId) return true;
  return (
    message.member.permissions.has(PermissionFlagsBits.ManageGuild) ||
    message.member.permissions.has(PermissionFlagsBits.Administrator)
  );
}

function resolveChannel(guild, raw) {
  if (!raw) return null;
  const id = String(raw).replace(/[<#>]/g, "").trim();
  if (/^\d{15,22}$/.test(id)) {
    return guild.channels.cache.get(id) || null;
  }
  const lower = id.toLowerCase();
  return (
    guild.channels.cache.find(
      (c) => c.isTextBased?.() && c.name?.toLowerCase() === lower,
    ) || null
  );
}

function sendTempNotice(channel, content, deleteAfterMs = 7000) {
  channel
    .send({ content, allowedMentions: { parse: [] } })
    .then((sent) => {
      const t = setTimeout(() => {
        sent.delete().catch(() => {});
      }, deleteAfterMs);
      if (t.unref) t.unref();
    })
    .catch(() => {});
}

function buildHelperEmbed() {
  return new EmbedBuilder()
    .setColor(ORANGE)
    .setTitle("Counting System Helper")
    .setDescription(
      [
        "❗ **Subcommands:**",
        "• `counting setup <#channel> [normal|strict]` - Set up counting in a channel.",
        "• `counting enable <#channel>` - Enable counting in a channel.",
        "• `counting disable <#channel>` - Disable counting in a channel.",
        "• `counting edit <#channel> <mode|count|cooldown|react> <value>` - Edit setting (e.g. `mode strict`, `count 50`, `cooldown 24`, or `react ✅`).",
        "• `counting status [#channel]` - Check current count, mode & cooldown.",
      ].join("\n"),
    )
    .setFooter({
      text: "Default cooldown: 24h per member • Anti-delete APP repost enabled",
    });
}

async function handleCountingCommand(message, args) {
  const sub = String(args[0] || "help").toLowerCase();

  if (sub === "help" || sub === "guide") {
    return message.reply({ embeds: [buildHelperEmbed()] });
  }

  const guildData = getGuildData(message.guild.id);

  if (sub === "status" || sub === "info") {
    const ch = args[1]
      ? resolveChannel(message.guild, args[1])
      : guildData.channels[message.channel.id]
        ? message.channel
        : null;

    if (ch) {
      const cfg = guildData.channels[ch.id];
      if (!cfg) {
        return message.reply(`${ch} mein counting setup nahi hai.`);
      }
      const embed = new EmbedBuilder()
        .setColor(cfg.enabled ? GREEN : RED)
        .setTitle(`Counting Status — #${ch.name}`)
        .addFields(
          {
            name: "Status",
            value: cfg.enabled ? "Enabled" : "Disabled",
            inline: true,
          },
          { name: "Mode", value: `\`${cfg.mode}\``, inline: true },
          {
            name: "Cooldown",
            value: `${cfg.cooldownHours ?? 24}h / member`,
            inline: true,
          },
          {
            name: "Current Count",
            value: `**${cfg.currentCount}**`,
            inline: true,
          },
          {
            name: "Next Number",
            value: `**${cfg.currentCount + 1}**`,
            inline: true,
          },
          {
            name: "Anti-Delete",
            value: "Webhook APP Repost ON",
            inline: true,
          },
        );
      return message.reply({ embeds: [embed] });
    }

    const entries = Object.entries(guildData.channels);
    if (!entries.length) {
      return message.reply(
        "Is server mein koi counting channel setup nahi hai. Use `~counting setup #channel`.",
      );
    }
    const lines = entries.map(
      ([id, c]) =>
        `• <#${id}> — **${c.enabled ? "ON" : "OFF"}** | Mode: \`${c.mode}\` | Count: **${c.currentCount}** | Cooldown: \`${c.cooldownHours ?? 24}h\``,
    );
    const embed = new EmbedBuilder()
      .setColor(ORANGE)
      .setTitle("Counting Channels")
      .setDescription(lines.join("\n"));
    return message.reply({ embeds: [embed] });
  }

  if (!canManage(message)) {
    return message.reply(
      "Aapko **Manage Server** permission chahiye counting settings change karne ke liye.",
    );
  }

  if (sub === "setup") {
    const channel =
      message.mentions.channels.first() ||
      resolveChannel(message.guild, args[1]);
    if (!channel || !channel.isTextBased?.()) {
      return message.reply("Usage: `~counting setup #channel [normal|strict]`");
    }
    const rawMode = String(args[2] || "normal").toLowerCase();
    const mode = rawMode === "strict" ? "strict" : "normal";
    guildData.channels[channel.id] = {
      enabled: true,
      mode,
      currentCount: 0,
      lastUserId: null,
      cooldownHours: 24,
      reactEmoji: DEFAULT_REACT_EMOJI,
      userLastCountAt: {},
      lastCountMessage: null,
    };
    saveConfig(DB);
    const embed = new EmbedBuilder()
      .setColor(GREEN)
      .setTitle("Counting Setup Complete")
      .setDescription(
        [
          `Channel: ${channel}`,
          `Mode: \`${mode}\``,
          `Cooldown: **24 hours** (1 count per member per day)`,
          `Anti-Delete: **ON** (deleted counts repost as user's **APP** webhook)`,
          `Next Number: **1**`,
        ].join("\n"),
      )
      .setTimestamp();
    return message.reply({ embeds: [embed] });
  }

  if (sub === "enable" || sub === "disable") {
    const channel =
      message.mentions.channels.first() ||
      resolveChannel(message.guild, args[1]);
    if (!channel) {
      return message.reply(`Usage: \`~counting ${sub} #channel\``);
    }
    const cfg = guildData.channels[channel.id];
    if (!cfg) {
      return message.reply(
        `${channel} pehle setup karein: \`~counting setup ${channel}\``,
      );
    }
    cfg.enabled = sub === "enable";
    saveConfig(DB);
    return message.reply(
      cfg.enabled
        ? `✅ ${channel} mein counting **enabled** kar di gayi hai. Next number: **${cfg.currentCount + 1}**`
        : `⏸️ ${channel} mein counting **disabled** kar di gayi hai.`,
    );
  }

  if (sub === "edit") {
    const channel =
      message.mentions.channels.first() ||
      resolveChannel(message.guild, args[1]);
    if (!channel) {
      return message.reply(
        "Usage: `~counting edit #channel <mode|count|cooldown|react> <value>`",
      );
    }
    const cfg = guildData.channels[channel.id];
    if (!cfg) {
      return message.reply(
        `${channel} pehle setup karein: \`~counting setup ${channel}\``,
      );
    }
    const setting = String(args[2] || "").toLowerCase();
    const rawValue = String(args[3] ?? "").trim();

    if (setting === "mode") {
      const m = rawValue.toLowerCase();
      if (!["normal", "strict"].includes(m)) {
        return message.reply("Mode sirf `normal` ya `strict` ho sakta hai.");
      }
      cfg.mode = m;
      saveConfig(DB);
      return message.reply(`✅ ${channel} ka mode **${m}** set ho gaya.`);
    }

    if (setting === "count") {
      const n = Number(rawValue);
      if (!Number.isInteger(n) || n < 0) {
        return message.reply(
          "Count ek valid number hona chahiye (0 ya us se bada).",
        );
      }
      cfg.currentCount = n;
      cfg.lastUserId = null;
      cfg.lastCountMessage = null;
      saveConfig(DB);
      return message.reply(
        `✅ ${channel} ka current count **${n}** set ho gaya. Next number: **${n + 1}**`,
      );
    }

    if (setting === "cooldown") {
      const h = Number(rawValue);
      if (!Number.isFinite(h) || h < 0 || h > 168) {
        return message.reply(
          "Cooldown `0` se `168` ghante (hours) ke darmiyan hona chahiye. (e.g. `24`)",
        );
      }
      cfg.cooldownHours = h;
      saveConfig(DB);
      return message.reply(
        `✅ ${channel} ka member cooldown **${h} hour(s)** set ho gaya.`,
      );
    }

    if (setting === "react" || setting === "emoji") {
      if (!rawValue) {
        return message.reply(
          "Usage: `~counting edit #channel react <emoji or emoji_id>`",
        );
      }
      const match = rawValue.match(/^<a?:\w+:(\d+)>$/);
      cfg.reactEmoji = match ? match[1] : rawValue;
      saveConfig(DB);
      return message.reply(
        `✅ ${channel} ka counting reaction emoji update ho gaya: ${rawValue}`,
      );
    }

    return message.reply(
      "Valid settings: `mode`, `count`, `cooldown`, `react`.",
    );
  }

  if (sub === "resetcooldown" || sub === "clearcooldown") {
    const channel =
      message.mentions.channels.first() ||
      resolveChannel(message.guild, args[1]);
    if (!channel || !guildData.channels[channel.id]) {
      return message.reply("Usage: `~counting resetcooldown #channel`");
    }
    guildData.channels[channel.id].userLastCountAt = {};
    saveConfig(DB);
    return message.reply(
      `✅ ${channel} ke sab members ka 24h cooldown reset kar diya gaya.`,
    );
  }

  return message.reply({ embeds: [buildHelperEmbed()] });
}

function setupCounting(client) {
  if (!client || client.__countingInitialized) return;
  client.__countingInitialized = true;

  // Handle counting messages + commands
  client.on(Events.MessageCreate, async (message) => {
    try {
      if (
        !message.guild ||
        !message.author ||
        message.author.bot ||
        message.webhookId
      )
        return;

      const raw = String(message.content || "").trim();
      const matchedPrefix = ["~", "."].find((p) => raw.startsWith(p));
      if (matchedPrefix) {
        const after = raw.slice(matchedPrefix.length).trimStart();
        const parts = after ? after.split(/\s+/) : [];
        const cmd = String(parts[0] || "").toLowerCase();
        if (cmd === "counting" || cmd === "count") {
          await handleCountingCommand(message, parts.slice(1));
          return;
        }
      }

      const guildData = DB[message.guild.id];
      const cfg = guildData?.channels?.[message.channel.id];
      if (!cfg || !cfg.enabled) return;

      const expected = (Number(cfg.currentCount) || 0) + 1;

      if (!/^\d+$/.test(raw)) {
        await message.delete().catch(() => {});
        sendTempNotice(
          message.channel,
          `<@${message.author.id}>, yahan sirf number bhejo! Next number: **${expected}**`,
        );
        return;
      }

      const num = Number(raw);
      const now = Date.now();
      const cooldownHours = cfg.cooldownHours ?? 24;
      const cooldownMs = cooldownHours * 3600000;
      if (!cfg.userLastCountAt || typeof cfg.userLastCountAt !== "object") {
        cfg.userLastCountAt = {};
      }

      const lastTs = Number(cfg.userLastCountAt[message.author.id] || 0);
      if (cooldownMs > 0 && lastTs > 0 && now - lastTs < cooldownMs) {
        const retryAt = Math.ceil((lastTs + cooldownMs) / 1000);
        await message.delete().catch(() => {});
        sendTempNotice(
          message.channel,
          `<@${message.author.id}>, aap **${cooldownHours}h mein sirf 1 count** bhej sakte ho! Dobara <t:${retryAt}:R> bhej sakte ho.`,
          8000,
        );
        return;
      }

      if (cooldownMs === 0 && cfg.lastUserId === message.author.id) {
        await message.delete().catch(() => {});
        sendTempNotice(
          message.channel,
          `<@${message.author.id}>, lagatar 2 numbers ek hi member nahi bhej sakta!`,
        );
        return;
      }

      if (num !== expected) {
        await message.delete().catch(() => {});
        if (cfg.mode === "strict") {
          cfg.currentCount = 0;
          cfg.lastUserId = null;
          cfg.lastCountMessage = null;
          saveConfig(DB);
          sendTempNotice(
            message.channel,
            `❌ <@${message.author.id}> ne galat number (**${num}**) bheja! Strict mode: count reset. Next number: **1**`,
            10000,
          );
        } else {
          sendTempNotice(
            message.channel,
            `<@${message.author.id}>, galat number! Next number: **${expected}**`,
          );
        }
        return;
      }

      // Valid count! Save author display info for anti-delete / anti-edit APP repost
      const displayName =
        message.member?.displayName ||
        message.author.globalName ||
        message.author.username;
      const avatarURL = message.author.displayAvatarURL({
        extension: "png",
        size: 256,
      });

      const entry = {
        messageId: message.id,
        number: num,
        userId: message.author.id,
        username: displayName,
        avatarURL,
        isWebhookRepost: false,
      };

      cfg.currentCount = num;
      cfg.lastUserId = message.author.id;
      cfg.userLastCountAt[message.author.id] = now;
      cfg.lastCountMessage = entry;
      saveConfig(DB);

      trackCountMessage(message.channel.id, message.id, entry);
      await reactWithCheck(message, cfg);
    } catch (err) {
      console.error("[CountingSystem] MessageCreate error:", err);
    }
  });

  // Anti-Delete: if ANY member / admin / owner deletes a valid counting message,
  // immediately repost the exact number via webhook impersonating them (shows APP tag!)
  client.on(Events.MessageDelete, async (message) => {
    try {
      const guildId = message.guildId || message.guild?.id;
      const channelId = message.channelId || message.channel?.id;
      if (!guildId || !channelId || !message.id) return;

      const cfg = DB[guildId]?.channels?.[channelId];
      if (!cfg || !cfg.enabled) return;

      const entry = getTrackedCountMessage(channelId, message.id, cfg);
      if (!entry) return;
      // Don't loop if a mod intentionally deletes the bot's own webhook repost
      if (entry.isWebhookRepost) {
        removeTrackedCountMessage(channelId, message.id);
        return;
      }

      removeTrackedCountMessage(channelId, message.id);
      const channel =
        message.channel ||
        (await client.channels.fetch(channelId).catch(() => null));
      if (!channel) return;

      await repostCountAsUser(channel, entry, cfg);
    } catch (err) {
      console.error("[CountingSystem] MessageDelete repost error:", err);
    }
  });

  // Anti-Edit: if a member edits a valid counting message, delete it and repost exact number as APP
  client.on(Events.MessageUpdate, async (oldMessage, newMessage) => {
    try {
      const guildId = newMessage.guildId || newMessage.guild?.id;
      const channelId = newMessage.channelId || newMessage.channel?.id;
      if (!guildId || !channelId || !newMessage.id) return;

      const cfg = DB[guildId]?.channels?.[channelId];
      if (!cfg || !cfg.enabled) return;

      const entry = getTrackedCountMessage(channelId, newMessage.id, cfg);
      if (!entry || entry.isWebhookRepost) return;

      const newContent = String(newMessage.content || "").trim();
      if (newContent === String(entry.number)) return;

      // Remove before deleting so MessageDelete doesn't double-repost
      removeTrackedCountMessage(channelId, newMessage.id);
      const channel =
        newMessage.channel ||
        (await client.channels.fetch(channelId).catch(() => null));
      await newMessage.delete().catch(() => {});
      if (channel) {
        await repostCountAsUser(channel, entry, cfg);
      }
    } catch (err) {
      console.error("[CountingSystem] MessageUpdate repost error:", err);
    }
  });

  console.log(
    "[ZENITH] [CountingSystem] System loaded (with anti-delete APP repost).",
  );
}

module.exports = { setupCounting };
