import assert from "node:assert/strict";
import test from "node:test";
import {
  canManageGuild,
  canMemberAccessGuildRoute,
  filterVisibleGuilds,
} from "../src/serverAccess.ts";

test("guild settings access recognizes owner, Administrator, and Manage Server", () => {
  assert.equal(
    canManageGuild({
      id: "owner",
      owner: true,
      permissions: "0",
    }),
    true,
  );
  assert.equal(
    canManageGuild({
      id: "admin",
      owner: false,
      permissions: String(1n << 3n),
    }),
    true,
  );
  assert.equal(
    canManageGuild({
      id: "manager",
      owner: false,
      permissions: String(1n << 5n),
    }),
    true,
  );
  assert.equal(
    canManageGuild({
      id: "member",
      owner: false,
      permissions: "1",
    }),
    false,
  );
  assert.equal(
    canManageGuild({
      id: "invalid",
      owner: false,
      permissions: "not-a-permission",
    }),
    false,
  );
});

test("server list keeps bot guilds and manageable invite guilds only", () => {
  const guilds = [
    { id: "bot-member", owner: false, permissions: "1" },
    { id: "invite-manager", owner: false, permissions: String(1n << 5n) },
    { id: "unavailable-member", owner: false, permissions: "1" },
  ];
  assert.deepEqual(
    filterVisibleGuilds(guilds, new Set(["bot-member"])).map(({ id }) => id),
    ["bot-member", "invite-manager"],
  );
});

test("normal members can access only overview and live music actions", () => {
  const guildId = "123456789012345678";
  const allowedRequests = [
    ["GET", `/api/guilds/${guildId}/overview`],
    ["GET", `/api/guilds/${guildId}/music`],
    ["POST", `/api/guilds/${guildId}/music/queue`],
    ["POST", `/api/guilds/${guildId}/music/control`],
  ] as const;
  for (const [method, url] of allowedRequests) {
    assert.equal(canMemberAccessGuildRoute(method, url, guildId), true);
  }

  const deniedRequests = [
    ["GET", `/api/guilds/${guildId}`],
    ["GET", `/api/guilds/${guildId}/config`],
    ["GET", `/api/guilds/${guildId}/logs`],
    ["PATCH", `/api/guilds/${guildId}/channels/987`],
    ["POST", `/api/guilds/${guildId}/music/queue/`],
  ] as const;
  for (const [method, url] of deniedRequests) {
    assert.equal(canMemberAccessGuildRoute(method, url, guildId), false);
  }
});
