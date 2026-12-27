"use strict";

const { EmbedBuilder, Events, MessageFlags } = require("discord.js");
const dashboardSync = require("./dashboardSync");
const { buildMessagePayload } = require("./dashboardMessages");

const cooldowns = new Map();
const MAX_COOLDOWNS = 5000;

function list(value) {
  return Array.isArray(value) ? value.map(String) : [];
}

function matchesRule(rule, message) {
  const trigger = String(rule.trigger || "");
  const content = String(message.content || "");
  if (!trigger || !content) return false;

  const source = rule.caseSensitive ? content : content.toLowerCase();
  const target = rule.caseSensitive ? trigger : trigger.toLowerCase();
  const matchType = String(rule.matchType || "contains").toLowerCase();
  const triggerPosition = String(rule.triggerPosition || "anywhere").toLowerCase();
  const matched =
    matchType === "exact"
      ? source === target
      : matchType === "startswith"
        ? source.startsWith(target)
        : matchType === "endswith"
          ? source.endsWith(target)
          : source.includes(target);

  if (!matched) return false;
  if (triggerPosition === "start" && !source.startsWith(target)) return false;
  if (triggerPosition === "end" && !source.endsWith(target)) return false;
  return true;
}

function passesFilters(rule, message) {
  const channels = list(rule.filterChannels);
  const roles = list(rule.filterRoles);
  const matches =
    channels.includes(message.channel.id) ||
    roles.some((roleId) => message.member?.roles?.cache?.has(roleId));
  const filterMode = String(rule.filterMode || "disabled").toLowerCase();
  if (filterMode === "whitelist" && !matches) return false;
  if (filterMode === "blacklist" && matches) return false;
  return true;
}

function cooldownKey(rule, message) {
  const mode = String(rule.cooldownMode || "user").toLowerCase();
  if (mode === "global") return `${rule.id}:global`;
  if (mode === "channel") return `${rule.id}:channel:${message.channel.id}`;
  return `${rule.id}:user:${message.author.id}`;
}

function isCooldownBypassed(rule, message) {
  return (
    list(rule.cooldownBypassUsers).includes(message.author.id) ||
    list(rule.cooldownBypassChannels).includes(message.channel.id) ||
    list(rule.cooldownBypassRoles).some((roleId) =>
      message.member?.roles?.cache?.has(roleId),
    )
  );
}

function interpolate(template, message) {
  const memberName =
    message.member?.displayName ||
    message.author.globalName ||
    message.author.username;
  return String(template || "")
    .replace(/\{user\.mention\}|\{user\}/gi, `<@${message.author.id}>`)
    .replace(/\{user\.name\}|\{username\}/gi, memberName)
    .replace(/\{server\.name\}|\{server\}/gi, message.guild.name)
    .replace(/\{channel\}/gi, `<#${message.channel.id}>`);
}

async function buildPayload(rule, message, config, pingTargetId) {
  const response = interpolate(rule.response, message);
  const replyType = String(rule.replyType || "simple").toLowerCase();
  const savedTemplateId = String(rule.savedTemplateId || "");
  const template = savedTemplateId
    ? (Array.isArray(config?.savedTemplates) ? config.savedTemplates : []).find(
        (entry) => entry?.id === savedTemplateId,
      )
    : null;

  if (savedTemplateId && (replyType === "embed" || replyType === "both")) {
    if (!template?.draft || typeof template.draft !== "object") {
      throw new Error(`Saved template ${savedTemplateId} is not available.`);
    }
    const payload = await buildMessagePayload(
      template.draft,
      message.guild,
      message.member,
      false,
    );
    if (replyType === "both" && response) {
      if (
        Number(payload.flags || 0) & Number(MessageFlags.IsComponentsV2)
      ) {
        const components = Array.isArray(payload.components)
          ? payload.components
          : [];
        if (components.length >= 40) {
          throw new Error(
            "This template has no room for the additional reply text component.",
          );
        }
        payload.components = [
          { type: 10, content: response.slice(0, 4000) },
          ...components,
        ];
      } else {
        payload.content = [response, payload.content]
          .filter(Boolean)
          .join("\n\n");
      }
    }
    payload.allowedMentions = {
      users: pingTargetId ? [pingTargetId] : [],
      roles: [],
      repliedUser: Boolean(pingTargetId),
    };
    return payload;
  }

  const embedEnabled =
    replyType === "embed" || replyType === "both" || rule.isEmbed;
  const contentEnabled = replyType !== "embed";
  const payload = {
    allowedMentions: {
      users: pingTargetId ? [pingTargetId] : [],
      roles: [],
      repliedUser: Boolean(pingTargetId),
    },
  };

  if (contentEnabled) payload.content = response;
  if (embedEnabled) {
    payload.embeds = [
      new EmbedBuilder()
        .setColor(0x7c3aed)
        .setDescription(response.slice(0, 4096)),
    ];
  }
  return payload;
}

function scheduleDelete(message, delaySeconds) {
  const delay = Math.max(1, Math.min(3600, Number(delaySeconds) || 0)) * 1000;
  setTimeout(() => {
    message.delete().catch((error) => {
      console.error("[Autoresponder] Failed to delete trigger message:", error);
    });
  }, delay).unref?.();
}

async function handleMessage(message) {
  if (!message.guild || !message.author || message.author.bot || message.webhookId) {
    return;
  }
  const config = dashboardSync.getCachedGuildConfig(message.guild.id);
  const rules = Array.isArray(config?.autoresponders)
    ? config.autoresponders
    : [];
  for (const rule of rules) {
    if (!rule?.enabled || !matchesRule(rule, message)) continue;
    if (!passesFilters(rule, message)) continue;

    const bypassCooldown = isCooldownBypassed(rule, message);
    const key = cooldownKey(rule, message);
    const cooldownMs = Math.max(0, Number(rule.cooldownSeconds) || 0) * 1000;
    const previous = cooldowns.get(key) || 0;
    if (
      rule.cooldownEnabled &&
      !bypassCooldown &&
      cooldownMs > 0 &&
      Date.now() - previous < cooldownMs
    ) {
      continue;
    }

    const delayMs = Math.max(
      0,
      Math.min(30, Number(rule.responseDelaySec) || 0),
    ) * 1000;
    if (delayMs) {
      await new Promise((resolve) => setTimeout(resolve, delayMs));
    }

    try {
      const replyTarget =
        rule.replyToRepliedMessage && message.reference?.messageId
          ? await message.fetchReference()
          : null;
      const shouldPing = Boolean(
        rule.directReplyPing ?? rule.reply ?? false,
      );
      const payload = await buildPayload(
        rule,
        message,
        config,
        shouldPing ? replyTarget?.author?.id || message.author.id : "",
      );
      const responseMessage = replyTarget
        ? await replyTarget.reply(payload)
        : shouldPing
          ? await message.reply(payload)
          : await message.channel.send(payload);

      if (rule.cooldownEnabled && !bypassCooldown && cooldownMs > 0) {
        const now = Date.now();
        if (cooldowns.size >= MAX_COOLDOWNS) {
          for (const [entryKey, timestamp] of cooldowns) {
            if (now - timestamp > 60 * 60 * 1000) cooldowns.delete(entryKey);
          }
          if (cooldowns.size >= MAX_COOLDOWNS) cooldowns.clear();
        }
        cooldowns.set(key, now);
      }

      if (
        rule.autoDeleteEnabled &&
        (rule.autoDeleteWhat === "trigger" || rule.autoDeleteWhat === "both")
      ) {
        scheduleDelete(message, rule.autoDeleteSeconds);
      }
      if (
        rule.autoDeleteEnabled &&
        (rule.autoDeleteWhat === "bot" || rule.autoDeleteWhat === "both")
      ) {
        scheduleDelete(responseMessage, rule.autoDeleteSeconds);
      }
    } catch (error) {
      console.error(`[Autoresponder] Rule ${rule.id || "(unknown)"} failed:`, error);
    }
  }
}

function setupAutoresponder(client) {
  client.on(Events.MessageCreate, (message) => {
    void handleMessage(message);
  });
}

module.exports = { handleMessage, setupAutoresponder };
