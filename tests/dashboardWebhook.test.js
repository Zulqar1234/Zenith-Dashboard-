"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const test = require("node:test");
const automod = require("../automod");
const dashboardSync = require("../dashboardSync");
const { handleWebhook } = require("../dashboardWebhook");
const ticketSystem = require("../ticketSystem");

test("CONFIG_UPDATED refreshes the per-guild bot config immediately", async () => {
  const guildId = "853456789012345678";
  const previousUrl = process.env.DASHBOARD_API_URL;
  const previousSecret = process.env.BOT_API_SECRET;
  const previousFetch = global.fetch;
  const config = {
    prefix: "?",
    automod: {
      global: { enabled: true },
      rules: { antiSpam: { enabled: false, threshold: 12 } },
    },
    autoRole: { enabled: true, humanRoleIds: ["123456789012345678"] },
  };
  process.env.DASHBOARD_API_URL = "https://dashboard.example";
  process.env.BOT_API_SECRET = "test-bridge-secret";
  global.fetch = async (url, options) => {
    assert.equal(
      String(url),
      `https://dashboard.example/api/bot-bridge/${guildId}/config`,
    );
    assert.equal(options.headers["X-Zenith-Secret"], "test-bridge-secret");
    return {
      ok: true,
      status: 200,
      headers: { get: () => "application/json" },
      json: async () => ({ guildId, config }),
    };
  };

  try {
    const result = await handleWebhook({}, {
      guildId,
      event: "CONFIG_UPDATED",
      payload: {},
    });
    assert.deepEqual(result, { refreshed: true });
    assert.equal(dashboardSync.getCachedGuildConfig(guildId).prefix, "?");
    assert.deepEqual(
      dashboardSync.getCachedGuildConfig(guildId).autoRole,
      config.autoRole,
    );
    assert.equal(automod.cfg(guildId).global.enabled, true);
    assert.equal(automod.cfg(guildId).rules.antiSpam.enabled, false);
    assert.equal(automod.cfg(guildId).rules.antiSpam.threshold, 12);
  } finally {
    global.fetch = previousFetch;
    if (previousUrl === undefined) delete process.env.DASHBOARD_API_URL;
    else process.env.DASHBOARD_API_URL = previousUrl;
    if (previousSecret === undefined) delete process.env.BOT_API_SECRET;
    else process.env.BOT_API_SECRET = previousSecret;
  }
});

test("Custom Bot saves apply supported Discord profile fields and report unsupported ones", async () => {
  const guildId = "853456789012345697";
  const previousUrl = process.env.DASHBOARD_API_URL;
  const previousSecret = process.env.BOT_API_SECRET;
  const previousFetch = global.fetch;
  const calls = [];
  const config = {
    botNickname: "Guild Zenith",
    customBot: {
      name: "Zenith Test Bot",
      avatarUrl: "data:image/png;base64,AA==",
      bannerUrl: "",
      accentColor: "#ff4d52",
      status: "dnd",
      activityType: "Listening",
      activityText: "~help | Music",
      bio: "A test profile",
    },
  };
  const guild = {
    id: guildId,
    members: {
      me: {
        nickname: null,
        setNickname: async (nickname) => {
          calls.push(["nickname", nickname]);
        },
      },
    },
  };
  const client = {
    user: {
      username: "Zenith",
      banner: null,
      setUsername: async (username) => {
        calls.push(["username", username]);
        client.user.username = username;
      },
      setAvatar: async (avatar) => calls.push(["avatar", avatar]),
      setBanner: async (banner) => calls.push(["banner", banner]),
      setPresence: (presence) => calls.push(["presence", presence]),
    },
    guilds: { cache: { get: (id) => id === guildId ? guild : null } },
  };
  process.env.DASHBOARD_API_URL = "https://dashboard.example";
  process.env.BOT_API_SECRET = "test-custom-bot-secret";
  global.fetch = async (url, options) => {
    assert.equal(
      String(url),
      `https://dashboard.example/api/bot-bridge/${guildId}/config`,
    );
    assert.equal(options.headers["X-Zenith-Secret"], "test-custom-bot-secret");
    return {
      ok: true,
      status: 200,
      headers: { get: () => "application/json" },
      json: async () => ({ guildId, config }),
    };
  };

  try {
    const result = await handleWebhook(client, {
      guildId,
      event: "CONFIG_UPDATED",
      payload: { moduleName: "Custom Bot" },
    });
    assert.equal(result.refreshed, true);
    assert.ok(result.customBotResult.appliedFields.includes("username"));
    assert.ok(result.customBotResult.appliedFields.includes("avatar"));
    assert.ok(result.customBotResult.appliedFields.includes("presence"));
    assert.deepEqual(result.customBotResult.unsupportedFields, [
      "bio",
      "accentColor",
    ]);
    const presence = calls.find(([kind]) => kind === "presence")[1];
    assert.equal(presence.status, "dnd");
    assert.equal(presence.activities[0].name, "~help | Music");
    assert.equal(presence.activities[0].type, 2);
    assert.ok(!result.customBotResult.ok);
  } finally {
    global.fetch = previousFetch;
    if (previousUrl === undefined) delete process.env.DASHBOARD_API_URL;
    else process.env.DASHBOARD_API_URL = previousUrl;
    if (previousSecret === undefined) delete process.env.BOT_API_SECRET;
    else process.env.BOT_API_SECRET = previousSecret;
  }
});

test("music webhook events call the bot music service and return its actual state", async () => {
  const guildId = "853456789012345679";
  const calls = [];
  const music = {
    getDashboardState(id) {
      calls.push(["state", id]);
      return { paused: true, loopMode: "off", currentIndex: 0, volume: 40, queue: [] };
    },
    async addDashboardTrack(id, query, requester) {
      calls.push(["queue", id, query, requester.id]);
      return {
        state: { paused: false, loopMode: "off", currentIndex: 0, volume: 40, queue: [] },
        track: { id: "actual-track", title: "Resolved Track" },
      };
    },
    async controlDashboard(id, payload) {
      calls.push(["control", id, payload.action]);
      return { paused: false, loopMode: "track", currentIndex: 0, volume: 40, queue: [] };
    },
  };

  assert.deepEqual(
    await handleWebhook({}, { guildId, event: "MUSIC_STATE" }, music),
    {
      state: {
        paused: true,
        loopMode: "off",
        currentIndex: 0,
        volume: 40,
        queue: [],
      },
    },
  );
  const added = await handleWebhook(
    {},
    {
      guildId,
      event: "MUSIC_QUEUE_ADD",
      payload: {
        query: "actual request",
        requester: { id: "123456789012345678", tag: "manager" },
      },
    },
    music,
  );
  assert.equal(added.track.title, "Resolved Track");
  const controlled = await handleWebhook(
    {},
    { guildId, event: "MUSIC_CONTROL", payload: { action: "cycle-loop" } },
    music,
  );
  assert.equal(controlled.state.loopMode, "track");
  assert.deepEqual(calls, [
    ["state", guildId],
    ["queue", guildId, "actual request", "123456789012345678"],
    ["control", guildId, "cycle-loop"],
  ]);
});

test("message webhook returns Discord's real message ID and disables mentions by default", async () => {
  const guildId = "853456789012345680";
  const channelId = "853456789012345681";
  const messageId = "853456789012345682";
  let sentPayload;
  const channel = {
    id: channelId,
    isTextBased: () => true,
    send: async (payload) => {
      sentPayload = payload;
      return { id: messageId };
    },
  };
  const guild = {
    name: "Test Guild",
    memberCount: 1,
    channels: {
      fetch: async (id) => {
        assert.equal(id, channelId);
        return channel;
      },
    },
    members: { me: null },
  };
  const client = {
    guilds: { cache: { get: (id) => id === guildId ? guild : null } },
  };
  const result = await handleWebhook(client, {
    guildId,
    event: "SEND_EMBED",
    payload: {
      traceId: "message-test",
      mode: "send",
      channelId,
      allowedMentions: { parse: [] },
      draft: {
        channelId,
        structureType: "embed",
        content: "Safe delivery test.",
        title: "Delivery test",
        description: "No mentions.",
        color: "#7c3aed",
        fields: [],
      },
    },
  });

  assert.deepEqual(result, { messageId });
  assert.deepEqual(sentPayload.allowedMentions, { parse: [] });
});

test("message webhook rejects a send that does not return a Discord message ID", async () => {
  const guildId = "853456789012345683";
  const channelId = "853456789012345684";
  const channel = {
    id: channelId,
    isTextBased: () => true,
    send: async () => ({ id: "msg-fake" }),
  };
  const guild = {
    name: "Test Guild",
    memberCount: 1,
    channels: { fetch: async () => channel },
    members: { me: null },
  };
  const client = {
    guilds: { cache: { get: () => guild } },
  };

  await assert.rejects(
    handleWebhook(client, {
      guildId,
      event: "SEND_EMBED",
      payload: {
        traceId: "message-no-id",
        mode: "send",
        channelId,
        draft: {
          channelId,
          structureType: "embed",
          content: "Safe delivery test.",
          title: "Delivery test",
          description: "No mentions.",
          color: "#7c3aed",
          fields: [],
        },
      },
    }),
    /valid message ID/,
  );
});

test("Welcomer test sends through the same Discord message path without mentions", async () => {
  const guildId = "853456789012345685";
  const channelId = "853456789012345686";
  const userId = "853456789012345687";
  const messageId = "853456789012345688";
  const sent = [];
  const member = {
    id: userId,
    displayName: "Test Member",
    user: { id: userId, username: "test-member" },
  };
  const channel = {
    id: channelId,
    isTextBased: () => true,
    send: async (payload) => {
      sent.push(payload);
      return { id: messageId };
    },
  };
  const guild = {
    name: "Test Guild",
    memberCount: 1,
    channels: { fetch: async () => channel },
    members: {
      me: null,
      fetch: async (id) => {
        assert.equal(id, userId);
        return member;
      },
    },
  };
  const client = {
    guilds: { cache: { get: () => guild } },
  };

  const result = await handleWebhook(client, {
    guildId,
    event: "SEND_EMBED",
    payload: {
      traceId: "welcomer-test",
      mode: "welcome-test",
      memberId: userId,
      channelId,
      allowedMentions: { parse: [] },
      draft: {
        channelId,
        structureType: "embed",
        content: "Welcome, {username}!",
        title: "Welcome!",
        description: "Test welcome.",
        color: "#7c3aed",
        fields: [],
        allowMentions: false,
      },
    },
  });

  assert.deepEqual(result, { messageId });
  assert.equal(sent[0].content, "Welcome, Test Member!");
  assert.deepEqual(sent[0].allowedMentions, { parse: [] });
});

test("ticket panel webhook and basic ticket interactions use Discord results", async (t) => {
  const guildId = "853456789012345689";
  const channelId = "853456789012345690";
  const messageId = "853456789012345691";
  const previousUrl = process.env.DASHBOARD_API_URL;
  const previousSecret = process.env.BOT_API_SECRET;
  const previousFetch = global.fetch;
  let sentPayload;
  let interactionHandler;
  let createdTicketOptions;
  const stateWrites = [];
  t.mock.method(fs, "writeFileSync", (_filename, content) => {
    stateWrites.push(JSON.parse(content));
  });
  t.mock.method(fs, "renameSync", () => {});
  const panel = {
    id: "panel-1",
    name: "Support",
    panelStatus: "enabled",
    panelChannelId: channelId,
    buttonStyle: "Primary",
    buttonLabel: "Open Ticket",
    buttonEmoji: "🎫",
    embedTitle: "Contact support",
    embedDescription: "Open a private support ticket.",
    embedColor: "#ff4d52",
    dropdownEnabled: false,
  };
  const config = {
    tickets: {
      enabled: true,
      panels: [panel],
      types: [],
      global: {},
    },
  };
  const channel = {
    id: channelId,
    isTextBased: () => true,
    send: async (payload) => {
      sentPayload = payload;
      return { id: messageId };
    },
  };
  const guild = {
    id: guildId,
    channels: {
      cache: new Map([[channelId, channel]]),
      fetch: async () => channel,
      create: async (options) => {
        createdTicketOptions = options;
        return {
          id: "853456789012345693",
          send: async () => ({ id: "853456789012345694" }),
          delete: async () => {},
          permissionOverwrites: { edit: async () => {} },
        };
      },
    },
    name: "Test Guild",
    roles: {
      everyone: { id: "everyone-role" },
      cache: { has: () => false },
    },
  };
  const client = {
    guilds: { cache: { get: (id) => id === guildId ? guild : null } },
  };
  process.env.DASHBOARD_API_URL = "https://dashboard.example";
  process.env.BOT_API_SECRET = "test-ticket-secret";
  global.fetch = async (url, options) => {
    assert.equal(
      String(url),
      `https://dashboard.example/api/bot-bridge/${guildId}/config`,
    );
    assert.equal(options.headers["X-Zenith-Secret"], "test-ticket-secret");
    return {
      ok: true,
      status: 200,
      headers: { get: () => "application/json" },
      json: async () => ({ guildId, config }),
    };
  };

  try {
    const result = await handleWebhook(client, {
      guildId,
      event: "TICKET_PANEL_SEND",
      payload: { panelId: panel.id, channelId },
    });
    assert.deepEqual(result, { channelId, messageId });
    assert.equal(sentPayload.embeds[0].data.title, "Contact support");
    assert.deepEqual(sentPayload.allowedMentions, { parse: [] });
    assert.equal(
      sentPayload.components[0].components[0].data.custom_id,
      `ticket_open:${panel.id}`,
    );
    channel.send = async () => ({ id: "fake-message-id" });
    await assert.rejects(
      handleWebhook(client, {
        guildId,
        event: "TICKET_PANEL_SEND",
        payload: { panelId: panel.id, channelId },
      }),
      /valid ticket panel message ID/,
    );

    ticketSystem.setupTicketSystem({
      on: (event, handler) => {
        assert.equal(event, "interactionCreate");
        interactionHandler = handler;
      },
    });
    const replies = [];
    await interactionHandler({
      customId: `ticket_open:${panel.id}`,
      guildId,
      guild,
      user: { id: "853456789012345695", username: "test-member" },
      member: { roles: { cache: { has: () => false } } },
      client: { user: { id: "853456789012345696" } },
      reply: async (payload) => replies.push(payload),
    });
    assert.equal(createdTicketOptions.name, "ticket-1-test-member");
    assert.equal(createdTicketOptions.type, 0);
    assert.equal(replies[0].content, "Your ticket is ready: <#853456789012345693>");
    assert.ok(stateWrites.length > 0);

    const closeReplies = [];
    await interactionHandler({
      customId: `ticket_close:${panel.id}`,
      guildId,
      channel: {
        id: "853456789012345693",
        permissionOverwrites: { edit: async () => {} },
      },
      user: { id: "853456789012345695", username: "test-member" },
      member: { roles: { cache: { has: () => false } } },
      reply: async (payload) => closeReplies.push(payload),
    });
    assert.equal(
      closeReplies[0].content,
      "Ticket closed. The owner can still read the conversation.",
    );
  } finally {
    global.fetch = previousFetch;
    if (previousUrl === undefined) delete process.env.DASHBOARD_API_URL;
    else process.env.DASHBOARD_API_URL = previousUrl;
    if (previousSecret === undefined) delete process.env.BOT_API_SECRET;
    else process.env.BOT_API_SECRET = previousSecret;
  }
});
