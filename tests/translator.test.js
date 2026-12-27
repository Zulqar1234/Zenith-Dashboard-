"use strict";

const assert = require("node:assert/strict");
const { test } = require("node:test");
const { createTranslator, translateText } = require("../translator");

function createMessage({ content = "Hello there", channelId = "channel-1" } = {}) {
  const sent = [];
  const reactions = [];
  const message = {
    guild: { id: "123456789012345678" },
    channel: {
      id: channelId,
      send: async (payload) => sent.push(payload),
    },
    author: { id: "223456789012345678", bot: false },
    content,
    reply: async (payload) => sent.push(payload),
    react: async (emoji) => reactions.push(emoji),
  };
  return { message, sent, reactions };
}

test("translates only configured channels and replies without mentioning users", async () => {
  const jobs = [];
  const errors = [];
  const translator = createTranslator({
    getGuildConfig: () => ({
      translator: {
        enabled: true,
        flagReactions: true,
        mappings: [{ channelId: "channel-1", targetLanguage: "Urdu" }],
      },
    }),
    translate: async (text, language) => {
      jobs.push({ text, language });
      return "سلام";
    },
    onError: (error) => errors.push(error),
  });
  const { message, sent, reactions } = createMessage();

  assert.equal(translator.handleMessage(message), true);
  await translator.waitForIdle();

  assert.deepEqual(jobs, [{ text: "Hello there", language: "Urdu" }]);
  assert.equal(sent.length, 1);
  assert.equal(sent[0].content, "🌐 **Urdu**\nسلام");
  assert.deepEqual(sent[0].allowedMentions, { parse: [], repliedUser: false });
  assert.deepEqual(reactions, ["🇵🇰"]);
  assert.deepEqual(errors, []);
});

test("ignores disabled, unmapped, bot and command messages", () => {
  let calls = 0;
  const translator = createTranslator({
    getGuildConfig: () => ({
      translator: {
        enabled: true,
        mappings: [{ channelId: "channel-1", targetLanguage: "English" }],
      },
    }),
    translate: async () => {
      calls += 1;
      return "translated";
    },
    onError: () => {},
  });
  const regular = createMessage();
  const otherChannel = createMessage({ channelId: "channel-2" });
  const command = createMessage({ content: ".help" });
  const bot = createMessage();
  bot.message.author.bot = true;

  assert.equal(translator.handleMessage(regular.message), true);
  assert.equal(translator.handleMessage(otherChannel.message), false);
  assert.equal(translator.handleMessage(command.message, "."), false);
  assert.equal(translator.handleMessage(bot.message), false);
  return translator.waitForIdle().then(() => assert.equal(calls, 1));
});

test("Google translation response is parsed and request target is encoded", async () => {
  let requestUrl;
  const result = await translateText(
    "hello world",
    "Chinese (Simplified)",
    async (url) => {
      requestUrl = new URL(url);
      return {
        ok: true,
        status: 200,
        json: async () => [[["你好", "hello"], ["，世界", "world"]]],
      };
    },
  );

  assert.equal(result, "你好，世界");
  assert.equal(requestUrl.searchParams.get("tl"), "zh-CN");
  assert.equal(requestUrl.searchParams.get("q"), "hello world");
});

test("translation queue limits outstanding messages", async () => {
  const errors = [];
  let releaseFirst;
  let translateCalls = 0;
  const translator = createTranslator({
    concurrency: 1,
    maxQueued: 1,
    getGuildConfig: () => ({
      translator: {
        enabled: true,
        mappings: [{ channelId: "channel-1", targetLanguage: "English" }],
      },
    }),
    translate: async () => {
      translateCalls += 1;
      if (translateCalls === 1) {
        await new Promise((resolve) => {
          releaseFirst = resolve;
        });
      }
      return "translated";
    },
    onError: (error) => errors.push(error.message),
  });
  const first = createMessage();
  const second = createMessage();
  const third = createMessage();

  assert.equal(translator.handleMessage(first.message), true);
  assert.equal(translator.handleMessage(second.message), true);
  assert.equal(translator.handleMessage(third.message), false);
  assert.deepEqual(errors, ["Translation queue is full; this message was skipped."]);
  releaseFirst();
  await translator.waitForIdle();
});
