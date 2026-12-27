"use strict";

const assert = require("node:assert/strict");
const test = require("node:test");
const dashboardSync = require("../dashboardSync");

function jsonResponse(value, status = 200) {
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: { get: () => "application/json" },
    json: async () => value,
  };
}

test("dashboard config pulls are disabled when DASHBOARD_API_URL is empty", async () => {
  const previousUrl = process.env.DASHBOARD_API_URL;
  const previousFetch = global.fetch;
  process.env.DASHBOARD_API_URL = "";
  global.fetch = () => {
    throw new Error("fetch must not run while disabled");
  };
  try {
    assert.equal(dashboardSync.isEnabled(), false);
    assert.equal(
      await dashboardSync.fetchGuildConfig("123456789012345678"),
      null,
    );
  } finally {
    global.fetch = previousFetch;
    if (previousUrl === undefined) delete process.env.DASHBOARD_API_URL;
    else process.env.DASHBOARD_API_URL = previousUrl;
  }
});

test("dashboard config pulls use the config endpoint and refresh the cache", async () => {
  const previousUrl = process.env.DASHBOARD_API_URL;
  const previousSecret = process.env.BOT_API_SECRET;
  const previousFetch = global.fetch;
  const calls = [];
  let requestOptions;
  process.env.DASHBOARD_API_URL = "https://dashboard.example";
  process.env.BOT_API_SECRET = "test-bridge-secret";
  global.fetch = async (url, options) => {
    calls.push(String(url));
    requestOptions = options;
    return jsonResponse({
      guildId: "123456789012345678",
      config: { prefix: "?", musicRequest: { enabled: true } },
    });
  };
  try {
    const config = await dashboardSync.fetchGuildConfig("123456789012345678");
    assert.equal(config.prefix, "?");
    assert.equal(
      dashboardSync.getCachedGuildConfig("123456789012345678"),
      config,
    );
    assert.deepEqual(calls, [
      "https://dashboard.example/api/bot-bridge/123456789012345678/config",
    ]);
    assert.equal(requestOptions.headers["X-Zenith-Secret"], "test-bridge-secret");
  } finally {
    global.fetch = previousFetch;
    if (previousUrl === undefined) delete process.env.DASHBOARD_API_URL;
    else process.env.DASHBOARD_API_URL = previousUrl;
    if (previousSecret === undefined) delete process.env.BOT_API_SECRET;
    else process.env.BOT_API_SECRET = previousSecret;
  }
});

test("dashboard config pull errors are not retried through user-only routes", async () => {
  const previousUrl = process.env.DASHBOARD_API_URL;
  const previousFetch = global.fetch;
  const calls = [];
  process.env.DASHBOARD_API_URL = "https://dashboard.example";
  global.fetch = async (url) => {
    calls.push(String(url));
    return jsonResponse({ error: "Unauthorized" }, 401);
  };
  try {
    await assert.rejects(
      dashboardSync.fetchGuildConfig("223456789012345678"),
      /Unauthorized/,
    );
    assert.equal(calls.length, 1);
    assert.match(calls[0], /\/api\/bot-bridge\/223456789012345678\/config$/);
  } finally {
    global.fetch = previousFetch;
    if (previousUrl === undefined) delete process.env.DASHBOARD_API_URL;
    else process.env.DASHBOARD_API_URL = previousUrl;
  }
});

test("dashboard modlogs post the dashboard's action shape", async () => {
  const previousUrl = process.env.DASHBOARD_API_URL;
  const previousSecret = process.env.BOT_API_SECRET;
  const previousFetch = global.fetch;
  let requestUrl;
  let requestBody;
  let requestOptions;
  process.env.DASHBOARD_API_URL = "https://dashboard.example";
  process.env.BOT_API_SECRET = "test-bridge-secret";
  global.fetch = async (url, options) => {
    requestUrl = String(url);
    requestOptions = options;
    requestBody = JSON.parse(options.body);
    return jsonResponse({ id: "case-1" }, 201);
  };
  try {
    await dashboardSync.postModlog("123456789012345678", {
      userTag: "Member#0001",
      userId: "987654321098765432",
      action: "Warn",
      reason: "Test reason",
    });
    assert.equal(
      requestUrl,
      "https://dashboard.example/api/bot-bridge/123456789012345678/modlogs",
    );
    assert.equal(requestOptions.headers["X-Zenith-Secret"], "test-bridge-secret");
    assert.deepEqual(requestBody, {
      userTag: "Member#0001",
      userId: "987654321098765432",
      action: "Warn",
      reason: "Test reason",
    });
  } finally {
    global.fetch = previousFetch;
    if (previousUrl === undefined) delete process.env.DASHBOARD_API_URL;
    else process.env.DASHBOARD_API_URL = previousUrl;
    if (previousSecret === undefined) delete process.env.BOT_API_SECRET;
    else process.env.BOT_API_SECRET = previousSecret;
  }
});

test("dashboard config updates refresh the local cache", async () => {
  const previousUrl = process.env.DASHBOARD_API_URL;
  const previousFetch = global.fetch;
  const config = { prefix: "$" };
  let requestOptions;
  process.env.DASHBOARD_API_URL = "https://dashboard.example";
  global.fetch = async (_url, options) => {
    requestOptions = options;
    return jsonResponse({ ok: true, config });
  };
  try {
    await dashboardSync.putGuildConfig(
      "323456789012345678",
      config,
      "General",
      "Updated prefix",
    );
    assert.equal(requestOptions.method, "PUT");
    assert.deepEqual(JSON.parse(requestOptions.body), {
      config,
      moduleName: "General",
      summary: "Updated prefix",
    });
    assert.equal(
      dashboardSync.getCachedGuildConfig("323456789012345678"),
      config,
    );
  } finally {
    global.fetch = previousFetch;
    if (previousUrl === undefined) delete process.env.DASHBOARD_API_URL;
    else process.env.DASHBOARD_API_URL = previousUrl;
  }
});

test("cached command and ticket settings control dashboard feature gates", async () => {
  const previousUrl = process.env.DASHBOARD_API_URL;
  const previousFetch = global.fetch;
  process.env.DASHBOARD_API_URL = "https://dashboard.example";
  global.fetch = async () =>
    jsonResponse({
      guildId: "523456789012345678",
      config: {
        commands: [
          { name: "rank", aliases: "level,lvl", enabled: false },
          { name: "ping", enabled: true },
        ],
        commandBypassCommands: ["rank"],
        tickets: { enabled: false },
      },
    });
  try {
    await dashboardSync.fetchGuildConfig("523456789012345678");
    assert.equal(
      dashboardSync.isCommandEnabled("523456789012345678", "level"),
      false,
    );
    assert.equal(
      dashboardSync.isCommandEnabled("523456789012345678", "rank"),
      true,
    );
    assert.equal(
      dashboardSync.isCommandEnabled("523456789012345678", "ping"),
      true,
    );
    assert.equal(
      dashboardSync.isCommandEnabled("523456789012345678", "unknown"),
      true,
    );
    assert.equal(dashboardSync.isTicketSystemEnabled("523456789012345678"), false);
  } finally {
    global.fetch = previousFetch;
    if (previousUrl === undefined) delete process.env.DASHBOARD_API_URL;
    else process.env.DASHBOARD_API_URL = previousUrl;
  }
});

test("dashboard welcome previews return the remote PNG bytes", async () => {
  const previousUrl = process.env.DASHBOARD_API_URL;
  const previousFetch = global.fetch;
  const png = Buffer.from([0x89, 0x50, 0x4e, 0x47]);
  let requestUrl;
  process.env.DASHBOARD_API_URL = "https://dashboard.example";
  global.fetch = async (url) => {
    requestUrl = String(url);
    return {
      ok: true,
      arrayBuffer: async () =>
        png.buffer.slice(png.byteOffset, png.byteOffset + png.byteLength),
    };
  };
  try {
    const result = await dashboardSync.postWelcomePreview(
      "423456789012345678",
      { showAvatar: false },
    );
    assert.equal(
      requestUrl,
      "https://dashboard.example/api/guilds/423456789012345678/welcome-preview",
    );
    assert.deepEqual(result, png);
  } finally {
    global.fetch = previousFetch;
    if (previousUrl === undefined) delete process.env.DASHBOARD_API_URL;
    else process.env.DASHBOARD_API_URL = previousUrl;
  }
});
