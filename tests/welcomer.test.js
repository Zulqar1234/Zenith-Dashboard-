"use strict";

const assert = require("node:assert/strict");
const test = require("node:test");
const {
  DEFAULT_MESSAGE,
  formatWelcomeMessage,
  ordinal,
  renderWelcomeCard,
} = require("../welcomer");

test("formats welcome placeholders using the joining member and guild", () => {
  const member = {
    id: "123456789012345678",
    user: { username: "NewMember" },
    guild: { name: "Zenith Guild", memberCount: 42 },
  };

  assert.equal(
    formatWelcomeMessage(DEFAULT_MESSAGE, member),
    "👋 Welcome <@123456789012345678> to **Zenith Guild**!",
  );
  assert.equal(
    formatWelcomeMessage(
      "{username} joined {server}; member {memberCount}; {missing}",
      member,
    ),
    "NewMember joined Zenith Guild; member 42; {missing}",
  );
});

test("formats the dashboard welcome variables without requiring cached channels", () => {
  const member = {
    id: "123456789012345678",
    displayName: "New Member",
    user: {
      username: "NewMember",
      globalName: "New Member",
      displayAvatarURL: () => "https://cdn.example/avatar.png",
    },
    guild: {
      name: "Zenith Guild",
      memberCount: 42,
      iconURL: () => "https://cdn.example/server.png",
      channels: { cache: { find: () => null } },
      roles: { cache: { find: () => null } },
    },
  };

  assert.equal(
    formatWelcomeMessage(
      "{user.mention} {user.name} {user.avatar} {server.name} {server.icon} {membercount} {ordinal} {channel:#rules} {role:Member}",
      member,
    ),
    "<@123456789012345678> New Member https://cdn.example/avatar.png Zenith Guild https://cdn.example/server.png 42 42nd #rules @Member",
  );
});

test("renders a 1024x420 PNG welcome card using the fallback background", async () => {
  const member = {
    id: "123456789012345678",
    user: { username: "NewMember" },
    guild: { name: "Zenith Guild", memberCount: 1 },
  };
  const png = await renderWelcomeCard(member, { showAvatar: false });

  assert.equal(png.subarray(0, 8).toString("hex"), "89504e470d0a1a0a");
  assert.equal(png.readUInt32BE(16), 1024);
  assert.equal(png.readUInt32BE(20), 420);
});

test("formats ordinal member counts", () => {
  assert.equal(ordinal(1), "1st");
  assert.equal(ordinal(2), "2nd");
  assert.equal(ordinal(3), "3rd");
  assert.equal(ordinal(11), "11th");
  assert.equal(ordinal(22), "22nd");
});

test("welcome events use the latest dashboard config and live member data", async () => {
  const { sendWelcome } = require("../welcomer");
  const guildId = "654321098765432109";
  const channelId = "654321098765432110";
  const previousUrl = process.env.DASHBOARD_API_URL;
  const previousSecret = process.env.BOT_API_SECRET;
  const previousFetch = global.fetch;
  const sentMessages = [];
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
      json: async () => ({
        guildId,
        config: {
          welcomer: {
            welcomeEnabled: true,
            welcomeChannelId: channelId,
            welcomeChannelIds: [channelId],
            welcomeMessageType: "simple",
            welcomeMessage: "Welcome {user} to {server}; member {membercount}!",
            welcomeDelaySec: 0,
            welcomeDeleteAfterSec: 0,
          },
          savedTemplates: [],
          messageBuilder: { welcomeBannerEnabled: false },
        },
      }),
    };
  };

  const channel = {
    isTextBased: () => true,
    send: async (payload) => {
      sentMessages.push(payload);
      return { delete: async () => {} };
    },
  };
  const member = {
    id: "765432109876543210",
    displayName: "Live Member",
    user: {
      username: "live_member",
      globalName: "Live Member",
      bot: false,
    },
    guild: {
      id: guildId,
      name: "Live Discord Guild",
      memberCount: 23,
      channels: { cache: new Map([[channelId, channel]]) },
    },
  };

  try {
    await sendWelcome(member);
    assert.equal(sentMessages.length, 1);
    assert.equal(
      sentMessages[0].content,
      "Welcome <@765432109876543210> to Live Discord Guild; member 23!",
    );
    assert.equal(
      sentMessages[0].embeds[0].data.description,
      "Welcome <@765432109876543210> to Live Discord Guild; member 23!",
    );
  } finally {
    global.fetch = previousFetch;
    if (previousUrl === undefined) delete process.env.DASHBOARD_API_URL;
    else process.env.DASHBOARD_API_URL = previousUrl;
    if (previousSecret === undefined) delete process.env.BOT_API_SECRET;
    else process.env.BOT_API_SECRET = previousSecret;
  }
});

test("dashboard welcome and leave settings send to all selected channels and DMs", async () => {
  const { sendLeave, sendWelcome } = require("../welcomer");
  const guildId = "754321098765432109";
  const channelIds = ["754321098765432110", "754321098765432111"];
  const previousUrl = process.env.DASHBOARD_API_URL;
  const previousSecret = process.env.BOT_API_SECRET;
  const previousFetch = global.fetch;
  const channelMessages = [];
  const directMessages = [];
  process.env.DASHBOARD_API_URL = "https://dashboard.example";
  process.env.BOT_API_SECRET = "test-bridge-secret";

  global.fetch = async () => ({
    ok: true,
    status: 200,
    headers: { get: () => "application/json" },
    json: async () => ({
      guildId,
      config: {
        welcomer: {
          welcomeEnabled: true,
          welcomeChannelIds: channelIds,
          welcomeMessageType: "simple",
          welcomeMessage: "Welcome {username} to {server}!",
          welcomeDmEnabled: true,
          welcomeDmType: "simple",
          welcomeDmText: "Hello {username}, welcome to {server}.",
          leaveEnabled: true,
          leaveChannelIds: channelIds,
          leaveMessageType: "simple",
          leaveMessage: "Goodbye {username} from {server}.",
          leaveDmEnabled: true,
          leaveDmType: "simple",
          leaveDmText: "Sorry to see you leave {server}, {username}.",
        },
        savedTemplates: [],
        messageBuilder: { welcomeBannerEnabled: false },
      },
    }),
  });

  const channels = new Map(channelIds.map((id) => [
    id,
    {
      isTextBased: () => true,
      send: async (payload) => {
        channelMessages.push({ id, payload });
        return { delete: async () => {} };
      },
    },
  ]));
  const member = {
    id: "765432109876543210",
    displayName: "Live Member",
    user: { username: "live_member", bot: false },
    send: async (payload) => {
      directMessages.push(payload);
      return { delete: async () => {} };
    },
    guild: {
      id: guildId,
      name: "Live Discord Guild",
      memberCount: 23,
      channels: { cache: channels },
    },
  };

  try {
    await sendWelcome(member);
    assert.equal(channelMessages.length, 2);
    assert.equal(
      channelMessages[0].payload.content,
      "Welcome live_member to Live Discord Guild!",
    );
    assert.equal(directMessages[0].content, "Hello live_member, welcome to Live Discord Guild.");

    channelMessages.length = 0;
    directMessages.length = 0;
    await sendLeave(member);
    assert.equal(channelMessages.length, 2);
    assert.equal(
      channelMessages[0].payload.content,
      "Goodbye live_member from Live Discord Guild.",
    );
    assert.equal(directMessages[0].content, "Sorry to see you leave Live Discord Guild, live_member.");
  } finally {
    global.fetch = previousFetch;
    if (previousUrl === undefined) delete process.env.DASHBOARD_API_URL;
    else process.env.DASHBOARD_API_URL = previousUrl;
    if (previousSecret === undefined) delete process.env.BOT_API_SECRET;
    else process.env.BOT_API_SECRET = previousSecret;
  }
});
