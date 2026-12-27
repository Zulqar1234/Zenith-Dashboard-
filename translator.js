"use strict";

const LANGUAGE_TARGETS = new Map([
  ["english", { code: "en", flag: "🇬🇧" }],
  ["urdu", { code: "ur", flag: "🇵🇰" }],
  ["hindi", { code: "hi", flag: "🇮🇳" }],
  ["arabic", { code: "ar", flag: "🇸🇦" }],
  ["spanish", { code: "es", flag: "🇪🇸" }],
  ["french", { code: "fr", flag: "🇫🇷" }],
  ["german", { code: "de", flag: "🇩🇪" }],
  ["portuguese", { code: "pt", flag: "🇵🇹" }],
  ["russian", { code: "ru", flag: "🇷🇺" }],
  ["japanese", { code: "ja", flag: "🇯🇵" }],
  ["korean", { code: "ko", flag: "🇰🇷" }],
  ["chinese (simplified)", { code: "zh-CN", flag: "🇨🇳" }],
  ["turkish", { code: "tr", flag: "🇹🇷" }],
  ["italian", { code: "it", flag: "🇮🇹" }],
  ["indonesian", { code: "id", flag: "🇮🇩" }],
  ["filipino", { code: "tl", flag: "🇵🇭" }],
  ["bengali", { code: "bn", flag: "🇧🇩" }],
  ["punjabi", { code: "pa", flag: "🇮🇳" }],
  ["polish", { code: "pl", flag: "🇵🇱" }],
  ["dutch", { code: "nl", flag: "🇳🇱" }],
]);

const MAX_CONCURRENT_TRANSLATIONS = 4;
const MAX_QUEUED_TRANSLATIONS = 200;
const MAX_REPLY_LENGTH = 1900;
const REQUEST_TIMEOUT_MS = 8000;

async function translateText(text, language, fetchImpl = global.fetch) {
  const target = LANGUAGE_TARGETS.get(String(language || "").toLowerCase());
  if (!target) throw new TypeError(`Unsupported translator language: ${language}`);

  const url = new URL("https://translate.googleapis.com/translate_a/single");
  url.search = new URLSearchParams({
    client: "gtx",
    sl: "auto",
    tl: target.code,
    dt: "t",
    q: text,
  }).toString();

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    const response = await fetchImpl(url, { signal: controller.signal });
    if (!response.ok) {
      throw new Error(`Translation service returned HTTP ${response.status}.`);
    }
    const payload = await response.json();
    const translated = Array.isArray(payload?.[0])
      ? payload[0]
          .map((segment) => (Array.isArray(segment) ? segment[0] : ""))
          .filter((segment) => typeof segment === "string")
          .join("")
          .trim()
      : "";
    if (!translated) throw new Error("Translation service returned no text.");
    return translated;
  } finally {
    clearTimeout(timeout);
  }
}

function splitReply(text) {
  const characters = Array.from(text);
  const chunks = [];
  while (characters.length) {
    let end = Math.min(MAX_REPLY_LENGTH, characters.length);
    if (end < characters.length) {
      const boundary = characters.lastIndexOf(" ", end);
      if (boundary > 0) end = boundary;
    }
    chunks.push(characters.splice(0, end).join(""));
  }
  return chunks;
}

function createTranslator({
  getGuildConfig,
  translate = translateText,
  concurrency = MAX_CONCURRENT_TRANSLATIONS,
  maxQueued = MAX_QUEUED_TRANSLATIONS,
  onError = (error, guildId) =>
    console.error(`[Translator] Translation failed for guild ${guildId}:`, error),
} = {}) {
  if (typeof getGuildConfig !== "function") {
    throw new TypeError("A guild configuration getter is required.");
  }
  if (typeof translate !== "function") {
    throw new TypeError("A translation function is required.");
  }
  if (!Number.isInteger(concurrency) || concurrency < 1) {
    throw new RangeError("Translator concurrency must be a positive integer.");
  }

  const queue = [];
  const idleWaiters = [];
  let active = 0;

  function finishIdleWaiters() {
    if (active || queue.length) return;
    for (const resolve of idleWaiters.splice(0)) resolve();
  }

  async function processJob(job) {
    const { message, language, flag } = job;
    const translated = await translate(message.content, language);
    const chunks = splitReply(`🌐 **${language}**\n${translated}`);
    const [first, ...rest] = chunks;
    await message.reply({
      content: first,
      allowedMentions: { parse: [], repliedUser: false },
    });
    for (const content of rest) {
      await message.channel.send({
        content,
        allowedMentions: { parse: [] },
      });
    }
    if (flag) await message.react(flag);
  }

  function pump() {
    while (active < concurrency && queue.length) {
      const job = queue.shift();
      active += 1;
      void processJob(job)
        .catch((error) => onError(error, job.message.guild.id))
        .finally(() => {
          active -= 1;
          pump();
          finishIdleWaiters();
        });
    }
    finishIdleWaiters();
  }

  function handleMessage(message, activePrefix) {
    if (
      !message?.guild ||
      !message.author ||
      message.author.bot ||
      message.webhookId ||
      !String(message.content || "").trim() ||
      !message.channel?.id
    ) {
      return false;
    }
    if (
      activePrefix &&
      String(message.content).startsWith(String(activePrefix))
    ) {
      return false;
    }

    const config = getGuildConfig(message.guild.id)?.translator;
    if (!config?.enabled || !Array.isArray(config.mappings)) return false;
    const mapping = config.mappings.find(
      (entry) =>
        entry?.channelId === message.channel.id &&
        typeof entry.targetLanguage === "string",
    );
    if (!mapping) return false;

    const language = mapping.targetLanguage.trim();
    const target = LANGUAGE_TARGETS.get(language.toLowerCase());
    if (!target) {
      onError(
        new TypeError(`Unsupported translator language: ${language}`),
        message.guild.id,
      );
      return false;
    }
    if (queue.length >= maxQueued) {
      onError(new Error("Translation queue is full; this message was skipped."), message.guild.id);
      return false;
    }

    queue.push({
      message,
      language,
      flag: config.flagReactions ? target.flag : null,
    });
    pump();
    return true;
  }

  function waitForIdle() {
    if (!active && !queue.length) return Promise.resolve();
    return new Promise((resolve) => idleWaiters.push(resolve));
  }

  return { handleMessage, waitForIdle };
}

module.exports = { createTranslator, translateText };
