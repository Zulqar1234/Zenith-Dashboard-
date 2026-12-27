"use strict";

const fs = require("node:fs");
const path = require("node:path");
const {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ChannelType,
  EmbedBuilder,
  ModalBuilder,
  PermissionFlagsBits,
  StringSelectMenuBuilder,
  TextInputBuilder,
  TextInputStyle,
} = require("discord.js");
const dashboardSync = require("./dashboardSync");

const STATE_FILE = path.join(__dirname, "tickets-state.json");
const emptyState = () => ({
  counters: {},
  counterSeeds: {},
  openTickets: {},
  lastOpened: {},
});
const pendingOpens = new Set();

function readState() {
  if (!fs.existsSync(STATE_FILE)) return emptyState();
  const parsed = JSON.parse(fs.readFileSync(STATE_FILE, "utf8"));
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new Error("Ticket state file must contain a JSON object.");
  }
  return {
    counters:
      parsed.counters && typeof parsed.counters === "object"
        ? parsed.counters
        : {},
    counterSeeds:
      parsed.counterSeeds && typeof parsed.counterSeeds === "object"
        ? parsed.counterSeeds
        : {},
    openTickets:
      parsed.openTickets && typeof parsed.openTickets === "object"
        ? parsed.openTickets
        : {},
    lastOpened:
      parsed.lastOpened && typeof parsed.lastOpened === "object"
        ? parsed.lastOpened
        : {},
  };
}

let state = readState();

function saveState() {
  const temporaryFile = `${STATE_FILE}.${process.pid}.tmp`;
  fs.writeFileSync(temporaryFile, JSON.stringify(state, null, 2), "utf8");
  fs.renameSync(temporaryFile, STATE_FILE);
}

function getTicketConfig(guildId) {
  const config = dashboardSync.getCachedGuildConfig(guildId);
  if (config?.tickets?.enabled !== true) {
    throw new Error("Ticket system is disabled for this server.");
  }
  return config.tickets;
}

function syncTicketCounters(guildId, config) {
  const panels = config?.tickets?.panels;
  if (!Array.isArray(panels)) return;
  let changed = false;
  for (const panel of panels) {
    if (!panel?.id) continue;
    const key = `${guildId}:${panel.id}`;
    const configuredCount = Math.max(
      0,
      Math.floor(Number(panel.ticketCount) || 0),
    );
    if (state.counterSeeds[key] === undefined) {
      if (state.counters[key] === undefined) {
        state.counters[key] = configuredCount;
      }
      state.counterSeeds[key] = configuredCount;
      changed = true;
    } else if (Number(state.counterSeeds[key]) !== configuredCount) {
      state.counters[key] = configuredCount;
      state.counterSeeds[key] = configuredCount;
      changed = true;
    }
  }
  if (changed) saveState();
}

function buildTicketPanelPayload(panel, ticketConfig) {
  const embed = new EmbedBuilder()
    .setTitle(panel.embedTitle || panel.name || "Support Ticket")
    .setDescription(
      panel.embedDescription || "Click the button below to open a ticket.",
    )
    .setColor(panel.embedColor || "#7c3aed");

  let component;
  if (panel.dropdownEnabled) {
    const types = Array.isArray(ticketConfig.types) ? ticketConfig.types : [];
    if (types.length === 0 || types.length > 25) {
      throw new Error(
        "A dropdown ticket panel needs between 1 and 25 configured ticket types.",
      );
    }
    component = new StringSelectMenuBuilder()
      .setCustomId(`ticket_select:${panel.id}`)
      .setPlaceholder(panel.dropdownPlaceholder || "Select a ticket topic")
      .addOptions(
        types.map((type) => ({
          label: String(type.name || "Ticket").slice(0, 100),
          value: String(type.id),
          ...(type.description
            ? { description: String(type.description).slice(0, 100) }
            : {}),
          ...(type.emoji ? { emoji: type.emoji } : {}),
        })),
      );
  } else {
    const styleName = panel.buttonStyle || "Primary";
    const style = ButtonStyle[styleName];
    if (typeof style !== "number") {
      throw new Error(`Unsupported ticket button style "${styleName}".`);
    }
    component = new ButtonBuilder()
      .setCustomId(`ticket_open:${panel.id}`)
      .setLabel(panel.buttonLabel || "Open Ticket")
      .setStyle(style);
    if (panel.buttonEmoji) component.setEmoji(panel.buttonEmoji);
  }

  return {
    embeds: [embed],
    components: [new ActionRowBuilder().addComponents(component)],
    allowedMentions: { parse: [] },
  };
}

async function sendTicketPanel(guild, panelId, targetChannelId) {
  const ticketConfig = getTicketConfig(guild.id);
  const panel = (ticketConfig.panels || []).find(
    (candidate) => candidate.id === panelId,
  );
  if (!panel) throw new Error("The selected ticket panel is not configured.");
  if (
    panel.panelStatus === "disabled" ||
    !targetChannelId ||
    (panel.panelChannelId && panel.panelChannelId !== targetChannelId)
  ) {
    throw new Error("Choose an enabled panel and its configured Discord channel.");
  }

  const channel =
    guild.channels.cache.get(targetChannelId) ||
    (await guild.channels.fetch(targetChannelId));
  if (!channel?.isTextBased() || typeof channel.send !== "function") {
    throw new Error("The configured ticket panel channel is not a text channel.");
  }

  const sent = await channel.send(buildTicketPanelPayload(panel, ticketConfig));
  if (!/^\d{15,22}$/.test(String(sent?.id || ""))) {
    throw new Error("Discord did not return a valid ticket panel message ID.");
  }
  return sent;
}

function getPanel(ticketConfig, panelId) {
  const panel = (ticketConfig.panels || []).find(
    (candidate) => candidate.id === panelId,
  );
  if (!panel || panel.panelStatus === "disabled") {
    throw new Error("This ticket panel is not available.");
  }
  return panel;
}

function makeTicketName(guild, panel, user, ticketNumber) {
  const rawName = String(panel.ticketNameFormat || "ticket-{ticket_number}-{user}")
    .replace(/\{ticket_number\}|\{count\}/g, String(ticketNumber))
    .replace(/\{ticket_owner\}|\{user\}/g, user.username)
    .replace(/\{ticket_owner_name\}/g, user.displayName || user.username)
    .replace(/\{panel_name\}/g, panel.name || "ticket")
    .replace(/\{server\}/g, guild.name || "server")
    .replace(/\{staff_mention\}/g, "staff");
  const name = rawName
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 100);
  return name || `ticket-${ticketNumber}`;
}

function getCategoryId(guild, ticketConfig, panel, ticketType) {
  const categoryId =
    panel.openCategoryId ||
    ticketType?.categoryId ||
    ticketConfig.global?.mainCategoryIds?.[0] ||
    "";
  const category = categoryId
    ? guild.channels.cache.get(categoryId)
    : null;
  return category?.type === ChannelType.GuildCategory ? category.id : undefined;
}

async function createTicket(interaction, panel, ticketType, answers = []) {
  const guild = interaction.guild;
  const user = interaction.user;
  if (!guild || !user) throw new Error("Ticket creation requires a server member.");

  const ticketConfig = getTicketConfig(guild.id);
  const guildPanel = getPanel(ticketConfig, panel.id);
  syncTicketCounters(guild.id, { tickets: ticketConfig });
  const ticketKey = `${guild.id}:${user.id}`;
  if (pendingOpens.has(ticketKey)) {
    throw new Error("Your ticket is already being created.");
  }
  pendingOpens.add(ticketKey);
  try {
    const existing = Object.values(state.openTickets).filter(
      (ticket) =>
        ticket.guildId === guild.id &&
        ticket.userId === user.id &&
        !ticket.closedAt,
    ).length;
    const maxOpen = Number(
      guildPanel.maxTicketsPerUser ||
        ticketConfig.global?.maxActivePerUser ||
        ticketConfig.maxOpenPerUser ||
        1,
    );
    if (maxOpen > 0 && existing >= maxOpen) {
      throw new Error(`You already have the maximum of ${maxOpen} open tickets.`);
    }

    const lastOpened = Number(state.lastOpened[ticketKey] || 0);
    const cooldownMs = Math.max(0, Number(guildPanel.cooldownSeconds || 0)) * 1000;
    const remaining = lastOpened + cooldownMs - Date.now();
    if (remaining > 0) {
      throw new Error(`Please wait ${Math.ceil(remaining / 1000)} seconds before opening another ticket.`);
    }

    const counterKey = `${guild.id}:${guildPanel.id}`;
    const ticketNumber =
      Math.max(0, Number(state.counters[counterKey]) || 0) + 1;
    const roleIds = new Set([
      ...(guildPanel.supportRoleIds || []),
      ...(guildPanel.additionalRoleIds || []),
      ...(ticketConfig.global?.supportRoleIds || []),
      ticketConfig.supportRoleId,
    ].filter(Boolean));
    const permissionOverwrites = [
      {
        id: guild.roles.everyone.id,
        deny: [PermissionFlagsBits.ViewChannel],
      },
      {
        id: user.id,
        allow: [
          PermissionFlagsBits.ViewChannel,
          PermissionFlagsBits.SendMessages,
          PermissionFlagsBits.ReadMessageHistory,
          PermissionFlagsBits.AttachFiles,
          PermissionFlagsBits.EmbedLinks,
        ],
      },
      ...[...roleIds]
        .filter((id) => guild.roles.cache.has(id))
        .map((id) => ({
          id,
          allow: [
            PermissionFlagsBits.ViewChannel,
            PermissionFlagsBits.SendMessages,
            PermissionFlagsBits.ReadMessageHistory,
          ],
        })),
    ];
    if (interaction.client?.user?.id) {
      permissionOverwrites.push({
        id: interaction.client.user.id,
        allow: [
          PermissionFlagsBits.ViewChannel,
          PermissionFlagsBits.SendMessages,
          PermissionFlagsBits.ReadMessageHistory,
          PermissionFlagsBits.ManageChannels,
        ],
      });
    }

    const channel = await guild.channels.create({
      name: makeTicketName(guild, guildPanel, user, ticketNumber),
      type: ChannelType.GuildText,
      parent: getCategoryId(guild, ticketConfig, guildPanel, ticketType),
      permissionOverwrites,
      reason: `Ticket opened by ${user.username} (${user.id})`,
    });
    if (!/^\d{15,22}$/.test(String(channel?.id || ""))) {
      throw new Error("Discord did not return a valid ticket channel ID.");
    }

    const description = String(
      guildPanel.welcomeMessage || "Support will be with you shortly.",
    )
      .replace(/\{user\}/g, `<@${user.id}>`)
      .replace(/\{username\}/g, user.displayName || user.username)
      .replace(/\{ticket_number\}|\{count\}/g, String(ticketNumber))
      .replace(/\{panel_name\}/g, guildPanel.name || "Support")
      .replace(/\{server\}/g, guild.name || "server");
    const embed = new EmbedBuilder()
      .setTitle(guildPanel.embedTitle || "Ticket")
      .setDescription(
        [
          description,
          ...answers.map(
            ({ question, answer }) =>
              `**${String(question).slice(0, 200)}**\n${String(answer).slice(0, 1000)}`,
          ),
        ]
          .filter(Boolean)
          .join("\n\n")
          .slice(0, 4096),
      )
      .setColor(guildPanel.embedColor || "#7c3aed");
    const components = guildPanel.allowCloseButton === false
      ? []
      : [
          new ActionRowBuilder().addComponents(
            new ButtonBuilder()
              .setCustomId(`ticket_close:${guildPanel.id}`)
              .setLabel("Close Ticket")
              .setStyle(ButtonStyle.Danger),
          ),
        ];

    try {
      const firstMessage = await channel.send({
        content: guildPanel.pingCreator ? `<@${user.id}>` : undefined,
        embeds: [embed],
        components,
        allowedMentions: {
          parse: [],
          users: guildPanel.pingCreator ? [user.id] : [],
        },
      });
      if (!/^\d{15,22}$/.test(String(firstMessage?.id || ""))) {
        throw new Error("Discord did not confirm the first ticket message.");
      }
      const previousCounter = state.counters[counterKey];
      const previousLastOpened = state.lastOpened[ticketKey];
      state.counters[counterKey] = ticketNumber;
      state.lastOpened[ticketKey] = Date.now();
      state.openTickets[channel.id] = {
        guildId: guild.id,
        panelId: guildPanel.id,
        userId: user.id,
        channelId: channel.id,
        openedAt: new Date().toISOString(),
      };
      try {
        saveState();
      } catch (error) {
        if (previousCounter === undefined) delete state.counters[counterKey];
        else state.counters[counterKey] = previousCounter;
        if (previousLastOpened === undefined) delete state.lastOpened[ticketKey];
        else state.lastOpened[ticketKey] = previousLastOpened;
        delete state.openTickets[channel.id];
        throw error;
      }
    } catch (error) {
      try {
        await channel.delete("Ticket setup failed; removing incomplete ticket.");
      } catch (cleanupError) {
        console.error(
          `[Ticket] Could not remove incomplete channel ${channel.id}:`,
          cleanupError,
        );
      }
      throw error;
    }

    return channel;
  } finally {
    pendingOpens.delete(ticketKey);
  }
}

async function showTicketQuestions(interaction, panel, ticketTypeId = "") {
  const questions = Array.isArray(panel.questions) ? panel.questions : [];
  if (questions.length > 5) {
    throw new Error("Discord ticket forms support up to 5 questions per panel.");
  }
  const modal = new ModalBuilder()
    .setCustomId(`ticket_modal:${panel.id}:${ticketTypeId}`)
    .setTitle(String(panel.embedTitle || panel.name || "Open a ticket").slice(0, 45));
  for (let index = 0; index < questions.length; index += 1) {
    const question = questions[index];
    modal.addComponents(
      new ActionRowBuilder().addComponents(
        new TextInputBuilder()
          .setCustomId(`q_${index}`)
          .setLabel(String(question.label || "Question").slice(0, 45))
          .setPlaceholder(String(question.placeholder || "").slice(0, 100))
          .setStyle(
            question.style === "paragraph"
              ? TextInputStyle.Paragraph
              : TextInputStyle.Short,
          )
          .setRequired(question.required !== false),
      ),
    );
  }
  await interaction.showModal(modal);
}

async function replyError(interaction, error) {
  console.error(
    `[Ticket] Interaction failed guild=${interaction.guildId || "unknown"}:`,
    error,
  );
  const content =
    error instanceof Error ? error.message : "Ticket action failed.";
  if (interaction.deferred || interaction.replied) {
    await interaction.followUp({ content, ephemeral: true });
  } else {
    await interaction.reply({ content, ephemeral: true });
  }
}

function setupTicketSystem(client) {
  client.on("interactionCreate", async (interaction) => {
    const customId = String(interaction.customId || "");
    if (!interaction.guildId || !customId.startsWith("ticket_")) return;
    try {
      const cachedConfig = dashboardSync.getCachedGuildConfig(interaction.guildId);
      const ticketConfig = cachedConfig?.tickets;
      if (!ticketConfig) throw new Error("Ticket settings are not loaded yet.");
      if (
        ticketConfig.enabled !== true &&
        !customId.startsWith("ticket_close:")
      ) {
        throw new Error("Ticket system is disabled for this server.");
      }
      if (customId.startsWith("ticket_open:")) {
        const [, panelId] = customId.split(":");
        const panel = getPanel(ticketConfig, panelId);
        if (panel.questionsEnabled && panel.questions?.length) {
          await showTicketQuestions(interaction, panel);
          return;
        }
        const channel = await createTicket(interaction, panel);
        await interaction.reply({
          content: `Your ticket is ready: <#${channel.id}>`,
          ephemeral: true,
        });
        return;
      }

      if (customId.startsWith("ticket_select:")) {
        const [, panelId] = customId.split(":");
        const panel = getPanel(ticketConfig, panelId);
        const ticketTypeId = String(interaction.values?.[0] || "");
        const ticketType = (ticketConfig.types || []).find(
          (type) => type.id === ticketTypeId,
        );
        if (!ticketType) throw new Error("Choose a valid ticket category.");
        if (panel.questionsEnabled && panel.questions?.length) {
          await showTicketQuestions(interaction, panel, ticketTypeId);
          return;
        }
        const channel = await createTicket(interaction, panel, ticketType);
        await interaction.reply({
          content: `Your ticket is ready: <#${channel.id}>`,
          ephemeral: true,
        });
        return;
      }

      if (customId.startsWith("ticket_modal:")) {
        const [, panelId, ticketTypeId] = customId.split(":");
        const panel = getPanel(ticketConfig, panelId);
        const ticketType = ticketTypeId
          ? (ticketConfig.types || []).find((type) => type.id === ticketTypeId)
          : undefined;
        if (ticketTypeId && !ticketType) {
          throw new Error("The selected ticket category is no longer available.");
        }
        const answers = (panel.questions || [])
          .map((question, index) => ({
            question: question.label,
            answer: interaction.fields.getTextInputValue(`q_${index}`),
          }))
          .filter((entry) => entry.answer);
        await interaction.deferReply({ ephemeral: true });
        const channel = await createTicket(
          interaction,
          panel,
          ticketType,
          answers,
        );
        await interaction.editReply({
          content: `Your ticket is ready: <#${channel.id}>`,
        });
        return;
      }

      if (customId.startsWith("ticket_close:")) {
        const channel = interaction.channel;
        const ticket = state.openTickets[channel?.id];
        if (!ticket || ticket.guildId !== interaction.guildId) {
          throw new Error("This channel is not an open Zenith ticket.");
        }
        const panel = (ticketConfig.panels || []).find(
          (candidate) => candidate.id === ticket.panelId,
        );
        const roleIds = new Set([
          ...(panel?.supportRoleIds || []),
          ...(ticketConfig.global?.supportRoleIds || []),
          ticketConfig.supportRoleId,
        ].filter(Boolean));
        const isSupport = [...roleIds].some((id) =>
          interaction.member?.roles?.cache?.has(id),
        );
        if (ticket.userId !== interaction.user?.id && !isSupport) {
          throw new Error("Only the ticket owner or support team can close this ticket.");
        }
        await channel.permissionOverwrites.edit(ticket.userId, {
          SendMessages: false,
        });
        ticket.closedAt = new Date().toISOString();
        saveState();
        await interaction.reply({
          content: "Ticket closed. The owner can still read the conversation.",
          ephemeral: true,
        });
      }
    } catch (error) {
      await replyError(interaction, error);
    }
  });
}

module.exports = {
  setupTicketSystem,
  sendTicketPanel,
  syncTicketCounters,
};
