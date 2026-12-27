"use strict";

// ==========================================
// ZENITH™ — ULTRA PRO TEMP ROLE SYSTEM
//
// Commands (~ or . prefix):
//   ~temprole @user <role name|@role|id> <duration>   (e.g. ~temprole @Anshuu Gif Perms 3d)
//   ~temprole list                                     (active temp roles)
//   ~temprole remove @user <role name|@role|id>        (remove early)
//
// Persistent JSON storage: ./temproles.json
// Auto-removes expired roles every 30s (survives bot restarts!).
// ==========================================

const fs = require("node:fs");
const path = require("node:path");
const { Events, EmbedBuilder, PermissionFlagsBits } = require("discord.js");

const DATA_FILE = path.join(__dirname, "temproles.json");
const CHECK_INTERVAL_MS = 30_000;

function readStore() {
  try {
    if (!fs.existsSync(DATA_FILE)) return [];
    const raw = fs.readFileSync(DATA_FILE, "utf8").trim();
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch (err) {
    console.error("[TempRole] Failed to read store:", err.message);
    return [];
  }
}

function writeStore(list) {
  try {
    const tmp = `${DATA_FILE}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(list, null, 2), "utf8");
    fs.renameSync(tmp, DATA_FILE);
  } catch (err) {
    console.error("[TempRole] Failed to save store:", err.message);
  }
}

function parseDurationMs(input) {
  const m = String(input || "")
    .trim()
    .match(
      /^(\d+(?:\.\d+)?)\s*(s|sec|secs|m|min|mins|h|hr|hrs|d|day|days|w|wk|wks)$/i,
    );
  if (!m) return null;
  const val = parseFloat(m[1]);
  if (!Number.isFinite(val) || val <= 0) return null;
  const unit = m[2].toLowerCase();
  if (unit.startsWith("s")) return Math.round(val * 1000);
  if (unit.startsWith("m")) return Math.round(val * 60_000);
  if (unit.startsWith("h")) return Math.round(val * 3_600_000);
  if (unit.startsWith("d")) return Math.round(val * 86_400_000);
  if (unit.startsWith("w")) return Math.round(val * 7 * 86_400_000);
  return null;
}

function isStaff(member, guild) {
  if (!member || !guild) return false;
  if (member.id === guild.ownerId) return true;
  return Boolean(
    member.permissions?.has(PermissionFlagsBits.Administrator) ||
    member.permissions?.has(PermissionFlagsBits.ManageRoles),
  );
}

function normalizeRoleText(text) {
  return String(text || "")
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");
}

async function findRole(guild, query) {
  const raw = String(query || "").trim();
  if (!raw) return null;

  const idMatch = raw.match(/^<@&(\d{17,20})>$/) || raw.match(/^(\d{17,20})$/);
  if (idMatch) {
    return (
      guild.roles.cache.get(idMatch[1]) ||
      (await guild.roles.fetch(idMatch[1]).catch(() => null))
    );
  }

  const matchInCache = () => {
    const lower = raw.toLowerCase();
    const normQuery = normalizeRoleText(raw);

    // 1. Exact case-insensitive match
    let found = guild.roles.cache.find((r) => r.name.toLowerCase() === lower);
    if (found) return found;

    // 2. Partial case-insensitive match (e.g. "Gif Perms" matches "➶ · Gif Perms ✧—")
    found = guild.roles.cache.find(
      (r) => r.id !== guild.id && r.name.toLowerCase().includes(lower),
    );
    if (found) return found;

    // 3. Unicode/symbol-stripped match (e.g. "Gif Perms" matches "𝑮𝒊𝒇・𝑷𝒆𝒓𝒎𝒔")
    if (normQuery.length >= 2) {
      found = guild.roles.cache.find(
        (r) =>
          r.id !== guild.id && normalizeRoleText(r.name).includes(normQuery),
      );
      if (found) return found;
    }

    return null;
  };

  let role = matchInCache();
  if (!role) {
    await guild.roles.fetch().catch(() => null);
    role = matchInCache();
  }
  return role;
}

async function processExpiredRoles(client) {
  const list = readStore();
  if (!list.length) return;

  const now = Date.now();
  const remaining = [];
  let changed = false;

  for (const entry of list) {
    if (entry.expiresAt > now) {
      remaining.push(entry);
      continue;
    }

    changed = true;
    try {
      const guild =
        client.guilds.cache.get(entry.guildId) ||
        (await client.guilds.fetch(entry.guildId).catch(() => null));
      if (!guild) continue;

      const member = await guild.members.fetch(entry.userId).catch(() => null);
      if (member && member.roles.cache.has(entry.roleId)) {
        await member.roles
          .remove(entry.roleId, "Temporary role expired")
          .catch((err) => {
            console.error(
              `[TempRole] Could not remove role ${entry.roleId} from ${entry.userId}:`,
              err.message,
            );
          });
      }
    } catch (err) {
      console.error("[TempRole] Expiry processing error:", err.message);
    }
  }

  if (changed) {
    writeStore(remaining);
  }
}

function setupTempRole(client) {
  // Check immediately on startup + every 30 seconds
  setTimeout(() => void processExpiredRoles(client), 5_000);
  const timer = setInterval(
    () => void processExpiredRoles(client),
    CHECK_INTERVAL_MS,
  );
  if (typeof timer.unref === "function") timer.unref();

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
    if (cmd !== "temprole" && cmd !== "tr") return;

    if (!isStaff(message.member, message.guild)) {
      return message.reply(
        "❌ Is command ke liye **Manage Roles** ya **Administrator** permission chahiye.",
      );
    }

    const sub = (args[0] || "").toLowerCase();

    // ========== LIST ACTIVE TEMP ROLES ==========
    if (sub === "list") {
      const now = Date.now();
      const active = readStore().filter(
        (e) => e.guildId === message.guild.id && e.expiresAt > now,
      );
      if (!active.length) {
        return message.reply(
          "ℹ️ Is server mein koi active temporary role nahi hai.",
        );
      }

      const lines = active.slice(0, 20).map((e) => {
        const unix = Math.floor(e.expiresAt / 1000);
        return `• <@${e.userId}> — <@&${e.roleId}> (Expires <t:${unix}:R>)`;
      });
      const embed = new EmbedBuilder()
        .setColor(0xf97316)
        .setTitle("⏳ Active Temporary Roles")
        .setDescription(lines.join("\n"))
        .setFooter({ text: `Total: ${active.length} active` })
        .setTimestamp();
      return message.reply({ embeds: [embed] });
    }

    // ========== REMOVE TEMP ROLE EARLY ==========
    if (sub === "remove" || sub === "del" || sub === "delete") {
      args.shift();
      const target =
        message.mentions.members.first() ||
        (args[0] &&
          (await message.guild.members
            .fetch(args[0].replace(/[<@!>]/g, ""))
            .catch(() => null)));
      if (!target) {
        return message.reply(
          `❌ Usage: \`${prefix}temprole remove @user <role name|@role>\``,
        );
      }
      const roleQuery = args.slice(1).join(" ").trim();
      const role = await findRole(message.guild, roleQuery);
      if (!role) {
        return message.reply("❌ Role nahi mila.");
      }
      if (!role.editable) {
        return message.reply(
          "❌ Bot ka role is role se neeche hai, remove nahi kar sakta.",
        );
      }
      await target.roles
        .remove(role.id, `Removed early by ${message.author.tag}`)
        .catch(() => {});
      const next = readStore().filter(
        (e) =>
          !(
            e.guildId === message.guild.id &&
            e.userId === target.id &&
            e.roleId === role.id
          ),
      );
      writeStore(next);
      return message.reply(
        `✅ **${role.name}** removed from **${target.user.username}**.`,
      );
    }

    // ========== ASSIGN TEMP ROLE ==========
    // Extract all leading user mentions/IDs
    const targetMembers = [];
    while (args.length > 0) {
      const m =
        args[0].match(/^<@!?(\d{17,20})>$/) || args[0].match(/^(\d{17,20})$/);
      if (!m) break;
      const member = await message.guild.members.fetch(m[1]).catch(() => null);
      if (!member) break;
      if (!targetMembers.some((x) => x.id === member.id)) {
        targetMembers.push(member);
      }
      args.shift();
    }

    if (!targetMembers.length || args.length < 2) {
      return message.reply(
        `❌ Usage: \`${prefix}temprole @user <role name|@role> <duration>\`\n` +
          `Example: \`${prefix}temprole @Anshuu Gif Perms 3d\`\n` +
          `Durations: \`30m\`, \`12h\`, \`3d\`, \`1w\``,
      );
    }

    // Last token is duration
    const durationToken = args.pop();
    const durationMs = parseDurationMs(durationToken);
    if (!durationMs) {
      return message.reply(
        "❌ Valid duration dalein — example: `30m`, `6h`, `3d`, `1w`.",
      );
    }

    const roleQuery = args.join(" ").trim();
    const role = await findRole(message.guild, roleQuery);
    if (!role) {
      return message.reply(
        `❌ Role **${roleQuery}** is server mein nahi mila.`,
      );
    }

    if (role.id === message.guild.id || role.managed) {
      return message.reply("❌ Yeh role assign nahi kiya ja sakta.");
    }

    if (!role.editable) {
      return message.reply(
        "❌ Bot ka role is role se **upar** hona chahiye aur **Manage Roles** permission honi chahiye.",
      );
    }

    const expiresAt = Date.now() + durationMs;
    const expiresUnix = Math.floor(expiresAt / 1000);
    const assigned = [];
    const list = readStore();

    for (const member of targetMembers) {
      try {
        await member.roles.add(
          role.id,
          `Temp role by ${message.author.tag} for ${durationToken}`,
        );
        // Replace any existing timer for same guild+user+role
        const idx = list.findIndex(
          (e) =>
            e.guildId === message.guild.id &&
            e.userId === member.id &&
            e.roleId === role.id,
        );
        const record = {
          guildId: message.guild.id,
          userId: member.id,
          roleId: role.id,
          assignedBy: message.author.id,
          expiresAt,
        };
        if (idx >= 0) list[idx] = record;
        else list.push(record);
        assigned.push(member.user.username);
      } catch (err) {
        console.error(
          `[TempRole] Could not assign ${role.id} to ${member.id}:`,
          err.message,
        );
      }
    }

    writeStore(list);

    if (!assigned.length) {
      return message.reply(
        "❌ Role kisi bhi user ko assign nahi ho saka. Bot permissions check karein.",
      );
    }

    const embed = new EmbedBuilder()
      .setColor(0xf97316)
      .setTitle("Temporary Role Assigned")
      .setDescription(
        `Successfully assigned temp role **${role.name}** to **${assigned.length} user(s)**:\n` +
          assigned.map((u) => `• **${u}**`).join("\n") +
          `\n⏳ **Expires:** <t:${expiresUnix}:R> (<t:${expiresUnix}:f>)`,
      )
      .setTimestamp();

    return message.reply({ embeds: [embed] });
  });

  console.log("[TempRole] System loaded successfully.");
}

module.exports = { setupTempRole };
