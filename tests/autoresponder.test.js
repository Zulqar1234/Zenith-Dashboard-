"use strict";

const assert = require("node:assert/strict");
const test = require("node:test");
const dashboardSync = require("../dashboardSync");
const { handleMessage } = require("../autoresponder");

const GUILD_ID = "823456789012345678";

function createRule(overrides = {}) {
  return {
    id: "test-autoresponder",
    enabled: true,
    trigger: "hello",
    replyType: "simple",
    matchType: "contains",
    triggerPosition: "anywhere",
    response: "Hi {user.name}",
    savedTemplateId: "",
    responseDelaySec: 0,
    caseSensitive: false,
    directReplyPing: false,
    replyToRepliedMessage: false,
    filterMode: "disabled",
    filterChannels: [],
    filterRoles: [],
    cooldownEnabled: false,
    ...overrides,
  };
}

function createMessage(content, channelId = "channel-1") {
  const sent = [];
  const author = {
    id: "923456789012345678",
    username: "test-user",
    globalName: "Test User",
    bot: false,
  };
  const message = {
    guild: {
      id: GUILD_ID,
      name: "Test Guild",
      memberCount: 3,
      iconURL: () => null,
    },
    member: {
      id: author.id,
      user: author,
      displayName: "Test Member",
      roles: { cache: new Map() },
    },
    author,
    channel: {
      id: channelId,
      send: async (payload) => {
        sent.push({ method: "send", payload });
        return { delete: async () => {} };
      },
    },
    content,
    reply: async (payload) => {
      sent.push({ method: "reply", payload });
      return { delete: async () => {} };
    },
  };
  return { message, sent };
}

async function cacheConfig(guildId, config) {
  const previousUrl = process.env.DASHBOARD_API_URL;
  const previousFetch = global.fetch;
  process.env.DASHBOARD_API_URL = "https://dashboard.example";
  global.fetch = async () => ({
    ok: true,
    status: 200,
    headers: { get: () => "application/json" },
    json: async () => ({ config }),
  });
  try {
    await dashboardSync.fetchGuildConfig(guildId);
  } finally {
    global.fetch = previousFetch;
    if (previousUrl === undefined) delete process.env.DASHBOARD_API_URL;
    else process.env.DASHBOARD_API_URL = previousUrl;
  }
}

test("autoresponder enforces match, case, position, and channel whitelist settings", async () => {
  const rule = createRule({
    matchType: "contains",
    triggerPosition: "start",
    caseSensitive: true,
    filterMode: "whitelist",
    filterChannels: ["channel-1"],
  });
  await cacheConfig(GUILD_ID, { autoresponders: [rule] });

  const wrongCase = createMessage("Hello there");
  await handleMessage(wrongCase.message);
  assert.equal(wrongCase.sent.length, 0);

  const wrongPosition = createMessage("well hello");
  await handleMessage(wrongPosition.message);
  assert.equal(wrongPosition.sent.length, 0);

  const blockedChannel = createMessage("hello there", "channel-2");
  await handleMessage(blockedChannel.message);
  assert.equal(blockedChannel.sent.length, 0);

  const allowed = createMessage("hello there");
  await handleMessage(allowed.message);
  assert.equal(allowed.sent.length, 1);
  assert.equal(allowed.sent[0].payload.content, "Hi Test Member");
});

test("autoresponder blacklist blocks only the configured channel", async () => {
  const rule = createRule({
    matchType: "endsWith",
    triggerPosition: "end",
    filterMode: "blacklist",
    filterChannels: ["channel-1"],
  });
  await cacheConfig(GUILD_ID, { autoresponders: [rule] });

  const blocked = createMessage("say hello", "channel-1");
  await handleMessage(blocked.message);
  assert.equal(blocked.sent.length, 0);

  const allowed = createMessage("say hello", "channel-2");
  await handleMessage(allowed.message);
  assert.equal(allowed.sent.length, 1);
});

test("autoresponder renders a saved template and replies to the referenced message", async () => {
  const rule = createRule({
    replyType: "both",
    response: "Hello {user.name}",
    savedTemplateId: "welcome-template",
    directReplyPing: true,
    replyToRepliedMessage: true,
  });
  await cacheConfig(GUILD_ID, {
    autoresponders: [rule],
    savedTemplates: [{
      id: "welcome-template",
      name: "Welcome",
      structureType: "embed",
      draft: {
        structureType: "embed",
        content: "",
        authorName: "",
        title: "Greetings, {user.name}",
        description: "Welcome to {server.name}",
        color: "#ff4d52",
        footerText: "",
        includeTimestamp: false,
        thumbnailUrl: "",
        imageUrl: "",
        fields: [],
      },
    }],
  });

  const { message, sent } = createMessage("hello");
  const referenceReply = [];
  message.reference = { messageId: "original-message" };
  message.fetchReference = async () => ({
    author: { id: "723456789012345678" },
    reply: async (payload) => {
      referenceReply.push(payload);
      return { delete: async () => {} };
    },
  });

  await handleMessage(message);
  assert.equal(sent.length, 0);
  assert.equal(referenceReply.length, 1);
  assert.equal(referenceReply[0].content, "Hello Test Member");
  assert.equal(referenceReply[0].embeds[0].data.title, "Greetings, Test Member");
  assert.equal(referenceReply[0].embeds[0].data.description, "Welcome to Test Guild");
  assert.deepEqual(referenceReply[0].allowedMentions, {
    users: ["723456789012345678"],
    roles: [],
    repliedUser: true,
  });
});

test("autoresponder can send a saved template without extra reply text", async () => {
  const rule = createRule({
    replyType: "embed",
    response: "",
    savedTemplateId: "template-only",
  });
  await cacheConfig(GUILD_ID, {
    autoresponders: [rule],
    savedTemplates: [{
      id: "template-only",
      name: "Template only",
      draft: {
        structureType: "embed",
        content: "",
        authorName: "",
        title: "Saved response",
        description: "From the saved template.",
        color: "#ff4d52",
        footerText: "",
        includeTimestamp: false,
        thumbnailUrl: "",
        imageUrl: "",
        fields: [],
      },
    }],
  });
  const { message, sent } = createMessage("hello");

  await handleMessage(message);

  assert.equal(sent.length, 1);
  assert.equal(sent[0].payload.content, undefined);
  assert.equal(sent[0].payload.embeds[0].data.title, "Saved response");
});

test("autoresponder delay and direct reply ping are applied", async () => {
  const rule = createRule({ responseDelaySec: 0.02, directReplyPing: true });
  await cacheConfig(GUILD_ID, { autoresponders: [rule] });
  const { message, sent } = createMessage("hello");
  const startedAt = Date.now();

  await handleMessage(message);

  assert.ok(Date.now() - startedAt >= 15);
  assert.equal(sent[0].method, "reply");
  assert.deepEqual(sent[0].payload.allowedMentions, {
    users: [message.author.id],
    roles: [],
    repliedUser: true,
  });
});
