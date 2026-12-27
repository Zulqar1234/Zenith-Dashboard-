
const {
    EmbedBuilder,
    ActionRowBuilder,
    ButtonBuilder,
    ButtonStyle,
    AttachmentBuilder
} = require("discord.js");

const fs = require("fs");
const path = require("path");

const WALLPAPER_DIR = path.join(__dirname, "assets", "wallpapers");
const DATA_DIR = path.join(__dirname, "data");
const DATA_FILE = path.join(DATA_DIR, "wallpapers.json");

const WALLPAPERS = [
    { name: "Moonlit Citadel", file: "wallpaper-01.png" },
    { name: "Neon Pursuit", file: "wallpaper-02.jpg" },
    { name: "Shadow Throne", file: "wallpaper-03.jpg" },
    { name: "Stormblade", file: "wallpaper-04.jpg" },
    { name: "Night Ops", file: "wallpaper-05.jpg" },
    { name: "Red-Eye Horror", file: "wallpaper-06.jpg" },
    { name: "Crimson Ronin", file: "wallpaper-07.jpg" },
    { name: "Scarlet Edge", file: "wallpaper-08.jpg" },
    { name: "Ashen Wraith", file: "wallpaper-09.jpg" },
    { name: "Burning Horizon", file: "wallpaper-10.jpg" },
    { name: "Sakura Ronin", file: "wallpaper-11.jpg" },
    { name: "Moonlit Tree", file: "wallpaper-12.jpg" },
    { name: "Red Fury", file: "wallpaper-13.jpg" },
    { name: "Golden Eclipse", file: "wallpaper-14.jpg" },
    { name: "Blood Moon", file: "wallpaper-15.jpg" },
    { name: "Azure Dragon", file: "wallpaper-16.jpg" }
];

function loadSelections() {
    let raw;
    try {
        raw = fs.readFileSync(DATA_FILE, "utf8");
    } catch (error) {
        if (error.code === "ENOENT") return {};
        throw error;
    }

    const selections = JSON.parse(raw);
    if (!selections || typeof selections !== "object" || Array.isArray(selections)) {
        throw new Error("Wallpaper selections must be a JSON object.");
    }

    for (const [userId, index] of Object.entries(selections)) {
        if (!userId || !Number.isInteger(index) || index < 0 || index >= WALLPAPERS.length) {
            throw new Error(`Invalid wallpaper selection for user ${userId}.`);
        }
    }

    return selections;
}

function saveSelections(data) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    const temporaryFile = `${DATA_FILE}.${process.pid}.tmp`;
    fs.writeFileSync(temporaryFile, JSON.stringify(data, null, 2));
    fs.renameSync(temporaryFile, DATA_FILE);
}

function getSelectedIndex(userId) {
    return loadSelections()[userId] ?? 0;
}

function getWallpaperPath(index) {
    return path.join(WALLPAPER_DIR, WALLPAPERS[index].file);
}

function isWallpaperAvailable(index) {
    try {
        return fs.statSync(getWallpaperPath(index)).isFile();
    } catch (error) {
        if (error.code === "ENOENT" || error.code === "ENOTDIR") return false;
        throw error;
    }
}

function getMissingWallpaperAssets() {
    return WALLPAPERS
        .filter((_, index) => !isWallpaperAvailable(index))
        .map(wallpaper => wallpaper.file);
}

function getSelectedWallpaper(userId) {
    return WALLPAPERS[getSelectedIndex(userId)];
}

function getSelectedWallpaperPath(userId) {
    const index = getSelectedIndex(userId);
    return isWallpaperAvailable(index) ? getWallpaperPath(index) : null;
}

function makeButtons(index, mode, selectedIndex, disabled = false) {
    const previous = new ButtonBuilder()
        .setCustomId("wallpaper_previous")
        .setLabel("Previous")
        .setEmoji("⬅️")
        .setStyle(ButtonStyle.Secondary)
        .setDisabled(disabled || index === 0);

    const next = new ButtonBuilder()
        .setCustomId("wallpaper_next")
        .setLabel("Next")
        .setEmoji("➡️")
        .setStyle(ButtonStyle.Primary)
        .setDisabled(disabled || index === WALLPAPERS.length - 1);

    if (mode === "gallery") {
        const preview = new ButtonBuilder()
            .setCustomId("wallpaper_preview")
            .setLabel("Preview")
            .setStyle(ButtonStyle.Success)
            .setDisabled(disabled);

        return new ActionRowBuilder().addComponents(
            previous,
            preview,
            next
        );
    }

    const alreadySelected = index === selectedIndex;
    const available = isWallpaperAvailable(index);

    const select = new ButtonBuilder()
        .setCustomId("wallpaper_select")
        .setLabel(
            alreadySelected ? "Already Selected" : available ? "Select" : "Unavailable"
        )
        .setStyle(ButtonStyle.Success)
        .setDisabled(disabled || alreadySelected || !available);

    const gallery = new ButtonBuilder()
        .setCustomId("wallpaper_gallery")
        .setLabel("Gallery")
        .setStyle(ButtonStyle.Secondary)
        .setDisabled(disabled);

    return new ActionRowBuilder().addComponents(
        previous,
        select,
        next,
        gallery
    );
}

function makeGalleryEmbed(userId, index) {
    const selectedIndex = getSelectedIndex(userId);
    const selected = WALLPAPERS[selectedIndex];
    const selectedStatus = isWallpaperAvailable(selectedIndex)
        ? `\`${selected.name}\``
        : `\`${selected.name}\` (image missing; rank card uses its default background)`;
    const browsing = WALLPAPERS[index];
    const missing = getMissingWallpaperAssets();
    const missingNotice = missing.length
        ? `\n\n⚠️ **Missing wallpaper assets (${missing.length}/${WALLPAPERS.length}):** ${missing.join(", ")}`
        : "";

    return new EmbedBuilder()
        .setColor("#5865F2")
        .setTitle("🖼️ Rank Card Gallery")
        .setDescription(
            "Customize your presence! Browse through our collection of premium rank card wallpapers below.\n\n" +
            `**Currently Active:** ${selectedStatus}\n` +
            `**Browsing:** \`${browsing.name}\` — ${isWallpaperAvailable(index) ? "image available" : "image missing"}\n\n` +
            "✨ *Use the buttons below to navigate and select.*" +
            missingNotice
        )
        .setFooter({
            text: `Page ${index + 1} of ${WALLPAPERS.length} • Use .rank to view`
        })
        .setTimestamp();
}

function makePreviewEmbed(index, userId) {
    const wallpaper = WALLPAPERS[index];
    const selectedIndex = getSelectedIndex(userId);
    const available = isWallpaperAvailable(index);

    const embed = new EmbedBuilder()
        .setColor("#5865F2")
        .setTitle(`🖼️ Preview: ${wallpaper.name}`)
        .setDescription(
            `**Wallpaper Name:** ${wallpaper.name}\n` +
            `**Status:** ${index === selectedIndex ? "☑️ Currently Selected" : "Not Selected"}\n` +
            `**Asset:** ${available ? "Available" : `Missing — add ${wallpaper.file}`}`
        )
        .setFooter({
            text: `Page ${index + 1} of ${WALLPAPERS.length}`
        });

    if (available) {
        embed.setImage(`attachment://${wallpaper.file}`);
    }
    return embed;
}

async function showWallpaperMenu(message) {
    const userId = message.author.id;
    let index = 0;
    let mode = "gallery";
    let selectedIndex = getSelectedIndex(userId);

    const sent = await message.reply({
        embeds: [makeGalleryEmbed(userId, index)],
        components: [makeButtons(index, mode, selectedIndex)]
    });

    const collector = sent.createMessageComponentCollector({
        time: 120000
    });

    collector.on("collect", async interaction => {
        try {
            if (interaction.user.id !== userId) {
                return await interaction.reply({
                    content: "Only the person who opened this wallpaper menu can use it.",
                    ephemeral: true
                });
            }

            switch (interaction.customId) {
                case "wallpaper_previous":
                    index = Math.max(0, index - 1);
                    break;
                case "wallpaper_next":
                    index = Math.min(WALLPAPERS.length - 1, index + 1);
                    break;
                case "wallpaper_preview":
                    mode = "preview";
                    break;
                case "wallpaper_gallery":
                    mode = "gallery";
                    break;
                case "wallpaper_select": {
                    if (!isWallpaperAvailable(index)) {
                        return await interaction.reply({
                            content: `❌ ${WALLPAPERS[index].file} is missing. Add the image before selecting this wallpaper.`,
                            ephemeral: true
                        });
                    }

                    const selections = loadSelections();
                    selections[userId] = index;
                    saveSelections(selections);
                    selectedIndex = index;
                    collector.stop("selected");

                    const successEmbed = new EmbedBuilder()
                        .setColor("#57F287")
                        .setTitle("☑️ Wallpaper Updated!")
                        .setDescription(
                            `Your rank card wallpaper has been set to **${WALLPAPERS[index].name}**!\n\n` +
                            "✨ *Run `.rank` to see your new style!*"
                        )
                        .setTimestamp();

                    return await interaction.update({
                        embeds: [successEmbed],
                        components: [],
                        files: [],
                        attachments: []
                    });
                }
                default:
                    return await interaction.reply({
                        content: "Unknown wallpaper action.",
                        ephemeral: true
                    });
            }

            selectedIndex = getSelectedIndex(userId);
            const embed = mode === "gallery"
                ? makeGalleryEmbed(userId, index)
                : makePreviewEmbed(index, userId);
            const filePath = getWallpaperPath(index);
            const files = mode === "preview" && isWallpaperAvailable(index)
                ? [new AttachmentBuilder(filePath, { name: WALLPAPERS[index].file })]
                : [];

            return await interaction.update({
                embeds: [embed],
                components: [makeButtons(index, mode, selectedIndex)],
                files,
                attachments: []
            });
        } catch (error) {
            console.error("Wallpaper interaction error:", error);

            try {
                const reply = {
                    content: "❌ Wallpaper action failed.",
                    ephemeral: true
                };
                if (interaction.replied || interaction.deferred) {
                    await interaction.followUp(reply);
                } else {
                    await interaction.reply(reply);
                }
            } catch (replyError) {
                console.error("Could not respond to wallpaper interaction:", replyError);
            }
        }
    });

    collector.on("end", async (_, reason) => {
        if (reason === "selected") return;

        try {
            await sent.edit({
                components: [makeButtons(index, mode, selectedIndex, true)]
            });
        } catch (error) {
            console.error("Could not disable expired wallpaper controls:", error);
        }
    });
}

module.exports = {
    showWallpaperMenu,
    getSelectedWallpaper,
    getSelectedWallpaperPath,
    getMissingWallpaperAssets
};
