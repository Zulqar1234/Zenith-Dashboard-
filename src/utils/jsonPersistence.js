const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");

const LOCK_TIMEOUT_MS = 10000;
const STALE_LOCK_AGE_MS = 30000;
const LOCK_RETRY_MS = 25;
const RENAME_RETRY_DELAYS_MS = [20, 40, 80, 160, 320, 640];
const RETRYABLE_RENAME_CODES = new Set(["EPERM", "EACCES", "EBUSY"]);
const sleepCell = new Int32Array(new SharedArrayBuffer(4));

function isJsonObject(value) {
    return value !== null && typeof value === "object" && !Array.isArray(value);
}

function clone(value) {
    return value === undefined ? undefined : JSON.parse(JSON.stringify(value));
}

function validateValue(value, validate, file) {
    if (validate && !validate(value)) {
        throw new TypeError(`JSON validation failed for ${file}`);
    }
}

function sleepSync(milliseconds) {
    Atomics.wait(sleepCell, 0, 0, milliseconds);
}

function readLockRecord(lockPath) {
    let stat;
    try {
        stat = fs.statSync(lockPath);
    } catch (error) {
        if (error.code === "ENOENT") return null;
        throw error;
    }

    let metadata = null;
    try {
        metadata = JSON.parse(fs.readFileSync(lockPath, "utf8"));
    } catch (error) {
        if (error.code !== "ENOENT" && !(error instanceof SyntaxError)) throw error;
    }

    return { metadata, stat };
}

function isProcessAlive(pid) {
    try {
        process.kill(pid, 0);
        return true;
    } catch (error) {
        return error.code !== "ESRCH";
    }
}

function isLockContention(error, lockPath) {
    return error.code === "EEXIST" ||
        (["EPERM", "EACCES"].includes(error.code) && fs.existsSync(lockPath));
}

function isStaleLock(record) {
    if (!record) return false;
    const pid = Number(record.metadata?.pid);
    if (Number.isSafeInteger(pid) && pid > 0) {
        return !isProcessAlive(pid);
    }
    return Date.now() - record.stat.mtimeMs > STALE_LOCK_AGE_MS;
}

function sameLockRecord(left, right) {
    if (!left || !right) return false;
    if (left.metadata?.token) {
        return left.metadata.token === right.metadata?.token;
    }
    return left.stat.ino === right.stat.ino &&
        left.stat.size === right.stat.size &&
        left.stat.mtimeMs === right.stat.mtimeMs;
}

function releaseLock(lockPath, lock) {
    fs.closeSync(lock.descriptor);
    if (!lock.ready) {
        try {
            fs.unlinkSync(lockPath);
        } catch (error) {
            if (error.code !== "ENOENT") throw error;
        }
        return;
    }
    const current = readLockRecord(lockPath);
    if (sameLockRecord(lock.record, current)) {
        fs.unlinkSync(lockPath);
    }
}

function reclaimStaleLock(lockPath, observed) {
    const reaperPath = `${lockPath}.reaper`;
    let reaperDescriptor;
    try {
        reaperDescriptor = fs.openSync(reaperPath, "wx");
    } catch (error) {
        if (isLockContention(error, reaperPath)) return false;
        throw error;
    }

    const reaper = {
        descriptor: reaperDescriptor,
        ready: false,
        record: {
            metadata: {
                pid: process.pid,
                token: crypto.randomBytes(12).toString("hex"),
                createdAt: Date.now()
            }
        }
    };

    try {
        fs.writeFileSync(reaper.descriptor, JSON.stringify(reaper.record.metadata), "utf8");
        fs.fsyncSync(reaper.descriptor);
        reaper.ready = true;
        const current = readLockRecord(lockPath);
        if (sameLockRecord(observed, current) && isStaleLock(current)) {
            fs.unlinkSync(lockPath);
            return true;
        }
        return false;
    } finally {
        releaseLock(reaperPath, reaper);
    }
}

function acquireLock(lockPath) {
    const deadline = Date.now() + LOCK_TIMEOUT_MS;

    while (true) {
        let descriptor;
        try {
            descriptor = fs.openSync(lockPath, "wx");
        } catch (error) {
            if (!isLockContention(error, lockPath)) throw error;
        }

        if (descriptor !== undefined) {
            const record = {
                metadata: {
                    pid: process.pid,
                    token: crypto.randomBytes(12).toString("hex"),
                    createdAt: Date.now()
                }
            };
            const lock = { descriptor, record, ready: false };
            try {
                fs.writeFileSync(descriptor, JSON.stringify(record.metadata), "utf8");
                fs.fsyncSync(descriptor);
                lock.ready = true;
                return lock;
            } catch (error) {
                releaseLock(lockPath, lock);
                throw error;
            }
        }

        const observed = readLockRecord(lockPath);
        if (isStaleLock(observed)) {
            if (!reclaimStaleLock(lockPath, observed)) {
                sleepSync(LOCK_RETRY_MS);
            }
            continue;
        }
        if (Date.now() >= deadline) {
            const error = new Error(`Timed out waiting for JSON file lock ${lockPath}`);
            error.code = "ELOCKED";
            throw error;
        }
        sleepSync(LOCK_RETRY_MS);
    }
}

function withFileLock(file, operation) {
    const target = path.resolve(file);
    const lockPath = `${target}.lock`;
    const lock = acquireLock(lockPath);
    try {
        return operation(target);
    } finally {
        releaseLock(lockPath, lock);
    }
}

function readJsonSync(file, { defaultValue = {}, validate } = {}) {
    let value;
    try {
        value = JSON.parse(fs.readFileSync(file, "utf8"));
    } catch (error) {
        if (error.code === "ENOENT") {
            value = clone(defaultValue);
        } else {
            throw error;
        }
    }
    validateValue(value, validate, file);
    return value;
}

function renameWithRetry(source, target) {
    let retryIndex = 0;
    while (true) {
        try {
            fs.renameSync(source, target);
            return;
        } catch (error) {
            if (!RETRYABLE_RENAME_CODES.has(error.code) ||
                retryIndex >= RENAME_RETRY_DELAYS_MS.length) {
                throw error;
            }
            sleepSync(RENAME_RETRY_DELAYS_MS[retryIndex]);
            retryIndex += 1;
        }
    }
}

function writeJsonUnlocked(file, value) {
    const directory = path.dirname(file);
    fs.mkdirSync(directory, { recursive: true });
    const temporaryFile = `${file}.${process.pid}.${crypto.randomBytes(6).toString("hex")}.tmp`;
    const contents = `${JSON.stringify(value, null, 2)}\n`;
    let descriptor;

    try {
        descriptor = fs.openSync(temporaryFile, "wx");
        fs.writeFileSync(descriptor, contents, "utf8");
        fs.fsyncSync(descriptor);
        fs.closeSync(descriptor);
        descriptor = undefined;
        renameWithRetry(temporaryFile, file);
    } catch (error) {
        if (descriptor !== undefined) fs.closeSync(descriptor);
        try {
            fs.unlinkSync(temporaryFile);
        } catch (cleanupError) {
            if (cleanupError.code !== "ENOENT") throw cleanupError;
        }
        throw error;
    }
    return value;
}

function writeJsonSync(file, value, options = {}) {
    validateValue(value, options.validate, file);
    return withFileLock(file, target => writeJsonUnlocked(target, value));
}

function updateJsonSync(file, options, updater) {
    if (typeof updater !== "function") {
        throw new TypeError("updateJsonSync requires an updater function");
    }
    return withFileLock(file, target => {
        const latest = readJsonSync(target, options);
        const updated = updater(latest);
        const value = updated === undefined ? latest : updated;
        validateValue(value, options?.validate, target);
        return writeJsonUnlocked(target, value);
    });
}

module.exports = { isJsonObject, readJsonSync, updateJsonSync, writeJsonSync };
