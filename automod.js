// automod.js — discord.js v14 | ULTRA PRO MAX
// AutoMod rules are managed through the bot's prefix commands.
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const { domainToUnicode } = require("url");
const {
  EmbedBuilder,
  PermissionFlagsBits,
  ChannelType,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
} = require("discord.js");
const { recordModerationLog } = require("./src/utils/moderationLog");
const {
  isJsonObject,
  readJsonSync,
  updateJsonSync,
  writeJsonSync,
} = require("./src/utils/jsonPersistence");
const getEmoji = () => null;
const getCommandPrefix = () => process.env.DEFAULT_PREFIX || ".";

const FILE = path.join(__dirname, "automod-config.json");
const DATA_DIR = path.join(__dirname, "data", "automod");
const WARNS_FILE = path.join(DATA_DIR, "warns.json");
const LEGACY_WARNS_FILE = path.join(__dirname, "data", "warns.json");
const WARN_MIGRATIONS_KEY = "__migrations";
function cloneConfig(value) {
  return JSON.parse(JSON.stringify(value));
}
let DB = {};
let loadedBaseline = {};
let loadedSignature = null;
let signatureCheckPending = false;
let configCache = new Map();
let warnStore = null;
let runtimeClient = null;
const fileSignature = () => {
  if (!fs.existsSync(FILE)) return null;
  const s = fs.statSync(FILE);
  return `${s.mtimeMs}:${s.size}`;
};
const readFile = () =>
  readJsonSync(FILE, { defaultValue: {}, validate: isJsonObject });
DB = readFile();
loadedBaseline = cloneConfig(DB);
loadedSignature = fileSignature();
function reloadIfChanged() {
  if (signatureCheckPending) return;
  signatureCheckPending = true;
  try {
    if (fileSignature() !== loadedSignature) {
      const previousConfig = DB;
      DB = readFile();
      loadedBaseline = cloneConfig(DB);
      loadedSignature = fileSignature();
      configCache = new Map();
      const guildIds = new Set([
        ...Object.keys(previousConfig || {}),
        ...Object.keys(DB || {}),
      ]);
      for (const guildId of guildIds) {
        if (
          JSON.stringify(previousConfig?.[guildId] || {}) !==
          JSON.stringify(DB?.[guildId] || {})
        ) {
          configCache.delete(guildId);
        }
      }
    }
  } catch (error) {
    console.error(
      "[AutoMod] Could not safely reload shared configuration:",
      error.message,
    );
  } finally {
    signatureCheckPending = false;
  }
}
const E = (e) => console.log("[automod] error:", e?.message || e);
function mergeJsonChanges(baseline, current, latest) {
  if (JSON.stringify(baseline) === JSON.stringify(current)) return latest;
  if (
    !isJsonObject(baseline) ||
    !isJsonObject(current) ||
    !isJsonObject(latest)
  )
    return current;

  const merged = { ...latest };
  const keys = new Set([...Object.keys(baseline), ...Object.keys(current)]);
  for (const key of keys) {
    const hadBaseline = Object.prototype.hasOwnProperty.call(baseline, key);
    const hasCurrent = Object.prototype.hasOwnProperty.call(current, key);
    if (!hasCurrent) {
      if (
        hadBaseline &&
        Object.prototype.hasOwnProperty.call(merged, key) &&
        JSON.stringify(merged[key]) === JSON.stringify(baseline[key])
      )
        delete merged[key];
      continue;
    }
    if (!hadBaseline) {
      merged[key] = Object.prototype.hasOwnProperty.call(merged, key)
        ? mergeJsonChanges({}, current[key], merged[key])
        : current[key];
      continue;
    }
    merged[key] = mergeJsonChanges(baseline[key], current[key], merged[key]);
  }
  return merged;
}
const atomicWrite = (file, value) =>
  writeJsonSync(file, value, { validate: isJsonObject });
const readJSON = (file, fallback = {}) => {
  return readJsonSync(file, {
    defaultValue: fallback,
    validate: (value) => value === null || isJsonObject(value),
  });
};
const save = () => {
  for (const value of Object.values(DB)) {
    if (!value || typeof value !== "object") continue;
    delete value.warns;
    delete value.testMode;
  }
  DB = updateJsonSync(
    FILE,
    { defaultValue: {}, validate: isJsonObject },
    (latest) => mergeJsonChanges(loadedBaseline, DB, latest),
  );
  loadedSignature = fileSignature();
  loadedBaseline = cloneConfig(DB);
  configCache = new Map();
};
function getWarnStore() {
  if (!warnStore) {
    warnStore = readJSON(WARNS_FILE, {});
    if (!isJsonObject(warnStore))
      throw new TypeError("AutoMod warning storage must contain a JSON object");
  }
  return warnStore;
}
function saveWarnStore() {
  atomicWrite(WARNS_FILE, getWarnStore());
}
function warningTime(entry) {
  if (typeof entry === "number") return entry;
  if (!entry || typeof entry !== "object") return NaN;
  return Number(entry.time ?? entry.date);
}
function normalizeWarningEntry(entry) {
  const time = warningTime(entry);
  if (!Number.isFinite(time)) return null;
  if (typeof entry === "number") {
    return {
      time,
      moderatorId: null,
      reason: "",
      source: "legacy",
      heatConsumed: false,
    };
  }
  return {
    ...entry,
    time,
    moderatorId: entry.moderatorId || entry.moderator || null,
    reason: typeof entry.reason === "string" ? entry.reason : "",
    source: entry.source || "legacy",
    heatConsumed: entry.heatConsumed === true,
  };
}
function migrateWarns() {
  const store = getWarnStore();
  let migrated = false;
  for (const [guildId, saved] of Object.entries(DB)) {
    if (!saved || !saved.warns || typeof saved.warns !== "object") continue;
    store[guildId] ||= {};
    for (const [userId, timestamps] of Object.entries(saved.warns)) {
      if (!Array.isArray(timestamps)) continue;
      store[guildId][userId] = [
        ...new Set([
          ...(store[guildId][userId] || []),
          ...timestamps.map(Number).filter(Number.isFinite),
        ]),
      ];
    }
    delete saved.warns;
    migrated = true;
  }
  store[WARN_MIGRATIONS_KEY] ||= {};
  if (!store[WARN_MIGRATIONS_KEY].legacyWarnsV1) {
    const legacyWarnings = readJsonSync(LEGACY_WARNS_FILE, {
      defaultValue: {},
      validate: isJsonObject,
    });
    for (const [guildId, users] of Object.entries(legacyWarnings)) {
      if (!users || typeof users !== "object" || Array.isArray(users)) continue;
      store[guildId] ||= {};
      for (const [userId, entries] of Object.entries(users)) {
        if (!Array.isArray(entries)) continue;
        const warnings = (store[guildId][userId] ||= []);
        const existing = new Set(
          warnings.map((entry) => {
            const warning = normalizeWarningEntry(entry);
            return warning
              ? `${warning.time}:${warning.moderatorId || ""}:${warning.reason}`
              : "";
          }),
        );
        for (const entry of entries) {
          const warning = normalizeWarningEntry(entry);
          if (!warning) continue;
          warning.source = "legacy-manual";
          const key = `${warning.time}:${warning.moderatorId || ""}:${warning.reason}`;
          if (!existing.has(key)) {
            warnings.push(warning);
            existing.add(key);
          }
        }
      }
    }
    store[WARN_MIGRATIONS_KEY].legacyWarnsV1 = true;
    migrated = true;
  }
  if (migrated) {
    saveWarnStore();
    save();
  }
}
migrateWarns();
const configPoller = setInterval(() => {
  reloadIfChanged();
  refreshScamDomains();
}, 2000);
if (configPoller.unref) configPoller.unref();

// ---------- Defaults ----------
const DEFAULT_BLOCKED_EXTENSIONS = [
  "exe",
  "scr",
  "bat",
  "cmd",
  "js",
  "vbs",
  "jar",
  "msi",
  "apk",
];
const rule = (extra = {}) => ({
  enabled: false,
  action: "warn",
  logChannel: null,
  dmUser: true,
  sendLog: true,
  warningMessage: "",
  muteDuration: "1h",
  bypass: [],
  ignoredChannels: [],
  ignoredRoles: [],
  strikePoints: 1,
  ...extra,
});
const defaults = () => ({
  global: {
    enabled: false,
    ignoreAdmins: true,
    debug: false,
    logChannel: "modlogs",
    deleteWarnAfter: 5,
    ignoredChannels: [],
    ignoredRoles: [],
  },
  rules: {
    // --- original ---
    antiSpam: rule({ enabled: true, threshold: 5 }),
    antiCaps: rule({ threshold: 70 }),
    antiLink: rule({ allowedDomains: [] }),
    antiInvites: rule({ enabled: true }),
    massMention: rule({ enabled: true, threshold: 10 }),
    emojiSpam: rule({ threshold: 10 }),
    nsfwFilter: rule({ enabled: true }),
    antiSpoiler: rule(),
    antiBold: rule(),
    antiBigFont: rule(),
    antiItalics: rule(),
    antiUnderline: rule(),
    antiStrike: rule(),
    antiCodeBlock: rule(),
    antiNewlines: rule({ threshold: 10 }),
    // --- NEW ---
    antiEveryone: rule({ enabled: true }),
    antiPhishing: rule({ enabled: true, action: "timeout" }),
    antiZalgo: rule({ enabled: true }),
    antiRepeat: rule({ enabled: true, threshold: 4 }),
    wallOfText: rule({ enabled: false, threshold: 1500 }),
    badWords: rule({ enabled: false, words: [] }),
    antiAdvertising: rule({ enabled: false }),
    antiStickers: rule({ enabled: false }),
    antiDuplicateAcrossChannels: rule({ threshold: 3, windowSec: 30 }),
    antiAttachmentSpam: rule({ threshold: 6, windowSec: 30 }),
    dangerousFiles: rule({
      threshold: 1,
      allowedExtensions: [],
      blockedExtensions: [...DEFAULT_BLOCKED_EXTENSIONS],
    }),
    antiCharacterSpam: rule({ threshold: 12 }),
    antiInvisibleCharacters: rule({ threshold: 1 }),
    antiUnicodeAbuse: rule({ threshold: 1 }),
    antiSpoofedLinks: rule({ enabled: true, action: "timeout", threshold: 1 }),
    antiDomainImpersonation: rule({
      enabled: true,
      action: "timeout",
      threshold: 1,
      protectedDomains: [
        "discord.com",
        "discord.gg",
        "steamcommunity.com",
        "steampowered.com",
      ],
    }),
    antiSuspiciousFileNames: rule({ threshold: 1 }),
    antiWebhookSpam: rule({ action: "delete", threshold: 5, windowSec: 5 }),
    antiBotSpam: rule({ action: "delete", threshold: 5, windowSec: 5 }),
    antiNewAccountLinks: rule({ threshold: 7 }),
    antiExcessiveMessageEdits: rule({ threshold: 5, windowSec: 30 }),
    antiExcessiveMessageDeletions: rule({
      action: "alert",
      threshold: 5,
      windowSec: 60,
    }),
    newMemberLinks: rule({ threshold: 10 }),
    ghostPingLog: rule({ action: "alert" }),
    // join rules
    antiRaid: rule({
      enabled: false,
      action: "alert",
      threshold: 8,
      windowSec: 10,
    }),
    newAccount: rule({ enabled: false, action: "kick", threshold: 7 }),
  },
  warnHeat: {
    enabled: true,
    threshold: 3,
    action: "timeout",
    muteDuration: "1h",
    logChannel: null,
    dmUser: true,
    sendLog: true,
  },
  raid: { lockdownMinutes: 0 },
  allowedInviteCodes: [],
  antiPing: { targets: [], bypasses: [] },
  strikes: { enabled: false, decayHours: 24, ladder: [] },
});

const DEFAULTS = defaults();
const cfg = (gid) => {
  const cached = configCache.get(gid);
  if (cached) return cached;
  const fb = DEFAULTS;
  const stored = { ...(DB[gid] || {}) };
  delete stored.testMode;
  const sr = { ...(stored.rules || {}) };
  if (!sr.antiStrike && sr.antiStrikethrough)
    sr.antiStrike = sr.antiStrikethrough;
  delete sr.antiStrikethrough;
  const rules = { ...fb.rules, ...sr };
  for (const [k, d] of Object.entries(fb.rules)) {
    const r = (rules[k] = { ...cloneConfig(d), ...(rules[k] || {}) });
    // dashboard format (bypasses/target/content) -> backend format (bypass/id/whitelist)
    if (Array.isArray(r.bypasses)) {
      r.bypass = r.bypasses
        .filter((b) => b.type === "content" || b.target || b.id)
        .map((b) => ({
          type: b.type,
          id: b.target || b.id,
          whitelist: Array.isArray(b.whitelist)
            ? b.whitelist
            : String(b.content || "")
                .split(",")
                .map((s) => s.trim())
                .filter(Boolean),
        }));
    }
    r.enabled = typeof r.enabled === "boolean" ? r.enabled : d.enabled;
    r.bypass = Array.isArray(r.bypass)
      ? r.bypass
          .filter(
            (entry) =>
              entry &&
              ["user", "role", "channel", "content"].includes(entry.type) &&
              (entry.type === "content" || entry.id !== undefined),
          )
          .map((entry) => ({
            ...entry,
            id: entry.id === undefined ? undefined : String(entry.id),
            whitelist: Array.isArray(entry.whitelist)
              ? entry.whitelist
                  .filter((value) => typeof value === "string")
                  .slice(0, 100)
              : [],
          }))
      : [];
    r.ignoredChannels = Array.isArray(r.ignoredChannels)
      ? r.ignoredChannels.map(String)
      : [];
    r.ignoredRoles = Array.isArray(r.ignoredRoles)
      ? r.ignoredRoles.map(String)
      : [];
    r.warningMessage =
      typeof r.warningMessage === "string"
        ? r.warningMessage.slice(0, 800)
        : "";
    r.sendLog = typeof r.sendLog === "boolean" ? r.sendLog : d.sendLog;
    r.dmUser = typeof r.dmUser === "boolean" ? r.dmUser : d.dmUser;
    r.logChannel = typeof r.logChannel === "string" ? r.logChannel : null;
    r.muteDuration = validDuration(r.muteDuration)
      ? r.muteDuration
      : d.muteDuration;
    r.allowedDomains = Array.isArray(r.allowedDomains)
      ? [
          ...new Set(
            r.allowedDomains
              .filter((value) => typeof value === "string")
              .map(normalizeDomain)
              .filter(validDomainName),
          ),
        ]
      : [];
    r.allowedDomainPresets = Array.isArray(r.allowedDomainPresets)
      ? r.allowedDomainPresets.filter(
          (value) =>
            typeof value === "string" &&
            Object.prototype.hasOwnProperty.call(URL_PRESETS, value),
        )
      : [];
    r.protectedDomains = Array.isArray(r.protectedDomains)
      ? [
          ...new Set(
            r.protectedDomains
              .filter((value) => typeof value === "string")
              .map(normalizeDomain)
              .filter(validDomainName),
          ),
        ]
      : [];
    r.words = Array.isArray(r.words)
      ? r.words.filter((value) => typeof value === "string").slice(0, 1000)
      : [];
    r.wordlists = Array.isArray(r.wordlists)
      ? r.wordlists.filter((value) => typeof value === "string").slice(0, 100)
      : [];
    r.allowedExtensions = Array.isArray(r.allowedExtensions)
      ? r.allowedExtensions
          .filter((value) => typeof value === "string")
          .map((value) => value.replace(/^\./, "").toLowerCase())
          .slice(0, 100)
      : [];
    r.blockedExtensions = Array.isArray(r.blockedExtensions)
      ? r.blockedExtensions
          .filter((value) => typeof value === "string")
          .map((value) => value.replace(/^\./, "").toLowerCase())
          .slice(0, 100)
      : [...DEFAULT_BLOCKED_EXTENSIONS];
    if (!validAction(k, r.action)) r.action = d.action;
    if (
      r.threshold !== undefined &&
      LIMITS[k] &&
      !validThreshold(k, r.threshold)
    ) {
      r.threshold = d.threshold;
    }
    if (r.windowSec !== undefined) {
      const windowSeconds = Number(r.windowSec);
      r.windowSec = Number.isFinite(windowSeconds)
        ? Math.min(3600, Math.max(1, Math.floor(windowSeconds)))
        : d.windowSec || 30;
    }
  }
  const wh = sr.warnHeat; // dashboard warnHeat rules mein save karta hai
  DB[gid] = {
    ...fb,
    ...stored,
    global: { ...cloneConfig(fb.global), ...(stored.global || {}) },
    rules,
    warnHeat: {
      ...cloneConfig(fb.warnHeat),
      ...(stored.warnHeat || {}),
      ...(wh
        ? { ...wh, muteDuration: wh.muteDuration || wh.duration || "1h" }
        : {}),
    },
    raid: { ...cloneConfig(fb.raid), ...(stored.raid || {}) },
    allowedInviteCodes: Array.isArray(stored.allowedInviteCodes)
      ? [
          ...new Set(
            stored.allowedInviteCodes
              .map((code) => String(code).trim())
              .filter(Boolean),
          ),
        ]
      : [],
    strikes: { ...cloneConfig(fb.strikes), ...(stored.strikes || {}) },
    antiPing: {
      targets: Array.isArray(stored.antiPing?.targets)
        ? stored.antiPing.targets
            .filter(
              (t) => t && (t.type === "user" || t.type === "role") && t.id,
            )
            .map((t) => ({ type: t.type, id: String(t.id) }))
        : [],
      bypasses: Array.isArray(stored.antiPing?.bypasses)
        ? stored.antiPing.bypasses
            .filter(
              (b) =>
                b &&
                (b.actorType === "user" || b.actorType === "role") &&
                b.actorId,
            )
            .map((b) => ({
              actorType: b.actorType,
              actorId: String(b.actorId),
              targetType: ["all", "user", "role"].includes(b.targetType)
                ? b.targetType
                : "all",
              targetId: b.targetId ? String(b.targetId) : null,
            }))
        : [],
    },
    warns: getWarnStore()[gid] || {},
  };
  DB[gid].global.enabled =
    typeof DB[gid].global.enabled === "boolean"
      ? DB[gid].global.enabled
      : false;
  DB[gid].global.ignoreAdmins =
    typeof DB[gid].global.ignoreAdmins === "boolean"
      ? DB[gid].global.ignoreAdmins
      : true;
  DB[gid].global.debug =
    typeof DB[gid].global.debug === "boolean" ? DB[gid].global.debug : false;
  DB[gid].global.logChannel =
    typeof DB[gid].global.logChannel === "string"
      ? DB[gid].global.logChannel
      : null;
  DB[gid].global.ignoredChannels = Array.isArray(DB[gid].global.ignoredChannels)
    ? DB[gid].global.ignoredChannels.map(String)
    : [];
  DB[gid].global.ignoredRoles = Array.isArray(DB[gid].global.ignoredRoles)
    ? DB[gid].global.ignoredRoles.map(String)
    : [];
  const deleteAfter = Number(DB[gid].global.deleteWarnAfter);
  DB[gid].global.deleteWarnAfter =
    Number.isFinite(deleteAfter) && deleteAfter >= 0 && deleteAfter <= 300
      ? Math.floor(deleteAfter)
      : fb.global.deleteWarnAfter;
  const heat = DB[gid].warnHeat;
  const heatThreshold = Number(heat.threshold);
  heat.enabled =
    typeof heat.enabled === "boolean" ? heat.enabled : fb.warnHeat.enabled;
  heat.threshold =
    Number.isInteger(heatThreshold) && heatThreshold >= 1 && heatThreshold <= 50
      ? heatThreshold
      : fb.warnHeat.threshold;
  if (String(heat.action).toLowerCase() === "mute") heat.action = "timeout";
  heat.action = ["timeout", "kick", "ban"].includes(
    String(heat.action || "").toLowerCase(),
  )
    ? String(heat.action).toLowerCase()
    : fb.warnHeat.action;
  heat.muteDuration = validDuration(heat.muteDuration)
    ? heat.muteDuration
    : fb.warnHeat.muteDuration;
  heat.logChannel =
    typeof heat.logChannel === "string" ? heat.logChannel : null;
  heat.dmUser =
    typeof heat.dmUser === "boolean" ? heat.dmUser : fb.warnHeat.dmUser;
  heat.sendLog =
    typeof heat.sendLog === "boolean" ? heat.sendLog : fb.warnHeat.sendLog;
  setBoundedMap(configCache, gid, DB[gid]);
  return DB[gid];
};

// ---------- Detectors: true = rule toot gaya ----------
const URL_RE = /https?:\/\/[^\s<>]+|www\.[^\s<>]+/gi;
const BARE_DOMAIN_RE =
  /\b(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+(?:[a-z]{2,63}|xn--[a-z0-9-]{2,59})(?::\d{1,5})?(?:\/[^\s<>]*)?/giu;
const INVITE_RE = /(discord\.gg|discord(app)?\.com\/invite)\/\S+/i;
const NSFW =
  /(pornhub|xvideos|xnxx|xhamster|redtube|youporn|onlyfans|rule34|hentai)\.[a-z]{2,}/i;
const PHISH = [
  /disc[o0]rd[-_.]?(nitro|gift)/i,
  /free[-_.]?nitro/i,
  /nitro[-_.]?(gift|free|drop)/i,
  /steam[-_.]?gift/i,
  /claim[-_.]?(your[-_.]?)?(gift|reward|nitro)/i,
  /dlscord|discorcl|d1scord|discrod|disecord/i,
  /discord[a-z0-9-]*(?:nitro|gift|claim)/i,
  /steam[a-z0-9-]*(?:gift|community|login)/i,
];
const SHORTENERS = new Set([
  "bit.ly",
  "tinyurl.com",
  "t.co",
  "goo.gl",
  "ow.ly",
  "is.gd",
  "buff.ly",
  "cutt.ly",
  "tiny.cc",
  "rb.gy",
  "shorturl.at",
  "rebrand.ly",
]);
const SAFE_HOSTS = [
  "discord.com",
  "discord.gg",
  "discordapp.com",
  "discord.media",
  "steamcommunity.com",
  "steampowered.com",
];
const AD_RE = [
  /(youtube\.com\/(channel|user|c|@)|youtu\.be\/)/i,
  /twitch\.tv\/\w+/i,
  /tiktok\.com\/@/i,
  /instagram\.com\/\w+/i,
  /(twitter|x)\.com\/\w+/i,
  /(t\.me|telegram\.me)\/\w+/i,
  /facebook\.com\/\w+/i,
  /(wa\.me|chat\.whatsapp\.com)\//i,
];
const ZALGO =
  /[\u0300-\u036f\u0483-\u0489\u1dc0-\u1dff\u20d0-\u20ff\ufe20-\ufe2f]{3,}/;

const host = (u) => {
  try {
    const candidate = String(u || "").trim();
    return new URL(
      /^https?:/i.test(candidate) ? candidate : "http://" + candidate,
    ).hostname
      .replace(/^www\./, "")
      .toLowerCase();
  } catch {
    return "";
  }
};
const KNOWN_TLDS = new Set(
  (
    "com net org edu gov mil int info biz name pro mobi asia tel travel jobs xyz top site online store shop app dev io ai gg me tv cc ly gl gd sh is la ws to fm am vc co link click club live fun icu cloud tech space website blog art bet casino vip win cam sex xxx porn adult zip mov monster buzz tk ml ga cf gq " +
    "ac ad ae af ag ai al am ao aq ar as at au aw ax az ba bb bd be bf bg bh bi bj bm bn bo br bs bt bw by bz ca cc cd " +
    "cf cg ch ci ck cl cm cn co cr cu cv cw cx cy cz de dj dk dm do dz ec ee eg er es et eu fi fj fk fm fo fr ga gd ge " +
    "gf gg gh gi gl gm gn gp gq gr gs gt gu gw gy hk hm hn hr ht hu id ie il im in io iq ir is it je jm jo jp ke kg kh " +
    "ki km kn kp kr kw ky kz la lb lc li lk lr ls lt lu lv ly ma mc md me mg mh mk ml mm mn mo mp mq mr ms mt mu mv mw " +
    "mx my mz na nc ne nf ng ni nl no np nr nu nz om pa pe pf pg ph pk pl pm pn pr ps pt pw py qa re ro rs ru rw sa sb " +
    "sc sd se sg sh si sk sl sm sn so sr ss st su sv sx sy sz tc td tf tg th tj tk tl tm tn to tr tt tv tw tz ua ug uk " +
    "us uy uz va vc ve vg vi vn vu wf ws ye yt za zm zw"
  ).split(" "),
);
function hasKnownTld(candidate) {
  const hostPart = String(candidate || "").split(/[/?#:]/, 1)[0];
  const labels = hostPart.toLowerCase().split(".");
  const tld = labels[labels.length - 1] || "";
  return tld.startsWith("xn--") || KNOWN_TLDS.has(tld);
}
function extractUrls(content) {
  const text = String(content || "");
  const normalized = text
    .replace(/\[\.\]|\(\.\)|\{\.\}/g, ".")
    .replace(/\bhxxps?\b/gi, "https");
  const urls = (normalized.match(URL_RE) || [])
    .map((value) => value.replace(/[.,!?;:)\]}]+$/u, ""))
    .filter(Boolean);
  for (const match of normalized.matchAll(BARE_DOMAIN_RE)) {
    if (normalized[match.index - 1] === "@") continue;
    const candidate = match[0].replace(/[.,!?;:)\]}]+$/u, "");
    if (!hasKnownTld(candidate)) continue;
    if (candidate && !urls.some((value) => value.includes(candidate))) {
      urls.push(`https://${candidate}`);
    }
  }
  return urls;
}
function capsRatio(content) {
  const letters = Array.from(String(content || "")).filter((character) =>
    /\p{L}/u.test(character),
  );
  if (!letters.length) return { count: 0, uppercase: 0, percent: 0 };
  const uppercase = letters.filter(
    (character) =>
      character !== character.toLowerCase() &&
      character === character.toUpperCase(),
  ).length;
  return {
    count: letters.length,
    uppercase,
    percent: (uppercase / letters.length) * 100,
  };
}
function repeatedCharacter(content, threshold) {
  let previous = "";
  let runLength = 0;
  for (const character of Array.from(String(content || ""))) {
    runLength = character === previous ? runLength + 1 : 1;
    previous = character;
    if (runLength >= threshold) return true;
  }
  return false;
}
const INVISIBLE_CHARACTERS =
  /[\u00ad\u034f\u061c\u115f\u1160\u17b4\u17b5\u180e\u200b\u200e\u200f\u202a-\u202e\u2060\u2066-\u2069\ufeff]/gu;
function mixedScriptTokenCount(content) {
  const scripts = [
    /\p{Script=Latin}/u,
    /\p{Script=Cyrillic}/u,
    /\p{Script=Greek}/u,
  ];
  return (String(content || "").match(/\p{L}+/gu) || []).filter(
    (token) => scripts.filter((script) => script.test(token)).length > 1,
  ).length;
}
function attachmentName(attachment) {
  let name = String(attachment?.name || "");
  if (!name && attachment?.url) {
    try {
      name = decodeURIComponent(
        new URL(attachment.url).pathname.split("/").pop() || "",
      );
    } catch {
      name = "";
    }
  }
  return name.split(/[?#]/, 1)[0].replace(/\\/g, "/").split("/").pop() || "";
}
function attachmentExtension(attachment) {
  return path.posix.extname(attachmentName(attachment)).slice(1).toLowerCase();
}
function suspiciousFilename(name) {
  const filename = String(name || "");
  if (
    !filename ||
    /[\/\\\u0000-\u001f]/u.test(filename) ||
    INVISIBLE_CHARACTERS.test(filename)
  ) {
    INVISIBLE_CHARACTERS.lastIndex = 0;
    return true;
  }
  INVISIBLE_CHARACTERS.lastIndex = 0;
  const extensions = filename.toLowerCase().split(".").filter(Boolean);
  const finalExtension = extensions[extensions.length - 1] || "";
  const blocked = new Set(DEFAULT_BLOCKED_EXTENSIONS);
  const doubleExtension =
    extensions.length > 1 &&
    blocked.has(finalExtension) &&
    ["png", "jpg", "jpeg", "gif", "webp", "pdf", "txt", "doc", "docx"].includes(
      extensions[extensions.length - 2],
    );
  return filename.startsWith(".") || doubleExtension;
}
const hostIn = (h, list) =>
  [...(list || [])].some((d) => h === d || h.endsWith("." + d));
const normWord = (s) =>
  String(s)
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[@4]/g, "a")
    .replace(/[$5]/g, "s")
    .replace(/0/g, "o")
    .replace(/[1!|]/g, "i")
    .replace(/3/g, "e")
    .replace(/[^a-z0-9]/g, "")
    .replace(/(.)\1+/g, "$1");
const normalizeContent = (s) => normWord(s);
const URL_PRESETS = {
  tenor: ["tenor.com"],
  giphy: ["giphy.com"],
  youtube: ["youtube.com", "youtu.be"],
  twitch: ["twitch.tv"],
  tiktok: ["tiktok.com"],
  instagram: ["instagram.com"],
  discord: ["discord.com", "discord.gg", "discordapp.com"],
  steam: ["steamcommunity.com", "steampowered.com"],
};
const scamListPath = path.join(DATA_DIR, "scam-domains.txt");
let scamDomainSignature = null;
let scamDomains = new Set();
function refreshScamDomains() {
  let signature = null;
  try {
    const stat = fs.statSync(scamListPath);
    signature = `${stat.mtimeMs}:${stat.size}`;
  } catch (_) {
    signature = null;
  }
  if (signature === scamDomainSignature) return;
  scamDomainSignature = signature;
  try {
    scamDomains = new Set(
      (signature ? fs.readFileSync(scamListPath, "utf8") : "")
        .split(/\r?\n/)
        .map((line) => normalizeDomain(line))
        .filter(Boolean),
    );
  } catch (e) {
    E(e);
    scamDomains = new Set();
  }
}
refreshScamDomains();
function normalizeDomain(value) {
  return String(value || "")
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//, "")
    .replace(/^www\./, "")
    .split(/[/?#:\s]/)[0]
    .replace(/\.$/, "");
}
const validDomainName = (value) =>
  /^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)+$/i.test(
    normalizeDomain(value),
  );
const ownInviteCodes = new Map();
const inviteCodesFor = (guild, c) => {
  const saved = new Set(
    (c.allowedInviteCodes || []).map((code) => String(code).toLowerCase()),
  );
  const own = ownInviteCodes.get(guild.id);
  if (own) for (const code of own) saved.add(code);
  if (guild.vanityURLCode) saved.add(String(guild.vanityURLCode).toLowerCase());
  return saved;
};
async function refreshInviteCodes(guild) {
  if (
    !guild ||
    !guild.id ||
    !guild.invites ||
    typeof guild.invites.fetch !== "function"
  )
    return;
  try {
    const invites = await guild.invites.fetch();
    const codes = new Set(
      invites.map((invite) => String(invite.code).toLowerCase()).slice(-1000),
    );
    if (guild.vanityURLCode)
      codes.add(String(guild.vanityURLCode).toLowerCase());
    setBoundedMap(ownInviteCodes, guild.id, codes);
  } catch (_) {
    /* Invite management permission is optional. */
  }
}
function isLookalikeHost(hostname) {
  const unicode = domainToUnicode(hostname).toLowerCase();
  const normalized = unicode
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[0о０]/g, "o")
    .replace(/[1іӏ]/g, "i")
    .replace(/[5ѕ]/g, "s");
  const compact = normalized.replace(/[^a-z0-9]/g, "");
  return (
    (compact.includes("discord") && !hostIn(hostname, SAFE_HOSTS)) ||
    (compact.includes("steam") && !hostIn(hostname, SAFE_HOSTS)) ||
    hostname.startsWith("xn--")
  );
}
function isPhishingUrl(url, configuredScamDomains = scamDomains) {
  const hostname = host(url);
  if (!hostname || hostIn(hostname, SAFE_HOSTS)) return false;
  return (
    SHORTENERS.has(hostname) ||
    hostIn(hostname, configuredScamDomains) ||
    isLookalikeHost(hostname) ||
    PHISH.some((pattern) => pattern.test(`${hostname}${url}`))
  );
}
function loadWordlists(names) {
  const words = [];
  for (const rawName of names) {
    const name = path.basename(String(rawName || ""));
    if (!name || name !== rawName || name.includes("..")) continue;
    const file = path.join(
      DATA_DIR,
      "wordlists",
      name.endsWith(".txt") ? name : `${name}.txt`,
    );
    try {
      if (fs.existsSync(file))
        words.push(
          ...fs
            .readFileSync(file, "utf8")
            .split(/\r?\n/)
            .map((word) => word.trim())
            .filter(Boolean),
        );
    } catch (e) {
      E(e);
    }
  }
  return words;
}

const spamMap = new Map();
const repMap = new Map();
const duplicateChannelMap = new Map();
const attachmentWindowMap = new Map();
const webhookSpamMap = new Map();
const botSpamMap = new Map();
const editWindowMap = new Map();
const deletionWindowMap = new Map();
const regexCache = new Map();
const strikeMap = new Map();
const MAX_TRACKED_KEYS = 10000;
function setBoundedMap(map, key, value) {
  map.delete(key);
  map.set(key, value);
  if (map.size > MAX_TRACKED_KEYS) {
    map.delete(map.keys().next().value);
  }
}
function recordTimedEvent(
  map,
  key,
  windowMs,
  value = Date.now(),
  now = Date.now(),
) {
  const events = (map.get(key) || []).filter((event) => {
    const timestamp = typeof event === "number" ? event : event.at;
    return Number.isFinite(timestamp) && now - timestamp < windowMs;
  });
  events.push(value);
  if (events.length > 1000) events.splice(0, events.length - 1000);
  setBoundedMap(map, key, events);
  return events;
}
function emojiCount(content) {
  const custom = String(content || "").match(/<a?:\w+:\d+>/gu) || [];
  const plain = String(content || "").replace(/<a?:\w+:\d+>/gu, "");
  if (typeof Intl.Segmenter === "function") {
    const segmenter = new Intl.Segmenter(undefined, {
      granularity: "grapheme",
    });
    return (
      custom.length +
      [...segmenter.segment(plain)].filter(({ segment }) =>
        /\p{Extended_Pictographic}/u.test(segment),
      ).length
    );
  }
  return (
    custom.length + (plain.match(/\p{Extended_Pictographic}/gu) || []).length
  );
}
function impersonatesProtectedDomain(url, protectedDomains = []) {
  const hostname = host(url);
  if (!hostname || hostIn(hostname, protectedDomains)) return false;
  const unicodeHost = domainToUnicode(hostname).toLowerCase();
  const compactHost = unicodeHost
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]/g, "");
  return protectedDomains.some((domain) => {
    const brand = normalizeDomain(domain)
      .split(".")[0]
      .replace(/[^a-z0-9]/g, "");
    return brand.length >= 4 && compactHost.includes(brand);
  });
}
setInterval(
  () => {
    const now = Date.now();
    for (const [key, timestamps] of spamMap) {
      const current = timestamps.filter((timestamp) => now - timestamp < 5000);
      if (current.length) spamMap.set(key, current);
      else spamMap.delete(key);
    }
    for (const [key, entry] of repMap) {
      entry.a = entry.a.filter((timestamp) => now - timestamp < 10000);
      if (entry.a.length) repMap.set(key, entry);
      else repMap.delete(key);
    }
    for (const map of [
      duplicateChannelMap,
      attachmentWindowMap,
      webhookSpamMap,
      botSpamMap,
      editWindowMap,
      deletionWindowMap,
    ]) {
      for (const [key, events] of map) {
        const current = events.filter((event) => {
          const timestamp = typeof event === "number" ? event : event.at;
          return Number.isFinite(timestamp) && now - timestamp < 60 * 60 * 1000;
        });
        if (current.length) map.set(key, current);
        else map.delete(key);
      }
    }
    for (const [key, entries] of strikeMap) {
      const current = entries.filter((entry) => now - entry.at < 30 * 86400000);
      if (current.length) strikeMap.set(key, current);
      else strikeMap.delete(key);
    }
    for (const [key, sentAt] of noticeThrottle) {
      if (now - sentAt >= NOTICE_THROTTLE_MS) noticeThrottle.delete(key);
    }
    for (const [guildId, until] of raidUntil) {
      if (until <= now) raidUntil.delete(guildId);
    }
    for (const [guildId, joins] of joinMap) {
      const current = joins.filter((join) => now - join.t < 60 * 60 * 1000);
      if (current.length) joinMap.set(guildId, current);
      else joinMap.delete(guildId);
    }
    for (const [key, entry] of ghostPingCache) {
      if (now - entry.at >= GHOST_PING_CACHE_TTL_MS) ghostPingCache.delete(key);
    }
    refreshScamDomains();
  },
  5 * 60 * 1000,
).unref();

function mentionCount(m) {
  const tokens = String(m.content || "").match(/<@[!&]?\d+>/g) || [];
  return Math.max(
    tokens.length,
    (m.mentions?.users?.size || 0) + (m.mentions?.roles?.size || 0),
  );
}
const D = {
  antiSpam: (m, r) => {
    const k = `${m.guild.id}:${m.author.id}`;
    const a = recordTimedEvent(spamMap, k, 5000);
    return a.length >= r.threshold;
  },
  antiRepeat: (m, r) => {
    const txt = String(m.content || "")
      .toLowerCase()
      .replace(/\s+/g, " ")
      .trim();
    if (txt.length < 3) return false;
    const k = `${m.guild.id}:${m.author.id}`;
    const now = Date.now();
    let e = repMap.get(k);
    if (!e || e.txt !== txt) e = { txt, a: [] };
    e.a = e.a.filter((t) => now - t < 10000);
    e.a.push(now);
    if (e.a.length > 1000) e.a.splice(0, e.a.length - 1000);
    setBoundedMap(repMap, k, e);
    return e.a.length >= r.threshold;
  },
  antiCaps: (m, r) => {
    const { count, percent } = capsRatio(m.content);
    return count >= 8 && percent >= Number(r.threshold || 70);
  },
  antiInvites: (m, r, c) => {
    const matches = [
      ...String(m.content || "").matchAll(
        /(?:discord\.gg|discord(?:app)?\.com\/invite)\/([a-z0-9-]+)/gi,
      ),
    ];
    const allowed = inviteCodesFor(m.guild, c);
    return matches.some((match) => !allowed.has(match[1].toLowerCase()));
  },
  antiLink: (m, r) => {
    const presetDomains = (r.allowedDomainPresets || []).flatMap(
      (key) => URL_PRESETS[key] || [],
    );
    const allowed = [...(r.allowedDomains || []), ...presetDomains].map((d) =>
      d.toLowerCase().replace(/^www\./, ""),
    );
    return extractUrls(m.content).some((u) => {
      if (INVITE_RE.test(u)) return false;
      const h = host(u);
      return h && !hostIn(h, allowed);
    });
  },
  antiPhishing: (m) => extractUrls(m.content).some((url) => isPhishingUrl(url)),
  antiSpoofedLinks: (m, r) =>
    extractUrls(m.content).filter((url) => isLookalikeHost(host(url))).length >=
    Math.max(1, Number(r.threshold) || 1),
  antiDomainImpersonation: (m, r) =>
    extractUrls(m.content).filter((url) =>
      impersonatesProtectedDomain(url, r.protectedDomains),
    ).length >= Math.max(1, Number(r.threshold) || 1),
  antiAdvertising: (m) => AD_RE.some((p) => p.test(String(m.content || ""))),
  antiEveryone: (m) => Boolean(m.mentions?.everyone),
  antiMentionEveryoneHere: (m, r, c) => D.antiEveryone(m, r, c),
  massMention: (m, r) => mentionCount(m) >= Number(r.threshold),
  antiExcessiveMentions: (m, r, c) => D.massMention(m, r, c),
  emojiSpam: (m, r) => emojiCount(m.content) >= r.threshold,
  antiMassEmoji: (m, r, c) => D.emojiSpam(m, r, c),
  nsfwFilter: (m) => NSFW.test(String(m.content || "")),
  badWords: (m, r) => {
    const words = [...(r.words || []), ...loadWordlists(r.wordlists || [])]
      .map(normWord)
      .filter(Boolean);
    if (!words.length) return false;
    const text = normalizeContent(m.content);
    return words.some((word) => text.includes(word));
  },
  antiZalgo: (m) => ZALGO.test(String(m.content || "")),
  wallOfText: (m, r) => String(m.content || "").length >= r.threshold,
  antiStickers: (m) => m.stickers?.size > 0,
  antiSpoiler: (m) => /\|\|[\s\S]+?\|\|/.test(String(m.content || "")),
  antiBold: (m) => /\*\*[\s\S]+?\*\*/.test(String(m.content || "")),
  antiBigFont: (m) => /^#{1,3}\s/m.test(String(m.content || "")),
  antiItalics: (m) =>
    /(?<![*\w\\])\*(?![\s*])(?:[^*\n]*[^\s*\n])?\*(?!\*)|(?<![\w_\\])_(?![\s_])(?:[^_\n]*[^\s_\n])?_(?![\w_])/.test(
      String(m.content || ""),
    ),
  antiUnderline: (m) => /__[\s\S]+?__/.test(String(m.content || "")),
  antiStrike: (m) => /~~[\s\S]+?~~/.test(String(m.content || "")),
  antiCodeBlock: (m) => /`[\s\S]+?`/.test(String(m.content || "")),
  antiNewlines: (m, r) =>
    (String(m.content || "").match(/\n/g) || []).length >= r.threshold,
  antiDuplicateAcrossChannels: (m, r) => {
    const text = normalizeContent(m.content);
    if (text.length < 3) return false;
    const key = `${m.guild.id}:${m.author.id}:${crypto.createHash("sha1").update(text).digest("hex")}`;
    const now = Date.now();
    const events = (duplicateChannelMap.get(key) || []).filter(
      (entry) => now - entry.at < (r.windowSec || 30) * 1000,
    );
    events.push({ at: now, channelId: m.channel.id });
    if (events.length > 1000) events.splice(0, events.length - 1000);
    setBoundedMap(duplicateChannelMap, key, events);
    return new Set(events.map((entry) => entry.channelId)).size >= r.threshold;
  },
  antiDuplicateMessage: (m, r, c) => D.antiRepeat(m, r, c),
  antiAttachmentSpam: (m, r) => {
    const amount = Number(m.attachments?.size || 0);
    if (!amount) return false;
    const key = `${m.guild.id}:${m.author.id}`;
    const now = Date.now();
    const events = (attachmentWindowMap.get(key) || []).filter(
      (entry) => now - entry.at < (r.windowSec || 30) * 1000,
    );
    events.push({ at: now, count: amount });
    if (events.length > 1000) events.splice(0, events.length - 1000);
    setBoundedMap(attachmentWindowMap, key, events);
    return (
      events.reduce((total, entry) => total + entry.count, 0) >= r.threshold
    );
  },
  antiMassAttachment: (m, r, c) => D.antiAttachmentSpam(m, r, c),
  antiCharacterSpam: (m, r) =>
    repeatedCharacter(m.content, Number(r.threshold) || 12),
  antiInvisibleCharacters: (m, r) => {
    INVISIBLE_CHARACTERS.lastIndex = 0;
    const count = (String(m.content || "").match(INVISIBLE_CHARACTERS) || [])
      .length;
    INVISIBLE_CHARACTERS.lastIndex = 0;
    return count >= Math.max(1, Number(r.threshold) || 1);
  },
  antiUnicodeAbuse: (m, r) =>
    mixedScriptTokenCount(m.content) >= Math.max(1, Number(r.threshold) || 1),
  antiSuspiciousFileNames: (m, r) =>
    [...(m.attachments?.values() || [])].filter((file) =>
      suspiciousFilename(attachmentName(file)),
    ).length >= Math.max(1, Number(r.threshold) || 1),
  antiWebhookSpam: (m, r) => {
    if (!m.webhookId) return false;
    const key = `${m.guild.id}:${m.webhookId}`;
    return (
      recordTimedEvent(
        webhookSpamMap,
        key,
        Math.max(1, Number(r.windowSec) || 5) * 1000,
      ).length >= r.threshold
    );
  },
  antiBotSpam: (m, r) => {
    if (!m.author?.bot) return false;
    const key = `${m.guild.id}:${m.author.id}`;
    return (
      recordTimedEvent(
        botSpamMap,
        key,
        Math.max(1, Number(r.windowSec) || 5) * 1000,
      ).length >= r.threshold
    );
  },
  antiExcessiveMessageEdits: (m, r, _c, edited = false) => {
    if (!edited) return false;
    const key = `${m.guild.id}:${m.author.id}`;
    return (
      recordTimedEvent(
        editWindowMap,
        key,
        Math.max(1, Number(r.windowSec) || 30) * 1000,
      ).length >= r.threshold
    );
  },
  antiNewAccountLinks: (m, r) => {
    const createdAt = Number(m.author?.createdTimestamp || 0);
    if (
      !createdAt ||
      Date.now() - createdAt >= Math.max(1, Number(r.threshold) || 7) * 86400000
    )
      return false;
    return extractUrls(m.content).length > 0;
  },
  dangerousFiles: (m, r) => {
    const blocked = new Set(
      (r.blockedExtensions || DEFAULT_BLOCKED_EXTENSIONS).map((ext) =>
        String(ext).replace(/^\./, "").toLowerCase(),
      ),
    );
    for (const ext of r.allowedExtensions || [])
      blocked.delete(String(ext).replace(/^\./, "").toLowerCase());
    const matches = [...(m.attachments?.values() || [])].filter((file) =>
      blocked.has(attachmentExtension(file)),
    );
    return matches.length >= Math.max(1, Number(r.threshold) || 1);
  },
  newMemberLinks: (m, r) => {
    const joined = Number(
      m.member?.joinedTimestamp || m.member?.joinedAt?.getTime?.() || 0,
    );
    const minutes = Number(r.threshold || 10);
    return (
      !!joined &&
      Date.now() - joined < minutes * 60000 &&
      extractUrls(m.content).length > 0
    );
  },
};
function getViolationMetrics(message, key, ruleConfig) {
  const memberKey = `${message.guild.id}:${message.author.id}`;
  if (key === "antiCaps") {
    const caps = capsRatio(message.content);
    return caps.count
      ? {
          reasonSuffix: `${Math.round(caps.percent)}%/${ruleConfig.threshold}%`,
        }
      : {};
  }
  if (key === "antiSpam") {
    return {
      count: spamMap.get(memberKey)?.length,
      limit: ruleConfig.threshold,
      unit: " messages in 5s",
    };
  }
  if (key === "antiRepeat") {
    return {
      count: repMap.get(memberKey)?.a?.length,
      limit: ruleConfig.threshold,
    };
  }
  if (key === "antiNewlines") {
    return {
      count: (String(message.content || "").match(/\n/g) || []).length,
      limit: ruleConfig.threshold,
    };
  }
  if (key === "emojiSpam") {
    const count = emojiCount(message.content);
    return { count, limit: ruleConfig.threshold };
  }
  if (key === "massMention") {
    return {
      count: mentionCount(message),
      limit: ruleConfig.threshold,
    };
  }
  if (key === "antiDuplicateAcrossChannels") {
    const text = normalizeContent(message.content);
    const hash = crypto.createHash("sha1").update(text).digest("hex");
    const keyForMessage = `${message.guild.id}:${message.author.id}:${hash}`;
    const events = (duplicateChannelMap.get(keyForMessage) || []).filter(
      (entry) => Date.now() - entry.at < (ruleConfig.windowSec || 30) * 1000,
    );
    return {
      count: new Set(events.map((entry) => entry.channelId)).size,
      limit: ruleConfig.threshold,
    };
  }
  if (key === "dangerousFiles") {
    const blocked = new Set(
      (ruleConfig.blockedExtensions || DEFAULT_BLOCKED_EXTENSIONS).map(
        (extension) => String(extension).replace(/^\./, "").toLowerCase(),
      ),
    );
    for (const extension of ruleConfig.allowedExtensions || []) {
      blocked.delete(String(extension).replace(/^\./, "").toLowerCase());
    }
    const file = [...(message.attachments?.values() || [])].find((attachment) =>
      blocked.has(attachmentExtension(attachment)),
    );
    const extension = file && attachmentExtension(file);
    return extension ? { reasonSuffix: `.${extension}` } : {};
  }
  if (key === "antiAttachmentSpam") {
    const keyForMember = `${message.guild.id}:${message.author.id}`;
    const events = attachmentWindowMap.get(keyForMember) || [];
    const count = events.reduce((total, entry) => total + entry.count, 0);
    return { count, limit: ruleConfig.threshold };
  }
  if (key === "wallOfText") {
    return {
      count: String(message.content || "").length,
      limit: ruleConfig.threshold,
    };
  }
  return {};
}

// Priority order: pehle sabse khatarnak
const ORDER = [
  "antiEveryone",
  "antiPhishing",
  "antiSpoofedLinks",
  "antiDomainImpersonation",
  "badWords",
  "nsfwFilter",
  "antiInvites",
  "antiAdvertising",
  "antiLink",
  "antiSpam",
  "antiRepeat",
  "massMention",
  "antiExcessiveMentions",
  "emojiSpam",
  "antiWebhookSpam",
  "antiBotSpam",
  "antiNewAccountLinks",
  "antiExcessiveMessageEdits",
  "antiCharacterSpam",
  "antiInvisibleCharacters",
  "antiUnicodeAbuse",
  "antiZalgo",
  "antiCaps",
  "antiNewlines",
  "wallOfText",
  "antiStickers",
  "antiSpoiler",
  "antiBold",
  "antiBigFont",
  "antiItalics",
  "antiUnderline",
  "antiStrike",
  "antiCodeBlock",
  "dangerousFiles",
  "antiSuspiciousFileNames",
  "newMemberLinks",
  "antiDuplicateAcrossChannels",
  "antiAttachmentSpam",
];
const NAMES = {
  antiSpam: "Anti Spam",
  antiCaps: "Anti Caps",
  antiLink: "Anti Link",
  antiInvites: "Anti Invites",
  massMention: "Mass Mention",
  emojiSpam: "Emoji Spam",
  nsfwFilter: "NSFW Filter",
  antiSpoiler: "Anti Spoiler",
  antiBold: "Anti Bold",
  antiBigFont: "Anti Big Font",
  antiItalics: "Anti Italics",
  antiUnderline: "Anti Underline",
  antiStrike: "Anti Strikethrough",
  antiCodeBlock: "Anti Code Block",
  antiNewlines: "Anti Newlines",
  antiEveryone: "Anti Everyone",
  antiPhishing: "Anti Phishing",
  antiZalgo: "Anti Zalgo",
  antiRepeat: "Anti Repeat",
  wallOfText: "Wall Of Text",
  badWords: "Bad Words",
  antiAdvertising: "Anti Advertising",
  antiStickers: "Anti Stickers",
  antiDuplicateAcrossChannels: "Duplicate Across Channels",
  antiAttachmentSpam: "Attachment Spam",
  dangerousFiles: "Dangerous Files",
  antiCharacterSpam: "Character Spam",
  antiInvisibleCharacters: "Invisible Characters",
  antiUnicodeAbuse: "Unicode Abuse",
  antiSpoofedLinks: "Spoofed Links",
  antiDomainImpersonation: "Domain Impersonation",
  antiSuspiciousFileNames: "Suspicious File Names",
  antiWebhookSpam: "Webhook Spam",
  antiBotSpam: "Bot Spam",
  antiNewAccountLinks: "New Account Links",
  antiExcessiveMessageEdits: "Excessive Message Edits",
  antiExcessiveMessageDeletions: "Excessive Message Deletions",
  newMemberLinks: "New Member Links",
  ghostPingLog: "Ghost Ping Log",
  antiRaid: "Anti Raid",
  newAccount: "New Account Filter",
};
const RULE_ALIASES = {
  antimassemoji: "emojiSpam",
  antiexcessivementions: "massMention",
  antimentioneveryonehere: "antiEveryone",
  antimassattachment: "antiAttachmentSpam",
  antiduplicatemessage: "antiRepeat",
  antieditspam: "antiExcessiveMessageEdits",
  antideletespam: "antiExcessiveMessageDeletions",
  spam: "antiSpam",
  caps: "antiCaps",
  links: "antiLink",
  invites: "antiInvites",
  mentions: "massMention",
  emoji: "emojiSpam",
  emojis: "emojiSpam",
  everyone: "antiEveryone",
  phishing: "antiPhishing",
  repeat: "antiRepeat",
  duplicate: "antiRepeat",
  files: "dangerousFiles",
  attachments: "antiAttachmentSpam",
  raid: "antiRaid",
  newaccount: "newAccount",
};
function resolveRuleName(value) {
  const normalized = String(value || "")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");
  const direct = Object.keys(DEFAULTS.rules).find(
    (key) => key.toLowerCase().replace(/[^a-z0-9]/g, "") === normalized,
  );
  if (direct) return direct;
  if (RULE_ALIASES[normalized]) return RULE_ALIASES[normalized];
  return (
    Object.entries(NAMES).find(
      ([, name]) => name.toLowerCase().replace(/[^a-z0-9]/g, "") === normalized,
    )?.[0] || null
  );
}
const RULE_NOTICE_DEFAULTS = {
  antiCaps: {
    title: "Anti Caps",
    description: "please don't use excessive capital letters.",
    reason: "Excessive caps",
    color: 0xf1c40f,
    emojiKey: "zs_caps",
    emoji: "🔠",
  },
  antiSpam: {
    title: "Anti Spam",
    description: "you are sending messages too quickly.",
    reason: "Spam",
    color: 0xe67e22,
    emojiKey: "zs_spam",
    emoji: "💬",
  },
  antiRepeat: {
    title: "Anti Duplicate",
    description: "please don't repeat the same message.",
    reason: "Duplicate message",
    color: 0xe67e22,
    emojiKey: "zs_duplicate",
    emoji: "♻️",
  },
  antiNewlines: {
    title: "Anti Newline",
    description: "your message has too many line breaks.",
    reason: "Excessive newlines",
    color: 0xf1c40f,
    emojiKey: "zs_newline",
    emoji: "📜",
  },
  emojiSpam: {
    title: "Anti Emoji",
    description: "please don't spam emojis.",
    reason: "Emoji spam",
    color: 0xf1c40f,
    emojiKey: "zs_emoji",
    emoji: "😀",
  },
  massMention: {
    title: "Anti Mention",
    description: "mass mentions are not allowed here.",
    reason: "Mass mentions",
    color: 0xed4245,
    emojiKey: "zs_mention",
    emoji: "📣",
  },
  antiEveryone: {
    title: "Anti Everyone",
    description: "you can't ping everyone or here.",
    reason: "Everyone/here mention",
    color: 0xed4245,
    emojiKey: "zs_everyone",
    emoji: "🚫",
  },
  antiLink: {
    title: "Anti Link",
    description: "links are not allowed here.",
    reason: "Blocked link",
    color: 0x5865f2,
    emojiKey: "zs_link",
    emoji: "🔗",
  },
  antiInvites: {
    title: "Anti Invite",
    description: "Discord invites are not allowed here.",
    reason: "Invite link",
    color: 0x5865f2,
    emojiKey: "zs_invite",
    emoji: "✉️",
  },
  antiPhishing: {
    title: "Anti Phishing",
    description: "that link was flagged as a scam.",
    reason: "Phishing link",
    color: 0xed4245,
    emojiKey: "zs_phishing",
    emoji: "🎣",
  },
  badWords: {
    title: "Anti Bad Word",
    description: "please watch your language.",
    reason: "Blocked word",
    color: 0xed4245,
    emojiKey: "zs_badword",
    emoji: "🤬",
  },
  antiZalgo: {
    title: "Anti Zalgo",
    description: "glitchy/zalgo text is not allowed.",
    reason: "Zalgo text",
    color: 0x9b59b6,
    emojiKey: "zs_zalgo",
    emoji: "🌀",
  },
  nsfwFilter: {
    title: "Anti NSFW",
    description: "that content is not allowed here.",
    reason: "NSFW content",
    color: 0xed4245,
    emojiKey: "zs_nsfw",
    emoji: "🔞",
  },
  dangerousFiles: {
    title: "Anti File",
    description: "that file type is blocked.",
    reason: "Dangerous file",
    color: 0xed4245,
    emojiKey: "zs_file",
    emoji: "📎",
  },
  ghostPingLog: {
    title: "Anti Ghost Ping",
    description: "ghost pinging is not allowed.",
    reason: "Ghost ping",
    color: 0xe67e22,
    emojiKey: "zs_ghost",
    emoji: "👻",
  },
  newAccount: {
    title: "Anti Alt",
    description: "your account is too new to join.",
    reason: "Account too new",
    color: 0xe67e22,
    emojiKey: "zs_new",
    emoji: "🆕",
  },
  antiRaid: {
    title: "Anti Raid",
    description: "raid protection is active.",
    reason: "Raid protection",
    color: 0xed4245,
    emojiKey: "zs_shield",
    emoji: "🛡️",
  },
};
const RULE_NOTICE_FALLBACK = {
  title: "Automod Protection",
  description: "you have been punished for breaking a server rule.",
  color: 0xed4245,
  emojiKey: "zs_shield",
  emoji: "🛡️",
};
const NOTICE_THROTTLE_MS = 10_000;
const NOTICE_DELETE_AFTER_MS = 10_000;
const noticeThrottle = new Map();
const permWarned = new Map();
const ghostPingCache = new Map();
const GHOST_PING_CACHE_TTL_MS = 10 * 60 * 1000;
function cacheGhostPing(message) {
  if (!message?.id || !message.guild?.id) return;
  const key = `${message.guild.id}:${message.id}`;
  ghostPingCache.delete(key);
  const mentions = message.mentions;
  if (
    !mentions ||
    !(mentions.users?.size || mentions.roles?.size || mentions.everyone)
  )
    return;
  setBoundedMap(ghostPingCache, key, {
    at: Date.now(),
    messageId: String(message.id),
    guildId: String(message.guild.id),
    channelId: String(message.channel?.id || ""),
    authorId: String(message.author?.id || ""),
    content: String(message.content || ""),
    userIds: [...(mentions.users?.keys?.() || [])].map(String),
    roleIds: [...(mentions.roles?.keys?.() || [])].map(String),
    everyone: Boolean(mentions.everyone),
  });
}

function ruleNoticeConfig(ruleKey) {
  const configured = RULE_NOTICE_DEFAULTS[ruleKey];
  if (configured) return configured;
  return {
    ...RULE_NOTICE_FALLBACK,
    reason: NAMES[ruleKey] || ruleKey,
  };
}

function emojiMarkup(value) {
  if (!value || typeof value !== "object" || !value.id || !value.name)
    return value;
  return `<${value.animated ? "a" : ""}:${value.name}:${value.id}>`;
}

function formatNoticeReason(ruleKey, metrics = {}) {
  metrics ||= {};
  const config = ruleNoticeConfig(ruleKey);
  const suffix =
    metrics.reasonSuffix ||
    (metrics.count !== undefined &&
    metrics.count !== null &&
    metrics.count !== "" &&
    metrics.limit !== undefined &&
    metrics.limit !== null &&
    metrics.limit !== "" &&
    Number.isFinite(Number(metrics.count)) &&
    Number.isFinite(Number(metrics.limit))
      ? `${metrics.count}/${metrics.limit}${metrics.unit || ""}`
      : "");
  return suffix ? `${config.reason} (${suffix})` : config.reason;
}
const formatNoticeAction = (action, duration) =>
  duration && ["mute", "timeout"].includes(action)
    ? `${action} (${duration})`
    : action || "delete only";

function formatViolationNotice({
  ruleKey,
  memberId,
  action,
  duration,
  strike,
  metrics,
  botName,
  timestamp = Date.now(),
}) {
  const config = ruleNoticeConfig(ruleKey);
  const mention = `<@${memberId}>`;
  const emoji = emojiMarkup(getEmoji(config.emojiKey)) || config.emoji;
  const embed = new EmbedBuilder()
    .setColor(config.color)
    .setTitle(`${emoji || config.emoji} ${config.title}`)
    .setDescription(`${mention}, ${config.description}`)
    .addFields(
      { name: "Reason", value: formatNoticeReason(ruleKey, metrics) },
      { name: "Action", value: formatNoticeAction(action, duration) },
    )
    .setFooter({ text: botName || "Bot" })
    .setTimestamp(timestamp);
  if (strike)
    embed.addFields({ name: "Strike", value: String(strike), inline: true });

  return {
    content: mention,
    embeds: [embed],
    allowedMentions: { parse: [], users: [String(memberId)] },
  };
}

// ---------- Helpers ----------
const MAX_TIMEOUT = 28 * 864e5;
const MESSAGE_ACTIONS = ["warn", "delete", "timeout", "kick", "ban"];
const RAID_ACTIONS = ["alert", "kick", "ban", "lockdown"];
const LIMITS = {
  antiSpam: [2, 20],
  antiRepeat: [2, 20],
  antiCaps: [10, 100],
  massMention: [2, 50],
  emojiSpam: [3, 100],
  antiNewlines: [2, 100],
  wallOfText: [200, 4000],
  antiRaid: [3, 100],
  newAccount: [1, 365],
  antiDuplicateAcrossChannels: [2, 50],
  antiAttachmentSpam: [2, 100],
  dangerousFiles: [1, 50],
  newMemberLinks: [1, 1440],
  antiCharacterSpam: [4, 100],
  antiInvisibleCharacters: [1, 100],
  antiUnicodeAbuse: [1, 50],
  antiSpoofedLinks: [1, 10],
  antiDomainImpersonation: [1, 10],
  antiSuspiciousFileNames: [1, 20],
  antiWebhookSpam: [2, 50],
  antiBotSpam: [2, 50],
  antiNewAccountLinks: [1, 365],
  antiExcessiveMessageEdits: [2, 50],
  antiExcessiveMessageDeletions: [2, 50],
};
const parseDuration = (value) => {
  const match = /^(\d+)\s*([smhd])$/i.exec(String(value || ""));
  if (!match) return null;
  const duration =
    Number(match[1]) *
    { s: 1000, m: 60000, h: 3600000, d: 86400000 }[match[2].toLowerCase()];
  return Number.isSafeInteger(duration) &&
    duration > 0 &&
    duration <= MAX_TIMEOUT
    ? duration
    : null;
};
const validDuration = (value) => parseDuration(value) !== null;
const validThreshold = (key, value) => {
  const limit = LIMITS[key];
  if (!limit || !/^\d+$/.test(String(value ?? ""))) return false;
  const number = Number(value);
  return (
    Number.isSafeInteger(number) && number >= limit[0] && number <= limit[1]
  );
};
const actionsFor = (key) =>
  key === "antiRaid"
    ? RAID_ACTIONS
    : ["ghostPingLog", "antiExcessiveMessageDeletions"].includes(key)
      ? ["alert"]
      : ["antiBotSpam", "antiWebhookSpam"].includes(key)
        ? ["delete", "alert"]
        : key === "newAccount"
          ? ["timeout", "kick", "ban"]
          : MESSAGE_ACTIONS;
const validAction = (key, value) =>
  actionsFor(key).includes(String(value || "").toLowerCase());
const parseOnOff = (value) => {
  const normalized = String(value || "").toLowerCase();
  if (["on", "enable", "enabled", "true", "yes", "1"].includes(normalized))
    return true;
  if (["off", "disable", "disabled", "false", "no", "0"].includes(normalized))
    return false;
  return null;
};
const PRESETS = {
  light: {
    enabled: [
      "antiSpam",
      "antiRepeat",
      "antiPhishing",
      "antiEveryone",
      "massMention",
      "antiInvites",
      "nsfwFilter",
      "antiZalgo",
    ],
    action: "warn",
    thresholds: {
      antiSpam: 6,
      antiRepeat: 5,
      massMention: 12,
      antiRaid: 10,
      newAccount: 3,
    },
  },
  balanced: {
    enabled: [
      "antiSpam",
      "antiRepeat",
      "antiPhishing",
      "antiEveryone",
      "massMention",
      "antiInvites",
      "nsfwFilter",
      "antiZalgo",
      "antiLink",
      "antiDuplicateAcrossChannels",
      "newMemberLinks",
      "dangerousFiles",
    ],
    action: "delete",
    thresholds: {
      antiSpam: 5,
      antiRepeat: 4,
      massMention: 8,
      antiRaid: 8,
      newAccount: 7,
      antiDuplicateAcrossChannels: 3,
      newMemberLinks: 10,
    },
  },
  strict: {
    enabled: Object.keys(DEFAULTS.rules).filter(
      (key) => key !== "ghostPingLog",
    ),
    action: "timeout",
    thresholds: {
      antiSpam: 3,
      antiRepeat: 3,
      massMention: 5,
      antiRaid: 5,
      newAccount: 14,
      antiDuplicateAcrossChannels: 2,
      antiAttachmentSpam: 4,
      dangerousFiles: 1,
      newMemberLinks: 60,
    },
  },
};
function applyPreset(config, name) {
  const preset = PRESETS[String(name || "").toLowerCase()];
  if (!preset) return false;
  for (const [key, settings] of Object.entries(config.rules)) {
    settings.enabled = preset.enabled.includes(key);
    if (key !== "antiRaid" && validAction(key, preset.action))
      settings.action = preset.action;
    if (preset.thresholds[key] !== undefined)
      settings.threshold = preset.thresholds[key];
  }
  config.rules.antiRaid.action = name === "strict" ? "lockdown" : "alert";
  config.rules.antiRaid.windowSec = name === "strict" ? 5 : 10;
  config.global.enabled = true;
  return true;
}
const ms = (s) => {
  return parseDuration(s) || 36e5;
};
const findCh = (g, v) => {
  if (!v) return null;
  const q = String(v)
    .replace(/^<#|>$/g, "")
    .replace(/^#/, "")
    .toLowerCase();
  const byId = g.channels.cache.get(q);
  if (byId) return byId;
  return g.channels.cache.find(
    (c) =>
      typeof c.isTextBased === "function" &&
      c.isTextBased() &&
      c.name.toLowerCase() === q,
  );
};
async function resolveLogChannel(guild, ruleChannel, globalChannel) {
  for (const value of [
    ...new Set([ruleChannel, globalChannel].filter(Boolean)),
  ]) {
    let channel = findCh(guild, value);
    if (!channel && /^\d{15,22}$/.test(String(value)) && guild.channels.fetch) {
      channel = await guild.channels.fetch(String(value)).catch(() => null);
    }
    if (channel && channel.isTextBased?.()) return channel;
  }
  return null;
}
const nestedQuantifier = (pattern) =>
  /\([^)]*(?:[+*]|\{\d)[^)]*\)(?:[+*]|\{\d)/.test(pattern);
function safeRegexTest(pattern, text) {
  const source = String(pattern || "");
  const content = String(text || "");
  if (!source) return false;
  if (source.length > 100 || nestedQuantifier(source))
    return content.toLowerCase().includes(source.toLowerCase());
  let compiled = regexCache.get(source);
  if (!compiled) {
    try {
      compiled = new RegExp(source, "i");
      if (regexCache.size > 500) regexCache.clear();
      regexCache.set(source, compiled);
    } catch (e) {
      return content.toLowerCase().includes(source.toLowerCase());
    }
  }
  try {
    compiled.lastIndex = 0;
    return compiled.test(content);
  } catch (_) {
    return content.toLowerCase().includes(source.toLowerCase());
  }
}
const bypassed = (m, r) =>
  (r.bypass || []).some((b) => {
    const hit =
      b.type === "role"
        ? m.member?.roles?.cache?.has(b.id)
        : b.type === "user"
          ? m.author.id === b.id
          : b.type === "content"
            ? true
            : String(m.channel?.id || "") === String(b.id);
    if (!hit) return false;
    if (!b.whitelist?.length) return b.type !== "content";
    return b.whitelist.some((w) => {
      return safeRegexTest(w, m.content);
    });
  });
function shouldSkipAdminBypass(message, config) {
  if (config?.global?.ignoreAdmins !== true) return false;
  return (
    message.author?.id === message.guild?.ownerId ||
    Boolean(message.member?.permissions?.has(PermissionFlagsBits.Administrator))
  );
}
function isIgnoredChannel(message, c) {
  const ignored = new Set(
    Array.isArray(c.global.ignoredChannels)
      ? c.global.ignoredChannels.map(String)
      : [],
  );
  let current = message.channel;
  for (let depth = 0; current && depth < 4; depth++) {
    if (ignored.has(current.id)) return true;
    const parentId = current.parentId || current.parent?.id;
    if (!parentId) break;
    current = message.guild.channels.cache.get(parentId);
  }
  return false;
}
function isRuleIgnored(message, ruleConfig) {
  const ignoredChannels = new Set(
    (ruleConfig.ignoredChannels || []).map(String),
  );
  let current = message.channel;
  for (let depth = 0; current && depth < 4; depth++) {
    if (ignoredChannels.has(String(current.id))) return true;
    const parentId = current.parentId || current.parent?.id;
    if (!parentId) break;
    current = message.guild?.channels?.cache?.get(parentId);
  }
  const ignoredRoles = new Set((ruleConfig.ignoredRoles || []).map(String));
  return Boolean(
    message.member?.roles?.cache?.some((role) =>
      ignoredRoles.has(String(role.id)),
    ),
  );
}
const botAvatar = (guild) => {
  try {
    return (guild.client?.user || runtimeClient?.user)?.displayAvatarURL({
      size: 128,
    });
  } catch (_) {
    return null;
  }
};
function claimNoticeSlot(channelId, userId, now = Date.now()) {
  const key = `${channelId}:${userId}`;
  const lastSent = noticeThrottle.get(key);
  if (lastSent !== undefined && now - lastSent < NOTICE_THROTTLE_MS)
    return false;
  setBoundedMap(noticeThrottle, key, now);
  if (noticeThrottle.size > 1000) {
    for (const [entryKey, sentAt] of noticeThrottle) {
      if (now - sentAt >= NOTICE_THROTTLE_MS) noticeThrottle.delete(entryKey);
    }
  }
  return true;
}
async function sendViolationNotice(message, ruleKey, ruleConfig, options = {}) {
  const guild = options.guild || message.guild;
  const channel = options.channel || message.channel;
  const author = options.author || message.author || message.user;
  if (!guild || !channel || !author?.id) return false;

  const botMember = guild.members?.me;
  const permissions = botMember && channel.permissionsFor?.(botMember);
  if (
    !permissions?.has(PermissionFlagsBits.SendMessages) ||
    !permissions?.has(PermissionFlagsBits.EmbedLinks)
  ) {
    const key = `notice:${channel.id}`;
    if (!permWarned.has(key)) {
      setBoundedMap(permWarned, key, true);
      console.warn(
        `[AutoMod] Cannot send notices in channel ${channel.id}: bot needs Send Messages and Embed Links.`,
      );
    }
    return false;
  }
  permWarned.delete(`notice:${channel.id}`);
  if (!claimNoticeSlot(channel.id, author.id)) return false;

  const startedAt = Number.isFinite(options.startedAt)
    ? options.startedAt
    : performance.now();
  const payload = formatViolationNotice({
    ruleKey,
    memberId: author.id,
    action: options.action || "delete only",
    duration: options.duration,
    strike: options.strike,
    metrics: options.metrics,
    botName:
      guild.client?.user?.username || runtimeClient?.user?.username || "Bot",
  });
  if (
    typeof ruleConfig.warningMessage === "string" &&
    ruleConfig.warningMessage.trim()
  ) {
    payload.embeds[0].setDescription(
      `${payload.embeds[0].data.description}\n\n${ruleConfig.warningMessage.trim().slice(0, 800)}`,
    );
  }
  let sent;
  try {
    sent = await channel.send(payload);
  } catch (error) {
    console.error(
      `[AutoMod] ${NAMES[ruleKey] || ruleKey} notice could not be sent:`,
      error,
    );
    return false;
  }
  if (!sent) return false;
  options.onSent?.(sent, payload);

  console.log(
    `[AutoMod] ${NAMES[ruleKey] || ruleKey} notice sent in ${Math.round(performance.now() - startedAt)}ms`,
  );
  const deleteAfterMs = Number.isFinite(options.deleteAfterMs)
    ? options.deleteAfterMs
    : NOTICE_DELETE_AFTER_MS;
  if (deleteAfterMs > 0) {
    const timer = setTimeout(() => {
      if (typeof sent.delete === "function") {
        void Promise.resolve()
          .then(() => sent.delete())
          .catch(() => {});
      }
    }, deleteAfterMs);
    timer.unref?.();
  }
  return true;
}
function updateNoticeAction(message, action) {
  const updatedEmbed = message?.embeds?.[0]?.toJSON?.();
  const actionField = updatedEmbed?.fields?.find(
    (field) => field.name === "Action",
  );
  if (!actionField || typeof message.edit !== "function") return;
  actionField.value = formatNoticeAction(action);
  void Promise.resolve()
    .then(() => message.edit({ embeds: [updatedEmbed] }))
    .catch((error) => {
      console.error("[AutoMod] Notice action could not be updated:", error);
    });
}
function strikeProgress(config, message, action, strikeCount) {
  if (config.strikes?.enabled && Number.isFinite(strikeCount)) {
    const thresholds = (config.strikes.ladder || [])
      .map((entry) => Number(entry.points))
      .filter((points) => Number.isFinite(points) && points > 0)
      .sort((left, right) => left - right);
    if (thresholds.length) {
      const next =
        thresholds.find((threshold) => threshold > strikeCount) ||
        thresholds[thresholds.length - 1];
      return `${strikeCount}/${next}`;
    }
  }
  if (
    action !== "warn" ||
    !config.warnHeat?.enabled ||
    !(Number(config.warnHeat.threshold) > 0)
  )
    return null;
  const entries = getWarnStore()?.[message.guild.id]?.[message.author.id] || [];
  const pending = entries
    .map(normalizeWarningEntry)
    .filter(
      (entry) =>
        entry && Date.now() - entry.time < 86_400_000 && !entry.heatConsumed,
    ).length;
  return `${pending + 1}/${config.warnHeat.threshold}`;
}
async function log(guild, r, title, desc, c, details = {}) {
  if (!r?.sendLog) return false;
  const ch = await resolveLogChannel(guild, r.logChannel, c.global.logChannel);
  if (!ch) return false;
  const botMember = guild.members?.me;
  const permissions = botMember && ch.permissionsFor?.(botMember);
  if (
    !permissions?.has(PermissionFlagsBits.SendMessages) ||
    !permissions?.has(PermissionFlagsBits.EmbedLinks)
  ) {
    const key = `log:${ch.id}`;
    if (!permWarned.has(key)) {
      setBoundedMap(permWarned, key, true);
      console.warn(
        `[AutoMod] Cannot log in channel ${ch.id}: bot needs Send Messages and Embed Links.`,
      );
    }
    return false;
  }
  permWarned.delete(`log:${ch.id}`);
  const avatar = botAvatar(guild);
  const embed = new EmbedBuilder()
    .setColor(0xff4d4f)
    .setTitle(title)
    .setDescription(desc || "Automod violation detected.")
    .setTimestamp()
    .setFooter({
      text: `${guild.client?.user?.username || runtimeClient?.user?.username || "Bot"} • AutoMod${details.caseId ? ` • Case ${details.caseId}` : ""}`,
      ...(avatar ? { iconURL: avatar } : {}),
    });
  if (avatar) embed.setThumbnail(avatar);
  if (details.message) {
    embed.addFields(
      {
        name: "Rule",
        value: String(details.rule || title).slice(0, 256),
        inline: true,
      },
      {
        name: "User",
        value: `${details.message.author} (\`${details.message.author.id}\`)`,
        inline: true,
      },
      { name: "Channel", value: `${details.message.channel}`, inline: true },
      {
        name: "Message",
        value:
          `[Jump to message](${details.message.url})\n${String(details.message.content || "—").slice(0, 700)}`.slice(
            0,
            1024,
          ),
      },
      {
        name: "Action",
        value: `Requested: **${details.result?.requested || "unknown"}**\nApplied: **${details.result?.applied || "unknown"}**${details.result?.notes?.length ? `\n${details.result.notes.join("; ")}` : ""}`,
        inline: true,
      },
      {
        name: "Strikes / Case",
        value: `${details.strikeCount ?? "—"} points · \`${details.caseId || "—"}\``,
        inline: true,
      },
    );
  }
  const payload = { embeds: [embed] };
  if (
    details.message &&
    details.caseId &&
    details.result?.applied !== "logged" &&
    !details.message.author.bot
  ) {
    payload.components = [
      new ActionRowBuilder().addComponents(
        new ButtonBuilder()
          .setCustomId(`am_timeout_${details.caseId}`)
          .setLabel("Remove timeout")
          .setStyle(ButtonStyle.Secondary),
        new ButtonBuilder()
          .setCustomId(`am_ban_${details.caseId}`)
          .setLabel("Ban")
          .setStyle(ButtonStyle.Danger),
        new ButtonBuilder()
          .setCustomId(`am_dismiss_${details.caseId}`)
          .setLabel("Dismiss")
          .setStyle(ButtonStyle.Success),
      ),
    ];
  }
  const sent = await ch.send(payload).catch((error) => {
    E(error);
    return null;
  });
  if (
    !sent ||
    !payload.components ||
    typeof sent.createMessageComponentCollector !== "function"
  )
    return Boolean(sent);
  const collector = sent.createMessageComponentCollector({
    time: 600000,
    filter: () => true,
  });
  collector.on("collect", async (interaction) => {
    try {
      const member = await guild.members
        .fetch(details.message.author.id)
        .catch(() => null);
      if (interaction.customId.startsWith("am_timeout_")) {
        if (
          !interaction.memberPermissions?.has(
            PermissionFlagsBits.ModerateMembers,
          )
        ) {
          return interaction.reply({
            content: "You need Moderate Members to remove a timeout.",
            ephemeral: true,
          });
        }
        if (!member)
          return interaction.reply({
            content: "Member is no longer in the server.",
            ephemeral: true,
          });
        if (
          !member.moderatable ||
          !guild.members.me?.permissions.has(
            PermissionFlagsBits.ModerateMembers,
          )
        )
          return interaction.reply({
            content:
              "Cannot remove timeout because of permissions or role hierarchy.",
            ephemeral: true,
          });
        await member.timeout(
          null,
          `Automod case ${details.caseId}: moderator review`,
        );
      } else if (interaction.customId.startsWith("am_ban_")) {
        if (
          !interaction.memberPermissions?.has(PermissionFlagsBits.BanMembers) &&
          !interaction.memberPermissions?.has(PermissionFlagsBits.Administrator)
        ) {
          return interaction.reply({
            content: "You need Ban Members to apply this action.",
            ephemeral: true,
          });
        }
        if (
          !member ||
          !member.bannable ||
          !guild.members.me?.permissions.has(PermissionFlagsBits.BanMembers)
        )
          return interaction.reply({
            content:
              "Cannot ban this member because of permissions or role hierarchy.",
            ephemeral: true,
          });
        await member.ban({
          reason: `Automod case ${details.caseId}: moderator review`,
        });
      } else {
        if (
          !interaction.memberPermissions?.has(
            PermissionFlagsBits.ManageMessages,
          ) &&
          !interaction.memberPermissions?.has(PermissionFlagsBits.Administrator)
        ) {
          return interaction.reply({
            content: "You need Manage Messages to dismiss this case.",
            ephemeral: true,
          });
        }
        await interaction.update({ components: [] });
        collector.stop();
        return;
      }
      await interaction.update({ components: [] });
      collector.stop();
    } catch (e) {
      E(e);
      if (!interaction.replied)
        await interaction
          .reply({
            content:
              "Moderation action failed; check the bot permissions and role order.",
            ephemeral: true,
          })
          .catch(E);
    }
  });
  collector.on("end", (_collected, reason) => {
    if (reason !== "time") return;
    sent
      .edit({
        components: payload.components.map((row) => {
          row.components.forEach((button) => button.setDisabled(true));
          return row;
        }),
      })
      .catch(E);
  });
  return Boolean(sent);
}
const requestedAction = (action) =>
  ["warn", "delete", "timeout", "kick", "ban", "alert", "lockdown"].includes(
    action,
  )
    ? action
    : "delete";
async function act(member, action, dur, reason) {
  const result = { requested: action, applied: null, ok: false, notes: [] };
  if (action === "warn" || action === "alert") {
    return { requested: action, applied: action, ok: true, notes: [] };
  }
  if (!member || !member.guild)
    return { ...result, applied: "no action", notes: ["member unavailable"] };
  const bot = member.guild.members.me;
  const check = (permission, manageable, label) => {
    if (!bot?.permissions.has(permission)) {
      result.notes.push(`missing ${label} permission`);
      return false;
    }
    if (!manageable) {
      result.notes.push("role hierarchy");
      return false;
    }
    return true;
  };
  try {
    if (action === "timeout") {
      if (
        !check(
          PermissionFlagsBits.ModerateMembers,
          member.moderatable,
          "Moderate Members",
        )
      )
        return { ...result, applied: "no action" };
      await member.timeout(ms(dur || "1h"), reason);
    } else if (action === "kick") {
      if (
        !check(PermissionFlagsBits.KickMembers, member.kickable, "Kick Members")
      )
        return { ...result, applied: "no action" };
      await member.kick(reason);
    } else if (action === "ban") {
      if (
        !check(PermissionFlagsBits.BanMembers, member.bannable, "Ban Members")
      )
        return { ...result, applied: "no action" };
      await member.ban({ reason });
    } else if (action !== "delete") {
      return {
        ...result,
        applied: "no action",
        notes: ["unsupported moderation action"],
      };
    }
    return { requested: action, applied: action, ok: true, notes: [] };
  } catch (error) {
    return {
      ...result,
      applied: "no action",
      notes: [...result.notes, error.code || error.message],
    };
  }
}

async function deleteMessageForAutoMod(message, action) {
  const result = {
    attempted: false,
    deleted: false,
    applied: "deletion not requested",
    notes: [],
  };
  if (["warn", "alert", "lockdown"].includes(action)) return result;

  result.attempted = true;
  const botMember = message.guild?.members?.me;
  const permissions = botMember && message.channel?.permissionsFor?.(botMember);
  if (!permissions?.has(PermissionFlagsBits.ManageMessages)) {
    result.applied = "message deletion failed";
    result.notes.push(
      "message deletion failed: missing Manage Messages permission",
    );
    return result;
  }
  try {
    await message.delete();
    result.deleted = true;
    result.applied = "message deleted";
  } catch (error) {
    result.applied = "message deletion failed";
    result.notes.push(
      `message deletion failed: ${error.code || error.message}`,
    );
  }
  return result;
}

// ---------- Punishment ----------
async function punish(m, key, r, c) {
  const noticeStartedAt = performance.now();
  const noticeMetrics = getViolationMetrics(m, key, r);
  const reason = `Automod: ${NAMES[key]}`;
  const requested = validAction(key, r.action)
    ? String(r.action).toLowerCase()
    : "delete";
  const result = { requested, applied: "delete only", ok: false, notes: [] };
  const caseId =
    `${Date.now().toString(36)}-${crypto.randomBytes(2).toString("hex")}`.toUpperCase();
  const strikeCount =
    c.strikes.enabled && !m.author.bot
      ? addStrike(
          m.guild.id,
          m.author.id,
          Number(r.strikePoints) || 1,
          c.strikes,
        )
      : null;
  let action = requested;
  const ladder =
    c.strikes.enabled && Array.isArray(c.strikes.ladder)
      ? [...c.strikes.ladder]
          .sort((a, b) => Number(a.points) - Number(b.points))
          .filter((entry) => strikeCount >= Number(entry.points))
          .pop()
      : null;
  if (ladder && ["timeout", "kick", "ban"].includes(ladder.action))
    action = ladder.action;
  if (action !== requested)
    result.notes.push(`strike ladder escalated to ${action}`);
  if (m.author.bot && m.author.id === m.client?.user?.id)
    return {
      requested,
      applied: "ignored (bot self)",
      ok: true,
      notes: [],
      strikeCount,
      caseId,
    };
  if (["antiSpam", "antiRepeat", "antiDuplicateMessage"].includes(key)) {
    const memberKey = `${m.guild.id}:${m.author.id}`;
    spamMap.delete(memberKey);
    repMap.delete(memberKey);
  }
  if (r.dmUser && !m.author.bot)
    void m.author
      .send({
        embeds: [
          new EmbedBuilder()
            .setColor(0xfee75c)
            .setTitle(`🛡️ ${m.client.user.username} AutoMod`)
            .setDescription(
              `**${m.guild.name}**: ${reason}. Requested action: ${requested}.`,
            )
            .setTimestamp()
            .setFooter({
              text: m.client.user.username,
              ...(botAvatar(m.guild) ? { iconURL: botAvatar(m.guild) } : {}),
            }),
        ],
      })
      .catch(() => {});
  const deletePromise = deleteMessageForAutoMod(m, action);
  const actionPromise =
    action === "delete"
      ? Promise.resolve({
          requested: action,
          applied: "message deletion handled separately",
          ok: true,
          notes: [],
        })
      : m.author.bot
        ? Promise.resolve({
            requested: action,
            applied: action === "alert" ? "alert" : "no action",
            ok: action === "alert",
            notes: ["bot accounts cannot receive member punishments"],
          })
        : act(m.member, action, ladder?.duration || r.muteDuration, reason);
  let noticeMessage = null;
  const noticeAction = action === "delete" ? "delete only" : action;
  const noticePromise = sendViolationNotice(m, key, r, {
    action: noticeAction,
    duration: ladder?.duration || r.muteDuration,
    strike: strikeProgress(c, m, action, strikeCount),
    metrics: noticeMetrics,
    deleteAfterMs: Number(c.global?.deleteWarnAfter) * 1000,
    startedAt: noticeStartedAt,
    onSent: (sent) => {
      noticeMessage = sent;
    },
  });
  const [deletionResult, , actionResult] = await Promise.all([
    deletePromise,
    noticePromise,
    actionPromise,
  ]);
  const deleted = deletionResult.deleted;
  result.notes.push(...deletionResult.notes);
  let actualNoticeAction = actionResult.ok
    ? action === "delete"
      ? deleted
        ? "delete only"
        : "no action"
      : actionResult.applied
    : deleted
      ? "delete only"
      : "no action";
  if (
    action !== "warn" &&
    noticeMessage &&
    actualNoticeAction !== noticeAction
  ) {
    updateNoticeAction(noticeMessage, actualNoticeAction);
  }

  if (action === "warn" && !m.author.bot) {
    const warnHeatAction = await addWarn(m, c);
    if (warnHeatAction) {
      actualNoticeAction = warnHeatAction;
      if (noticeMessage && actualNoticeAction !== noticeAction)
        updateNoticeAction(noticeMessage, actualNoticeAction);
    }
  }
  const applied =
    action === "delete"
      ? deletionResult.applied
      : actionResult.ok
        ? actionResult.applied
        : deleted
          ? "delete only"
          : "no action";
  result.applied = applied;
  result.ok = action === "delete" ? deleted : actionResult.ok;
  result.notes.push(...actionResult.notes);
  await log(
    m.guild,
    r,
    `🛡️ ${NAMES[key]}`,
    `Requested **${requested}** → applied **${result.applied}**${result.notes.length ? `\n${result.notes.join("; ")}` : ""}`,
    c,
    {
      message: m,
      rule: NAMES[key],
      result: { ...result, requested },
      strikeCount,
      caseId,
    },
  );
  try {
    recordModerationLog(
      m.guild.id,
      m.author.id,
      `AUTOMOD ${NAMES[key]}`,
      "Automod",
      `${reason}; requested ${requested}, applied ${result.applied}`,
      {
        action: ({
          warn: "Warn",
          mute: "Mute",
          timeout: "Mute",
          kick: "Kick",
          ban: "Ban",
        })[String(result.applied).toLowerCase()],
        userTag: m.author.tag || m.author.username,
      },
    );
  } catch (error) {
    E(error);
  }
  return { ...result, requested, strikeCount, caseId };
}

// ---------- Warn Heat ----------
async function addWarn(m, c) {
  const h = c.warnHeat,
    now = Date.now();
  const warnGuild = getWarnStore();
  warnGuild[m.guild.id] ||= {};
  const list = (warnGuild[m.guild.id][m.author.id] || [])
    .map(normalizeWarningEntry)
    .filter(Boolean);
  list.push({
    time: now,
    moderatorId: null,
    reason: "AutoMod warning",
    source: "automod",
    heatConsumed: false,
  });
  warnGuild[m.guild.id][m.author.id] = list;
  c.warns = warnGuild[m.guild.id];
  saveWarnStore();
  const pending = list.filter(
    (entry) => now - entry.time < 864e5 && !entry.heatConsumed,
  );
  if (!h.enabled || pending.length < h.threshold) return null;
  for (const entry of pending) entry.heatConsumed = true;
  saveWarnStore();
  const reason = `Warn Heat: ${h.threshold} warnings`;
  if (h.dmUser)
    await m.author
      .send(`🔥 **${m.guild.name}**: ${reason}. Action: ${h.action}.`)
      .catch(() => {});
  const actionResult = await act(m.member, h.action, h.muteDuration, reason);
  recordModerationLog(
    m.guild.id,
    m.author.id,
    "WARN HEAT",
    "Automod",
    reason,
    {
      action: ({
        warn: "Warn",
        mute: "Mute",
        timeout: "Mute",
        kick: "Kick",
        ban: "Ban",
      })[String(actionResult.applied).toLowerCase()],
      userTag: m.author.tag || m.author.username,
    },
  );
  await log(
    m.guild,
    h,
    "🔥 Warn Heat",
    `User: ${m.author} (\`${m.author.id}\`)\nRequested: **${h.action}** → applied **${actionResult.applied}** (${h.muteDuration})${actionResult.notes.length ? `\n${actionResult.notes.join("; ")}` : ""}`,
    c,
  );
  return actionResult.ok ? actionResult.applied : "warn";
}

function recordWarn(guildId, userId, moderatorId, reason) {
  const guildKey = String(guildId || "");
  const userKey = String(userId || "");
  if (!guildKey || !userKey)
    throw new TypeError("guildId and userId are required to record a warning");
  const store = getWarnStore();
  store[guildKey] ||= {};
  const warnings = (store[guildKey][userKey] ||= []);
  warnings.push({
    time: Date.now(),
    moderatorId: moderatorId ? String(moderatorId) : null,
    reason: String(reason || "No reason provided"),
    source: "manual",
    heatConsumed: false,
  });
  saveWarnStore();
  try {
    Promise.resolve(
      recordModerationLog(guildKey, userKey, "WARN", moderatorId, reason, {
        action: "Warn",
        userTag:
          runtimeClient?.guilds?.cache
            ?.get(guildKey)
            ?.members?.cache?.get(userKey)?.user?.tag || userKey,
      }),
    ).catch(E);
  } catch (error) {
    E(error);
  }
  return warnings.length;
}

function getWarnings(guildId, userId) {
  const entries = getWarnStore()?.[String(guildId)]?.[String(userId)];
  return Array.isArray(entries)
    ? entries
        .map(normalizeWarningEntry)
        .filter(Boolean)
        .map((entry) => ({ ...entry }))
    : [];
}

function clearWarnings(guildId, userId) {
  const store = getWarnStore();
  const guild = store[String(guildId)];
  if (!guild || !Array.isArray(guild[String(userId)])) return 0;
  const count = guild[String(userId)].length;
  delete guild[String(userId)];
  if (Object.keys(guild).length === 0) delete store[String(guildId)];
  saveWarnStore();
  return count;
}

function addStrike(guildId, userId, points, config) {
  const key = `${guildId}:${userId}`;
  const now = Date.now();
  const decayMs = Math.max(1, Number(config.decayHours) || 24) * 3600000;
  const current = (strikeMap.get(key) || []).filter(
    (entry) => now - entry.at < decayMs,
  );
  current.push({ at: now, points: Math.max(1, Number(points) || 1) });
  if (current.length > 1000) current.splice(0, current.length - 1000);
  setBoundedMap(strikeMap, key, current);
  return current.reduce((total, entry) => total + entry.points, 0);
}

// ---------- Join protection: Anti Raid + New Account ----------
const joinMap = new Map();
const raidUntil = new Map();
const lockdownTimers = new Map();
const lockdownFile = (guildId) =>
  path.join(DATA_DIR, `lockdown-${guildId}.json`);
const RAID_STATE_FILE = path.join(DATA_DIR, "raid-state.json");
function persistRaidState() {
  const joins = {};
  const now = Date.now();
  for (const [guildId, events] of joinMap) {
    const active = events
      .filter((event) => now - event.t < 60 * 60 * 1000)
      .slice(-100);
    if (active.length) joins[guildId] = active;
  }
  const activeRaids = Object.fromEntries(
    [...raidUntil].filter(([, until]) => until > now),
  );
  atomicWrite(RAID_STATE_FILE, { joins, raidUntil: activeRaids });
}
function restoreRaidState() {
  const saved = readJSON(RAID_STATE_FILE, {});
  const now = Date.now();
  for (const [guildId, events] of Object.entries(saved.joins || {})) {
    if (!Array.isArray(events)) continue;
    const active = events
      .filter(
        (event) =>
          event && Number.isFinite(event.t) && now - event.t < 60 * 60 * 1000,
      )
      .slice(-100);
    if (active.length) setBoundedMap(joinMap, guildId, active);
  }
  for (const [guildId, until] of Object.entries(saved.raidUntil || {})) {
    if (Number.isFinite(until) && until > now)
      setBoundedMap(raidUntil, guildId, until);
  }
}
restoreRaidState();
const permissionState = (overwrite, flag) =>
  overwrite?.allow?.has(flag)
    ? "allow"
    : overwrite?.deny?.has(flag)
      ? "deny"
      : "neutral";
const stateValue = (state) =>
  state === "allow" ? true : state === "deny" ? false : null;
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
async function lockdown(guild, on, options = {}) {
  const file = lockdownFile(guild.id);
  const bot = guild.members.me;
  const summary = { locked: 0, restored: 0, failed: 0, skipped: 0 };
  if (on) {
    let saved = readJSON(file, null);
    if (saved && saved.channels && Object.keys(saved.channels).length) {
      if (saved.unlockAt && saved.unlockAt <= Date.now())
        return lockdown(guild, false);
      summary.skipped = Object.keys(saved.channels).length;
      return summary;
    }
    saved = {
      guildId: guild.id,
      createdAt: Date.now(),
      unlockAt: null,
      channels: {},
    };
    const candidates = [...guild.channels.cache.values()].filter(
      (channel) => channel && channel.permissionOverwrites,
    );
    for (const channel of candidates) {
      const textCapable = [
        ChannelType.GuildText,
        ChannelType.GuildAnnouncement,
        ChannelType.GuildForum,
        ChannelType.GuildMedia,
      ].includes(channel.type);
      const voiceCapable = [
        ChannelType.GuildVoice,
        ChannelType.GuildStageVoice,
      ].includes(channel.type);
      const flags = [];
      if (textCapable)
        flags.push(["sendMessages", PermissionFlagsBits.SendMessages]);
      if (voiceCapable) flags.push(["connect", PermissionFlagsBits.Connect]);
      if (!flags.length) continue;
      const overwrite = channel.permissionOverwrites.cache.get(guild.id);
      const current = {};
      const change = {};
      for (const [key, permission] of flags) {
        const effective = channel
          .permissionsFor?.(guild.roles.everyone)
          ?.has(permission);
        const state = permissionState(overwrite, permission);
        if (effective === false || state === "deny") continue;
        current[key] = state;
        change[key === "sendMessages" ? "SendMessages" : "Connect"] = false;
      }
      if (!Object.keys(change).length) {
        summary.skipped++;
        continue;
      }
      saved.channels[channel.id] = current;
    }
    saved.unlockAt =
      options.minutes > 0 ? Date.now() + options.minutes * 60000 : null;
    atomicWrite(file, saved);
    const entries = Object.entries(saved.channels);
    for (let i = 0; i < entries.length; i++) {
      const [channelId, previous] = entries[i];
      const channel = guild.channels.cache.get(channelId);
      if (
        !channel ||
        !bot?.permissions.has(PermissionFlagsBits.ManageChannels) ||
        channel.manageable === false
      ) {
        summary.failed++;
      } else {
        const overwrite = channel.permissionOverwrites.cache.get(guild.id);
        const change = {};
        if (
          Object.prototype.hasOwnProperty.call(previous, "sendMessages") &&
          permissionState(overwrite, PermissionFlagsBits.SendMessages) !==
            "deny"
        )
          change.SendMessages = false;
        if (
          Object.prototype.hasOwnProperty.call(previous, "connect") &&
          permissionState(overwrite, PermissionFlagsBits.Connect) !== "deny"
        )
          change.Connect = false;
        if (!Object.keys(change).length) summary.skipped++;
        else {
          try {
            await channel.permissionOverwrites.edit(guild.id, change, {
              reason: "Automod lockdown",
            });
            summary.locked++;
          } catch (error) {
            summary.failed++;
            delete saved.channels[channelId];
            E(error);
          }
        }
      }
      if ((i + 1) % 5 === 0) await sleep(250);
    }
    if (!Object.keys(saved.channels).length) {
      try {
        fs.unlinkSync(file);
      } catch (_) {
        /* no saved changes remain */
      }
    } else atomicWrite(file, saved);
    if (saved.unlockAt && Object.keys(saved.channels).length)
      scheduleAutoUnlock(guild, saved.unlockAt);
    return summary;
  }

  const saved = readJSON(file, null);
  if (!saved || !saved.channels) return summary;
  if (lockdownTimers.has(guild.id)) clearTimeout(lockdownTimers.get(guild.id));
  lockdownTimers.delete(guild.id);
  const entries = Object.entries(saved.channels);
  for (let i = 0; i < entries.length; i++) {
    const [channelId, previous] = entries[i];
    const channel =
      guild.channels.cache.get(channelId) ||
      (await guild.channels.fetch(channelId).catch(() => null));
    if (
      !channel ||
      !bot?.permissions.has(PermissionFlagsBits.ManageChannels) ||
      channel.manageable === false
    ) {
      summary.failed++;
    } else {
      const restore = {};
      if (Object.prototype.hasOwnProperty.call(previous, "sendMessages"))
        restore.SendMessages = stateValue(previous.sendMessages);
      if (Object.prototype.hasOwnProperty.call(previous, "connect"))
        restore.Connect = stateValue(previous.connect);
      try {
        await channel.permissionOverwrites.edit(guild.id, restore, {
          reason: "Automod lockdown restore",
        });
        summary.restored++;
      } catch (error) {
        summary.failed++;
        E(error);
      }
    }
    if ((i + 1) % 5 === 0) await sleep(250);
  }
  if (summary.failed) {
    for (const [channelId] of entries)
      if (!guild.channels.cache.has(channelId))
        delete saved.channels[channelId];
    saved.unlockAt = Object.keys(saved.channels).length
      ? Date.now() + 60000
      : null;
    atomicWrite(file, saved);
    if (saved.unlockAt) scheduleAutoUnlock(guild, saved.unlockAt);
  } else {
    try {
      fs.unlinkSync(file);
    } catch (error) {
      E(error);
    }
  }
  return summary;
}
function scheduleAutoUnlock(guild, timestamp) {
  if (!timestamp || !guild) return;
  const existing = lockdownTimers.get(guild.id);
  if (existing) clearTimeout(existing);
  const timer = setTimeout(
    async () => {
      lockdownTimers.delete(guild.id);
      try {
        const result = await lockdown(guild, false);
        console.log(
          `[automod] Auto-unlock ${guild.id}: restored=${result.restored}, failed=${result.failed}`,
        );
      } catch (error) {
        E(error);
      }
    },
    Math.max(0, timestamp - Date.now()),
  );
  if (timer.unref) timer.unref();
  lockdownTimers.set(guild.id, timer);
}
async function handleJoin(member) {
  try {
    if (member.user.bot) return;
    const g = member.guild,
      c = cfg(g.id);
    if (c.global.enabled === false) return;

    const na = c.rules.newAccount;
    if (na.enabled) {
      const days = (Date.now() - member.user.createdTimestamp) / 864e5;
      if (days < na.threshold) {
        const reason = `Automod: account ${days.toFixed(1)} din purana (min ${na.threshold})`;
        const actionPromise = act(member, na.action, na.muteDuration, reason);
        let noticeMessage = null;
        const noticeAction = na.action;
        const noticePromise = sendViolationNotice({}, "newAccount", na, {
          guild: g,
          channel: g.systemChannel,
          author: member.user,
          action: noticeAction,
          duration: na.muteDuration,
          metrics: { reasonSuffix: `${days.toFixed(1)}d/${na.threshold}d` },
          onSent: (sent) => {
            noticeMessage = sent;
          },
        });
        const [actionResult] = await Promise.all([
          actionPromise,
          noticePromise,
        ]);
        const actualNoticeAction = actionResult.ok
          ? actionResult.applied
          : "no action";
        if (noticeMessage && actualNoticeAction !== noticeAction)
          updateNoticeAction(noticeMessage, actualNoticeAction);
        if (na.dmUser)
          await member.send(`⚠️ **${g.name}**: ${reason}.`).catch(() => {});
        recordModerationLog(
          g.id,
          member.id,
          "AUTOMOD New Account",
          "Automod",
          reason,
        );
        await log(
          g,
          na,
          "🆕 New Account Filter",
          `User: ${member} (${member.id})\nAge: ${days.toFixed(1)} days\nRequested: **${na.action}** → Applied: **${actionResult.applied}**${actionResult.notes.length ? `\n${actionResult.notes.join("; ")}` : ""}`,
          c,
        );
      }
    }

    const rr = c.rules.antiRaid;
    if (!rr.enabled) return;
    const now = Date.now();
    const arr = (joinMap.get(g.id) || []).filter(
      (j) => now - j.t < rr.windowSec * 1000,
    );
    arr.push({ id: member.id, t: now });
    setBoundedMap(joinMap, g.id, arr);
    const inRaid = now < (raidUntil.get(g.id) || 0);
    let raidResults = [];
    persistRaidState();
    if (!inRaid && arr.length < rr.threshold) return;

    let targets = [member.id];
    if (!inRaid) {
      setBoundedMap(raidUntil, g.id, now + 60000);
      persistRaidState();
      targets = arr.map((j) => j.id);
    }
    const noticeMessages = new Map();
    const raidNotices = targets
      .map((id) => {
        const target = g.members.cache.get(id);
        if (!target) return null;
        const noticeAction = rr.action === "alert" ? "alert only" : rr.action;
        return sendViolationNotice({}, "antiRaid", rr, {
          guild: g,
          channel: g.systemChannel,
          author: target.user,
          action: noticeAction,
          duration: rr.muteDuration,
          metrics: {
            count: arr.length,
            limit: rr.threshold,
            unit: ` joins in ${rr.windowSec}s`,
          },
          onSent: (sent) => noticeMessages.set(id, sent),
        });
      })
      .filter(Boolean);
    if (!inRaid && rr.action === "lockdown") {
      rr.lockdownResult = await lockdown(g, true, {
        minutes: Number(c.raid.lockdownMinutes) || 0,
      });
    }
    if (rr.action === "kick" || rr.action === "ban")
      for (const id of targets) {
        const mem = g.members.cache.get(id);
        if (mem) {
          const result = await act(
            mem,
            rr.action,
            rr.muteDuration,
            "Automod: Anti Raid",
          );
          raidResults.push({ id, ...result });
        }
      }
    await Promise.all(raidNotices);
    for (const id of targets) {
      const notice = noticeMessages.get(id);
      if (!notice) continue;
      const result = raidResults.find((entry) => entry.id === id);
      const actualNoticeAction = result
        ? result.ok
          ? result.applied
          : "no action"
        : rr.action === "alert"
          ? "alert only"
          : rr.action === "lockdown" && !rr.lockdownResult?.locked
            ? "no action"
            : rr.action;
      const assumedAction = rr.action === "alert" ? "alert only" : rr.action;
      if (actualNoticeAction !== assumedAction)
        updateNoticeAction(notice, actualNoticeAction);
    }
    if (!inRaid) {
      const applied = rr.lockdownResult
        ? `${rr.lockdownResult.locked} locked / ${rr.lockdownResult.failed} failed / ${rr.lockdownResult.skipped} skipped`
        : raidResults.length
          ? `${raidResults.filter((item) => item.ok).length} ${rr.action} applied / ${raidResults.filter((item) => !item.ok).length} failed`
          : rr.action;
      const failures = raidResults
        .filter((item) => !item.ok)
        .map(
          (item) => `<@${item.id}>: ${item.applied} (${item.notes.join("; ")})`,
        );
      await log(
        g,
        rr,
        "🚨 RAID DETECTED",
        `**${arr.length}** joins in ${rr.windowSec}s\nRequested: **${rr.action}** → Applied: **${applied}**${failures.length ? `\n${failures.join("\n").slice(0, 900)}` : ""}${rr.action === "lockdown" ? `\nAuto-unlock: ${c.raid.lockdownMinutes ? `${c.raid.lockdownMinutes} minutes` : "disabled"}; use \`~automod unlock\` to restore access early.` : ""}`,
        c,
      );
      recordModerationLog(
        g.id,
        "raid",
        "AUTOMOD RAID",
        "Automod",
        `${arr.length} joins/${rr.windowSec}s; requested ${rr.action}; applied ${applied}`,
      );
    }
  } catch (e) {
    E(e);
  }
}

// ---------- AntiPing Protection System ----------
function buildAntiPingGuideEmbed() {
  return new EmbedBuilder()
    .setColor(0xf05a28)
    .setTitle("AntiPing Command Guide")
    .setDescription(
      [
        "Prevent unauthorized mentions of protected users or roles in your server.",
        "",
        "**Target Management**",
        "`antiping add <target>` - Protect a user or role from being pinged",
        "`antiping remove <target>` - Remove ping protection for a target",
        "`antiping list` - View all protected users and roles",
        "",
        "**Bypass Management**",
        "`antiping bypass add <actor> [target]` - Add a global or specific bypass",
        "`antiping bypass remove <actor> [target]` - Remove a global or specific bypass",
        "`antiping bypass list` - View all configured bypasses",
      ].join("\n"),
    )
    .setFooter({ text: "AntiPing Protection System" });
}

function formatAntiPingTarget(target) {
  return target.type === "role" ? `<@&${target.id}>` : `<@${target.id}>`;
}

async function resolveAntiPingEntity(guild, raw) {
  if (!raw) return null;
  const text = String(raw).trim();
  const roleMatch = /^<@&(\d{15,22})>$/.exec(text);
  if (roleMatch) {
    return { type: "role", id: roleMatch[1] };
  }
  const userMatch = /^<@!?(\d{15,22})>$/.exec(text);
  if (userMatch) {
    return { type: "user", id: userMatch[1] };
  }
  if (/^\d{15,22}$/.test(text)) {
    if (guild.roles.cache.has(text)) return { type: "role", id: text };
    const member =
      guild.members.cache.get(text) ||
      (await guild.members.fetch(text).catch(() => null));
    if (member) return { type: "user", id: text };
    const user = await guild.client?.users?.fetch(text).catch(() => null);
    if (user) return { type: "user", id: text };
    return null;
  }
  const lower = text.toLowerCase();
  const roleByName = guild.roles.cache.find(
    (r) => r.name.toLowerCase() === lower,
  );
  if (roleByName) return { type: "role", id: roleByName.id };
  const memberByName = guild.members.cache.find(
    (m) =>
      m.user.username.toLowerCase() === lower ||
      m.displayName.toLowerCase() === lower,
  );
  if (memberByName) return { type: "user", id: memberByName.id };
  return null;
}

function isAntiPingBypassed(message, target, config) {
  if (shouldSkipAdminBypass(message, config)) return true;
  if (target.type === "user" && message.author.id === target.id) return true;
  const bypasses = config.antiPing?.bypasses || [];
  return bypasses.some((b) => {
    const actorMatches =
      b.actorType === "user"
        ? message.author.id === b.actorId
        : Boolean(message.member?.roles?.cache?.has(b.actorId));
    if (!actorMatches) return false;
    if (b.targetType === "all") return true;
    return b.targetType === target.type && b.targetId === target.id;
  });
}

function canManageAntiPing(message) {
  if (!message.guild || !message.member) return false;
  if (message.author.id === message.guild.ownerId) return true;
  return Boolean(
    message.member.permissions?.has(PermissionFlagsBits.ManageGuild) ||
    message.member.permissions?.has(PermissionFlagsBits.Administrator),
  );
}

async function handleAntiPingCommand(message, config, args) {
  const sub = String(args[0] || "help").toLowerCase();
  if (sub === "help" || sub === "guide") {
    return message.reply({ embeds: [buildAntiPingGuideEmbed()] });
  }

  config.antiPing ||= { targets: [], bypasses: [] };
  const ap = config.antiPing;

  if (sub === "list") {
    if (!ap.targets.length) {
      return message.reply(
        "No protected users or roles configured. Use `antiping add <target>`.",
      );
    }
    const users = ap.targets
      .filter((t) => t.type === "user")
      .map((t) => `• <@${t.id}> (\`${t.id}\`)`);
    const roles = ap.targets
      .filter((t) => t.type === "role")
      .map((t) => `• <@&${t.id}> (\`${t.id}\`)`);
    const embed = new EmbedBuilder()
      .setColor(0xf05a28)
      .setTitle("Protected AntiPing Targets")
      .setDescription(
        [
          users.length ? `\n**Users**\n${users.join("\n")}` : "",
          roles.length ? `\n**Roles**\n${roles.join("\n")}` : "",
        ]
          .filter(Boolean)
          .join("\n")
          .trim(),
      )
      .setFooter({ text: "AntiPing Protection System" });
    return message.reply({ embeds: [embed] });
  }

  if (sub === "bypass") {
    const action = String(args[1] || "list").toLowerCase();
    if (action === "list") {
      if (!ap.bypasses.length) {
        return message.reply(
          "No AntiPing bypasses configured. Use `antiping bypass add <actor> [target]`.",
        );
      }
      const lines = ap.bypasses.map((b) => {
        const actor =
          b.actorType === "role" ? `<@&${b.actorId}>` : `<@${b.actorId}>`;
        const scope =
          b.targetType === "all"
            ? "**Global** (all targets)"
            : formatAntiPingTarget({ type: b.targetType, id: b.targetId });
        return `• ${actor} → ${scope}`;
      });
      const embed = new EmbedBuilder()
        .setColor(0xf05a28)
        .setTitle("AntiPing Bypasses")
        .setDescription(lines.join("\n"))
        .setFooter({ text: "AntiPing Protection System" });
      return message.reply({ embeds: [embed] });
    }

    if (!canManageAntiPing(message)) {
      return message.reply(
        "You need **Manage Server** to change AntiPing settings.",
      );
    }

    if (action === "add" || action === "remove") {
      const actor = await resolveAntiPingEntity(message.guild, args[2]);
      if (!actor) {
        return message.reply(
          `Usage: \`antiping bypass ${action} <@user|@role|ID> [target]\``,
        );
      }
      let targetType = "all";
      let targetId = null;
      if (args[3]) {
        const target = await resolveAntiPingEntity(message.guild, args[3]);
        if (!target) {
          return message.reply("Could not find that target user or role.");
        }
        targetType = target.type;
        targetId = target.id;
      }
      const idx = ap.bypasses.findIndex(
        (b) =>
          b.actorType === actor.type &&
          b.actorId === actor.id &&
          b.targetType === targetType &&
          (b.targetId || null) === targetId,
      );
      if (action === "add") {
        if (idx !== -1)
          return message.reply("That bypass is already configured.");
        ap.bypasses.push({
          actorType: actor.type,
          actorId: actor.id,
          targetType,
          targetId,
        });
        save();
        const scopeText =
          targetType === "all"
            ? "**all targets**"
            : formatAntiPingTarget({ type: targetType, id: targetId });
        return message.reply(
          `✅ Added AntiPing bypass for ${formatAntiPingTarget(actor)} on ${scopeText}.`,
        );
      } else {
        if (idx === -1) return message.reply("That bypass was not found.");
        ap.bypasses.splice(idx, 1);
        save();
        return message.reply(
          `✅ Removed AntiPing bypass for ${formatAntiPingTarget(actor)}.`,
        );
      }
    }

    return message.reply({ embeds: [buildAntiPingGuideEmbed()] });
  }

  if (!canManageAntiPing(message)) {
    return message.reply(
      "You need **Manage Server** to change AntiPing settings.",
    );
  }

  if (sub === "add") {
    const target = await resolveAntiPingEntity(message.guild, args[1]);
    if (!target) {
      return message.reply("Usage: `antiping add <@user|@role|ID>`");
    }
    if (ap.targets.some((t) => t.type === target.type && t.id === target.id)) {
      return message.reply(
        `${formatAntiPingTarget(target)} is already protected.`,
      );
    }
    ap.targets.push(target);
    save();
    return message.reply(
      `✅ ${formatAntiPingTarget(target)} is now protected by AntiPing.`,
    );
  }

  if (sub === "remove" || sub === "rm" || sub === "delete") {
    const target = await resolveAntiPingEntity(message.guild, args[1]);
    if (!target) {
      return message.reply("Usage: `antiping remove <@user|@role|ID>`");
    }
    const idx = ap.targets.findIndex(
      (t) => t.type === target.type && t.id === target.id,
    );
    if (idx === -1) {
      return message.reply(
        `${formatAntiPingTarget(target)} is not in the AntiPing list.`,
      );
    }
    ap.targets.splice(idx, 1);
    save();
    return message.reply(
      `✅ Removed AntiPing protection for ${formatAntiPingTarget(target)}.`,
    );
  }

  return message.reply({ embeds: [buildAntiPingGuideEmbed()] });
}

async function checkAntiPing(message, config) {
  if (
    !message.guild ||
    !message.author ||
    message.author.bot ||
    message.webhookId
  )
    return false;
  const targets = config?.antiPing?.targets;
  if (!Array.isArray(targets) || !targets.length) return false;

  const mentionedUsers = message.mentions?.users;
  const mentionedRoles = message.mentions?.roles;
  if (!mentionedUsers?.size && !mentionedRoles?.size) return false;

  const hit = targets.find((t) => {
    const isMentioned =
      t.type === "user" ? mentionedUsers?.has(t.id) : mentionedRoles?.has(t.id);
    if (!isMentioned) return false;
    return !isAntiPingBypassed(message, t, config);
  });

  if (!hit) return false;

  const botMember = message.guild.members?.me;
  const perms = botMember && message.channel?.permissionsFor?.(botMember);
  if (perms?.has(PermissionFlagsBits.ManageMessages)) {
    await message.delete().catch(() => {});
  }
  const notice = new EmbedBuilder()
    .setColor(0xf05a28)
    .setTitle("AntiPing Protection")
    .setDescription(
      `<@${message.author.id}>, you are not allowed to ping ${formatAntiPingTarget(hit)}.`,
    )
    .setFooter({ text: "AntiPing Protection System" })
    .setTimestamp();

  const sent = await message.channel
    .send({
      content: `<@${message.author.id}>`,
      embeds: [notice],
      allowedMentions: { parse: [], users: [message.author.id] },
    })
    .catch(() => null);
  if (sent) {
    const t = setTimeout(
      () => sent.delete().catch(() => {}),
      NOTICE_DELETE_AFTER_MS,
    );
    if (t.unref) t.unref();
  }
  return true;
}

function createDashboardSetupMessage(guild) {
  const embed = new EmbedBuilder()
    .setColor(0x5865f2)
    .setTitle(`AutoMod Commands — ${guild.name}`)
    .setDescription(
      [
        "`~automod enable|disable` — turn protection on/off",
        "`~automod status` — show active rules",
        "`~automod ignoreadmins on|off` — bypass or moderate admins and owner",
        "`~automod preset light|balanced|strict` — choose a preset",
        "`~automod rule <name> on|off` — toggle one rule",
        "`~automod action <name> warn|delete|timeout|kick|ban`",
        "`~automod threshold <name> <number>`",
        "`~automod warning <name> <text|off>`",
        "`~automod logging <name> on|off`",
        "`~automod logchannel #channel|off`",
        "`~automod ignore channel|role add|remove <target>`",
        "`~automod warnheat on|off|status|threshold <n>|action timeout|kick|ban|duration <10m>`",
        "`~automod noticetime <seconds|0>` — auto-delete AutoMod notices (0 = keep)",
        "`~automod debug on|off` — console debug logs",
        "`~automod ruleignore <name> add|remove channel|role <target>`",
        "`~automod bypass <rule> add|remove user|role|channel <target>`",
        "`~automod lockdown [minutes]` / `~automod unlock`",
        "`~automod warn @user <reason>` / `~automod warnings @user`",
        "`~automod clearwarnings @user`",
        "`~antiping` — manage protected users/roles & bypasses",
      ].join("\n"),
    );
  return { embeds: [embed] };
}

async function command(message, _config, args) {
  if (!message.guild || !message.member) return false;
  const permissions = message.member.permissions;
  const isGuildOwner = message.author.id === message.guild.ownerId;
  if (
    !isGuildOwner &&
    !permissions?.has(PermissionFlagsBits.ManageGuild) &&
    !permissions?.has(PermissionFlagsBits.Administrator)
  ) {
    return message.reply(
      "You need **Manage Server** to change AutoMod settings.",
    );
  }

  const config = cfg(message.guild.id);
  const subcommand = String(args[0] || "help").toLowerCase();
  const reply = (content) => message.reply(content);

  try {
    if (subcommand === "enable" || subcommand === "on") {
      config.global.enabled = true;
      save();
      return reply("✅ AutoMod protection is enabled.");
    }
    if (subcommand === "disable" || subcommand === "off") {
      config.global.enabled = false;
      save();
      return reply("⏸️ AutoMod protection is disabled.");
    }
    if (subcommand === "status") {
      const enabledRules = Object.entries(config.rules)
        .filter(([, settings]) => settings.enabled)
        .map(([key]) => NAMES[key] || key);
      return reply(
        [
          `AutoMod: **${config.global.enabled ? "Enabled" : "Disabled"}**`,
          `Admin/owner bypass: **${config.global.ignoreAdmins ? "On" : "Off"}**`,
          `Enabled rules: ${enabledRules.length ? enabledRules.join(", ") : "none"}`,
          `Log channel: ${config.global.logChannel || "off"}`,
          `Warn Heat: **${config.warnHeat.enabled ? "On" : "Off"}** (${config.warnHeat.threshold} warnings in 24h → ${config.warnHeat.action}, ${config.warnHeat.muteDuration})`,
          `Notice auto-delete: ${config.global.deleteWarnAfter ? config.global.deleteWarnAfter + "s" : "off"}`,
        ].join("\n"),
      );
    }
    if (subcommand === "ignoreadmins" || subcommand === "adminbypass") {
      const enabled = parseOnOff(args[1]);
      if (enabled === null) {
        return reply("Use `~automod ignoreadmins on|off`.");
      }
      config.global.ignoreAdmins = enabled;
      save();
      return reply(
        enabled
          ? "✅ Administrators and the server owner will be ignored by AutoMod."
          : "⚠️ AutoMod will now apply to administrators and the server owner too.",
      );
    }
    if (subcommand === "warnheat" || subcommand === "heat") {
      const heat = config.warnHeat;
      const option = String(args[1] || "status").toLowerCase();
      // The dashboard keeps a copy under rules.warnHeat; keep both in sync.
      const setHeat = (patch) => {
        Object.assign(heat, patch);
        if (config.rules.warnHeat && typeof config.rules.warnHeat === "object")
          Object.assign(config.rules.warnHeat, patch);
        save();
      };
      const usage =
        "Use `~automod warnheat on|off|status|threshold <1-50>|action timeout|kick|ban|duration <10m>|logging on|off`.";
      if (option === "status") {
        return reply(
          `🔥 Warn Heat: **${heat.enabled ? "On" : "Off"}** — ${heat.threshold} warnings in 24h → **${heat.action}** (${heat.muteDuration}). Logging: ${heat.sendLog ? "on" : "off"}.`,
        );
      }
      const toggle = parseOnOff(option);
      if (toggle !== null) {
        setHeat({ enabled: toggle });
        return reply(`✅ Warn Heat **${toggle ? "enabled" : "disabled"}**.`);
      }
      if (option === "threshold") {
        const value = String(args[2] ?? "");
        if (!/^\d+$/.test(value) || Number(value) < 1 || Number(value) > 50)
          return reply("Warn Heat threshold must be a number from 1 to 50.");
        setHeat({ threshold: Number(value) });
        return reply(`✅ Warn Heat threshold set to **${value}**.`);
      }
      if (option === "action") {
        const action = String(args[2] || "").toLowerCase();
        if (!["timeout", "kick", "ban"].includes(action))
          return reply("Warn Heat action must be timeout, kick or ban.");
        setHeat({ action });
        return reply(`✅ Warn Heat action set to **${action}**.`);
      }
      if (option === "duration") {
        const duration = String(args[2] || "");
        if (!validDuration(duration))
          return reply(
            "Use a duration like `10m`, `2h`, or `1d` (maximum 28 days).",
          );
        setHeat({ muteDuration: duration, duration });
        return reply(`✅ Warn Heat timeout duration set to **${duration}**.`);
      }
      if (option === "logging") {
        const enabled = parseOnOff(args[2]);
        if (enabled === null) return reply(usage);
        setHeat({ sendLog: enabled });
        return reply(
          `✅ Warn Heat logging ${enabled ? "enabled" : "disabled"}.`,
        );
      }
      return reply(usage);
    }
    if (subcommand === "noticetime" || subcommand === "deletewarn") {
      const value = String(args[1] ?? "");
      if (!/^\d+$/.test(value) || Number(value) > 300)
        return reply(
          "Use `~automod noticetime <0-300>` (seconds, 0 = never delete).",
        );
      config.global.deleteWarnAfter = Number(value);
      save();
      return reply(
        Number(value)
          ? `✅ AutoMod notices are deleted after **${value}s**.`
          : "✅ AutoMod notices will stay in the channel.",
      );
    }
    if (subcommand === "debug") {
      const enabled = parseOnOff(args[1]);
      if (enabled === null) return reply("Use `~automod debug on|off`.");
      config.global.debug = enabled;
      save();
      return reply(
        `✅ AutoMod debug logs ${enabled ? "enabled" : "disabled"}.`,
      );
    }
    if (subcommand === "preset") {
      const preset = String(args[1] || "").toLowerCase();
      if (!applyPreset(config, preset)) {
        return reply("Use `~automod preset light|balanced|strict`.");
      }
      save();
      return reply(`✅ AutoMod preset **${preset}** applied and enabled.`);
    }
    if (subcommand === "lockdown") {
      if (
        !isGuildOwner &&
        !permissions.has(PermissionFlagsBits.ManageChannels) &&
        !permissions.has(PermissionFlagsBits.Administrator)
      ) {
        return reply("You need **Manage Channels** to start a lockdown.");
      }
      const minutes = args[1] === undefined ? 0 : Number(args[1]);
      if (!Number.isInteger(minutes) || minutes < 0 || minutes > 1440) {
        return reply(
          "Lockdown duration must be from 0 to 1440 minutes; 0 means manual unlock.",
        );
      }
      const result = await lockdown(message.guild, true, { minutes });
      return reply(
        `🔒 Lockdown: ${result.locked} locked, ${result.failed} failed, ${result.skipped} skipped.`,
      );
    }
    if (subcommand === "unlock") {
      if (
        !isGuildOwner &&
        !permissions.has(PermissionFlagsBits.ManageChannels) &&
        !permissions.has(PermissionFlagsBits.Administrator)
      ) {
        return reply("You need **Manage Channels** to end a lockdown.");
      }
      const result = await lockdown(message.guild, false);
      return reply(
        `🔓 Unlock: ${result.restored} restored, ${result.failed} failed.`,
      );
    }
    if (
      subcommand === "warn" ||
      subcommand === "warnings" ||
      subcommand === "clearwarnings"
    ) {
      let target = message.mentions.users.first();
      if (!target) {
        const targetId = String(args[1] || "").replace(/[<@!>]/g, "");
        if (/^\d{15,22}$/.test(targetId)) {
          target =
            message.guild.members.cache.get(targetId)?.user ||
            (await message.guild.members.fetch(targetId).catch(() => null))
              ?.user;
        }
      }
      if (!target) return reply("Mention a server member or provide their ID.");
      if (subcommand === "warn") {
        const reason = args.slice(2).join(" ").trim() || "No reason provided";
        const count = recordWarn(
          message.guild.id,
          target.id,
          message.author.id,
          reason,
        );
        return reply(`⚠️ Warned ${target}; ${count} warning(s) recorded.`);
      }
      if (subcommand === "warnings") {
        const warnings = getWarnings(message.guild.id, target.id);
        return reply(
          warnings.length
            ? warnings
                .slice(-10)
                .map(
                  (entry, index) =>
                    `${index + 1}. <t:${Math.floor(entry.time / 1000)}:R> — ${entry.reason.slice(0, 120)}`,
                )
                .join("\n")
            : `${target} has no warnings.`,
        );
      }
      const cleared = clearWarnings(message.guild.id, target.id);
      return reply(`🧹 Cleared ${cleared} warning(s) for ${target}.`);
    }
    if (
      subcommand === "rule" ||
      subcommand === "action" ||
      subcommand === "threshold" ||
      subcommand === "duration" ||
      subcommand === "warning" ||
      subcommand === "logging"
    ) {
      const ruleKey = resolveRuleName(args[1]);
      if (!ruleKey)
        return reply("Unknown rule. Use `~automod status` or `~automod help`.");
      const settings = config.rules[ruleKey];
      if (subcommand === "rule") {
        const enabled = parseOnOff(args[2]);
        if (enabled === null)
          return reply(`Use \`~automod rule ${ruleKey} on|off\`.`);
        settings.enabled = enabled;
        save();
        return reply(
          `✅ ${NAMES[ruleKey] || ruleKey}: **${enabled ? "enabled" : "disabled"}**.`,
        );
      }
      if (subcommand === "action") {
        const action = String(args[2] || "").toLowerCase();
        if (!validAction(ruleKey, action)) {
          return reply(
            `Invalid action. Allowed: ${actionsFor(ruleKey).join(", ")}.`,
          );
        }
        settings.action = action;
        save();
        return reply(
          `✅ ${NAMES[ruleKey] || ruleKey} action set to **${action}**.`,
        );
      }
      if (subcommand === "threshold") {
        if (!validThreshold(ruleKey, args[2])) {
          return reply(`Threshold is invalid for ${ruleKey}.`);
        }
        settings.threshold = Number(args[2]);
        save();
        return reply(
          `✅ ${NAMES[ruleKey] || ruleKey} threshold set to **${settings.threshold}**.`,
        );
      }
      if (subcommand === "logging") {
        const enabled = parseOnOff(args[2]);
        if (enabled === null)
          return reply(`Use \`~automod logging ${ruleKey} on|off\`.`);
        settings.sendLog = enabled;
        save();
        return reply(
          `✅ ${NAMES[ruleKey] || ruleKey} logging ${enabled ? "enabled" : "disabled"}.`,
        );
      }
      if (subcommand === "warning") {
        const warningMessage = args.slice(2).join(" ").trim();
        settings.warningMessage =
          warningMessage.toLowerCase() === "off"
            ? ""
            : warningMessage.slice(0, 800);
        save();
        return reply(
          `✅ ${NAMES[ruleKey] || ruleKey} warning message ${settings.warningMessage ? "updated" : "cleared"}.`,
        );
      }
      const duration = String(args[2] || "");
      if (!validDuration(duration))
        return reply(
          "Use a duration like `10m`, `2h`, or `1d` (maximum 28 days).",
        );
      settings.muteDuration = duration;
      save();
      return reply(
        `✅ ${NAMES[ruleKey] || ruleKey} timeout duration set to **${duration}**.`,
      );
    }
    if (subcommand === "logchannel") {
      const value = String(args[1] || "").toLowerCase();
      if (value === "off") {
        config.global.logChannel = null;
      } else {
        const channel = findCh(message.guild, args[1]);
        const botMember = message.guild.members.me;
        const channelPermissions =
          botMember && channel?.permissionsFor?.(botMember);
        if (
          !channelPermissions?.has(PermissionFlagsBits.SendMessages) ||
          !channelPermissions?.has(PermissionFlagsBits.EmbedLinks)
        ) {
          return reply(
            "Choose a text channel where the bot has **Send Messages** and **Embed Links**.",
          );
        }
        config.global.logChannel = channel.id;
      }
      save();
      return reply(
        `✅ AutoMod log channel: **${config.global.logChannel || "off"}**.`,
      );
    }
    if (subcommand === "ignore") {
      const [rawKind, rawOperation, targetValue] = args.slice(1);
      const kind = String(rawKind || "").toLowerCase();
      const operation = String(rawOperation || "").toLowerCase();
      const list =
        kind === "channel"
          ? config.global.ignoredChannels
          : kind === "role"
            ? config.global.ignoredRoles
            : null;
      const target =
        kind === "channel"
          ? findCh(message.guild, targetValue)?.id
          : message.guild.roles.cache.get(
              String(targetValue || "").replace(/[<@&>]/g, ""),
            )?.id;
      if (
        !list ||
        !target ||
        !["add", "remove"].includes(String(operation).toLowerCase())
      ) {
        return reply("Use `~automod ignore channel|role add|remove <target>`.");
      }
      const index = list.indexOf(target);
      if (String(operation).toLowerCase() === "add" && index === -1)
        list.push(target);
      if (String(operation).toLowerCase() === "remove" && index !== -1)
        list.splice(index, 1);
      save();
      return reply(`✅ ${kind} ignore list updated.`);
    }
    if (subcommand === "ruleignore") {
      const [rawRule, rawOperation, rawKind, targetValue] = args.slice(1);
      const ruleKey = resolveRuleName(rawRule);
      const operation = String(rawOperation || "").toLowerCase();
      const kind = String(rawKind || "").toLowerCase();
      const target =
        kind === "channel"
          ? findCh(message.guild, targetValue)?.id
          : kind === "role"
            ? message.guild.roles.cache.get(
                String(targetValue || "").replace(/[<@&>]/g, ""),
              )?.id
            : null;
      if (
        !ruleKey ||
        !target ||
        !["add", "remove"].includes(operation) ||
        !["channel", "role"].includes(kind)
      ) {
        return reply(
          "Use `~automod ruleignore <rule> add|remove channel|role <target>`.",
        );
      }
      const list =
        kind === "channel"
          ? config.rules[ruleKey].ignoredChannels
          : config.rules[ruleKey].ignoredRoles;
      const index = list.indexOf(target);
      if (operation === "add" && index === -1) list.push(target);
      if (operation === "remove" && index !== -1) list.splice(index, 1);
      save();
      return reply(
        `✅ ${kind} ignore list updated for **${NAMES[ruleKey] || ruleKey}**.`,
      );
    }
    if (subcommand === "bypass") {
      const [ruleName, rawOperation, rawKind, rawTarget] = args.slice(1);
      const ruleKey = resolveRuleName(ruleName);
      const operation = String(rawOperation || "").toLowerCase();
      const kind = String(rawKind || "").toLowerCase();
      const target = String(rawTarget || "").replace(/[<@#&>]/g, "");
      if (
        !ruleKey ||
        !["add", "remove"].includes(String(operation).toLowerCase()) ||
        !["user", "role", "channel"].includes(String(kind).toLowerCase()) ||
        !/^\d{15,22}$/.test(target)
      ) {
        return reply(
          "Use `~automod bypass <rule> add|remove user|role|channel <ID>`.",
        );
      }
      const list = config.rules[ruleKey].bypass;
      const existing = list.find(
        (entry) => entry.type === kind && String(entry.id) === target,
      );
      if (String(operation).toLowerCase() === "add" && !existing) {
        list.push({ type: kind, id: target, whitelist: [] });
      } else if (String(operation).toLowerCase() === "remove" && existing) {
        list.splice(list.indexOf(existing), 1);
      }
      save();
      return reply(
        `✅ ${kind} bypass updated for **${NAMES[ruleKey] || ruleKey}**.`,
      );
    }
    if (subcommand === "antiping" || subcommand === "ap") {
      return handleAntiPingCommand(message, config, args.slice(1));
    }
    if (subcommand === "help" || subcommand === "setup") {
      return reply(createDashboardSetupMessage(message.guild));
    }
    return reply("Unknown AutoMod command. Use `~automod help`.");
  } catch (error) {
    console.error("[AutoMod] Command update failed:", error);
    return reply("❌ AutoMod setting was not saved. Check the bot logs.");
  }
}
// ---------- Main handler ----------
let warnedIntent = false;
async function handle(m, edited = false, prefixOverride = null) {
  if (!m || !m.guild || !m.author) return false;
  if (m.partial && typeof m.fetch === "function") {
    try {
      m = await m.fetch();
    } catch (error) {
      console.warn(
        "[AutoMod] Could not fetch a partial message; skipping content detectors:",
        error.message,
      );
      return false;
    }
  }
  if (m.author.id === m.client?.user?.id) return false;
  const c = cfg(m.guild.id),
    dbg = (...a) => c.global.debug && console.log("[automod]", ...a);
  if (!edited) {
    const content = String(m.content || "").trimStart();
    for (const prefix of [prefixOverride, "~", getCommandPrefix()].filter(
      (value, index, prefixes) => value && prefixes.indexOf(value) === index,
    )) {
      if (!content.startsWith(prefix)) continue;
      const commandText = content.slice(prefix.length).trimStart();
      const parts = commandText ? commandText.split(/\s+/) : [];
      const name = String(parts[0] || "").toLowerCase();
      if (["automod", "am", "automoderation"].includes(name)) {
        return command(m, c, parts.slice(1));
      }
      if (["antiping", "ap"].includes(name)) {
        await handleAntiPingCommand(m, c, parts.slice(1));
        return true;
      }
    }
  }
  if (c.global.enabled === false) {
    dbg("skip: automod OFF");
    return false;
  }
  const botMessage = Boolean(m.author.bot && !m.webhookId);
  if (
    !String(m.content || "") &&
    !m.attachments?.size &&
    !m.stickers?.size &&
    !warnedIntent
  ) {
    warnedIntent = true;
    console.log(
      "[automod] ⚠ Message content khali hai — Developer Portal mein Message Content Intent enable karke bot restart karein.",
    );
  }
  if (!botMessage && shouldSkipAdminBypass(m, c)) {
    dbg("skip: admin", m.author.tag);
    return false;
  }
  if (isIgnoredChannel(m, c)) {
    dbg("skip: ignored channel");
    return false;
  }
  if (
    m.member?.roles?.cache?.some((r) => c.global.ignoredRoles.includes(r.id))
  ) {
    dbg("skip: ignored role");
    return false;
  }
  if (await checkAntiPing(m, c)) {
    dbg("triggered antiPing");
    return true;
  }
  if (c.rules.ghostPingLog?.enabled) cacheGhostPing(m);

  const keys = m.webhookId
    ? [
        "antiEveryone",
        "antiWebhookSpam",
        "antiPhishing",
        "antiSpoofedLinks",
        "antiDomainImpersonation",
      ]
    : botMessage
      ? ["antiEveryone", "antiBotSpam"]
      : ORDER;
  for (const key of keys) {
    const r = c.rules[key];
    if (!r?.enabled) continue;
    if (
      edited &&
      [
        "antiSpam",
        "antiRepeat",
        "antiDuplicateAcrossChannels",
        "antiDuplicateMessage",
        "antiAttachmentSpam",
        "antiMassAttachment",
        "antiWebhookSpam",
        "antiBotSpam",
      ].includes(key)
    )
      continue;
    if (bypassed(m, r) || isRuleIgnored(m, r)) continue;
    if (typeof D[key] === "function" && D[key](m, r, c, edited)) {
      dbg("triggered", key, "→", r.action);
      await punish(m, key, r, c);
      return true;
    }
  }
  return false;
}

async function handleDelete(message) {
  try {
    if (!message) return;
    if (message.partial && typeof message.fetch === "function") {
      try {
        message = await message.fetch();
      } catch (error) {
        console.warn(
          "[AutoMod] Could not fetch deleted partial message; using cached mention metadata when available:",
          error.message,
        );
      }
    }
    const messageId = message.id && String(message.id);
    const preliminaryGuildId = String(
      message.guildId || message.guild?.id || "",
    );
    let cachedMention = messageId
      ? ghostPingCache.get(`${preliminaryGuildId}:${messageId}`)
      : null;
    if (!cachedMention && messageId) {
      cachedMention =
        [...ghostPingCache.values()].find(
          (entry) => entry.messageId === messageId,
        ) || null;
    }
    const guild =
      message.guild ||
      runtimeClient?.guilds?.cache?.get(
        cachedMention?.guildId || preliminaryGuildId,
      );
    const authorId = String(
      message.author?.id || cachedMention?.authorId || "",
    );
    const author =
      message.author ||
      guild?.members?.cache?.get(authorId)?.user ||
      runtimeClient?.users?.cache?.get(authorId) ||
      (authorId
        ? { id: authorId, bot: false, toString: () => `<@${authorId}>` }
        : null);
    const channel =
      message.channel ||
      guild?.channels?.cache?.get(
        cachedMention?.channelId || message.channelId,
      );
    if (!guild || !author || !channel) return;
    const liveMentions = message.mentions;
    const hasLiveMentions = Boolean(
      liveMentions?.users?.size ||
      liveMentions?.roles?.size ||
      liveMentions?.everyone,
    );
    if (cachedMention && !hasLiveMentions) {
      message = {
        id: messageId || cachedMention.messageId,
        guild,
        guildId: guild.id,
        channel,
        channelId: channel.id,
        author,
        member: message.member || guild.members?.cache?.get(authorId) || null,
        content:
          typeof message.content === "string" && message.content
            ? message.content
            : cachedMention.content,
        mentions: {
          users: { size: cachedMention.userIds.length },
          roles: { size: cachedMention.roleIds.length },
          everyone: cachedMention.everyone,
        },
        url:
          message.url ||
          `https://discord.com/channels/${guild.id}/${channel.id}/${messageId || cachedMention.messageId}`,
      };
    } else {
      message = {
        ...message,
        guild,
        channel,
        author,
        member: message.member || guild.members?.cache?.get(authorId) || null,
      };
    }
    if (messageId) ghostPingCache.delete(`${guild.id}:${messageId}`);
    const c = cfg(message.guild.id);
    if (!c.global.enabled || isIgnoredChannel(message, c)) return;
    if (
      message.member?.roles?.cache?.some((role) =>
        c.global.ignoredRoles.includes(role.id),
      )
    )
      return;
    if (
      c.global.ignoreAdmins &&
      (message.author.id === message.guild.ownerId ||
        message.member?.permissions?.has(PermissionFlagsBits.Administrator))
    )
      return;

    const deletionRule = c.rules.antiExcessiveMessageDeletions;
    if (
      deletionRule?.enabled &&
      !message.author.bot &&
      !bypassed(message, deletionRule) &&
      !isRuleIgnored(message, deletionRule)
    ) {
      const key = `${message.guild.id}:${message.author.id}`;
      const events = recordTimedEvent(
        deletionWindowMap,
        key,
        Math.max(1, Number(deletionRule.windowSec) || 60) * 1000,
        { at: Date.now(), channelId: message.channel?.id },
      );
      if (events.length === Number(deletionRule.threshold || 5)) {
        const caseId =
          `${Date.now().toString(36)}-${crypto.randomBytes(4).toString("hex")}`.toUpperCase();
        const description = `Member ${message.author} had ${events.length} authored messages deleted within ${deletionRule.windowSec || 60} seconds. The deleter is not exposed by Discord's message-delete event, so no user punishment was attempted.`;
        await log(
          message.guild,
          deletionRule,
          "Excessive Message Deletions",
          description,
          c,
        );
        recordModerationLog(
          message.guild.id,
          message.author.id,
          "AUTOMOD Excessive Message Deletions",
          "Automod",
          `${events.length} authored messages deleted within ${deletionRule.windowSec || 60}s; case ${caseId}`,
        );
      }
    }

    if (message.author.bot) return;
    const r = c.rules.ghostPingLog;
    if (
      !r?.enabled ||
      !message.mentions ||
      !(
        message.mentions.users?.size ||
        message.mentions.roles?.size ||
        message.mentions.everyone
      )
    )
      return;
    if (bypassed(message, r) || isRuleIgnored(message, r)) return;
    const details = `User: ${message.author} (\`${message.author.id}\`)\nChannel: ${message.channel}\nDeleted message mentioned ${message.mentions.users?.size || 0} user(s), ${message.mentions.roles?.size || 0} role(s)${message.mentions.everyone ? ", @everyone/@here" : ""}.\nContent: ${(message.content || "—").slice(0, 700)}`;
    void sendViolationNotice(message, "ghostPingLog", r, {
      action: "logged only",
      startedAt: performance.now(),
    });
    await log(message.guild, r, "👻 Ghost ping detected", details, c, {
      message,
      rule: NAMES.ghostPingLog,
      result: { requested: "alert", applied: "logged", ok: true, notes: [] },
      strikeCount: "—",
      caseId:
        `${Date.now().toString(36)}-${crypto.randomBytes(2).toString("hex")}`.toUpperCase(),
    });
  } catch (error) {
    E(error);
  }
}

async function init(client) {
  if (!client) return;
  if (client.__automodInitialized) return;
  client.__automodInitialized = true;
  runtimeClient = client;
  client.on("inviteCreate", (invite) => {
    if (!invite.guild || !invite.code) return;
    const codes = ownInviteCodes.get(invite.guild.id) || new Set();
    codes.add(String(invite.code).toLowerCase());
    if (codes.size > 1000) codes.delete(codes.values().next().value);
    setBoundedMap(ownInviteCodes, invite.guild.id, codes);
  });
  client.on("inviteDelete", (invite) => {
    if (!invite.guild || !invite.code) return;
    const codes = ownInviteCodes.get(invite.guild.id);
    if (codes) codes.delete(String(invite.code).toLowerCase());
  });
  client.on("guildCreate", (guild) => refreshInviteCodes(guild).catch(E));
  client.on("guildDelete", (guild) => ownInviteCodes.delete(guild.id));
  const restore = async () => {
    for (const guild of client.guilds.cache.values()) {
      const state = readJSON(lockdownFile(guild.id), null);
      if (state && state.unlockAt) scheduleAutoUnlock(guild, state.unlockAt);
      await refreshInviteCodes(guild);
    }
    if (!client.__automodInviteRefresh) {
      client.__automodInviteRefresh = setInterval(
        () => {
          for (const guild of client.guilds.cache.values())
            refreshInviteCodes(guild).catch(E);
        },
        5 * 60 * 1000,
      );
      if (client.__automodInviteRefresh.unref)
        client.__automodInviteRefresh.unref();
    }
  };
  if (client.isReady?.()) await restore();
  else client.once("clientReady", () => restore().catch(E));
}

async function runSelfTests() {
  const results = [];
  const add = (name, ok, detail) =>
    results.push({ name, status: ok ? "PASS" : "FAIL", detail });
  try {
    const migrated = normalizeWarningEntry({
      date: 123,
      moderator: "mod-1",
      reason: "legacy",
    });
    const timestamp = normalizeWarningEntry(456);
    const passed =
      migrated?.time === 123 &&
      migrated.moderatorId === "mod-1" &&
      migrated.reason === "legacy" &&
      timestamp?.time === 456;
    add(
      "Legacy warning formats remain readable",
      passed,
      `object record and timestamp compatibility=${passed}`,
    );
  } catch (error) {
    add("Legacy warning formats remain readable", false, error.message);
  }
  try {
    const guildId = `automod-selftest-${process.pid}`;
    const makeChannel = (id, initiallyDenied = false) => {
      const deny = new Set(
        initiallyDenied ? [PermissionFlagsBits.SendMessages] : [],
      );
      const allow = new Set();
      const overwrite = {
        allow: { has: (permission) => allow.has(permission) },
        deny: { has: (permission) => deny.has(permission) },
      };
      return {
        id,
        type: ChannelType.GuildText,
        manageable: true,
        permissionOverwrites: {
          cache: new Map([[guildId, overwrite]]),
          edit: async (_roleId, changes) => {
            for (const [name, value] of Object.entries(changes)) {
              const permission =
                name === "SendMessages"
                  ? PermissionFlagsBits.SendMessages
                  : PermissionFlagsBits.Connect;
              allow.delete(permission);
              deny.delete(permission);
              if (value === true) allow.add(permission);
              if (value === false) deny.add(permission);
            }
            return true;
          },
        },
        permissionsFor: () => ({ has: (permission) => !deny.has(permission) }),
        isDenied: () => deny.has(PermissionFlagsBits.SendMessages),
      };
    };
    const alreadyReadOnly = makeChannel("readonly", true);
    const writable = makeChannel("writable");
    const guild = {
      id: guildId,
      roles: { everyone: { id: guildId } },
      members: { me: { permissions: { has: () => true } } },
      channels: {
        cache: new Map([
          [alreadyReadOnly.id, alreadyReadOnly],
          [writable.id, writable],
        ]),
        fetch: async (id) => guild.channels.cache.get(id),
      },
    };
    const locked = await lockdown(guild, true);
    const unlocked = await lockdown(guild, false);
    add(
      "Lockdown restores initially denied channels",
      locked.locked === 1 &&
        unlocked.restored === 1 &&
        alreadyReadOnly.isDenied() &&
        !writable.isDenied(),
      `locked=${locked.locked}; restored=${unlocked.restored}; originally denied still denied=${alreadyReadOnly.isDenied()}; writable restored=${!writable.isDenied()}`,
    );
    try {
      fs.unlinkSync(lockdownFile(guildId));
    } catch (_) {
      /* test cleanup */
    }
  } catch (error) {
    add("Lockdown restores initially denied channels", false, error.message);
  }
  try {
    const valid =
      validThreshold("antiSpam", 5) &&
      !validThreshold("antiSpam", "5x") &&
      !validThreshold("antiSpam", 1) &&
      validAction("antiRaid", "lockdown") &&
      !validAction("antiSpam", "lockdown") &&
      validAction("antiSpam", "delete") &&
      validDuration("10m") &&
      !validDuration("10minutes") &&
      !validDuration("29d");
    add(
      "Command input validation helpers",
      valid,
      `threshold/action/duration validation=${valid}`,
    );
  } catch (error) {
    add("Command input validation helpers", false, error.message);
  }
  try {
    const newGuildConfig = cfg(`automod-default-test-${process.pid}`);
    const enabled = [
      "antiSpam",
      "antiRepeat",
      "antiPhishing",
      "antiEveryone",
      "massMention",
      "antiInvites",
      "nsfwFilter",
      "antiZalgo",
    ];
    const disabled = [
      "antiLink",
      "antiBold",
      "antiItalics",
      "antiUnderline",
      "antiStrike",
      "antiCodeBlock",
      "antiSpoiler",
      "antiBigFont",
      "wallOfText",
      "antiStickers",
      "badWords",
      "antiAdvertising",
      "antiRaid",
      "newAccount",
    ];
    const passed =
      newGuildConfig.global.enabled === false &&
      enabled.every((key) => newGuildConfig.rules[key].enabled) &&
      disabled.every((key) => !newGuildConfig.rules[key].enabled);
    delete DB[`automod-default-test-${process.pid}`];
    configCache.delete(`automod-default-test-${process.pid}`);
    add(
      "New-guild AutoMod defaults are off until enabled by command",
      passed,
      `global off=${newGuildConfig.global.enabled === false}; enabled=${enabled.every((key) => newGuildConfig.rules[key].enabled)}; disabled=${disabled.every((key) => !newGuildConfig.rules[key].enabled)}`,
    );
  } catch (error) {
    add("New-guild safe defaults", false, error.message);
  }
  try {
    const attachmentMessage = (names) => ({
      attachments: { values: () => names.map((name) => ({ name })) },
    });
    const defaultsBlockExecutable = D.dangerousFiles(
      attachmentMessage(["payload.exe"]),
      {
        threshold: 1,
        blockedExtensions: DEFAULT_BLOCKED_EXTENSIONS,
        allowedExtensions: [],
      },
    );
    const allowConfiguredExtension = !D.dangerousFiles(
      attachmentMessage(["payload.exe"]),
      {
        threshold: 1,
        blockedExtensions: DEFAULT_BLOCKED_EXTENSIONS,
        allowedExtensions: ["exe"],
      },
    );
    const thresholdCountsMatches =
      !D.dangerousFiles(attachmentMessage(["one.exe"]), {
        threshold: 2,
        blockedExtensions: DEFAULT_BLOCKED_EXTENSIONS,
        allowedExtensions: [],
      }) &&
      D.dangerousFiles(attachmentMessage(["one.exe", "two.exe"]), {
        threshold: 2,
        blockedExtensions: DEFAULT_BLOCKED_EXTENSIONS,
        allowedExtensions: [],
      });
    const passed =
      defaultsBlockExecutable &&
      allowConfiguredExtension &&
      thresholdCountsMatches;
    add(
      "Dangerous-file extension configuration and threshold",
      passed,
      `default blocked=${defaultsBlockExecutable}; allow override=${allowConfiguredExtension}; threshold counts matches=${thresholdCountsMatches}`,
    );
  } catch (error) {
    add(
      "Dangerous-file extension configuration and threshold",
      false,
      error.message,
    );
  }
  try {
    const member = {
      guild: { members: { me: { permissions: { has: () => true } } } },
      moderatable: false,
      kickable: false,
      bannable: false,
    };
    const result = await act(member, "timeout", "10m", "test");
    add(
      "Honest punishment fallback reports hierarchy",
      !result.ok &&
        result.requested === "timeout" &&
        result.applied === "no action" &&
        result.notes.includes("role hierarchy"),
      JSON.stringify(result),
    );
  } catch (error) {
    add("Honest punishment fallback reports hierarchy", false, error.message);
  }
  try {
    const c = {
      allowedInviteCodes: ["community"],
      global: { logChannel: null },
    };
    const guild = { id: "invite-test", vanityURLCode: "home" };
    const msg = (content) => ({ guild, content });
    const allowed =
      !D.antiInvites(msg("discord.gg/community"), {}, c) &&
      !D.antiInvites(msg("discord.gg/home"), {}, c) &&
      D.antiInvites(msg("discord.gg/stranger"), {}, c);
    add(
      "Own and configured invites are allowed",
      allowed,
      `allowlist behavior=${allowed}`,
    );
  } catch (error) {
    add("Own and configured invites are allowed", false, error.message);
  }
  try {
    const shortener = isPhishingUrl("https://bit.ly/offer");
    const homoglyph = isPhishingUrl("https://dіscord.com.evil.example/nitro");
    add(
      "Shortener and homoglyph phishing detection",
      shortener && homoglyph,
      `shortener=${shortener}; lookalike=${homoglyph}`,
    );
  } catch (error) {
    add("Shortener and homoglyph phishing detection", false, error.message);
  }
  try {
    const words = { words: ["fuck"] };
    const makeMessage = (content) => ({ content });
    const passed = ["f.u.c.k", "f u c k", "fuuuck"].every((content) =>
      D.badWords(makeMessage(content), words),
    );
    add(
      "Bad-word separator and repeated-letter evasion",
      passed,
      `all evasions matched=${passed}`,
    );
  } catch (error) {
    add("Bad-word separator and repeated-letter evasion", false, error.message);
  }
  try {
    const key = "strike-test:user-test";
    strikeMap.set(key, [{ at: Date.now() - 3 * 3600000, points: 2 }]);
    const total = addStrike("strike-test", "user-test", 1, { decayHours: 1 });
    add("Strike points decay", total === 1, `after decay=${total}`);
    strikeMap.delete(key);
  } catch (error) {
    add("Strike points decay", false, error.message);
  }
  try {
    const unsafe = "((a+)+)+$";
    const tooLong = "x".repeat(101);
    const invalid = "(";
    const passed =
      safeRegexTest(unsafe, "aaaa") === false &&
      safeRegexTest(tooLong, tooLong) === true &&
      safeRegexTest(invalid, "literal (") === true &&
      regexCache.size <= 500;
    add(
      "Bypass regex safety and substring fallback",
      passed,
      `nested rejected, cache bounded, invalid/long patterns fall back=${passed}`,
    );
  } catch (error) {
    add("Bypass regex safety and substring fallback", false, error.message);
  }
  try {
    const makeMessage = (guildId, userId, content = "") => ({
      guild: { id: guildId },
      author: { id: userId, bot: false, createdTimestamp: Date.now() },
      channel: { id: "channel-1" },
      content,
      attachments: new Map(),
    });
    const firstGuild = makeMessage("spam-guild-a", "same-user");
    const secondGuild = makeMessage("spam-guild-b", "same-user");
    const separated =
      !D.antiSpam(firstGuild, { threshold: 2 }) &&
      !D.antiSpam(secondGuild, { threshold: 2 }) &&
      D.antiSpam(firstGuild, { threshold: 2 });
    spamMap.delete("spam-guild-a:same-user");
    spamMap.delete("spam-guild-b:same-user");
    const repeatA = makeMessage("repeat-guild-a", "same-user", "same content");
    const repeatB = makeMessage("repeat-guild-b", "same-user", "same content");
    const repeatSeparated =
      !D.antiRepeat(repeatA, { threshold: 2 }) &&
      !D.antiRepeat(repeatB, { threshold: 2 }) &&
      D.antiRepeat(repeatA, { threshold: 2 });
    repMap.delete("repeat-guild-a:same-user");
    repMap.delete("repeat-guild-b:same-user");
    add(
      "Spam and repeat counters are isolated per guild/user",
      separated && repeatSeparated,
      `spam=${separated}; repeat=${repeatSeparated}`,
    );
  } catch (error) {
    add(
      "Spam and repeat counters are isolated per guild/user",
      false,
      error.message,
    );
  }
  try {
    const makeMessage = (content, extra = {}) => ({
      guild: { id: "detector-selftest" },
      author: { id: "user-selftest", bot: false, createdTimestamp: Date.now() },
      channel: { id: "channel-selftest" },
      content,
      attachments: new Map(),
      mentions: { users: new Map(), roles: new Map(), everyone: false },
      ...extra,
    });
    const checks = {
      bareDomain: D.antiLink(makeMessage("visit example.com/path"), {
        allowedDomains: [],
      }),
      allowedSubdomain: !D.antiLink(makeMessage("visit docs.example.com"), {
        allowedDomains: ["example.com"],
      }),
      unicodeCaps: D.antiCaps(makeMessage("АБВГДЕЖЗ"), { threshold: 70 }),
      massEmoji: D.antiMassEmoji(makeMessage("😀🔥✨"), { threshold: 3 }),
      mentionEveryone: D.antiMentionEveryoneHere(
        makeMessage("@here", {
          mentions: { users: new Map(), roles: new Map(), everyone: true },
        }),
        {},
      ),
      characterSpam: D.antiCharacterSpam(makeMessage("aaaaaaaaaaaa"), {
        threshold: 12,
      }),
      invisibleCharacters: D.antiInvisibleCharacters(
        makeMessage("hello\u200bworld"),
        { threshold: 1 },
      ),
      unicodeAbuse: D.antiUnicodeAbuse(makeMessage("раypal"), { threshold: 1 }),
      spoofedLink: D.antiSpoofedLinks(
        makeMessage("https://discord-nitro.example.net"),
        { threshold: 1 },
      ),
      domainImpersonation: D.antiDomainImpersonation(
        makeMessage("https://discord-support.example.net"),
        { protectedDomains: ["discord.com"] },
      ),
      suspiciousFilename: D.antiSuspiciousFileNames(
        makeMessage("", {
          attachments: new Map([["file", { name: "invoice.pdf.exe" }]]),
        }),
        { threshold: 1 },
      ),
    };
    const mentioned = makeMessage("", {
      mentions: {
        users: new Map([
          ["one", {}],
          ["two", {}],
        ]),
        roles: new Map(),
        everyone: false,
      },
    });
    checks.excessiveMentions = D.antiExcessiveMentions(mentioned, {
      threshold: 2,
    });
    const attachments = makeMessage("", {
      attachments: new Map([
        ["one", {}],
        ["two", {}],
      ]),
    });
    checks.massAttachments = D.antiMassAttachment(attachments, {
      threshold: 2,
      windowSec: 30,
    });
    const passed = Object.values(checks).every(Boolean);
    attachmentWindowMap.delete("detector-selftest:user-selftest");
    add(
      "New link, Unicode, mention, emoji, character, and filename detectors",
      passed,
      JSON.stringify(checks),
    );
  } catch (error) {
    add(
      "New link, Unicode, mention, emoji, character, and filename detectors",
      false,
      error.message,
    );
  }
  try {
    const makeMessage = (
      content,
      userId = "mention-test-user",
      everyone = false,
      extra = {},
    ) => ({
      guild: { id: "everyone-selftest", ownerId: "owner-selftest" },
      author: { id: userId, bot: false },
      channel: { id: "everyone-test-channel" },
      content,
      mentions: { everyone, users: new Map(), roles: new Map() },
      ...extra,
    });
    const everyoneMessage = makeMessage("@everyone", "owner-selftest", true, {
      member: {
        permissions: {
          has: (permission) =>
            permission === PermissionFlagsBits.MentionEveryone,
        },
      },
    });
    const hereMessage = makeMessage("@here", "mention-test-user", true);
    const normalMessage = makeMessage("ordinary message");
    const quotedMention = makeMessage(
      "The text @everyone is quoted, not a ping.",
    );
    const ownerBypassOff =
      !shouldSkipAdminBypass(everyoneMessage, {
        global: { ignoreAdmins: false },
      }) && D.antiEveryone(everyoneMessage);
    const ownerBypassOn = shouldSkipAdminBypass(everyoneMessage, {
      global: { ignoreAdmins: true },
    });
    const whitelistRule = {
      bypass: [{ type: "user", id: "whitelisted-user", whitelist: [] }],
    };
    const explicitlyWhitelisted = bypassed(
      makeMessage("@everyone", "whitelisted-user", true),
      whitelistRule,
    );
    const unlistedUserIsNotBypassed = !bypassed(
      makeMessage("@everyone"),
      whitelistRule,
    );

    const botMember = { id: "bot-member" };
    let deleteCalls = 0;
    const deletable = {
      guild: { members: { me: botMember } },
      channel: {
        permissionsFor: (member) => ({
          has: (permission) =>
            member === botMember &&
            permission === PermissionFlagsBits.ManageMessages,
        }),
      },
      delete: async () => {
        deleteCalls += 1;
      },
    };
    const deleteSuccess = await deleteMessageForAutoMod(deletable, "delete");
    const denied = await deleteMessageForAutoMod(
      {
        ...deletable,
        channel: { permissionsFor: () => ({ has: () => false }) },
      },
      "delete",
    );
    const discordRejected = await deleteMessageForAutoMod(
      {
        ...deletable,
        delete: async () => {
          throw Object.assign(new Error("Missing Access"), { code: 50013 });
        },
      },
      "delete",
    );
    const warningOnly = await deleteMessageForAutoMod(deletable, "warn");
    const checks = {
      everyoneMention: D.antiEveryone(everyoneMessage),
      hereMention: D.antiEveryone(hereMessage),
      normalTextIgnored: !D.antiEveryone(normalMessage),
      unparsedMentionTextIgnored: !D.antiEveryone(quotedMention),
      ownerWithBypassOff: ownerBypassOff,
      ownerWithBypassOn: ownerBypassOn,
      explicitUserBypass: explicitlyWhitelisted && unlistedUserIsNotBypassed,
      deleteActionSucceeds:
        deleteSuccess.attempted &&
        deleteSuccess.deleted &&
        deleteSuccess.applied === "message deleted",
      missingPermissionFails:
        !denied.deleted &&
        denied.applied === "message deletion failed" &&
        denied.notes.some((note) => note.includes("Manage Messages")),
      discordRejectionFails:
        !discordRejected.deleted &&
        discordRejected.applied === "message deletion failed" &&
        discordRejected.notes.some((note) => note.includes("50013")),
      warnDoesNotDelete: !warningOnly.attempted && deleteCalls === 1,
    };
    const passed = Object.values(checks).every(Boolean);
    add(
      "Anti Everyone mentions, bypasses, and deletion outcomes",
      passed,
      JSON.stringify(checks),
    );
  } catch (error) {
    add(
      "Anti Everyone mentions, bypasses, and deletion outcomes",
      false,
      error.message,
    );
  }
  try {
    const message = {
      guild: { id: "bypass-selftest", channels: { cache: new Map() } },
      channel: { id: "channel-selftest" },
      author: { id: "user-selftest" },
      content: "release notes",
      member: {
        roles: {
          cache: {
            has: (id) => id === "trusted-role",
            some: (callback) => callback({ id: "trusted-role" }),
          },
        },
      },
    };
    const bypassRule = {
      bypass: [{ type: "role", id: "trusted-role", whitelist: [] }],
    };
    const ignoredRule = { ignoredChannels: [], ignoredRoles: ["trusted-role"] };
    const passed =
      bypassed(message, bypassRule) && isRuleIgnored(message, ignoredRule);
    add(
      "Role bypass and ignored-role configuration",
      passed,
      `bypass and ignored role honored=${passed}`,
    );
  } catch (error) {
    add("Role bypass and ignored-role configuration", false, error.message);
  }
  try {
    const guildId = `automod-owner-command-${process.pid}`;
    const ownerId = "owner-selftest";
    const response = await command(
      {
        guild: { id: guildId, ownerId },
        author: { id: ownerId },
        member: { permissions: { has: () => false } },
        reply: (content) => content,
      },
      null,
      ["status"],
    );
    const passed =
      response.includes("AutoMod:") && response.includes("Admin/owner bypass:");
    delete DB[guildId];
    configCache.delete(guildId);
    add(
      "Server owner can access AutoMod settings",
      passed,
      `owner status command=${passed}`,
    );
  } catch (error) {
    add("Server owner can access AutoMod settings", false, error.message);
  }
  try {
    const makeMessage = (guildId, userId, content = "", extra = {}) => ({
      guild: { id: guildId },
      author: { id: userId, bot: false, createdTimestamp: Date.now() },
      channel: { id: "channel-selftest" },
      content,
      attachments: new Map(),
      ...extra,
    });
    const webhook = makeMessage("webhook-selftest", "webhook-user", "", {
      webhookId: "webhook-1",
    });
    const webhookFirst = !D.antiWebhookSpam(webhook, {
      threshold: 2,
      windowSec: 5,
    });
    const webhookSecond = D.antiWebhookSpam(webhook, {
      threshold: 2,
      windowSec: 5,
    });
    webhookSpamMap.delete("webhook-selftest:webhook-1");
    const botMessage = makeMessage("bot-selftest", "bot-user", "", {
      author: { id: "bot-user", bot: true, createdTimestamp: Date.now() },
    });
    const botFirst = !D.antiBotSpam(botMessage, { threshold: 2, windowSec: 5 });
    const botSecond = D.antiBotSpam(botMessage, { threshold: 2, windowSec: 5 });
    botSpamMap.delete("bot-selftest:bot-user");
    const edit = makeMessage("edit-selftest", "edit-user");
    const editFirst =
      !D.antiExcessiveMessageEdits(
        edit,
        { threshold: 2, windowSec: 30 },
        {},
        false,
      ) &&
      !D.antiExcessiveMessageEdits(
        edit,
        { threshold: 2, windowSec: 30 },
        {},
        true,
      ) &&
      D.antiExcessiveMessageEdits(
        edit,
        { threshold: 2, windowSec: 30 },
        {},
        true,
      );
    editWindowMap.delete("edit-selftest:edit-user");
    const recentAccountLink = D.antiNewAccountLinks(
      makeMessage("account-selftest", "new-user", "example.com"),
      { threshold: 7 },
    );
    add(
      "Webhook, bot, edit, and new-account link detectors",
      webhookFirst &&
        webhookSecond &&
        botFirst &&
        botSecond &&
        editFirst &&
        recentAccountLink,
      JSON.stringify({
        webhookFirst,
        webhookSecond,
        botFirst,
        botSecond,
        editFirst,
        recentAccountLink,
      }),
    );
  } catch (error) {
    add(
      "Webhook, bot, edit, and new-account link detectors",
      false,
      error.message,
    );
  }
  return results;
}

module.exports = {
  handle,
  handleJoin,
  handleDelete,
  lockdown,
  init,
  cfg,
  setExternalConfig(guildId, config) {
    if (
      typeof guildId !== "string" ||
      !guildId ||
      !config ||
      typeof config !== "object" ||
      Array.isArray(config)
    ) {
      throw new TypeError("A guild ID and AutoMod configuration are required.");
    }
    DB[String(guildId)] = cloneConfig(config);
    configCache.delete(String(guildId));
  },
  save,
  reload: reloadIfChanged,
  createDashboardSetupMessage,
  recordWarn,
  getWarnings,
  clearWarnings,
  runSelfTests,
  validDuration,
  validThreshold,
  validAction,
  applyPreset,
  findCh,
  _internals: {
    defaults,
    D,
    act,
    punish,
    safeRegexTest,
    isPhishingUrl,
    inviteCodesFor,
    addStrike,
    normalizeContent,
    normalizeWarningEntry,
    configCache,
    lockdownFile,
    RULE_NOTICE_DEFAULTS,
    RULE_NOTICE_FALLBACK,
    formatViolationNotice,
    formatNoticeReason,
    sendViolationNotice,
    claimNoticeSlot,
    noticeThrottle,
    NOTICE_DELETE_AFTER_MS,
    shouldSkipAdminBypass,
    deleteMessageForAutoMod,
    bypassed,
  },
};
