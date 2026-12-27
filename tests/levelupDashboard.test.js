"use strict";

const assert = require("node:assert/strict");
const test = require("node:test");
const dashboardSync = require("../dashboardSync");
const { sendLevelUpAnnouncement } = require("../levelupSystem");

test("dashboard level-up settings apply message templates and placeholders", async () => {
  const guildId = "654321098765432109";
  const previousUrl = process.env.DASHBOARD_API_URL;
  const previousSecret = process.env.BOT_API_SECRET;
  const previousFetch = global.fetch;
  const sent = [];
  process.env.DASHBOARD_API_URL = "https://dashboard.example";
  process.env.BOT_API_SECRET = "test-bridge-secret";
  global.fetch = async () => ({
    ok: true,
    status: 200,
    headers: { get: () => "application/json" },
    json: async () => ({
      guildId,
      config: {
        leveling: {
          enabled: true,
          announceChannelId: "654321098765432110",
          messageType: "both",
          levelUpMessage: "{username} reached {level} from {previous_level} on {server} ({membercount})",
          savedTemplateId: "template-1",
          rewards: [],
          voiceRewards: [],
        },
        savedTemplates: [{
          id: "template-1",
          draft: {
            structureType: "embed",
            content: "Template for {username}",
            title: "Level {level}",
            description: "Previous level: {previous_level}",
            color: "#ff0000",
            fields: [],
          },
        }],
      },
    }),
  });

  const channel = {
    isTextBased: () => true,
    send: async (payload) => {
      sent.push(payload);
    },
  };
  const guild = {
    id: guildId,
    name: "Live Guild",
    memberCount: 14,
    channels: { cache: new Map([["654321098765432110", channel]]) },
  };
  const member = {
    id: "754321098765432109",
    displayName: "Live Member",
    user: { id: "754321098765432109", username: "live_member" },
    guild,
    roles: { add: async () => {} },
  };

  try {
    await dashboardSync.fetchGuildConfig(guildId);
    assert.equal(
      await sendLevelUpAnnouncement(guild, member, null, 4, "Text"),
      true,
    );
    assert.equal(sent.length, 1);
    assert.equal(
      sent[0].content,
      "live_member reached 4 from 3 on Live Guild (14)\nTemplate for live_member",
    );
    assert.equal(sent[0].embeds[0].data.title, "Level 4");
    assert.equal(sent[0].embeds[0].data.description, "Previous level: 3");
    assert.equal(sent[0].embeds[0].data.color, 0xff0000);
  } finally {
    global.fetch = previousFetch;
    if (previousUrl === undefined) delete process.env.DASHBOARD_API_URL;
    else process.env.DASHBOARD_API_URL = previousUrl;
    if (previousSecret === undefined) delete process.env.BOT_API_SECRET;
    else process.env.BOT_API_SECRET = previousSecret;
  }
});
