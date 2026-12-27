const path = require("node:path");
const crypto = require("node:crypto");
const { readJsonSync, writeJsonSync } = require("./jsonPersistence");
const dashboardSync = require("../../dashboardSync");

const LOG_FILE = path.join(__dirname, "..", "..", "data", "automod", "moderation-history.json");
const MAX_ENTRIES = 10000;

function recordModerationLog(
    guildId,
    userId,
    action,
    executor,
    reason,
    dashboardModlog = null,
) {
    const entry = {
        caseId: `${Date.now().toString(36)}-${crypto.randomBytes(3).toString("hex")}`.toUpperCase(),
        guildId: String(guildId),
        userId: String(userId),
        action: String(action || "MODERATION"),
        executor: executor ? String(executor) : null,
        reason: String(reason || "No reason provided"),
        timestamp: Date.now()
    };
    const entries = readJsonSync(LOG_FILE, {
        defaultValue: [],
        validate: Array.isArray
    });
    entries.push(entry);
    writeJsonSync(LOG_FILE, entries.slice(-MAX_ENTRIES), {
        validate: Array.isArray
    });
    if (dashboardModlog?.action) {
        dashboardSync.postModlog(guildId, {
            userTag: dashboardModlog.userTag || String(userId),
            userId: String(userId),
            action: dashboardModlog.action,
            reason: String(reason || "No reason provided"),
        }).catch((error) => {
            console.error(
                `[Dashboard] Could not mirror moderation case for guild ${guildId}:`,
                error,
            );
        });
    }
    return entry;
}

module.exports = { recordModerationLog };
