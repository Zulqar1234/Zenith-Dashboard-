"use strict";

const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const {
  Events,
  EmbedBuilder,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  PermissionFlagsBits,
  MessageFlags,
  ChannelType,
} = require("discord.js");
const dashboardSync = require("./dashboardSync");

const DATA_FILE = path.join(__dirname, "suggestions.json");
const PREFIXES = ["~", "."];
const THREAD_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 days
const CLEANUP_INTERVAL_MS = 60 * 60 * 1000; // check every 1 hour

// Aapke exact custom emojis (preserved)
const EMOJIS = {
  pending: "<a:1473933084939255850:1584435892926418984>",
  approved: "🟢",
  denied: "⛔",
  upvote: "<:1473933008963637289:1584435448053370962>",
  downvote: "<:1473933003616026634:1584100102937776240>",
};

// ==========================================
// JSON STORAGE
// ==========================================

function readStore() {
  try {
    if (!fs.existsSync(DATA_FILE)) return { guilds: {}, suggestions: {} };
    const raw = fs.readFileSync(DATA_FILE, "utf8").trim();
    if (!raw) return { guilds: {}, suggestions: {} };
    const parsed = JSON.parse(raw);
    return {
      guilds:
        parsed?.guilds && typeof parsed.guilds === "object"
          ? parsed.guilds
          : {},
      suggestions:
        parsed?.suggestions && typeof parsed.suggestions === "object"
          ? parsed.suggestions
          : {},
    };
  } catch (error) {
    console.error("[suggestions] Failed to read suggestions.json:", error);
    return { guilds: {}, suggestions: {} };
  }
}

function getSuggestionSettings(guildId) {
  const dashboard = dashboardSync.getCachedGuildConfig(guildId)?.suggestions;
  if (dashboard) return dashboard;
  const local = readStore().guilds[String(guildId)];
  return local ? { enabled: true, channelIds: [local.channelId] } : null;
}

function getSuggestionChannelId(guildId) {
  const settings = getSuggestionSettings(guildId);
  return (
    settings?.channelId ||
    (Array.isArray(settings?.channelIds) ? settings.channelIds[0] : null) ||
    null
  );
}

function writeStore(store) {
  try {
    const tmp = `${DATA_FILE}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(store, null, 2), "utf8");
    fs.renameSync(tmp, DATA_FILE);
  } catch (error) {
    console.error("[suggestions] Failed to write suggestions.json:", error);
  }
}

function generateSuggestionId(existing) {
  for (let i = 0; i < 10; i++) {
    const id = `SG-${crypto.randomBytes(3).toString("hex")}`;
    if (!existing[id]) return id;
  }
  return `SG-${Date.now().toString(16).slice(-6)}`;
}

// ==========================================
// EMBED & BUTTON BUILDERS (100% SNITCH STYLE)
// ==========================================

const STATUS_META = {
  pending: { label: `${EMOJIS.pending} Pending`, color: 0xf5a600 },
  approved: { label: `${EMOJIS.approved} Approved`, color: 0x22c55e },
  denied: { label: `${EMOJIS.denied} Denied`, color: 0xef4444 },
};

function buildSuggestionEmbed(record) {
  const status = STATUS_META[record.status] || STATUS_META.pending;
  const displayName = record.authorDisplayName || record.authorName;
  const footerUsername = record.authorUsername || record.authorName;

  const embed = new EmbedBuilder()
    .setColor(status.color)
    .setAuthor({
      name: displayName,
      iconURL: record.authorAvatar || undefined,
    })
    .setDescription(record.content)
    .addFields(
      {
        name: "Suggestion ID",
        value: `\`${record.id}\``,
        inline: true,
      },
      {
        name: "Status",
        value: status.label,
        inline: true,
      },
    )
    .setFooter({
      text: `Suggested by ${footerUsername}`,
    })
    .setTimestamp(record.createdAt || Date.now());

  if (record.authorAvatar) {
    embed.setThumbnail(record.authorAvatar);
  }

  if (record.reason) {
    embed.addFields({
      name: record.status === "approved" ? "Approval Reason" : "Denial Reason",
      value: record.reason,
      inline: false,
    });
  }

  if (record.imageUrl) {
    embed.setImage(record.imageUrl);
  }

  return embed;
}

function buildVoteRow(record) {
  const upCount = Array.isArray(record.upvotes) ? record.upvotes.length : 0;
  const downCount = Array.isArray(record.downvotes)
    ? record.downvotes.length
    : 0;
  const closed = record.status !== "pending";

  const upButton = new ButtonBuilder()
    .setCustomId(`suggest_up:${record.id}`)
    .setEmoji(EMOJIS.upvote)
    .setStyle(ButtonStyle.Secondary)
    .setDisabled(closed);
  if (upCount > 0) upButton.setLabel(String(upCount));

  const downButton = new ButtonBuilder()
    .setCustomId(`suggest_down:${record.id}`)
    .setEmoji(EMOJIS.downvote)
    .setStyle(ButtonStyle.Secondary)
    .setDisabled(closed);
  if (downCount > 0) downButton.setLabel(String(downCount));

  return new ActionRowBuilder().addComponents(upButton, downButton);
}

// ==========================================
// CORE ACTIONS
// ==========================================

function isStaff(member) {
  return (
    member?.permissions?.has(PermissionFlagsBits.ManageGuild) ||
    member?.permissions?.has(PermissionFlagsBits.Administrator)
  );
}

async function createSuggestionMessage({
  guild,
  channel,
  author,
  member = null,
  content,
  imageUrl = null,
}) {
  const store = readStore();
  const id = generateSuggestionId(store.suggestions);

  const displayName =
    member?.displayName || author.globalName || author.username;

  const record = {
    id,
    guildId: guild.id,
    channelId: channel.id,
    messageId: null,
    threadId: null,
    authorId: author.id,
    authorDisplayName: displayName,
    authorUsername: author.username,
    authorName: author.username,
    authorAvatar: author.displayAvatarURL({ extension: "png", size: 256 }),
    content: String(content || "").slice(0, 3800),
    imageUrl,
    status: "pending",
    reason: null,
    upvotes: [],
    downvotes: [],
    createdAt: Date.now(),
  };

  const sent = await channel.send({
    embeds: [buildSuggestionEmbed(record)],
    components: [buildVoteRow(record)],
  });

  record.messageId = sent.id;

  // Auto-create thread under the suggestion message (shows as sub-channel in sidebar)
  try {
    if (
      channel.type === ChannelType.GuildText ||
      channel.type === ChannelType.GuildAnnouncement
    ) {
      const thread = await sent.startThread({
        name: `Suggestion ${id}`,
        autoArchiveDuration: 10080, // 7 days
      });
      record.threadId = thread.id;

      // Welcome message inside thread matching screenshot exactly
      await thread
        .send(
          `Hey <@${author.id}>, I have created this thread for you to discuss your suggestion in.`,
        )
        .catch(() => {});
    }
  } catch (error) {
    console.warn(
      `[suggestions] Could not create thread for ${id}:`,
      error.message,
    );
  }

  store.suggestions[id] = record;
  writeStore(store);

  return { record, message: sent };
}

async function updateSuggestionStatus(
  client,
  message,
  idArg,
  nextStatus,
  reason,
) {
  const store = readStore();
  const rawId = String(idArg || "").trim();
  const key = Object.keys(store.suggestions).find(
    (k) => k.toLowerCase() === rawId.toLowerCase(),
  );

  if (!key) {
    return message.reply(`❌ Suggestion \`${rawId || "N/A"}\` nahi mili.`);
  }

  const record = store.suggestions[key];
  if (record.guildId !== message.guild.id) {
    return message.reply("❌ Yeh suggestion is server ki nahi hai.");
  }

  record.status = nextStatus;
  record.reason = reason ? String(reason).slice(0, 1000) : null;
  writeStore(store);

  const channel = await client.channels
    .fetch(record.channelId)
    .catch(() => null);
  if (channel?.isTextBased?.()) {
    const targetMsg = await channel.messages
      .fetch(record.messageId)
      .catch(() => null);
    if (targetMsg) {
      await targetMsg
        .edit({
          embeds: [buildSuggestionEmbed(record)],
          components: [buildVoteRow(record)],
        })
        .catch(() => {});
    }
  }

  if (record.threadId) {
    const thread = await client.channels
      .fetch(record.threadId)
      .catch(() => null);
    if (thread?.isThread?.()) {
      const statusText = STATUS_META[nextStatus]?.label || nextStatus;
      await thread
        .send(
          `📢 Status updated to **${statusText}** by <@${message.author.id}>` +
            (record.reason ? `\n**Reason:** ${record.reason}` : ""),
        )
        .catch(() => {});
    }
  }

  return message.reply({
    embeds: [
      new EmbedBuilder()
        .setColor(STATUS_META[nextStatus]?.color || 0xf5a600)
        .setTitle("Suggestion Updated")
        .setDescription(
          `Suggestion \`${record.id}\` is now **${STATUS_META[nextStatus]?.label}**.` +
            (record.reason ? `\n**Reason:** ${record.reason}` : ""),
        )
        .setTimestamp(),
    ],
  });
}

// ==========================================
// AUTO-DELETE THREADS AFTER 7 DAYS
// ==========================================

async function cleanupExpiredThreads(client) {
  const store = readStore();
  const now = Date.now();
  let changed = false;

  for (const record of Object.values(store.suggestions)) {
    if (!record?.threadId) continue;
    const createdAt = Number(record.createdAt || 0);
    if (!createdAt || now - createdAt < THREAD_TTL_MS) continue;

    try {
      const thread = await client.channels
        .fetch(record.threadId)
        .catch((err) => {
          if (err?.code === 10003) return "DELETED"; // Unknown Channel
          return null;
        });

      if (thread === "DELETED") {
        record.threadId = null;
        record.threadDeletedAt = now;
        changed = true;
        continue;
      }

      if (thread && typeof thread.delete === "function") {
        await thread.delete("Suggestion thread expired after 7 days");
        record.threadId = null;
        record.threadDeletedAt = now;
        changed = true;
        console.log(`[suggestions] Auto-deleted thread for ${record.id}`);
      }
    } catch (error) {
      if (error?.code === 10003) {
        record.threadId = null;
        record.threadDeletedAt = now;
        changed = true;
      } else {
        console.warn(
          `[suggestions] Could not delete expired thread ${record.threadId} (${record.id}):`,
          error.message,
        );
      }
    }
  }

  if (changed) writeStore(store);
}

// ==========================================
// SETUP FUNCTION (wired in index.js)
// ==========================================

function setupSuggestions(client) {
  client.on(Events.MessageCreate, async (message) => {
    try {
      if (
        !message.guild ||
        !message.author ||
        message.author.bot ||
        message.webhookId
      ) {
        return;
      }
      const dashboardSettings =
        dashboardSync.getCachedGuildConfig(message.guild.id)?.suggestions;
      if (dashboardSettings?.enabled === false) return;

      const content = String(message.content || "").trim();
      const matchedPrefix = PREFIXES.find((p) => content.startsWith(p)) || null;

      // 1. Handle commands: ~suggest / ~suggestion / ~suggestions (also with .)
      if (matchedPrefix) {
        const parts = content.slice(matchedPrefix.length).trim().split(/\s+/);
        const cmd = parts.shift()?.toLowerCase();
        if (!["suggest", "suggestion", "suggestions"].includes(cmd)) return;

        const sub = (parts[0] || "").toLowerCase();

        // Setup channel
        if (sub === "setup" || sub === "setchannel" || sub === "channel") {
          if (dashboardSettings) {
            return message.reply(
              "Suggestion channels are managed from the Zenith dashboard.",
            );
          }
          if (!isStaff(message.member)) {
            return message.reply(
              "❌ You need **Manage Server** or **Administrator** permission to set up suggestions.",
            );
          }

          const targetChannel =
            message.mentions.channels.first() ||
            (parts[1] &&
              message.guild.channels.cache.get(
                parts[1].replace(/[<#>]/g, ""),
              )) ||
            message.channel;

          if (!targetChannel?.isTextBased?.()) {
            return message.reply("❌ Please mention a valid text channel.");
          }

          const store = readStore();
          store.guilds[message.guild.id] = {
            channelId: targetChannel.id,
            updatedAt: Date.now(),
          };
          writeStore(store);

          return message.reply({
            embeds: [
              new EmbedBuilder()
                .setColor(0xf5a600)
                .setTitle("Suggestions Setup Complete")
                .setDescription(
                  `All new suggestions will be posted in <#${targetChannel.id}>.\n\n` +
                    `• Members can type directly in <#${targetChannel.id}> or use \`${matchedPrefix}suggest <idea>\`\n` +
                    `• Staff: \`${matchedPrefix}suggest approve <SG-ID> [reason]\`\n` +
                    `• Staff: \`${matchedPrefix}suggest deny <SG-ID> [reason]\`\n` +
                    `• Staff: \`${matchedPrefix}suggest pending <SG-ID>\``,
                )
                .setTimestamp(),
            ],
          });
        }

        // Disable
        if (sub === "disable" || sub === "off") {
          if (dashboardSettings) {
            return message.reply(
              "Enable or disable Suggestions from the Zenith dashboard.",
            );
          }
          if (!isStaff(message.member)) {
            return message.reply(
              "❌ You need **Manage Server** or **Administrator** permission.",
            );
          }
          const store = readStore();
          delete store.guilds[message.guild.id];
          writeStore(store);
          return message.reply("✅ Suggestions channel disabled.");
        }

        // Status
        if (sub === "status") {
          const chId = getSuggestionChannelId(message.guild.id);
          return message.reply(
            chId
              ? `📌 Suggestions channel is currently set to <#${chId}>.`
              : `⚠️ Suggestions is not set up yet. Use \`${matchedPrefix}suggest setup #channel\`.`,
          );
        }

        // Approve / Deny / Pending
        if (sub === "approve" || sub === "accept") {
          if (!isStaff(message.member)) {
            return message.reply("❌ Only staff can approve suggestions.");
          }
          const id = parts[1];
          const reason = parts.slice(2).join(" ");
          return updateSuggestionStatus(
            client,
            message,
            id,
            "approved",
            reason,
          );
        }

        if (sub === "deny" || sub === "reject") {
          if (!isStaff(message.member)) {
            return message.reply("❌ Only staff can deny suggestions.");
          }
          const id = parts[1];
          const reason = parts.slice(2).join(" ");
          return updateSuggestionStatus(client, message, id, "denied", reason);
        }

        if (sub === "pending" || sub === "reset") {
          if (!isStaff(message.member)) {
            return message.reply("❌ Only staff can reset suggestion status.");
          }
          const id = parts[1];
          return updateSuggestionStatus(client, message, id, "pending", null);
        }

        // Submit suggestion via command: ~suggest <text>
        const idea = parts.join(" ").trim();
        if (!idea) {
          return message.reply(
            `Usage:\n` +
              `• \`${matchedPrefix}suggest <your suggestion>\`\n` +
              `• \`${matchedPrefix}suggest setup #channel\` *(staff)*\n` +
              `• \`${matchedPrefix}suggest approve <SG-ID> [reason]\` *(staff)*\n` +
              `• \`${matchedPrefix}suggest deny <SG-ID> [reason]\` *(staff)*\n` +
              `• \`${matchedPrefix}suggest pending <SG-ID>\` *(staff)*`,
          );
        }

        const channelId = getSuggestionChannelId(message.guild.id);
        if (!channelId) {
          return message.reply(
            `⚠️ Suggestions channel is not set up yet. Ask an admin to run \`${matchedPrefix}suggest setup #channel\`.`,
          );
        }

        const targetChannel = await client.channels
          .fetch(channelId)
          .catch(() => null);
        if (!targetChannel?.isTextBased?.()) {
          return message.reply(
            "❌ Configured suggestions channel could not be found.",
          );
        }

        const firstImage = message.attachments.find((att) =>
          String(att.contentType || "").startsWith("image/"),
        );
        if (firstImage && dashboardSettings?.allowImages === false) {
          return message.reply("Images are disabled for suggestions in this server.");
        }
        if (
          dashboardSettings?.allowLinks === false &&
          /https?:\/\/\S+/i.test(idea)
        ) {
          return message.reply("Links are disabled for suggestions in this server.");
        }

        const { record } = await createSuggestionMessage({
          guild: message.guild,
          channel: targetChannel,
          author: message.author,
          member: message.member,
          content: idea,
          imageUrl: firstImage?.url || null,
        });

        return message.reply(
          `✅ Your suggestion \`${record.id}\` has been posted in <#${targetChannel.id}>!`,
        );
      }

      // 2. Auto-convert normal messages sent inside configured #suggestions channel
      const configuredChannelId = getSuggestionChannelId(message.guild.id);
      if (!configuredChannelId || message.channel.id !== configuredChannelId)
        return;

      const firstImage = message.attachments.find((att) =>
        String(att.contentType || "").startsWith("image/"),
      );
      if (firstImage && dashboardSettings?.allowImages === false) return;
      if (
        dashboardSettings?.allowLinks === false &&
        /https?:\/\/\S+/i.test(content)
      ) {
        return message.reply("Links are disabled for suggestions in this server.");
      }
      if (!content && !firstImage) return;

      await message.delete().catch(() => {});

      await createSuggestionMessage({
        guild: message.guild,
        channel: message.channel,
        author: message.author,
        member: message.member,
        content: content || "*(Image suggestion)*",
        imageUrl: firstImage?.url || null,
      });
    } catch (error) {
      console.error("[suggestions] MessageCreate error:", error);
    }
  });

  // 3. Interactive upvote / downvote button handler
  client.on(Events.InteractionCreate, async (interaction) => {
    try {
      if (
        interaction.guildId &&
        dashboardSync.getCachedGuildConfig(interaction.guildId)?.suggestions
          ?.enabled === false
      ) {
        return;
      }
      if (!interaction.isButton()) return;
      if (
        !interaction.customId.startsWith("suggest_up:") &&
        !interaction.customId.startsWith("suggest_down:")
      ) {
        return;
      }

      const [action, id] = interaction.customId.split(":");
      const store = readStore();
      const record = store.suggestions[id];
      if (!record) {
        return interaction.reply({
          content: "❌ This suggestion is no longer available.",
          flags: MessageFlags.Ephemeral,
        });
      }

      if (record.status !== "pending") {
        return interaction.reply({
          content: `This suggestion is already **${record.status}**.`,
          flags: MessageFlags.Ephemeral,
        });
      }

      const userId = interaction.user.id;
      record.upvotes = Array.isArray(record.upvotes) ? record.upvotes : [];
      record.downvotes = Array.isArray(record.downvotes)
        ? record.downvotes
        : [];

      if (action === "suggest_up") {
        if (record.upvotes.includes(userId)) {
          record.upvotes = record.upvotes.filter((u) => u !== userId);
        } else {
          record.upvotes.push(userId);
          record.downvotes = record.downvotes.filter((u) => u !== userId);
        }
      } else {
        if (record.downvotes.includes(userId)) {
          record.downvotes = record.downvotes.filter((u) => u !== userId);
        } else {
          record.downvotes.push(userId);
          record.upvotes = record.upvotes.filter((u) => u !== userId);
        }
      }

      writeStore(store);

      return interaction.update({
        embeds: [buildSuggestionEmbed(record)],
        components: [buildVoteRow(record)],
      });
    } catch (error) {
      console.error("[suggestions] InteractionCreate error:", error);
      if (!interaction.replied && !interaction.deferred) {
        await interaction
          .reply({
            content: "❌ Could not update your vote.",
            flags: MessageFlags.Ephemeral,
          })
          .catch(() => {});
      }
    }
  });

  client.once(Events.ClientReady, () => {
    void cleanupExpiredThreads(client);
    const timer = setInterval(() => {
      void cleanupExpiredThreads(client);
    }, CLEANUP_INTERVAL_MS);
    if (typeof timer.unref === "function") timer.unref();
  });

  console.log("✅ Suggestion system loaded");
}

module.exports = { setupSuggestions };
