
const {
    EmbedBuilder,
    ActionRowBuilder,
    ButtonBuilder,
    ButtonStyle,
    RoleSelectMenuBuilder,
    PermissionFlagsBits
} = require("discord.js");

const fs = require("fs");
const path = require("path");
const dashboardSync = require("./dashboardSync");

const DATA_DIR = path.join(__dirname, "data");
const DATA_FILE = path.join(DATA_DIR, "autorole.json");
const STICKY_FILE = path.join(DATA_DIR, "autorole-sticky-roles.json");
const MAX_ROLES = 3;
const ENABLE_EMOJI = { name: "1521082744921128970", id: "1583100042841956453" };
const DISABLE_EMOJI = { name: "1521082725375807539", id: "1583099924264784033" };

if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
}

function loadData() {
    try {
        if (!fs.existsSync(DATA_FILE)) return {};
        return JSON.parse(fs.readFileSync(DATA_FILE, "utf8"));
    } catch (error) {
        console.error("[Autorole] Failed to read data:", error);
        return {};
    }
}

let autoroleData = loadData();

function loadStickyRoles() {
    try {
        if (!fs.existsSync(STICKY_FILE)) return {};
        const data = JSON.parse(fs.readFileSync(STICKY_FILE, "utf8"));
        return data && typeof data === "object" && !Array.isArray(data) ? data : {};
    } catch (error) {
        console.error("[Autorole] Failed to read sticky roles:", error);
        return {};
    }
}

let stickyRoleData = loadStickyRoles();

function saveData() {
    const tempFile = DATA_FILE + ".tmp";
    fs.writeFileSync(tempFile, JSON.stringify(autoroleData, null, 2));
    fs.renameSync(tempFile, DATA_FILE);
}

function saveStickyRoles() {
    const tempFile = STICKY_FILE + ".tmp";
    fs.writeFileSync(tempFile, JSON.stringify(stickyRoleData, null, 2));
    fs.renameSync(tempFile, STICKY_FILE);
}

function filterRestorableRoleIds(roleIds, blacklistedRoleIds = []) {
    const blacklist = new Set(blacklistedRoleIds.map(String));
    return [...new Set(roleIds.map(String))]
        .filter(id => /^\d{10,22}$/.test(id) && !blacklist.has(id));
}

function getConfig(guildId, forBot = false) {
    const liveConfig = dashboardSync.getCachedGuildConfig(guildId)?.autoRole;
    if (liveConfig && typeof liveConfig === "object") {
        const roleIds = forBot
            ? liveConfig.botRoleIds
            : liveConfig.humanRoleIds;
        return {
            enabled: liveConfig.enabled === true,
            roles: Array.isArray(roleIds)
                ? roleIds.filter(id => typeof id === "string")
                : [],
            dashboardManaged: true,
            vcRoles: Array.isArray(liveConfig.vcRoles) ? liveConfig.vcRoles : [],
            stickyRoles: liveConfig.stickyRoles === true,
            reassignBlacklistRoleIds: Array.isArray(liveConfig.reassignBlacklistRoleIds)
                ? liveConfig.reassignBlacklistRoleIds.map(String)
                : [],
        };
    }

    if (!autoroleData[guildId]) {
        autoroleData[guildId] = {
            enabled: false,
            roles: [],
            vcRoles: [],
            stickyRoles: false,
            reassignBlacklistRoleIds: [],
        };
        saveData();
    }

    return autoroleData[guildId];
}

function hasPermission(member) {
    return member.permissions.has(PermissionFlagsBits.ManageGuild) ||
        member.permissions.has(PermissionFlagsBits.Administrator);
}

async function handleMemberJoin(member) {
    const config = getConfig(member.guild.id, member.user.bot);
    const stickyRoles = !member.user.bot && config.stickyRoles
        ? getStickyRoleIds(
            member.guild.id,
            member.id,
            config.reassignBlacklistRoleIds,
        )
        : [];
    const roleIds = [...new Set([
        ...(config.enabled ? config.roles : []),
        ...stickyRoles,
    ])];
    const assignedCount = await assignAutoroleRoles(member, {
        ...config,
        enabled: config.enabled || stickyRoles.length > 0,
        roles: roleIds,
    });
    if (!assignedCount) return;

    console.log(
        `[Autorole] Assigned ${assignedCount} role(s) to ${member.user.tag}`
    );
}

function createEmbed(guild, config) {
    const statusEmoji = config.enabled ? ENABLE_EMOJI : DISABLE_EMOJI;
    const roleText = config.roles.length
        ? config.roles.map(id => {
            const role = guild.roles.cache.get(id);
            return role ? `${role}` : `Deleted role (${id})`;
        }).join("\n")
        : "No roles set";

    return new EmbedBuilder()
        .setColor(config.enabled ? 0x22C55E : 0xEF4444)
        .setTitle("Autorole Settings")
        .setDescription(
            "Select up to 3 roles below, then click the green button to enable. " +
            "Selected roles are given to new human members who join after enabling."
        )
        .addFields(
            {
                name: "Status",
                value: `<:${statusEmoji.name}:${statusEmoji.id}> ${config.enabled ? "Enabled" : "Disabled"}`,
                inline: true
            },
            {
                name: "Limit",
                value: `\`${MAX_ROLES}\``,
                inline: true
            },
            {
                name: "Roles",
                value: roleText
            }
        )
        .addFields({
            name: "Security",
            value: "Roles with Administrator permissions will not be assigned to new members."
        })
        .setThumbnail(guild.iconURL({ size: 256 }))
        .setFooter({ text: "Zenith Autorole System" })
        .setTimestamp();
}

function createComponents(guildId, config) {
    const toggleButton = new ButtonBuilder()
        .setCustomId(`autorole_toggle_${guildId}`)
        .setLabel(config.enabled ? "Click To Disable" : "Click To Enable")
        .setEmoji(config.enabled ? DISABLE_EMOJI : ENABLE_EMOJI)
        .setStyle(config.enabled ? ButtonStyle.Danger : ButtonStyle.Success);

    const cancelButton = new ButtonBuilder()
        .setCustomId(`autorole_cancel_${guildId}`)
        .setLabel("Cancel")
        .setEmoji("➖")
        .setStyle(ButtonStyle.Secondary);

    const roleMenu = new RoleSelectMenuBuilder()
        .setCustomId(`autorole_roles_${guildId}`)
        .setPlaceholder("Select the roles to set as autorole")
        .setMinValues(0)
        .setMaxValues(MAX_ROLES);

    return [
        new ActionRowBuilder().addComponents(toggleButton),
        new ActionRowBuilder().addComponents(roleMenu),
        new ActionRowBuilder().addComponents(cancelButton)
    ];
}

function validRole(role, guild, botMember) {
    if (!role) return false;
    if (role.id === guild.id) return false;
    if (role.managed) return false;

    // Never assign Administrator roles.
    if (role.permissions.has(PermissionFlagsBits.Administrator)) {
        return false;
    }

    // Bot cannot assign roles at or above its highest role.
    if (role.position >= botMember.roles.highest.position) {
        return false;
    }

    return true;
}

async function assignAutoroleRoles(member, config) {
    if (
        (member.user.bot && !config.dashboardManaged) ||
        !config.enabled ||
        !config.roles.length
    ) return 0;

    const botMember = member.guild.members.me ||
        await member.guild.members.fetchMe();

    if (!botMember.permissions.has(PermissionFlagsBits.ManageRoles)) {
        console.error("[Autorole] Missing Manage Roles permission.");
        return 0;
    }

    const rolesToAdd = config.roles
        .map(id => member.guild.roles.cache.get(id))
        .filter(role => validRole(role, member.guild, botMember));

    if (!rolesToAdd.length) return 0;

    await member.roles.add(
        rolesToAdd,
        "Zenith Autorole: New member joined"
    );

    return rolesToAdd.length;
}

async function applyVoiceRoleRules(oldState, newState, config) {
    const member = newState.member || oldState.member;
    if (
        !config?.enabled ||
        !member ||
        oldState.channelId === newState.channelId
    ) return [];

    const leftVoice = Boolean(oldState.channelId);
    const joinedVoice = Boolean(newState.channelId);
    const botMember = member.guild.members.me ||
        await member.guild.members.fetchMe();
    if (!botMember.permissions.has(PermissionFlagsBits.ManageRoles)) {
        console.error("[Autorole] Missing Manage Roles permission for VC role rules.");
        return [];
    }

    const applied = [];
    for (const rule of config.vcRoles || []) {
        const matchesEvent =
            (rule.event === "join" && joinedVoice) ||
            (rule.event === "leave" && leftVoice);
        if (!matchesEvent || !["add", "remove"].includes(rule.action)) continue;
        const role = member.guild.roles.cache.get(String(rule.roleId));
        if (!validRole(role, member.guild, botMember)) continue;

        const hasRole = member.roles.cache.has(role.id);
        if (rule.action === "add" && !hasRole) {
            await member.roles.add(role, "Zenith dashboard VC autorole");
            applied.push({ roleId: role.id, action: "add" });
        } else if (rule.action === "remove" && hasRole) {
            await member.roles.remove(role, "Zenith dashboard VC autorole");
            applied.push({ roleId: role.id, action: "remove" });
        }
    }
    return applied;
}

function getStickyRoleIds(guildId, userId, blacklist = []) {
    const guildRoles = stickyRoleData[String(guildId)];
    const roleIds = guildRoles?.[String(userId)]?.roles;
    return Array.isArray(roleIds)
        ? filterRestorableRoleIds(roleIds, blacklist)
        : [];
}

function saveMemberStickyRoles(member, config) {
    if (!config?.stickyRoles || member.user.bot) return;
    const roleIds = filterRestorableRoleIds(
        [...member.roles.cache.keys()].filter(id => id !== member.guild.id),
        config.reassignBlacklistRoleIds || [],
    ).filter(id => !member.guild.roles.cache.get(id)?.managed);
    const guildId = String(member.guild.id);
    const userId = String(member.id);
    stickyRoleData[guildId] ||= {};
    if (roleIds.length) {
        stickyRoleData[guildId][userId] = {
            roles: roleIds,
            savedAt: Date.now(),
        };
    } else {
        delete stickyRoleData[guildId][userId];
        if (Object.keys(stickyRoleData[guildId]).length === 0) {
            delete stickyRoleData[guildId];
        }
    }
    saveStickyRoles();
}

async function openSettings(message) {
    const guild = message.guild;

    if (!hasPermission(message.member)) {
        return message.reply("❌ You need Manage Server permission to configure Autorole.");
    }

    const botMember = guild.members.me || await guild.members.fetchMe();
    if (!botMember.permissions.has(PermissionFlagsBits.ManageRoles)) {
        return message.reply("❌ I need the Manage Roles permission.");
    }

    const config = getConfig(guild.id);

    config.roles = config.roles.filter(id =>
        validRole(guild.roles.cache.get(id), guild, botMember)
    );
    if (!config.roles.length) {
        config.enabled = false;
    }
    saveData();

    const embed = createEmbed(guild, config);
    const components = createComponents(guild.id, config);

    return message.reply({
        embeds: [embed],
        components
    });
}

function setupAutorole(client) {
    // Prefix command handler
    client.on("messageCreate", async message => {
        try {
            if (!message.guild || message.author.bot) return;

            const configuredPrefix = process.env.DEFAULT_PREFIX || ".";
            const prefixes = [...new Set(["~", configuredPrefix])];

            const prefix = prefixes.find(p => message.content.startsWith(p));
            if (!prefix) return;

            const args = message.content.slice(prefix.length).trim().split(/\s+/);
            const command = (args.shift() || "").toLowerCase();
            const subcommand = (args.shift() || "").toLowerCase();

            if (command !== "autorole") return;

            if (subcommand === "setup" || subcommand === "settings" || !subcommand) {
                return openSettings(message);
            }

            return message.reply("Use `~autorole settings` to configure Autorole.");
        } catch (error) {
            console.error("[Autorole] Command error:", error);
        }
    });

    // Buttons and role select menu
    client.on("interactionCreate", async interaction => {
        try {
            if (!interaction.guild) return;

            const customId = interaction.customId || "";
            if (!customId.startsWith("autorole_")) return;

            const guild = interaction.guild;
            const guildId = customId.split("_").pop();

            if (guildId !== guild.id) return;

            if (!hasPermission(interaction.member)) {
                return interaction.reply({
                    content: "❌ You need Manage Server permission.",
                    ephemeral: true
                });
            }

            const config = getConfig(guild.id);
            const botMember = guild.members.me || await guild.members.fetchMe();

            if (!botMember.permissions.has(PermissionFlagsBits.ManageRoles)) {
                return interaction.reply({
                    content: "❌ I need Manage Roles permission.",
                    ephemeral: true
                });
            }

            // Enable / Disable
            if (interaction.isButton() &&
                customId === `autorole_toggle_${guild.id}`) {

                if (!config.enabled) {
                    config.roles = config.roles.filter(id =>
                        validRole(guild.roles.cache.get(id), guild, botMember)
                    );
                }
                if (!config.enabled && !config.roles.length) {
                    return interaction.reply({
                        content: "❌ Select at least one role below that is below my highest role, then enable Autorole.",
                        ephemeral: true
                    });
                }

                config.enabled = !config.enabled;
                saveData();

                return interaction.update({
                    embeds: [createEmbed(guild, config)],
                    components: createComponents(guild.id, config)
                });
            }

            // Role selection
            if (interaction.isRoleSelectMenu() &&
                customId === `autorole_roles_${guild.id}`) {

                const selectedRoles = interaction.values
                    .slice(0, MAX_ROLES)
                    .map(id => guild.roles.cache.get(id))
                    .filter(role => validRole(role, guild, botMember));

                const rejectedCount = interaction.values.length - selectedRoles.length;

                config.roles = selectedRoles.map(role => role.id);

                // Disable if no valid roles remain.
                if (!config.roles.length) {
                    config.enabled = false;
                }

                saveData();

                await interaction.update({
                    embeds: [createEmbed(guild, config)],
                    components: createComponents(guild.id, config)
                });

                if (rejectedCount > 0) {
                    await interaction.followUp({
                        content: `⚠️ ${rejectedCount} role(s) were rejected because they are not assignable or have Administrator permissions.`,
                        ephemeral: true
                    });
                }

                return;
            }

            // Cancel setup
            if (interaction.isButton() &&
                customId === `autorole_cancel_${guild.id}`) {

                return interaction.update({
                    content: "Autorole settings panel closed.",
                    embeds: [],
                    components: []
                });
            }

        } catch (error) {
            console.error("[Autorole] Interaction error:", error);

            if (!interaction.replied && !interaction.deferred) {
                await interaction.reply({
                    content: "❌ An error occurred while updating Autorole.",
                    ephemeral: true
                }).catch(() => {});
            }
        }
    });

    client.on("guildMemberRemove", member => {
        try {
            saveMemberStickyRoles(
                member,
                getConfig(member.guild.id, member.user.bot),
            );
        } catch (error) {
            console.error("[Autorole] Could not save roles for rejoin:", error);
        }
    });

    client.on("voiceStateUpdate", (oldState, newState) => {
        const member = newState.member || oldState.member;
        if (!member?.guild) return;
        try {
            const config = getConfig(member.guild.id, member.user.bot);
            void applyVoiceRoleRules(oldState, newState, config).catch(error => {
                console.error("[Autorole] VC role update failed:", error);
            });
        } catch (error) {
            console.error("[Autorole] Could not load VC role settings:", error);
        }
    });

    console.log("[Autorole] System loaded successfully.");
}

module.exports = {
    setupAutorole,
    handleMemberJoin,
    createComponents,
    assignAutoroleRoles,
    applyVoiceRoleRules,
    filterRestorableRoleIds,
};
