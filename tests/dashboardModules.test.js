"use strict";

const assert = require("node:assert/strict");
const test = require("node:test");
const {
  handleTempVoiceStateUpdate,
  updateStatsCounters,
} = require("../dashboardModules");

test("dashboard temp voice creates a configured channel, moves the member, and deletes it when empty", async () => {
  const guildId = "953456789012345670";
  let createOptions;
  let deleted = false;
  const room = {
    id: "temporary-room",
    members: new Map([["member", {}]]),
    delete: async () => {
      deleted = true;
    },
  };
  const member = {
    id: "member",
    displayName: "Display Name",
    user: { username: "username", tag: "member#0001", bot: false },
    voice: {
      setChannel: async channel => {
        assert.equal(channel, room);
      },
    },
  };
  const hub = { id: "hub", parentId: "category" };
  const guild = {
    id: guildId,
    premiumTier: 0,
    channels: {
      create: async options => {
        createOptions = options;
        return room;
      },
    },
  };
  const settings = {
    tempVoice: {
      enabled: true,
      generators: [
        {
          enabled: true,
          voiceChannelId: "hub",
          targetCategoryId: "default",
          nameTemplate: "{user} / {username}",
          defaultLimit: 4,
          bitrate: 256,
        },
      ],
    },
  };

  await handleTempVoiceStateUpdate(
    { guild, channelId: null },
    { guild, member, channel: hub, channelId: "hub" },
    settings,
  );
  assert.equal(createOptions.name, "Display Name / username");
  assert.equal(createOptions.parent, "category");
  assert.equal(createOptions.userLimit, 4);
  assert.equal(createOptions.bitrate, 64000);

  room.members.clear();
  await handleTempVoiceStateUpdate(
    { guild, channel: room, channelId: room.id },
    { guild, member, channel: null, channelId: null },
    settings,
  );
  assert.equal(deleted, true);
});

test("dashboard stats counters use saved templates, skip disabled counters, and honor refresh minutes", async () => {
  const renamed = [];
  const channels = new Map();
  const addChannel = id => {
    const channel = {
      id,
      name: "old",
      setName: async name => {
        renamed.push([id, name]);
        channel.name = name;
      },
    };
    channels.set(id, channel);
    return channel;
  };
  addChannel("members-counter");
  addChannel("online-counter");
  addChannel("disabled-counter");
  const guild = {
    id: "stats-dashboard-test",
    memberCount: 12,
    premiumSubscriptionCount: 2,
    members: {
      cache: new Map([
        ["online", { presence: { status: "online" }, user: { bot: false } }],
        ["offline", { presence: { status: "offline" }, user: { bot: false } }],
        ["bot", { presence: { status: "online" }, user: { bot: true } }],
      ]),
    },
    channels: { cache: channels },
    roles: { cache: new Map([["role", {}]]) },
  };
  const config = {
    statsTracker: {
      enabled: true,
      refreshMinutes: 10,
      counters: [
        { enabled: true, channelId: "members-counter", template: "Members {count}" },
        { enabled: true, channelId: "online-counter", template: "Online {online} / {bots}" },
        { enabled: false, channelId: "disabled-counter", template: "Hidden {members}" },
      ],
    },
  };

  await updateStatsCounters(guild, config);
  assert.deepEqual(renamed, [
    ["members-counter", "Members 12"],
    ["online-counter", "Online 2 / 1"],
  ]);
  renamed.length = 0;
  await updateStatsCounters(guild, config);
  assert.deepEqual(renamed, []);
});
