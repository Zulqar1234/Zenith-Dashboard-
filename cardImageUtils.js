const fs = require("node:fs");
const path = require("node:path");
const { loadImage } = require("canvas");

const MAX_CACHE_ENTRIES = 64;
const MAX_CACHE_BYTES = 64 * 1024 * 1024;
const MAX_IMAGE_PIXELS = 16_777_216;
const MAX_REMOTE_IMAGE_BYTES = 8 * 1024 * 1024;
const REMOTE_IMAGE_TIMEOUT_MS = 10_000;
const imageCache = new Map();
let cachedBytes = 0;

function removeCacheEntry(key) {
    const entry = imageCache.get(key);
    if (!entry) {
        return;
    }

    cachedBytes = Math.max(0, cachedBytes - entry.bytes);
    imageCache.delete(key);
}

function evictCacheEntries() {
    while (
        imageCache.size > MAX_CACHE_ENTRIES ||
        cachedBytes > MAX_CACHE_BYTES
    ) {
        removeCacheEntry(imageCache.keys().next().value);
    }
}

function getCacheKey(source) {
    if (/^(https?:|data:)/i.test(source)) {
        return source;
    }

    const filePath = path.resolve(source);
    try {
        const stats = fs.statSync(filePath);
        return `${filePath}:${stats.mtimeMs}:${stats.size}`;
    } catch (error) {
        if (error.code !== "ENOENT" && error.code !== "ENOTDIR") {
            throw error;
        }
        return filePath;
    }
}

async function loadSource(source) {
    if (!/^https?:\/\//i.test(source)) {
        if (/^data:/i.test(source) && source.length > MAX_REMOTE_IMAGE_BYTES) {
            throw new RangeError("Data image exceeds the configured image size limit.");
        }
        return loadImage(source);
    }

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), REMOTE_IMAGE_TIMEOUT_MS);

    try {
        const response = await fetch(source, {
            signal: controller.signal,
            redirect: "error"
        });

        if (!response.ok) {
            throw new Error(`Image request failed with HTTP ${response.status}.`);
        }

        const contentLength = Number(response.headers.get("content-length"));
        if (Number.isFinite(contentLength) && contentLength > MAX_REMOTE_IMAGE_BYTES) {
            await response.body?.cancel();
            throw new RangeError("Remote image exceeds the configured download size limit.");
        }

        const reader = response.body?.getReader();
        if (!reader) {
            throw new Error("Remote image response has no readable body.");
        }

        const chunks = [];
        let totalBytes = 0;

        try {
            while (true) {
                const { done, value } = await reader.read();
                if (done) {
                    break;
                }

                totalBytes += value.byteLength;
                if (totalBytes > MAX_REMOTE_IMAGE_BYTES) {
                    await reader.cancel();
                    throw new RangeError("Remote image exceeds the configured download size limit.");
                }
                chunks.push(Buffer.from(value));
            }
        } catch (error) {
            await reader.cancel().catch(() => {});
            throw error;
        } finally {
            reader.releaseLock();
        }

        const image = await loadImage(Buffer.concat(chunks, totalBytes));
        if (
            !Number.isSafeInteger(image.width) ||
            !Number.isSafeInteger(image.height) ||
            image.width <= 0 ||
            image.height <= 0 ||
            image.width * image.height > MAX_IMAGE_PIXELS
        ) {
            throw new RangeError("Image dimensions exceed the configured pixel limit.");
        }
        return image;
    } finally {
        clearTimeout(timeout);
    }
}

function loadCachedImage(source) {
    if (typeof source !== "string" || !source.trim()) {
        return Promise.reject(new TypeError("Image source must be a non-empty string."));
    }
    source = source.trim();
    if (source.length > 4096) {
        return Promise.reject(new RangeError("Image source is too long."));
    }

    const key = getCacheKey(source);
    const cached = imageCache.get(key);
    if (cached) {
        imageCache.delete(key);
        imageCache.set(key, cached);
        return cached.promise;
    }

    const entry = { promise: null, bytes: 0 };
    entry.promise = loadSource(source).then(image => {
        if (
            !Number.isSafeInteger(image.width) ||
            !Number.isSafeInteger(image.height) ||
            image.width <= 0 ||
            image.height <= 0 ||
            image.width * image.height > MAX_IMAGE_PIXELS
        ) {
            throw new RangeError("Image dimensions exceed the configured pixel limit.");
        }

        if (imageCache.get(key) === entry) {
            entry.bytes = image.width * image.height * 4;
            cachedBytes += entry.bytes;
            evictCacheEntries();
        }
        return image;
    }).catch(error => {
        if (imageCache.get(key) === entry) {
            removeCacheEntry(key);
        }
        throw error;
    });
    imageCache.set(key, entry);
    evictCacheEntries();
    return entry.promise;
}

function encodePng(canvas) {
    return new Promise((resolve, reject) => {
        canvas.toBuffer((error, buffer) => {
            if (error) {
                reject(error);
                return;
            }
            resolve(buffer);
        }, "image/png", { compressionLevel: 3 });
    });
}

module.exports = { encodePng, loadCachedImage };
