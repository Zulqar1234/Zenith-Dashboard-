"use strict";

// ==========================================
// ZENITH™ — ULTRA PRO MEDIA CHANNEL SYSTEM
// Styled 100% like Autorole Settings dashboard!
//
// Command: ~media / .media (alias: ~mediasetup, ~mediaonly)
// Auto-protects selected channels & deletes non-media messages
// with a 100% customizable warning message (auto-deletes after 7s).
// ONLY whitelisted roles & users bypass protection (even Owner/Admins are checked).
// Built-in Punishment System: None / Mute (Timeout) / Kick / Ban + Warning Limit.
// Persistent JSON storage: ./media-config.json
// ==========================================

const fs = require("node:fs");
const path = require("node:path");
const dashboardSync = require("./dashboardSync");
const {
  Events,
  EmbedBuilder,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ChannelSelectMenuBuilder,
  StringSelectMenuBuilder,
  RoleSelectMenuBuilder,
  UserSelectMenuBuilder,
  ChannelType,
  ModalBuilder,
  TextInputBuilder,
  TextInputStyle,
  PermissionFlagsBits,
  MessageFlags,
} = require("discord.js");

const CONFIG_FILE = path.join(__dirname, "media-config.json");
const MAX_CHANNELS = 5;
const MAX_WHITELIST = 10;
const WARN_DELETE_MS = 7000;
const STRIKE_RESET_MS = 60 * 60 * 1000; // 1 hour

const EMOJI_ENABLED = "<:1521082744921128970:1583100042841956453>";
const EMOJI_DISABLED = "<:1521082725375807539:1583099924264784033>";

const ALL_TYPES = [
  { key: "images", label: "Images", desc: "PNG, JPG, JPEG, WEBP, BMP" },
  { key: "videos", label: "Videos", desc: "MP4, MOV, WEBM, MKV" },
  { key: "gifs", label: "GIFs", desc: "GIF files & Tenor/Giphy links" },
  { key: "files", label: "Files", desc: "PDF, ZIP, TXT, DOC, etc." },
  { key: "links", label: "Links", desc: "Any http:// or https:// URL" },
];

const WARN_LIMIT_OPTIONS = [1, 2, 3, 4, 5, 6, 8, 10];
const MUTE_DURATION_OPTIONS = [
  { minutes: 1, label: "1 min" },
  { minutes: 5, label: "5 min" },
  { minutes: 10, label: "10 min" },
  { minutes: 30, label: "30 min" },
  { minutes: 60, label: "1 hour" },
  { minutes: 360, label: "6 hours" },
  { minutes: 1440, label: "1 day" },
];

const DEFAULT_WARNING =
  "{user}, only allowed media is permitted in this channel.";

// In-memory violation strike counter: Map<"guildId:userId", { count, lastAt }>
const strikeMap = new Map();

function readConfig() {
  try {
    if (!fs.existsSync(CONFIG_FILE)) return {};
    const raw = fs.readFileSync(CONFIG_FILE, "utf8").trim();
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch (err) {
    console.error("[MediaSystem] Failed to read config:", err.message);
    return {};
  }
}

function writeConfig(data) {
  try {
    const tmp = `${CONFIG_FILE}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(data, null, 2), "utf8");
    fs.renameSync(tmp, CONFIG_FILE);
  } catch (err) {
    console.error("[MediaSystem] Failed to save config:", err.message);
  }
}

function getGuildConfig(guildId) {
  const dashboard = dashboardSync.getCachedGuildConfig(guildId)?.mediaChannels;
  if (dashboard) {
    const enforced = Array.isArray(dashboard.enforcedChannels)
      ? dashboard.enforcedChannels
      : [];
    const channels = [
      ...new Set([
        ...(Array.isArray(dashboard.channelIds)
          ? dashboard.channelIds.map(String)
          : []),
        ...enforced
          .map((entry) => String(entry.channelId || ""))
          .filter(Boolean),
      ]),
    ];
    const allowedByChannel = new Map(
      enforced.map((entry) => [
        String(entry.channelId),
        [
          ...(entry.allowImages ? ["images", "gifs"] : []),
          ...(entry.allowVideos ? ["videos"] : []),
          ...(entry.allowFiles ? ["files"] : []),
        ],
      ]),
    );
    const bypassRules = Array.isArray(dashboard.bypassRules)
      ? dashboard.bypassRules
      : [];
    return {
      enabled: channels.length > 0,
      channels,
      allowed: ["images", "videos", "gifs", "files"],
      allowedByChannel,
      whitelistRoles: bypassRules
        .filter((rule) => rule.type === "role")
        .map((rule) => String(rule.targetId)),
      whitelistUsers: bypassRules
        .filter((rule) => rule.type === "user")
        .map((rule) => String(rule.targetId)),
      punishAction: "none",
      warnLimit: 3,
      muteMinutes: 10,
      warningMessage: DEFAULT_WARNING,
    };
  }
  const all = readConfig();
  const g = all[String(guildId)] || {};
  const punishAction = ["none", "mute", "kick", "ban"].includes(g.punishAction)
    ? g.punishAction
    : "none";
  const warnLimit = Math.max(1, Math.min(20, Number(g.warnLimit) || 3));
  const muteMinutes = Math.max(1, Math.min(40320, Number(g.muteMinutes) || 10));
  return {
    enabled: Boolean(g.enabled),
    channels: Array.isArray(g.channels) ? g.channels : [],
    allowed:
      Array.isArray(g.allowed) && g.allowed.length
        ? g.allowed
        : ["images", "videos"],
    whitelistRoles: Array.isArray(g.whitelistRoles) ? g.whitelistRoles : [],
    whitelistUsers: Array.isArray(g.whitelistUsers) ? g.whitelistUsers : [],
    punishAction,
    warnLimit,
    muteMinutes,
    warningMessage:
      typeof g.warningMessage === "string" && g.warningMessage.trim()
        ? g.warningMessage.trim()
        : DEFAULT_WARNING,
  };
}

function saveGuildConfig(guildId, patch) {
  const all = readConfig();
  const cur = getGuildConfig(guildId);
  all[String(guildId)] = { ...cur, ...patch };
  writeConfig(all);
  return all[String(guildId)];
}

function isAdmin(member, guild) {
  if (!member || !guild) return false;
  if (member.id === guild.ownerId) return true;
  return Boolean(
    member.permissions?.has(PermissionFlagsBits.Administrator) ||
    member.permissions?.has(PermissionFlagsBits.ManageGuild) ||
    member.permissions?.has(PermissionFlagsBits.ManageChannels),
  );
}

// ONLY whitelisted users or members with a whitelisted role bypass protection.
// Owner & Admins do NOT automatically bypass!
function isWhitelisted(member, authorId, cfg) {
  if (cfg.whitelistUsers.includes(String(authorId))) return true;
  if (!member || !cfg.whitelistRoles.length) return false;
  const memberRoles = member.roles?.cache;
  if (memberRoles) {
    return cfg.whitelistRoles.some((roleId) => memberRoles.has(roleId));
  }
  if (Array.isArray(member.roles)) {
    return cfg.whitelistRoles.some((roleId) => member.roles.includes(roleId));
  }
  return false;
}

function formatDuration(minutes) {
  if (minutes >= 1440) {
    const d = minutes / 1440;
    return `${Number.isInteger(d) ? d : d.toFixed(1)}d`;
  }
  if (minutes >= 60) {
    const h = minutes / 60;
    return `${Number.isInteger(h) ? h : h.toFixed(1)}h`;
  }
  return `${minutes}m`;
}

function formatPunishLabel(cfg) {
  if (cfg.punishAction === "mute")
    return `🔇 Mute (${formatDuration(cfg.muteMinutes)})`;
  if (cfg.punishAction === "kick") return "👢 Kick";
  if (cfg.punishAction === "ban") return "🔨 Ban";
  return "🚫 None";
}

function formatAllowedBlocked(allowedKeys) {
  const allowedLabels = ALL_TYPES.filter((t) =>
    allowedKeys.includes(t.key),
  ).map((t) => t.label);
  const blockedLabels = ALL_TYPES.filter(
    (t) => !allowedKeys.includes(t.key),
  ).map((t) => t.label);
  blockedLabels.unshift("Text");
  return {
    allowedText: allowedLabels.length ? allowedLabels.join(", ") : "None",
    blockedText: blockedLabels.length ? blockedLabels.join(", ") : "None",
  };
}

function recordStrike(guildId, userId) {
  const key = `${guildId}:${userId}`;
  const now = Date.now();
  const prev = strikeMap.get(key);
  if (!prev || now - prev.lastAt > STRIKE_RESET_MS) {
    strikeMap.set(key, { count: 1, lastAt: now });
    return 1;
  }
  const next = prev.count + 1;
  strikeMap.set(key, { count: next, lastAt: now });
  return next;
}

function resetStrike(guildId, userId) {
  strikeMap.delete(`${guildId}:${userId}`);
}

// ==========================================
// ATTACHMENT & MESSAGE TYPE DETECTION
// ==========================================

function detectAttachmentType(att) {
  const ct = String(att.contentType || "").toLowerCase();
  const name = String(att.name || "").toLowerCase();
  if (ct === "image/gif" || name.endsWith(".gif")) return "gifs";
  if (ct.startsWith("image/") || /\.(png|jpe?g|webp|bmp|svg)$/.test(name)) {
    return "images";
  }
  if (ct.startsWith("video/") || /\.(mp4|mov|webm|mkv|avi)$/.test(name)) {
    return "videos";
  }
  return "files";
}

function isMessageAllowed(message, allowedKeys) {
  const content = String(message.content || "").trim();
  const attachments = [...(message.attachments?.values?.() || [])];
  const hasAttachments = attachments.length > 0;
  const hasGifLink =
    /https?:\/\/(tenor\.com|giphy\.com|media\.giphy\.com|media\.tenor\.com)\/\S+/i.test(
      content,
    );
  const hasAnyLink = /https?:\/\/\S+/i.test(content);

  if (hasAttachments) {
    const types = attachments.map(detectAttachmentType);
    return types.every((t) => allowedKeys.includes(t));
  }
  if (hasGifLink && allowedKeys.includes("gifs")) return true;
  if (hasAnyLink && allowedKeys.includes("links")) return true;
  return false;
}

// ==========================================
// SAVED CONFIRMATION EMBED
// ==========================================

function buildSavedEmbed(saved) {
  const { allowedText, blockedText } = formatAllowedBlocked(saved.allowed);
  return new EmbedBuilder()
    .setColor(0x22c55e)
    .setTitle("✅ Media Settings Saved")
    .setDescription(
      `Media protection settings save ho gayi hain!\n\n` +
        `**Status:** ${saved.enabled ? `${EMOJI_ENABLED} Enabled` : `${EMOJI_DISABLED} Disabled`}\n` +
        `**Channels:** ${saved.channels.length ? saved.channels.map((id) => `<#${id}>`).join(", ") : "None"}\n` +
        `**Allowed:** ${allowedText}\n` +
        `**Blocked:** ${blockedText}\n` +
        `**Whitelist Roles:** ${saved.whitelistRoles.length}\n` +
        `**Whitelist Users:** ${saved.whitelistUsers.length}\n` +
        `**Punishment:** ${formatPunishLabel(saved)} (after **${saved.warnLimit}** warnings)`,
    )
    .setFooter({ text: "Zenith Media Protection System" })
    .setTimestamp();
}

// ==========================================
// MAIN DASHBOARD BUILDER (5 Rows)
// ==========================================

function buildMediaDashboard(guild, cfg) {
  const { allowedText, blockedText } = formatAllowedBlocked(cfg.allowed);
  const chText = cfg.channels.length
    ? cfg.channels.map((id) => `<#${id}>`).join(", ")
    : "No channels selected";
  const rolesText = cfg.whitelistRoles.length
    ? cfg.whitelistRoles.map((id) => `<@&${id}>`).join(", ")
    : "None";
  const usersText = cfg.whitelistUsers.length
    ? cfg.whitelistUsers.map((id) => `<@${id}>`).join(", ")
    : "None";

  const embed = new EmbedBuilder()
    .setColor(cfg.enabled ? 0x22c55e : 0xef4444)
    .setTitle("Media Channel Settings")
    .setDescription(
      `Select up to ${MAX_CHANNELS} channels below, choose allowed media types, add whitelist roles/users, then click the green button to enable.\n` +
        `Non-media messages sent in these channels will be automatically deleted.`,
    )
    .addFields(
      {
        name: "Status",
        value: cfg.enabled
          ? `${EMOJI_ENABLED} Enabled`
          : `${EMOJI_DISABLED} Disabled`,
        inline: true,
      },
      { name: "Limit", value: `\`${MAX_CHANNELS}\``, inline: true },
      {
        name: "Punishment",
        value: `${formatPunishLabel(cfg)} • \`${cfg.warnLimit}\` warns`,
        inline: true,
      },
      { name: "Channels", value: chText, inline: false },
      { name: "Allowed", value: allowedText, inline: true },
      { name: "Blocked", value: blockedText, inline: true },
      { name: "Whitelisted Roles", value: rolesText, inline: true },
      { name: "Whitelisted Users", value: usersText, inline: true },
      {
        name: "Warning Message",
        value: cfg.warningMessage.slice(0, 250),
        inline: false,
      },
      {
        name: "Security",
        value:
          "Only whitelisted roles and users bypass media restriction. Everyone else (including Owner & Admins) is checked.",
        inline: false,
      },
    )
    .setFooter({ text: "Zenith Media Protection System" })
    .setTimestamp();

  const icon = guild.iconURL({ extension: "png", size: 256 });
  if (icon) embed.setThumbnail(icon);

  const btnRow = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId("media_toggle")
      .setLabel(cfg.enabled ? "Click To Disable" : "Click To Enable")
      .setEmoji(cfg.enabled ? EMOJI_DISABLED : EMOJI_ENABLED)
      .setStyle(cfg.enabled ? ButtonStyle.Danger : ButtonStyle.Success),
    new ButtonBuilder()
      .setCustomId("media_save")
      .setLabel("Save")
      .setEmoji("💾")
      .setStyle(ButtonStyle.Success),
    new ButtonBuilder()
      .setCustomId("media_edit_msg")
      .setLabel("Set Warning Message")
      .setStyle(ButtonStyle.Primary),
    new ButtonBuilder()
      .setCustomId("media_open_punish")
      .setLabel("Mute / Punish")
      .setEmoji("🛡️")
      .setStyle(ButtonStyle.Secondary),
    new ButtonBuilder()
      .setCustomId("media_cancel")
      .setLabel("Cancel")
      .setStyle(ButtonStyle.Secondary),
  );

  const channelMenu = new ChannelSelectMenuBuilder()
    .setCustomId("media_select_channels")
    .setPlaceholder("Select the channels to protect as media-only")
    .setChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement)
    .setMinValues(0)
    .setMaxValues(MAX_CHANNELS);
  if (
    typeof channelMenu.setDefaultChannels === "function" &&
    cfg.channels.length
  ) {
    channelMenu.setDefaultChannels(cfg.channels.slice(0, MAX_CHANNELS));
  }
  const channelRow = new ActionRowBuilder().addComponents(channelMenu);

  const typeRow = new ActionRowBuilder().addComponents(
    new StringSelectMenuBuilder()
      .setCustomId("media_select_types")
      .setPlaceholder("Select allowed media types (Images, Videos, GIFs...)")
      .setMinValues(1)
      .setMaxValues(ALL_TYPES.length)
      .addOptions(
        ALL_TYPES.map((t) => ({
          label: t.label,
          value: t.key,
          description: t.desc,
          default: cfg.allowed.includes(t.key),
        })),
      ),
  );

  const roleMenu = new RoleSelectMenuBuilder()
    .setCustomId("media_select_roles")
    .setPlaceholder("Select whitelisted roles (bypass media restriction)")
    .setMinValues(0)
    .setMaxValues(MAX_WHITELIST);
  if (
    typeof roleMenu.setDefaultRoles === "function" &&
    cfg.whitelistRoles.length
  ) {
    roleMenu.setDefaultRoles(cfg.whitelistRoles.slice(0, MAX_WHITELIST));
  }
  const roleRow = new ActionRowBuilder().addComponents(roleMenu);

  const userMenu = new UserSelectMenuBuilder()
    .setCustomId("media_select_users")
    .setPlaceholder("Select whitelisted users (bypass media restriction)")
    .setMinValues(0)
    .setMaxValues(MAX_WHITELIST);
  if (
    typeof userMenu.setDefaultUsers === "function" &&
    cfg.whitelistUsers.length
  ) {
    userMenu.setDefaultUsers(cfg.whitelistUsers.slice(0, MAX_WHITELIST));
  }
  const userRow = new ActionRowBuilder().addComponents(userMenu);

  return {
    embeds: [embed],
    components: [btnRow, channelRow, typeRow, roleRow, userRow],
  };
}

// ==========================================
// PUNISHMENT SUB-PANEL (Mute / Kick / Ban + Warning Limit)
// ==========================================

function buildPunishDashboard(guild, cfg) {
  const embed = new EmbedBuilder()
    .setColor(0xf97316)
    .setTitle("🛡️ Media Punishment Settings")
    .setDescription(
      `Choose what happens when a member keeps sending non-media messages in protected channels.\n` +
        `Warnings reset automatically after 1 hour or once the punishment is applied.`,
    )
    .addFields(
      { name: "Action", value: formatPunishLabel(cfg), inline: true },
      {
        name: "Warning Limit",
        value: `\`${cfg.warnLimit}\` warnings`,
        inline: true,
      },
      {
        name: "Mute Duration",
        value: `\`${formatDuration(cfg.muteMinutes)}\``,
        inline: true,
      },
    )
    .setFooter({ text: "Zenith Media Protection System" })
    .setTimestamp();

  const icon = guild.iconURL({ extension: "png", size: 256 });
  if (icon) embed.setThumbnail(icon);

  const actionRow = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId("media_punish_none")
      .setLabel("None")
      .setEmoji("🚫")
      .setStyle(
        cfg.punishAction === "none"
          ? ButtonStyle.Primary
          : ButtonStyle.Secondary,
      ),
    new ButtonBuilder()
      .setCustomId("media_punish_mute")
      .setLabel("Set Mute")
      .setEmoji("🔇")
      .setStyle(
        cfg.punishAction === "mute"
          ? ButtonStyle.Success
          : ButtonStyle.Secondary,
      ),
    new ButtonBuilder()
      .setCustomId("media_punish_kick")
      .setLabel("Set Kick")
      .setEmoji("👢")
      .setStyle(
        cfg.punishAction === "kick"
          ? ButtonStyle.Primary
          : ButtonStyle.Secondary,
      ),
    new ButtonBuilder()
      .setCustomId("media_punish_ban")
      .setLabel("Set Ban")
      .setEmoji("🔨")
      .setStyle(
        cfg.punishAction === "ban" ? ButtonStyle.Danger : ButtonStyle.Secondary,
      ),
    new ButtonBuilder()
      .setCustomId("media_punish_back")
      .setLabel("Back")
      .setEmoji("⬅️")
      .setStyle(ButtonStyle.Secondary),
  );

  const limitRow = new ActionRowBuilder().addComponents(
    new StringSelectMenuBuilder()
      .setCustomId("media_select_warn_limit")
      .setPlaceholder("Select Warning Limit (e.g. 3 or 4 warnings)")
      .setMinValues(1)
      .setMaxValues(1)
      .addOptions(
        WARN_LIMIT_OPTIONS.map((num) => ({
          label: `${num} Warning${num > 1 ? "s" : ""}`,
          value: String(num),
          description: `Punish after ${num} invalid media message${num > 1 ? "s" : ""}`,
          default: cfg.warnLimit === num,
        })),
      ),
  );

  const durationRow = new ActionRowBuilder().addComponents(
    new StringSelectMenuBuilder()
      .setCustomId("media_select_mute_time")
      .setPlaceholder("Select Mute Duration (for Timeout)")
      .setMinValues(1)
      .setMaxValues(1)
      .addOptions(
        MUTE_DURATION_OPTIONS.map((d) => ({
          label: d.label,
          value: String(d.minutes),
          description: `Timeout member for ${d.label}`,
          default: cfg.muteMinutes === d.minutes,
        })),
      ),
  );

  const saveRow = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId("media_save")
      .setLabel("Save")
      .setEmoji("💾")
      .setStyle(ButtonStyle.Success),
    new ButtonBuilder()
      .setCustomId("media_cancel")
      .setLabel("Cancel")
      .setStyle(ButtonStyle.Secondary),
  );

  return {
    embeds: [embed],
    components: [actionRow, limitRow, durationRow, saveRow],
  };
}

// ==========================================
// MAIN SETUP FUNCTION (same pattern as autorole)
// ==========================================

function setupMedia(client) {
  client.on(Events.MessageCreate, async (message) => {
    if (
      !message.guild ||
      !message.author ||
      message.author.bot ||
      message.webhookId
    ) {
      return;
    }

    const content = String(message.content || "").trim();
    const prefix = content.startsWith("~")
      ? "~"
      : content.startsWith(".")
        ? "."
        : null;

    // Handle ~media / .media command
    if (prefix) {
      const args = content.slice(prefix.length).trim().split(/\s+/);
      const cmd = (args.shift() || "").toLowerCase();
      if (cmd === "media" || cmd === "mediasetup" || cmd === "mediaonly") {
        if (!isAdmin(message.member, message.guild)) {
          return message.reply(
            "❌ Sirf Administrator ya Manage Server permission wale hi Media Setup use kar sakte hain.",
          );
        }
        const cfg = getGuildConfig(message.guild.id);
        return message.reply(buildMediaDashboard(message.guild, cfg));
      }
    }

    // Enforce media-only rule in protected channels
    const cfg = getGuildConfig(message.guild.id);
    if (!cfg.enabled || !cfg.channels.includes(message.channel.id)) return;

    // ONLY whitelisted roles/users bypass (Owner & Admins are NOT auto-bypassed)
    if (isWhitelisted(message.member, message.author.id, cfg)) return;

    const allowed =
      cfg.allowedByChannel?.get(message.channel.id) || cfg.allowed;
    if (isMessageAllowed(message, allowed)) return;

    // Delete invalid message
    await message.delete().catch(() => {});

    const strikes = recordStrike(message.guild.id, message.author.id);
    const { allowedText, blockedText } = formatAllowedBlocked(cfg.allowed);
    const displayName =
      message.member?.displayName ||
      message.author.globalName ||
      message.author.username;

    const customMsg = cfg.warningMessage
      .replace(
        /\{member\.display_name\}|\{display_name\}|\{user\.display_name\}/gi,
        displayName,
      )
      .replace(/\{username\}/gi, message.author.username)
      .replace(/\{user\}|\{member\}/gi, `<@${message.author.id}>`)
      .replace(/\{allowed\}/gi, allowedText)
      .replace(/\{blocked\}/gi, blockedText)
      .replace(/\{warns\}/gi, String(strikes))
      .replace(/\{limit\}/gi, String(cfg.warnLimit));

    const warnMsg = await message.channel
      .send({
        content: customMsg,
        allowedMentions: { users: [message.author.id] },
      })
      .catch(() => null);

    if (warnMsg) {
      setTimeout(() => {
        warnMsg.delete().catch(() => {});
      }, WARN_DELETE_MS);
    }

    // Apply punishment when warning limit is reached
    if (cfg.punishAction !== "none" && strikes >= cfg.warnLimit) {
      resetStrike(message.guild.id, message.author.id);
      const member = message.member;
      const reason = `Media channel violation (${strikes}/${cfg.warnLimit} warnings)`;
      let noticeText = null;

      try {
        if (cfg.punishAction === "mute" && member?.moderatable) {
          await member.timeout(cfg.muteMinutes * 60_000, reason);
          noticeText = `🔇 <@${message.author.id}> has been **muted for ${formatDuration(cfg.muteMinutes)}** (${strikes}/${cfg.warnLimit} warnings).`;
        } else if (cfg.punishAction === "kick" && member?.kickable) {
          await member.kick(reason);
          noticeText = `👢 <@${message.author.id}> has been **kicked** (${strikes}/${cfg.warnLimit} warnings).`;
        } else if (cfg.punishAction === "ban" && member?.bannable) {
          await member.ban({ reason });
          noticeText = `🔨 <@${message.author.id}> has been **banned** (${strikes}/${cfg.warnLimit} warnings).`;
        } else {
          noticeText = `⚠️ <@${message.author.id}> reached **${strikes}/${cfg.warnLimit}** warnings, lekin bot ke paas **${cfg.punishAction.toUpperCase()}** ki permission/role hierarchy nahi hai.`;
        }
      } catch (err) {
        console.error("[MediaSystem] Punishment error:", err.message);
        noticeText = `⚠️ Punishment (${cfg.punishAction}) apply nahi ho saka: bot permissions check karein.`;
      }

      if (noticeText) {
        const pMsg = await message.channel
          .send({
            content: noticeText,
            allowedMentions: { users: [message.author.id] },
          })
          .catch(() => null);
        if (pMsg) {
          setTimeout(() => {
            pMsg.delete().catch(() => {});
          }, WARN_DELETE_MS);
        }
      }
    }
  });

  // Handle dashboard buttons, select menus & custom warning message modal
  client.on(Events.InteractionCreate, async (interaction) => {
    if (!interaction.guild) return;
    const cid = interaction.customId || "";
    if (!cid.startsWith("media_")) return;

    if (!isAdmin(interaction.member, interaction.guild)) {
      if (!interaction.replied && !interaction.deferred) {
        await interaction.reply({
          content:
            "❌ Sirf Administrator ya Manage Server permission wale hi yeh settings change kar sakte hain.",
          flags: MessageFlags.Ephemeral,
        });
      }
      return;
    }

    try {
      if (interaction.isButton()) {
        if (cid === "media_save") {
          const cur = getGuildConfig(interaction.guild.id);
          const saved = saveGuildConfig(interaction.guild.id, cur);
          await interaction.reply({
            embeds: [buildSavedEmbed(saved)],
            flags: MessageFlags.Ephemeral,
          });
          await interaction.message.delete().catch(() => {});
          return;
        }

        if (cid === "media_cancel") {
          return interaction.update({
            content: "❌ Media settings closed.",
            embeds: [],
            components: [],
          });
        }

        if (cid === "media_toggle") {
          const cur = getGuildConfig(interaction.guild.id);
          if (!cur.enabled && cur.channels.length === 0) {
            return interaction.reply({
              content:
                "❌ Enable karne se pehle kam se kam **1 channel** select karein!",
              flags: MessageFlags.Ephemeral,
            });
          }
          const next = saveGuildConfig(interaction.guild.id, {
            enabled: !cur.enabled,
          });
          return interaction.update(
            buildMediaDashboard(interaction.guild, next),
          );
        }

        if (cid === "media_edit_msg") {
          const cur = getGuildConfig(interaction.guild.id);
          const modal = new ModalBuilder()
            .setCustomId("media_msg_modal")
            .setTitle("Set Warning Message");
          const input = new TextInputBuilder()
            .setCustomId("warning_text")
            .setLabel("Message ({user},{allowed},{blocked},{warns})")
            .setStyle(TextInputStyle.Paragraph)
            .setValue(cur.warningMessage.slice(0, 1000))
            .setRequired(true);
          modal.addComponents(new ActionRowBuilder().addComponents(input));
          return interaction.showModal(modal);
        }

        if (cid === "media_open_punish") {
          const cur = getGuildConfig(interaction.guild.id);
          return interaction.update(
            buildPunishDashboard(interaction.guild, cur),
          );
        }

        if (cid === "media_punish_back") {
          const cur = getGuildConfig(interaction.guild.id);
          return interaction.update(
            buildMediaDashboard(interaction.guild, cur),
          );
        }

        if (
          cid === "media_punish_none" ||
          cid === "media_punish_mute" ||
          cid === "media_punish_kick" ||
          cid === "media_punish_ban"
        ) {
          const action = cid.replace("media_punish_", "");
          const next = saveGuildConfig(interaction.guild.id, {
            punishAction: action,
          });
          return interaction.update(
            buildPunishDashboard(interaction.guild, next),
          );
        }
      }

      if (
        interaction.isChannelSelectMenu() &&
        cid === "media_select_channels"
      ) {
        const selected = interaction.values.slice(0, MAX_CHANNELS);
        const next = saveGuildConfig(interaction.guild.id, {
          channels: selected,
        });
        return interaction.update(buildMediaDashboard(interaction.guild, next));
      }

      if (interaction.isStringSelectMenu() && cid === "media_select_types") {
        const next = saveGuildConfig(interaction.guild.id, {
          allowed: interaction.values,
        });
        return interaction.update(buildMediaDashboard(interaction.guild, next));
      }

      if (
        interaction.isStringSelectMenu() &&
        cid === "media_select_warn_limit"
      ) {
        const limit = Math.max(
          1,
          Math.min(20, Number(interaction.values[0]) || 3),
        );
        const next = saveGuildConfig(interaction.guild.id, {
          warnLimit: limit,
        });
        return interaction.update(
          buildPunishDashboard(interaction.guild, next),
        );
      }

      if (
        interaction.isStringSelectMenu() &&
        cid === "media_select_mute_time"
      ) {
        const minutes = Math.max(
          1,
          Math.min(40320, Number(interaction.values[0]) || 10),
        );
        const next = saveGuildConfig(interaction.guild.id, {
          muteMinutes: minutes,
        });
        return interaction.update(
          buildPunishDashboard(interaction.guild, next),
        );
      }

      if (interaction.isRoleSelectMenu() && cid === "media_select_roles") {
        const selected = interaction.values.slice(0, MAX_WHITELIST);
        const next = saveGuildConfig(interaction.guild.id, {
          whitelistRoles: selected,
        });
        return interaction.update(buildMediaDashboard(interaction.guild, next));
      }

      if (interaction.isUserSelectMenu() && cid === "media_select_users") {
        const selected = interaction.values.slice(0, MAX_WHITELIST);
        const next = saveGuildConfig(interaction.guild.id, {
          whitelistUsers: selected,
        });
        return interaction.update(buildMediaDashboard(interaction.guild, next));
      }

      if (interaction.isModalSubmit() && cid === "media_msg_modal") {
        const msgText = interaction.fields
          .getTextInputValue("warning_text")
          .trim();
        const next = saveGuildConfig(interaction.guild.id, {
          warningMessage: msgText || DEFAULT_WARNING,
        });
        return interaction.update(buildMediaDashboard(interaction.guild, next));
      }
    } catch (err) {
      console.error("[MediaSystem] Interaction error:", err);
      if (!interaction.replied && !interaction.deferred) {
        await interaction
          .reply({
            content: "❌ Media settings update nahi ho saki.",
            flags: MessageFlags.Ephemeral,
          })
          .catch(() => {});
      }
    }
  });

  console.log("[MediaSystem] System loaded successfully.");
}

module.exports = { setupMedia };
