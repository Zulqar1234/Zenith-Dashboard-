"use strict";

const assert = require("node:assert/strict");
const test = require("node:test");
const dashboardSync = require("../dashboardSync");
const { sendLog } = require("../logs");

test("dashboard logging routes enabled actions to configured channels", async () => {
  const guildId = "953456789012345678";
  const channelId = "953456789012345679";
  const previousUrl = process.env.DASHBOARD_API_URL;
  const previousFetch = global.fetch;
  const sent = [];
  process.env.DASHBOARD_API_URL = "https://dashboard.example";
  global.fetch = async () => ({
    ok: true,
    status: 200,
    headers: { get: () => "application/json" },
    json: async () => ({
      guildId,
      config: {
        logging: {
          enabled: true,
          globalChannelId: channelId,
          actions: [{
            id: "message_delete",
            enabled: true,
            channelId: "",
          }],
        },
      },
    }),
  });

  const channel = {
    isTextBased: () => true,
    isThread: () => false,
    permissionsFor: () => ({ has: () => true }),
    send: async (payload) => sent.push(payload),
  };
  const guild = {
    id: guildId,
    members: { me: {} },
    channels: { cache: new Map([[channelId, channel]]) },
  };

  try {
    await dashboardSync.fetchGuildConfig(guildId);
    await sendLog(guild, "messageDelete", "Message Deleted", "Test event");
    assert.equal(sent.length, 1);
    assert.equal(sent[0].embeds[0].data.title, "Message Deleted");
    assert.equal(sent[0].embeds[0].data.description, "Test event");
  } finally {
    global.fetch = previousFetch;
    if (previousUrl === undefined) delete process.env.DASHBOARD_API_URL;
    else process.env.DASHBOARD_API_URL = previousUrl;
  }
});
