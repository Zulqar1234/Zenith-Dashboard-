"use strict";

const fs = require("node:fs");
const path = require("node:path");
const {
  AuditLogEvent,
  EmbedBuilder,
  Events,
  PermissionFlagsBits,
} = require("discord.js");
const dashboardSync = require("./dashboardSync");

const CONFIG_FILE = path.join(__dirname, "logging-config.json");
const ACTIONS = Object.freeze([
  "messageEdit",
  "messageDelete",
  "guildBanAdd",
  "guildBanRemove",
  "memberMute",
  "memberUnmute",
  "roleAdded",
  "roleRemoved",
  "roleUpdate",
  "roleDelete",
  "roleCreated",
  "channelUpdate",
  "channelCreate",
  "channelDelete",
  "memberKicked",
  "voiceJoin",
  "voiceLeave",
  "reactionAdded",
  "reactionRemoved",
]);
const warnedAboutAuditPermissions = new Set();
const DASHBOARD_ACTION_IDS = {
  voiceJoin: "vc_join",
  voiceLeave: "vc_leave",
};

function readConfig() {
  if (!fs.existsSync(CONFIG_FILE)) return {};
  const parsed = JSON.parse(fs.readFileSync(CONFIG_FILE, "utf8"));
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new Error("logging-config.json must contain a JSON object.");
  }
  return parsed;
}

function shorten(value, limit = 1000) {
  const text = String(value || "").trim();
  if (!text) return "Not available";
  return text.length > limit ? `${text.slice(0, limit - 1)}…` : text;
}

function embedFor(title, description, fields = []) {
  const embed = new EmbedBuilder()
    .setColor(0xe94b5f)
    .setTitle(shorten(title, 256))
    .setDescription(shorten(description, 4000))
    .setTimestamp();
  const validFields = fields
    .filter((field) => field && field.name)
    .slice(0, 25)
    .map((field) => ({
      name: shorten(field.name, 256),
      value: shorten(field.value, 1024),
      inline: Boolean(field.inline),
    }));
  if (validFields.length) embed.addFields(validFields);
  return embed;
}

async function sendLog(guild, actionKey, title, description, fields = []) {
  if (!guild || !ACTIONS.includes(actionKey)) return;
  const dashboardLogging =
    dashboardSync.getCachedGuildConfig(guild.id)?.logging;
  const dashboardActionId =
    DASHBOARD_ACTION_IDS[actionKey] ||
    actionKey.replace(/[A-Z]/g, (letter) => `_${letter.toLowerCase()}`);
  const dashboardAction = dashboardLogging?.actions?.find(
    (action) => action.id === dashboardActionId,
  );
  const guildConfig = dashboardLogging
    ? {
        enabled: dashboardLogging.enabled,
        globalChannelId: dashboardLogging.globalChannelId,
        actions: {
          [actionKey]: dashboardAction
            ? {
                enabled: dashboardAction.enabled,
                channelId: dashboardAction.channelId,
              }
            : { enabled: false },
        },
      }
    : readConfig()[guild.id];
  if (!guildConfig?.enabled || !guildConfig.actions?.[actionKey]?.enabled) return;

  const actionConfig = guildConfig.actions[actionKey];
  const channelId = actionConfig.channelId || guildConfig.globalChannelId;
  if (!channelId) return;
  const channel = guild.channels.cache.get(channelId);
  if (!channel?.isTextBased?.() || channel.isThread?.()) {
    console.error(`[Logging] Configured ${actionKey} channel ${channelId} is unavailable in ${guild.id}.`);
    return;
  }
  const botMember = guild.members.me;
  const permissions = botMember ? channel.permissionsFor(botMember) : null;
  if (
    !permissions?.has(PermissionFlagsBits.ViewChannel) ||
    !permissions.has(PermissionFlagsBits.SendMessages)
  ) {
    console.error(`[Logging] The bot cannot send logs to channel ${channelId} in ${guild.id}.`);
    return;
  }
  await channel.send({
    embeds: [embedFor(title, description, fields)],
    allowedMentions: { parse: [] },
  });
}

function listen(client, event, handler) {
  client.on(event, (...args) => {
    Promise.resolve()
      .then(() => handler(...args))
      .catch((error) => console.error(`[Logging] ${event} handler failed:`, error));
  });
}

function memberLabel(member) {
  return member?.user?.tag || member?.user?.username || member?.id || "Unknown member";
}

function channelLabel(channel) {
  return channel ? `#${channel.name || channel.id}` : "Unknown channel";
}

function setupLogging(client) {
  listen(client, Events.MessageUpdate, async (oldMessage, newMessage) => {
    const message = newMessage.guild ? newMessage : oldMessage;
    if (!message.guild) return;
    await sendLog(
      message.guild,
      "messageEdit",
      "Message Edited",
      `${memberLabel(newMessage.member)} edited a message in ${channelLabel(newMessage.channel)}.`,
      [
        { name: "Before", value: oldMessage.content },
        { name: "After", value: newMessage.content },
        { name: "Message", value: newMessage.url },
      ],
    );
  });

  listen(client, Events.MessageDelete, async (message) => {
    if (!message.guild) return;
    await sendLog(
      message.guild,
      "messageDelete",
      "Message Deleted",
      `A message was deleted in ${channelLabel(message.channel)}.`,
      [
        { name: "Author", value: memberLabel(message.member || message.author) },
        { name: "Content", value: message.content },
        { name: "Message ID", value: message.id },
      ],
    );
  });

  listen(client, Events.GuildBanAdd, async (ban) => {
    await sendLog(
      ban.guild,
      "guildBanAdd",
      "Member Banned",
      `${ban.user.tag} was banned from the server.`,
      [{ name: "Reason", value: ban.reason }],
    );
  });

  listen(client, Events.GuildBanRemove, async (ban) => {
    await sendLog(
      ban.guild,
      "guildBanRemove",
      "Member Unbanned",
      `${ban.user.tag} was unbanned from the server.`,
    );
  });

  listen(client, Events.GuildMemberUpdate, async (oldMember, newMember) => {
    const oldUntil = oldMember.communicationDisabledUntilTimestamp || 0;
    const newUntil = newMember.communicationDisabledUntilTimestamp || 0;
    if (newUntil > Date.now() && newUntil !== oldUntil) {
      await sendLog(
        newMember.guild,
        "memberMute",
        "Member Timed Out",
        `${memberLabel(newMember)} was timed out.`,
        [{ name: "Until", value: new Date(newUntil).toISOString() }],
      );
    } else if (oldUntil > Date.now() && newUntil <= Date.now()) {
      await sendLog(
        newMember.guild,
        "memberUnmute",
        "Member Timeout Removed",
        `${memberLabel(newMember)} had their timeout removed.`,
      );
    }

    const oldRoles = new Set(oldMember.roles.cache.keys());
    const newRoles = new Set(newMember.roles.cache.keys());
    for (const roleId of newRoles) {
      if (oldRoles.has(roleId) || roleId === newMember.guild.id) continue;
      const role = newMember.guild.roles.cache.get(roleId);
      await sendLog(
        newMember.guild,
        "roleAdded",
        "Role Added to Member",
        `${memberLabel(newMember)} was given @${role?.name || roleId}.`,
      );
    }
    for (const roleId of oldRoles) {
      if (newRoles.has(roleId) || roleId === newMember.guild.id) continue;
      const role = newMember.guild.roles.cache.get(roleId);
      await sendLog(
        newMember.guild,
        "roleRemoved",
        "Role Removed from Member",
        `@${role?.name || roleId} was removed from ${memberLabel(newMember)}.`,
      );
    }
  });

  listen(client, Events.GuildMemberRemove, async (member) => {
    const guild = member.guild;
    const botMember = guild.members.me;
    if (!botMember?.permissions.has(PermissionFlagsBits.ViewAuditLog)) {
      if (!warnedAboutAuditPermissions.has(guild.id)) {
        warnedAboutAuditPermissions.add(guild.id);
        console.error(`[Logging] View Audit Log permission is required to identify member kicks in ${guild.id}.`);
      }
      return;
    }
    const audit = await guild.fetchAuditLogs({
      type: AuditLogEvent.MemberKick,
      limit: 5,
    });
    const kick = audit.entries.find(
      (entry) =>
        entry.targetId === member.id &&
        Date.now() - entry.createdTimestamp < 10000,
    );
    if (!kick) return;
    await sendLog(
      guild,
      "memberKicked",
      "Member Kicked",
      `${memberLabel(member)} was kicked from the server.`,
      [
        { name: "Moderator", value: kick.executor?.tag },
        { name: "Reason", value: kick.reason },
      ],
    );
  });

  listen(client, Events.GuildRoleCreate, async (role) => {
    await sendLog(
      role.guild,
      "roleCreated",
      "Role Created",
      `@${role.name} was created.`,
    );
  });

  listen(client, Events.GuildRoleDelete, async (role) => {
    await sendLog(
      role.guild,
      "roleDelete",
      "Role Deleted",
      `@${role.name} was deleted.`,
    );
  });

  listen(client, Events.GuildRoleUpdate, async (oldRole, newRole) => {
    const changes = [];
    if (oldRole.name !== newRole.name) changes.push(`Name: ${oldRole.name} → ${newRole.name}`);
    if (oldRole.color !== newRole.color) changes.push("Color changed");
    if (oldRole.hoist !== newRole.hoist) changes.push("Display separately changed");
    if (oldRole.mentionable !== newRole.mentionable) changes.push("Mentionable setting changed");
    if (oldRole.permissions.bitfield !== newRole.permissions.bitfield) changes.push("Permissions changed");
    if (!changes.length) return;
    await sendLog(
      newRole.guild,
      "roleUpdate",
      "Role Updated",
      `@${newRole.name} was updated.`,
      [{ name: "Changes", value: changes.join("\n") }],
    );
  });

  listen(client, Events.ChannelCreate, async (channel) => {
    if (!channel.guild) return;
    await sendLog(
      channel.guild,
      "channelCreate",
      "Channel Created",
      `${channelLabel(channel)} was created.`,
    );
  });

  listen(client, Events.ChannelDelete, async (channel) => {
    if (!channel.guild) return;
    await sendLog(
      channel.guild,
      "channelDelete",
      "Channel Deleted",
      `${channelLabel(channel)} was deleted.`,
    );
  });

  listen(client, Events.ChannelUpdate, async (oldChannel, newChannel) => {
    if (!newChannel.guild) return;
    const changes = [];
    if (oldChannel.name !== newChannel.name) changes.push(`Name: ${oldChannel.name} → ${newChannel.name}`);
    if (oldChannel.topic !== newChannel.topic) changes.push("Topic changed");
    if (oldChannel.parentId !== newChannel.parentId) changes.push("Category changed");
    if (!changes.length) return;
    await sendLog(
      newChannel.guild,
      "channelUpdate",
      "Channel Updated",
      `${channelLabel(newChannel)} was updated.`,
      [{ name: "Changes", value: changes.join("\n") }],
    );
  });

  listen(client, Events.VoiceStateUpdate, async (oldState, newState) => {
    const member = newState.member || oldState.member;
    if (!member?.guild) return;
    if (!oldState.channelId && newState.channelId) {
      await sendLog(
        member.guild,
        "voiceJoin",
        "Voice Channel Joined",
        `${memberLabel(member)} joined ${channelLabel(newState.channel)}.`,
      );
    } else if (oldState.channelId && !newState.channelId) {
      await sendLog(
        member.guild,
        "voiceLeave",
        "Voice Channel Left",
        `${memberLabel(member)} left ${channelLabel(oldState.channel)}.`,
      );
    }
  });

  for (const [event, actionKey, title] of [
    [Events.MessageReactionAdd, "reactionAdded", "Reaction Added"],
    [Events.MessageReactionRemove, "reactionRemoved", "Reaction Removed"],
  ]) {
    listen(client, event, async (reaction, user) => {
      const message = reaction.message;
      if (!message.guild) return;
      await sendLog(
        message.guild,
        actionKey,
        title,
        `${user?.tag || user?.username || "A member"} ${actionKey === "reactionAdded" ? "reacted to" : "removed a reaction from"} a message in ${channelLabel(message.channel)}.`,
        [
          { name: "Emoji", value: reaction.emoji.name || reaction.emoji.id },
          { name: "Message", value: message.url },
        ],
      );
    });
  }

  console.log("[Logging] Discord event logging handlers are ready.");
}

module.exports = { ACTIONS, sendLog, setupLogging };
