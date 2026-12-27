const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const { writeJsonSync } = require("./src/utils/jsonPersistence");

const DATA_DIRECTORY =
    process.env.ZENITH_RANK_STORE_DIR || path.join(__dirname, "data");
const DATA_FILE = path.join(DATA_DIRECTORY, "leaderboard.json");
const JOURNAL_FILE = path.join(DATA_DIRECTORY, "leaderboard.jsonl");
const JOURNAL_COMPACTION_RECORDS = 1000;
const MAX_LEVEL = 100;
const TEXT_XP_COOLDOWN_MS = 90_000;
const TEXT_XP_MIN = 15;
const TEXT_XP_MAX = 25;
const VOICE_XP_PER_MINUTE = 5;
const TEXT_XP_DAILY_LIMIT = 15;
const TEXT_XP_MIN_CONTENT_LENGTH = 8;
const REPEATED_MESSAGE_COOLDOWN_MS = 6 * 60 * 60 * 1000;
const MAX_RECENT_TEXT_HASHES = 20;
const VOICE_XP_DAILY_LIMIT = 300;

let journalRecordCount = 0;

function loadData() {
    let parsed;
    try {
        parsed = JSON.parse(fs.readFileSync(DATA_FILE, "utf8"));
        if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
            throw new Error("Leaderboard data must be a JSON object.");
        }
    } catch (error) {
        if (error.code === "ENOENT") {
            parsed = {};
        } else {
            throw error;
        }
    }

    let journal = "";
    try {
        journal = fs.readFileSync(JOURNAL_FILE, "utf8");
    } catch (error) {
        if (error.code !== "ENOENT") throw error;
    }
    const completeLength = journal.endsWith("\n")
        ? journal.length
        : journal.lastIndexOf("\n") + 1;
    if (completeLength !== journal.length) {
        console.warn("[RankStore] Ignoring an incomplete final journal entry.");
        fs.truncateSync(JOURNAL_FILE, Buffer.byteLength(journal.slice(0, completeLength)));
        journal = journal.slice(0, completeLength);
    }
    for (const line of journal.split("\n")) {
        if (!line) continue;
        const entry = JSON.parse(line);
        if (
            !entry ||
            typeof entry.guildId !== "string" ||
            typeof entry.userId !== "string" ||
            !entry.record ||
            typeof entry.record !== "object" ||
            Array.isArray(entry.record)
        ) {
            throw new Error("Leaderboard journal contains an invalid record.");
        }
        parsed[entry.guildId] ||= {};
        parsed[entry.guildId][entry.userId] = entry.record;
        journalRecordCount += 1;
    }
    return parsed;
}

let data = loadData();

function compactJournal() {
    fs.mkdirSync(DATA_DIRECTORY, { recursive: true });
    writeJsonSync(DATA_FILE, data);
    fs.writeFileSync(JOURNAL_FILE, "", "utf8");
    journalRecordCount = 0;
}

function saveData(guildId, userId) {
    if (!guildId || !userId || !data[guildId]?.[userId]) {
        throw new TypeError("A guild and user record are required to persist XP data.");
    }
    fs.mkdirSync(DATA_DIRECTORY, { recursive: true });
    fs.appendFileSync(
        JOURNAL_FILE,
        `${JSON.stringify({ guildId, userId, record: data[guildId][userId] })}\n`,
        "utf8",
    );
    journalRecordCount += 1;
    if (journalRecordCount >= JOURNAL_COMPACTION_RECORDS) {
        compactJournal();
    }
}

function getRecord(guildId, userId) {
    if (!data[guildId]) {
        data[guildId] = {};
    }
    if (!data[guildId][userId]) {
        data[guildId][userId] = {
            username: "",
            avatarURL: "",
            textXp: 0,
            voiceXp: 0,
            lastTextXpAt: 0,
            voiceStartedAt: null,
            voiceRemainderMs: 0
        };
    }
    return data[guildId][userId];
}

function updateProfile(record, profile = {}) {
    let changed = false;
    if (profile.username && record.username !== profile.username) {
        record.username = profile.username;
        changed = true;
    }
    if (profile.avatarURL && record.avatarURL !== profile.avatarURL) {
        record.avatarURL = profile.avatarURL;
        changed = true;
    }
    return changed;
}

function getUtcDay(timestamp) {
    return new Date(timestamp).toISOString().slice(0, 10);
}

function xpForNextLevel(level) {
    return 5 * level * level + 50 * level + 100;
}

function getLevelProgress(totalXp) {
    let remainingXp = Math.max(0, Number(totalXp) || 0);
    let level = 0;

    while (level < MAX_LEVEL) {
        const requiredXp = xpForNextLevel(level + 1);
        if (remainingXp < requiredXp) {
            return {
                level,
                xp: remainingXp,
                requiredXp,
                isMaxLevel: false
            };
        }
        remainingXp -= requiredXp;
        level += 1;
    }

    return {
        level: MAX_LEVEL,
        xp: 0,
        requiredXp: 0,
        isMaxLevel: true
    };
}

function resetXPRecord(record, scope, now = Date.now()) {
    if (!record || !["text", "voice", "all"].includes(scope)) {
        throw new TypeError("A valid XP record and reset scope are required.");
    }

    if (scope === "text" || scope === "all") {
        record.textXp = 0;
        record.lastTextXpAt = 0;
        record.textXpDay = null;
        record.textXpToday = 0;
        record.recentTextHashes = [];
    }

    if (scope === "voice" || scope === "all") {
        const voiceSessionActive = record.voiceStartedAt !== null &&
            Number.isFinite(Number(record.voiceStartedAt));
        record.voiceXp = 0;
        record.voiceXpDay = getUtcDay(now);
        record.voiceXpToday = 0;
        record.voiceRemainderMs = 0;
        record.voiceStartedAt = voiceSessionActive ? now : null;
    }
}

function recordTextMessage(
    guildId,
    userId,
    profile,
    content,
    now = Date.now(),
    options = {}
) {
    const record = getRecord(guildId, userId);
    const profileChanged = updateProfile(record, profile);
    const normalizedContent = String(content || "")
        .toLowerCase()
        .replace(/https?:\/\/\S+/gi, " ")
        .replace(/<[@#][!&]?\d+>/g, " ")
        .replace(/\s+/g, " ")
        .trim();
    const meaningfulLength = normalizedContent
        .replace(/[^\p{L}\p{N}]/gu, "")
        .length;

    if (meaningfulLength < TEXT_XP_MIN_CONTENT_LENGTH) {
        if (profileChanged) {
            saveData(guildId, userId);
        }
        return 0;
    }

    const cooldownMs = Number.isFinite(Number(options.cooldownSeconds))
        ? Math.max(0, Number(options.cooldownSeconds)) * 1000
        : TEXT_XP_COOLDOWN_MS;
    if (now - record.lastTextXpAt < cooldownMs) {
        if (profileChanged) saveData(guildId, userId);
        return 0;
    }

    const hash = crypto.createHash("sha256").update(normalizedContent).digest("hex");
    const recentHashes = Array.isArray(record.recentTextHashes)
        ? record.recentTextHashes
        : [];
    if (recentHashes.some(entry =>
        entry.hash === hash &&
        entry.timestamp <= now &&
        now - entry.timestamp < REPEATED_MESSAGE_COOLDOWN_MS
    )) {
        if (profileChanged) saveData(guildId, userId);
        return 0;
    }

    const today = getUtcDay(now);
    const awardedToday = record.textXpDay === today
        ? Number(record.textXpToday) || 0
        : 0;
    if (awardedToday >= TEXT_XP_DAILY_LIMIT) {
        if (profileChanged) saveData(guildId, userId);
        return 0;
    }

    const configuredXp = Number(options.xpPerMessage);
    const earned = Number.isFinite(configuredXp)
        ? Math.max(0, Math.floor(configuredXp))
        : TEXT_XP_MIN +
            Math.floor(Math.random() * (TEXT_XP_MAX - TEXT_XP_MIN + 1));
    record.textXp += earned;
    record.lastTextXpAt = now;
    record.textXpDay = today;
    record.textXpToday = awardedToday + 1;
    record.recentTextHashes = recentHashes
        .filter(entry =>
            entry.timestamp <= now &&
            now - entry.timestamp < REPEATED_MESSAGE_COOLDOWN_MS
        )
        .concat({ hash, timestamp: now })
        .slice(-MAX_RECENT_TEXT_HASHES);
    saveData(guildId, userId);
    return earned;
}

function startVoiceSession(guildId, userId, profile, now = Date.now()) {
    const record = getRecord(guildId, userId);
    const profileChanged = updateProfile(record, profile);
    if (record.voiceStartedAt !== null) {
        if (profileChanged) {
            saveData(guildId, userId);
        }
        return;
    }

    record.voiceStartedAt = now;
    saveData(guildId, userId);
}

function endVoiceSession(guildId, userId, profile, now = Date.now()) {
    const record = getRecord(guildId, userId);
    const profileChanged = updateProfile(record, profile);
    if (record.voiceStartedAt === null) {
        if (profileChanged) {
            saveData(guildId, userId);
        }
        return 0;
    }

    const earned = awardVoiceDuration(record, record.voiceStartedAt, now);
    record.voiceXp += earned;
    record.voiceStartedAt = null;
    saveData(guildId, userId);
    return earned;
}

function awardVoiceDuration(record, startTime, endTime) {
    let cursor = startTime;
    const end = Math.max(startTime, endTime);
    let remainderMs = Number(record.voiceRemainderMs) || 0;
    let totalEarned = 0;

    while (cursor < end) {
        const day = getUtcDay(cursor);
        const nextDay = Date.parse(`${day}T00:00:00.000Z`) + 86_400_000;
        const segmentEnd = Math.min(end, nextDay);
        const segmentMs = segmentEnd - cursor;
        const completeMinutes = Math.floor((remainderMs + segmentMs) / 60_000);
        remainderMs = (remainderMs + segmentMs) % 60_000;

        const awardedToday = record.voiceXpDay === day
            ? Number(record.voiceXpToday) || 0
            : 0;
        const earned = Math.min(
            completeMinutes * VOICE_XP_PER_MINUTE,
            Math.max(0, VOICE_XP_DAILY_LIMIT - awardedToday)
        );

        record.voiceXpDay = day;
        record.voiceXpToday = awardedToday + earned;
        totalEarned += earned;
        cursor = segmentEnd;
    }

    record.voiceRemainderMs = remainderMs;
    return totalEarned;
}

function getActiveVoiceXp(record, now) {
    const today = getUtcDay(now);
    const startOfDay = Date.parse(`${today}T00:00:00.000Z`);
    const activeSince = Math.max(record.voiceStartedAt, startOfDay);
    const elapsedMs = Math.max(0, now - activeSince);
    const completeMinutes = Math.floor(
        ((Number(record.voiceRemainderMs) || 0) + elapsedMs) / 60_000
    );
    const awardedToday = record.voiceXpDay === today
        ? Number(record.voiceXpToday) || 0
        : 0;
    return Math.min(
        completeMinutes * VOICE_XP_PER_MINUTE,
        Math.max(0, VOICE_XP_DAILY_LIMIT - awardedToday)
    );
}

function resetVoiceSessions() {
    for (const [guildId, guild] of Object.entries(data)) {
        for (const [userId, record] of Object.entries(guild)) {
            if (record.voiceStartedAt !== null) {
                record.voiceStartedAt = null;
                saveData(guildId, userId);
            }
        }
    }
}

function getLeaderboard(guildId, type, limit = 5, now = Date.now()) {
    if (type !== "text" && type !== "voice") {
        throw new Error(`Unknown leaderboard type: ${type}`);
    }

    const guild = data[guildId] || {};
    return Object.entries(guild)
        .map(([userId, record]) => {
            let xp = type === "text" ? record.textXp : record.voiceXp;
            if (type === "voice" && record.voiceStartedAt !== null) {
                xp += getActiveVoiceXp(record, now);
            }
            return {
                userId,
                username: record.username || "Unknown User",
                avatarURL: record.avatarURL,
                xp,
                level: getLevelProgress(xp).level
            };
        })
        .filter(entry => entry.xp > 0)
        .sort((a, b) => b.xp - a.xp || a.username.localeCompare(b.username))
        .slice(0, limit);
}

function getUserStats(guildId, userId, now = Date.now()) {
    const textUsers = getLeaderboard(guildId, "text", Infinity, now);
    const voiceUsers = getLeaderboard(guildId, "voice", Infinity, now);
    const text = textUsers.find(entry => entry.userId === userId);
    const voice = voiceUsers.find(entry => entry.userId === userId);
    const textXp = text ? text.xp : 0;
    const voiceXp = voice ? voice.xp : 0;
    const textProgress = getLevelProgress(textXp);
    const voiceProgress = getLevelProgress(voiceXp);

    return {
        textXP: textProgress.xp,
        textRequiredXP: textProgress.requiredXp,
        textLevel: textProgress.level,
        textMaxLevel: textProgress.isMaxLevel,
        textRank: text ? textUsers.indexOf(text) + 1 : textUsers.length + 1,
        voiceXP: voiceProgress.xp,
        voiceRequiredXP: voiceProgress.requiredXp,
        voiceLevel: voiceProgress.level,
        voiceMaxLevel: voiceProgress.isMaxLevel,
        voiceRank: voice ? voiceUsers.indexOf(voice) + 1 : voiceUsers.length + 1
    };
}

function resetUserXP(guildId, userId, scope = "all", now = Date.now()) {
    const record = data[String(guildId)]?.[String(userId)];
    if (!record) {
        return false;
    }

    resetXPRecord(record, scope, now);
    saveData(String(guildId), String(userId));
    return true;
}

function flush() {
    if (journalRecordCount > 0) compactJournal();
}

module.exports = {
    endVoiceSession,
    getLevelProgress,
    getLeaderboard,
    getUserStats,
    recordTextMessage,
    resetRecordXP: resetXPRecord,
    resetUserXP,
    resetVoiceSessions,
    startVoiceSession,
    flush,
};
