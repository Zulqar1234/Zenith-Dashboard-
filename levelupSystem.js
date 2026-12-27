"use strict";

// ==========================================
// ZENITH™ — ULTRA PRO LEVEL-UP SETUP SYSTEM
// Styled 100% like ~media & ~autorole Settings dashboard!
//
// Command: ~lvlup / .lvlup (aliases: ~levelup, ~lvlsetup, ~levelsetup)
// Supports: Custom announcement channel, 100% customizable message (zero
// hardcoded emojis), Text/Voice/Both modes, Text-only or Rank Card mode,
// instant Test button, Save button (auto-deletes dashboard), and persistent
// JSON storage: ./levelup-config.json
// ==========================================

const fs = require("node:fs");
const path = require("node:path");
const {
  Events,
  EmbedBuilder,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ChannelSelectMenuBuilder,
  StringSelectMenuBuilder,
  ChannelType,
  ModalBuilder,
  TextInputBuilder,
  TextInputStyle,
  PermissionFlagsBits,
  MessageFlags,
} = require("discord.js");
const rankStore = require("./rankStore");
const { createRankCard } = require("./rankCard");
const { getSelectedWallpaperPath } = require("./wallpaperSystem");
const dashboardSync = require("./dashboardSync");

const CONFIG_FILE = path.join(__dirname, "levelup-config.json");

const EMOJI_ENABLED = "<:1521082744921128970:1583100042841956453>";
const EMOJI_DISABLED = "<:1521082725375807539:1583099924264784033>";

const DEFAULT_MESSAGE =
  "Congratulations {user}!\n" +
  "You've just advanced to **{level}**!\n" +
  "Stay active to climb the leaderboard and unlock all those awesome perks!";

function readConfig() {
  try {
    if (!fs.existsSync(CONFIG_FILE)) return {};
    const raw = fs.readFileSync(CONFIG_FILE, "utf8").trim();
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch (err) {
    console.error("[LevelUpSystem] Failed to read config:", err.message);
    return {};
  }
}

function writeConfig(data) {
  try {
    const tmp = `${CONFIG_FILE}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(data, null, 2), "utf8");
    fs.renameSync(tmp, CONFIG_FILE);
  } catch (err) {
    console.error("[LevelUpSystem] Failed to save config:", err.message);
  }
}

function getGuildConfig(guildId) {
  const dashboardConfig = dashboardSync.getCachedGuildConfig(guildId);
  const dashboard = dashboardConfig?.leveling;
  if (dashboard) {
    const messageType = ["simple", "template", "both"].includes(
      dashboard.messageType,
    )
      ? dashboard.messageType
      : "simple";
    const template = (dashboardConfig.savedTemplates || []).find(
      (item) => item.id === dashboard.savedTemplateId,
    );
    return {
      enabled: dashboard.enabled === true,
      channelId: dashboard.announceChannelId || null,
      mode: "text",
      track: "both",
      messageType,
      message:
        typeof dashboard.levelUpMessage === "string" &&
        dashboard.levelUpMessage.trim()
          ? dashboard.levelUpMessage.trim()
          : DEFAULT_MESSAGE,
      templateDraft: template?.draft || null,
      rewards: Array.isArray(dashboard.rewards) ? dashboard.rewards : [],
      voiceRewards: Array.isArray(dashboard.voiceRewards)
        ? dashboard.voiceRewards
        : [],
    };
  }
  const all = readConfig();
  const g = all[String(guildId)] || {};
  const mode = g.mode === "card" ? "card" : "text";
  const track = ["both", "text", "voice"].includes(g.track) ? g.track : "both";
  return {
    enabled: Boolean(g.enabled),
    channelId: typeof g.channelId === "string" ? g.channelId : null,
    mode,
    track,
    message:
      typeof g.message === "string" && g.message.trim()
        ? g.message.trim()
        : DEFAULT_MESSAGE,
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

function formatMessage(template, member, level, typeLabel, guildName) {
  const displayName =
    member?.displayName ||
    member?.user?.globalName ||
    member?.user?.username ||
    "Member";
  const username = member?.user?.username || displayName;
  const userId = member?.id || member?.user?.id || "";
  return String(template || DEFAULT_MESSAGE)
    .replace(
      /\{member\.display_name\}|\{display_name\}|\{user\.display_name\}/gi,
      displayName,
    )
    .replace(/\{username\}/gi, username)
    .replace(/\{user\}|\{member\}/gi, `<@${userId}>`)
    .replace(/\{previous_level\}/gi, String(Math.max(0, Number(level) - 1)))
    .replace(/\{level\}|\{lvl\}/gi, String(level))
    .replace(/\{type\}/gi, String(typeLabel))
    .replace(/\{server\}|\{guild\}/gi, String(guildName || ""))
    .replace(/\{membercount\}/gi, String(member?.guild?.memberCount || 0));
}

function safeHttpsUrl(value) {
  try {
    const url = new URL(String(value || ""));
    return url.protocol === "https:" && url.hostname ? url.toString() : null;
  } catch {
    return null;
  }
}

function templateText(draft, member, level, typeLabel, guildName) {
  const blocks = Array.isArray(draft?.cv2Blocks) ? draft.cv2Blocks : [];
  const cv2Text = blocks
    .map((block) => [block?.title, block?.content].filter(Boolean).join("\n"))
    .filter(Boolean)
    .join("\n");
  return formatMessage(
    draft?.content || cv2Text,
    member,
    level,
    typeLabel,
    guildName,
  );
}

function buildLevelUpTemplateEmbed(draft, member, level, typeLabel, guildName) {
  if (!draft || typeof draft !== "object") return null;
  const embed = new EmbedBuilder();
  const title = formatMessage(
    draft.title,
    member,
    level,
    typeLabel,
    guildName,
  );
  const description = formatMessage(
    draft.description,
    member,
    level,
    typeLabel,
    guildName,
  );
  if (title) embed.setTitle(title.slice(0, 256));
  if (description) embed.setDescription(description.slice(0, 4096));
  const color = Number.parseInt(String(draft.color || "").replace(/^#/, ""), 16);
  embed.setColor(Number.isFinite(color) ? color : 0x7c3aed);

  const authorName = formatMessage(
    draft.authorName,
    member,
    level,
    typeLabel,
    guildName,
  );
  const authorIcon = safeHttpsUrl(draft.authorIconUrl || draft.authorAvatarUrl);
  if (authorName) {
    embed.setAuthor({
      name: authorName.slice(0, 256),
      ...(authorIcon ? { iconURL: authorIcon } : {}),
    });
  }

  const footerText = formatMessage(
    draft.footerText,
    member,
    level,
    typeLabel,
    guildName,
  );
  const footerIcon = safeHttpsUrl(draft.footerIconUrl);
  if (footerText) {
    embed.setFooter({
      text: footerText.slice(0, 2048),
      ...(footerIcon ? { iconURL: footerIcon } : {}),
    });
  }
  const thumbnail = safeHttpsUrl(draft.thumbnailUrl);
  const image = safeHttpsUrl(draft.imageUrl);
  if (thumbnail) embed.setThumbnail(thumbnail);
  if (image) embed.setImage(image);
  if (draft.includeTimestamp) embed.setTimestamp();

  const fields = (Array.isArray(draft.fields) ? draft.fields : [])
    .filter((field) => field?.name && field?.value)
    .slice(0, 25)
    .map((field) => ({
      name: formatMessage(
        field.name,
        member,
        level,
        typeLabel,
        guildName,
      ).slice(0, 256),
      value: formatMessage(
        field.value,
        member,
        level,
        typeLabel,
        guildName,
      ).slice(0, 1024),
      inline: Boolean(field.inline),
    }));
  if (fields.length) embed.addFields(fields);
  if (
    !title &&
    !description &&
    !authorName &&
    !footerText &&
    !thumbnail &&
    !image &&
    fields.length === 0
  ) {
    return null;
  }
  return embed;
}

// ==========================================
// SEND LEVEL-UP ANNOUNCEMENT
// ==========================================

async function sendLevelUpAnnouncement(
  guild,
  member,
  fallbackChannel,
  newLevel,
  type = "Text",
) {
  try {
    if (!guild || !member) return false;
    const cfg = getGuildConfig(guild.id);
    if (!cfg.enabled) return false;

    const typeKey = String(type).toLowerCase() === "voice" ? "voice" : "text";
    if (cfg.track !== "both" && cfg.track !== typeKey) return false;
    const reward = (typeKey === "voice" ? cfg.voiceRewards : cfg.rewards)?.find(
      (entry) => Number(entry.level) === Number(newLevel),
    );
    if (reward?.roleId) {
      try {
        await member.roles.add(
          String(reward.roleId),
          "Dashboard leveling reward",
        );
      } catch (error) {
        console.error(
          "[LevelUpSystem] Could not assign dashboard reward role:",
          error,
        );
      }
    }

    const targetChannel =
      (cfg.channelId && guild.channels.cache.get(cfg.channelId)) ||
      fallbackChannel ||
      guild.systemChannel;

    if (!targetChannel || !targetChannel.isTextBased?.()) return false;

    const typeLabel = typeKey === "voice" ? "Voice" : "Text";
    const messageParts = [];
    if (cfg.messageType !== "template") {
      messageParts.push(
        formatMessage(cfg.message, member, newLevel, typeLabel, guild.name),
      );
    }
    if (
      (cfg.messageType === "template" || cfg.messageType === "both") &&
      cfg.templateDraft
    ) {
      const templateContent = templateText(
        cfg.templateDraft,
        member,
        newLevel,
        typeLabel,
        guild.name,
      );
      if (templateContent) messageParts.push(templateContent);
    }
    const payload = {
      ...(messageParts.filter(Boolean).length
        ? { content: messageParts.filter(Boolean).join("\n") }
        : {}),
      allowedMentions: { users: [member.id] },
    };

    if (cfg.messageType === "template" || cfg.messageType === "both") {
      const templateEmbed = buildLevelUpTemplateEmbed(
        cfg.templateDraft,
        member,
        newLevel,
        typeLabel,
        guild.name,
      );
      if (templateEmbed) payload.embeds = [templateEmbed];
    }

    if (cfg.mode === "card") {
      try {
        const user = member.user || (await guild.client.users.fetch(member.id));
        const stats = rankStore.getUserStats(guild.id, user.id);
        let wallpaperPath = null;
        try {
          wallpaperPath = getSelectedWallpaperPath(user.id);
        } catch {}
        const cardBuffer = await createRankCard({
          user,
          wallpaperPath,
          textXP: stats.textXP,
          textRequiredXP: stats.textRequiredXP,
          textLevel: stats.textLevel,
          textMaxLevel: stats.textMaxLevel,
          textRank: stats.textRank,
          voiceXP: stats.voiceXP,
          voiceRequiredXP: stats.voiceRequiredXP,
          voiceLevel: stats.voiceLevel,
          voiceMaxLevel: stats.voiceMaxLevel,
          voiceRank: stats.voiceRank,
        });
        payload.files = [
          { attachment: cardBuffer, name: "zenith-levelup.png" },
        ];
      } catch (err) {
        console.error("[LevelUpSystem] Rank card render failed:", err.message);
      }
    }

    try {
      await targetChannel.send(payload);
    } catch (err) {
      console.error(
        "[LevelUpSystem] Could not send announcement:",
        err.message,
      );
      return false;
    }
    return true;
  } catch (err) {
    console.error("[LevelUpSystem] Announcement error:", err.message);
    return false;
  }
}

// ==========================================
// DASHBOARD BUILDER (100% like ~media)
// ==========================================

function buildSavedEmbed(saved) {
  const modeLabel = saved.mode === "card" ? "Text + Rank Card" : "Text Only";
  const trackLabel =
    saved.track === "text"
      ? "Text Only"
      : saved.track === "voice"
        ? "Voice Only"
        : "Both (Text & Voice)";
  return new EmbedBuilder()
    .setColor(0x22c55e)
    .setTitle("✅ Level-Up Settings Saved")
    .setDescription(
      `Level-Up settings save ho gayi hain!\n\n` +
        `**Status:** ${saved.enabled ? `${EMOJI_ENABLED} Enabled` : `${EMOJI_DISABLED} Disabled`}\n` +
        `**Channel:** ${saved.channelId ? `<#${saved.channelId}>` : "Same Channel (where user leveled up)"}\n` +
        `**Style:** ${modeLabel}\n` +
        `**Tracking:** ${trackLabel}`,
    )
    .setFooter({ text: "Zenith Level-Up System" })
    .setTimestamp();
}

function buildLevelUpDashboard(guild, cfg) {
  const chText = cfg.channelId
    ? `<#${cfg.channelId}>`
    : "Same channel (where user levels up)";
  const modeLabel =
    cfg.mode === "card" ? "🖼️ Text + Rank Card" : "💬 Text Only";
  const trackLabel =
    cfg.track === "text"
      ? "Text Only"
      : cfg.track === "voice"
        ? "Voice Only"
        : "Both (Text & Voice)";

  const embed = new EmbedBuilder()
    .setColor(cfg.enabled ? 0x22c55e : 0xef4444)
    .setTitle("Level-Up Channel Settings")
    .setDescription(
      `Select a level-up channel below, customize your level-up message (with your own emojis), then click **Save**.\n` +
        `Placeholders: \`{user}\`, \`{member.display_name}\`, \`{level}\`, \`{type}\`, \`{server}\``,
    )
    .addFields(
      {
        name: "Status",
        value: cfg.enabled
          ? `${EMOJI_ENABLED} Enabled`
          : `${EMOJI_DISABLED} Disabled`,
        inline: true,
      },
      { name: "Style", value: modeLabel, inline: true },
      { name: "Tracking", value: trackLabel, inline: true },
      { name: "Announcement Channel", value: chText, inline: false },
      {
        name: "Level-Up Message",
        value: cfg.message.slice(0, 400),
        inline: false,
      },
    )
    .setFooter({ text: "Zenith Level-Up System" })
    .setTimestamp();

  const icon = guild.iconURL({ extension: "png", size: 256 });
  if (icon) embed.setThumbnail(icon);

  const btnRow = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId("lvlup_toggle")
      .setLabel(cfg.enabled ? "Click To Disable" : "Click To Enable")
      .setEmoji(cfg.enabled ? EMOJI_DISABLED : EMOJI_ENABLED)
      .setStyle(cfg.enabled ? ButtonStyle.Danger : ButtonStyle.Success),
    new ButtonBuilder()
      .setCustomId("lvlup_save")
      .setLabel("Save")
      .setEmoji("💾")
      .setStyle(ButtonStyle.Success),
    new ButtonBuilder()
      .setCustomId("lvlup_edit_msg")
      .setLabel("Set Message")
      .setStyle(ButtonStyle.Primary),
    new ButtonBuilder()
      .setCustomId("lvlup_test")
      .setLabel("Test")
      .setEmoji("🧪")
      .setStyle(ButtonStyle.Secondary),
    new ButtonBuilder()
      .setCustomId("lvlup_cancel")
      .setLabel("Cancel")
      .setStyle(ButtonStyle.Secondary),
  );

  const channelMenu = new ChannelSelectMenuBuilder()
    .setCustomId("lvlup_select_channel")
    .setPlaceholder("Select level-up channel (clear for same channel)")
    .setChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement)
    .setMinValues(0)
    .setMaxValues(1);
  if (typeof channelMenu.setDefaultChannels === "function" && cfg.channelId) {
    channelMenu.setDefaultChannels([cfg.channelId]);
  }
  const channelRow = new ActionRowBuilder().addComponents(channelMenu);

  const modeRow = new ActionRowBuilder().addComponents(
    new StringSelectMenuBuilder()
      .setCustomId("lvlup_select_mode")
      .setPlaceholder("Select announcement style")
      .setMinValues(1)
      .setMaxValues(1)
      .addOptions([
        {
          label: "Text Only",
          value: "text",
          description: "Clean text message with your custom emojis",
          default: cfg.mode === "text",
        },
        {
          label: "Text + Rank Card",
          value: "card",
          description: "Custom message + live Rank Card image",
          default: cfg.mode === "card",
        },
      ]),
  );

  const trackRow = new ActionRowBuilder().addComponents(
    new StringSelectMenuBuilder()
      .setCustomId("lvlup_select_track")
      .setPlaceholder("Choose which level-ups to announce")
      .setMinValues(1)
      .setMaxValues(1)
      .addOptions([
        {
          label: "Both (Text & Voice)",
          value: "both",
          description: "Announce both text and voice level-ups",
          default: cfg.track === "both",
        },
        {
          label: "Text Only",
          value: "text",
          description: "Only announce chat text level-ups",
          default: cfg.track === "text",
        },
        {
          label: "Voice Only",
          value: "voice",
          description: "Only announce voice channel level-ups",
          default: cfg.track === "voice",
        },
      ]),
  );

  return {
    embeds: [embed],
    components: [btnRow, channelRow, modeRow, trackRow],
  };
}

// ==========================================
// MAIN SETUP FUNCTION (same pattern as autorole & media)
// ==========================================

function setupLevelUp(client) {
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
    if (!prefix) return;

    const args = content.slice(prefix.length).trim().split(/\s+/);
    const cmd = (args.shift() || "").toLowerCase();
    if (
      cmd === "lvlup" ||
      cmd === "levelup" ||
      cmd === "lvlsetup" ||
      cmd === "levelsetup"
    ) {
      if (!isAdmin(message.member, message.guild)) {
        return message.reply(
          "❌ Sirf Administrator ya Manage Server permission wale hi Level-Up Setup use kar sakte hain.",
        );
      }
      const cfg = getGuildConfig(message.guild.id);
      return message.reply(buildLevelUpDashboard(message.guild, cfg));
    }
  });

  client.on(Events.InteractionCreate, async (interaction) => {
    if (!interaction.guild) return;
    const cid = interaction.customId || "";
    if (!cid.startsWith("lvlup_")) return;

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
        if (cid === "lvlup_save") {
          const cur = getGuildConfig(interaction.guild.id);
          const saved = saveGuildConfig(interaction.guild.id, cur);
          await interaction.reply({
            embeds: [buildSavedEmbed(saved)],
            flags: MessageFlags.Ephemeral,
          });
          await interaction.message.delete().catch(() => {});
          return;
        }

        if (cid === "lvlup_cancel") {
          return interaction.update({
            content: "❌ Level-Up settings closed.",
            embeds: [],
            components: [],
          });
        }

        if (cid === "lvlup_toggle") {
          const cur = getGuildConfig(interaction.guild.id);
          const next = saveGuildConfig(interaction.guild.id, {
            enabled: !cur.enabled,
          });
          return interaction.update(
            buildLevelUpDashboard(interaction.guild, next),
          );
        }

        if (cid === "lvlup_edit_msg") {
          const cur = getGuildConfig(interaction.guild.id);
          const modal = new ModalBuilder()
            .setCustomId("lvlup_msg_modal")
            .setTitle("Set Level-Up Message");
          const input = new TextInputBuilder()
            .setCustomId("lvlup_text")
            .setLabel("Message ({user}, {level}, {type}, {server})")
            .setStyle(TextInputStyle.Paragraph)
            .setValue(cur.message.slice(0, 1000))
            .setRequired(true);
          modal.addComponents(new ActionRowBuilder().addComponents(input));
          return interaction.showModal(modal);
        }

        if (cid === "lvlup_test") {
          const cur = getGuildConfig(interaction.guild.id);
          const tempCfg = { ...cur, enabled: true };
          const targetChannel =
            (tempCfg.channelId &&
              interaction.guild.channels.cache.get(tempCfg.channelId)) ||
            interaction.channel;

          await interaction.deferReply({ flags: MessageFlags.Ephemeral });
          const content = formatMessage(
            tempCfg.message,
            interaction.member,
            6,
            "Text",
            interaction.guild.name,
          );
          const payload = {
            content,
            allowedMentions: { users: [interaction.user.id] },
          };
          if (tempCfg.mode === "card") {
            try {
              const stats = rankStore.getUserStats(
                interaction.guild.id,
                interaction.user.id,
              );
              let wallpaperPath = null;
              try {
                wallpaperPath = getSelectedWallpaperPath(interaction.user.id);
              } catch {}
              const buf = await createRankCard({
                user: interaction.user,
                wallpaperPath,
                textXP: stats.textXP,
                textRequiredXP: stats.textRequiredXP,
                textLevel: stats.textLevel,
                textMaxLevel: stats.textMaxLevel,
                textRank: stats.textRank,
                voiceXP: stats.voiceXP,
                voiceRequiredXP: stats.voiceRequiredXP,
                voiceLevel: stats.voiceLevel,
                voiceMaxLevel: stats.voiceMaxLevel,
                voiceRank: stats.voiceRank,
              });
              payload.files = [
                { attachment: buf, name: "zenith-levelup-test.png" },
              ];
            } catch {}
          }
          await targetChannel.send(payload);
          return interaction.editReply({
            content: `✅ Test level-up message sent in <#${targetChannel.id}>!`,
          });
        }
      }

      if (interaction.isChannelSelectMenu() && cid === "lvlup_select_channel") {
        const channelId = interaction.values[0] || null;
        const next = saveGuildConfig(interaction.guild.id, { channelId });
        return interaction.update(
          buildLevelUpDashboard(interaction.guild, next),
        );
      }

      if (interaction.isStringSelectMenu() && cid === "lvlup_select_mode") {
        const mode = interaction.values[0] === "card" ? "card" : "text";
        const next = saveGuildConfig(interaction.guild.id, { mode });
        return interaction.update(
          buildLevelUpDashboard(interaction.guild, next),
        );
      }

      if (interaction.isStringSelectMenu() && cid === "lvlup_select_track") {
        const track = ["both", "text", "voice"].includes(interaction.values[0])
          ? interaction.values[0]
          : "both";
        const next = saveGuildConfig(interaction.guild.id, { track });
        return interaction.update(
          buildLevelUpDashboard(interaction.guild, next),
        );
      }

      if (interaction.isModalSubmit() && cid === "lvlup_msg_modal") {
        const msgText = interaction.fields
          .getTextInputValue("lvlup_text")
          .trim();
        const next = saveGuildConfig(interaction.guild.id, {
          message: msgText || DEFAULT_MESSAGE,
        });
        return interaction.update(
          buildLevelUpDashboard(interaction.guild, next),
        );
      }
    } catch (err) {
      console.error("[LevelUpSystem] Interaction error:", err);
      if (!interaction.replied && !interaction.deferred) {
        await interaction
          .reply({
            content: "❌ Level-Up settings update nahi ho saki.",
            flags: MessageFlags.Ephemeral,
          })
          .catch(() => {});
      }
    }
  });

  console.log("[LevelUpSystem] System loaded successfully.");
}

module.exports = { setupLevelUp, sendLevelUpAnnouncement };
