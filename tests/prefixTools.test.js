"use strict";

const assert = require("node:assert/strict");
const test = require("node:test");
const { getActivePrefix, isAutomodCommand } = require("../prefixTools");

test("message commands require the configured prefix and do not accept legacy dot commands", () => {
  assert.equal(getActivePrefix("~help", "~"), "~");
  assert.equal(getActivePrefix(".help", "~"), null);
  assert.equal(getActivePrefix("!help", "~"), null);
  assert.equal(getActivePrefix("!help", "!"), "!");
});

test("automod text commands use only the configured prefix", () => {
  assert.equal(isAutomodCommand("~automod status", "~"), true);
  assert.equal(isAutomodCommand(".automod status", "~"), false);
  assert.equal(isAutomodCommand("~help automod", "~"), false);
});
