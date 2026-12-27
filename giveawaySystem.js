"use strict";

// VERIFIED PHASE 7 INTEGRATION TEST COMMENT

const fs = require("node:fs");
const path = require("node:path");
const {
  EmbedBuilder,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
} = require("discord.js");
const { readJsonSync, writeJsonSync } = require("./src/utils/jsonPersistence");
const { notifyBotWebhook } = require("./dashboardWebhook");

const GIVEAWAYS_FILE = path.join(__dirname, "data", "giveaways.json");
if (!fs.existsSync(path.dirname(GIVEAWAYS_FILE)))
  fs.mkdirSync(path.dirname(GIVEAWAYS_FILE), { recursive: true });

let giveaways = readJsonSync(GIVEAWAYS_FILE, { defaultValue: [] });

function saveGiveaways() {
  writeJsonSync(GIVEAWAYS_FILE, giveaways);
}

async function startGiveaway(guildId, data) {
  const ga = {
    id: data.id || `ga-${Date.now()}`,
    guildId,
    channelId: data.channelId,
    prize: data.prize,
    winners: data.winners || 1,
    endsAt: data.endsAt,
    participants: [],
    status: "active",
  };
  giveaways.push(ga);
  saveGiveaways();
  return ga;
}

function handleInteraction(interaction) {
  if (!interaction.isButton() || !interaction.customId.startsWith("ga_join:"))
    return;
  const gaId = interaction.customId.split(":")[1];
  const ga = giveaways.find((g) => g.id === gaId && g.status === "active");
  if (!ga)
    return interaction.reply({
      content: "Giveaway not found or ended.",
      ephemeral: true,
    });
  if (ga.participants.includes(interaction.user.id))
    return interaction.reply({ content: "Already entered.", ephemeral: true });

  ga.participants.push(interaction.user.id);
  saveGiveaways();
  interaction.reply({ content: "Entered!", ephemeral: true });
  notifyBotWebhook(interaction.guildId, "GIVEAWAY_PARTICIPANT_ADDED", {
    gaId,
    count: ga.participants.length,
  });
}

module.exports = { startGiveaway, handleInteraction, giveaways };
