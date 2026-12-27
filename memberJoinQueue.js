"use strict";

const fs = require("node:fs/promises");
const path = require("node:path");
const JOURNAL_BATCH_SIZE = 1024;

function createPersistentQueue({
  filePath,
  concurrency = 4,
  handler,
  onError = (error) => console.error("[MemberQueue] Job failed:", error),
}) {
  if (!filePath || typeof handler !== "function") {
    throw new TypeError("A journal path and queue handler are required.");
  }
  if (!Number.isInteger(concurrency) || concurrency < 1) {
    throw new RangeError("Queue concurrency must be a positive integer.");
  }

  const jobs = [];
  const pending = new Map();
  const retryCounts = new Map();
  let fileHandle = null;
  let startPromise = null;
  let started = false;
  let paused = false;
  let accepting = true;
  let active = 0;
  let journalRecords = [];
  let journalTimer = null;
  let journalFlush = null;

  async function getFileHandle() {
    if (fileHandle) return fileHandle;
    await fs.mkdir(path.dirname(filePath), { recursive: true });
    fileHandle = await fs.open(filePath, "a");
    return fileHandle;
  }

  async function flushJournal() {
    if (journalTimer) {
      clearTimeout(journalTimer);
      journalTimer = null;
    }
    if (journalFlush) {
      await journalFlush;
      if (journalRecords.length) await flushJournal();
      return;
    }
    if (!journalRecords.length) return;

    const batch = journalRecords.splice(0);
    journalFlush = (async () => {
      const handle = await getFileHandle();
      const contents = batch
        .map(({ record }) => `${JSON.stringify(record)}\n`)
        .join("");
      await handle.appendFile(contents, "utf8");
      await handle.sync();
    })();
    try {
      await journalFlush;
      for (const queued of batch) queued.resolve();
    } catch (error) {
      for (const queued of batch) queued.reject(error);
      throw error;
    } finally {
      journalFlush = null;
    }
    if (journalRecords.length) await flushJournal();
  }

  function appendRecord(record) {
    return new Promise((resolve, reject) => {
      journalRecords.push({ record, resolve, reject });
      if (journalRecords.length >= JOURNAL_BATCH_SIZE) {
        void flushJournal().catch((error) => {
          for (const queued of journalRecords.splice(0)) queued.reject(error);
        });
      } else if (!journalTimer) {
        journalTimer = setTimeout(() => {
          void flushJournal().catch((error) => {
            for (const queued of journalRecords.splice(0)) queued.reject(error);
          });
        }, 15);
        journalTimer.unref?.();
      }
    });
  }

  function scheduleRetry(job, error) {
    const attempts = (retryCounts.get(job.id) || 0) + 1;
    retryCounts.set(job.id, attempts);
    onError(error, job);
    if (paused) return;
    const delayMs = Math.min(1000 * 2 ** Math.min(attempts - 1, 6), 60_000);
    const timer = setTimeout(() => {
      if (!paused && pending.has(job.id)) {
        jobs.push(job);
        pump();
      }
    }, delayMs);
    timer.unref?.();
  }

  async function process(job) {
    active += 1;
    try {
      await handler(job);
      if (!paused) {
        void appendRecord({ type: "ack", id: job.id })
          .then(() => {
            pending.delete(job.id);
            retryCounts.delete(job.id);
          })
          .catch((error) => scheduleRetry(job, error));
      }
    } catch (error) {
      scheduleRetry(job, error);
    } finally {
      active -= 1;
      pump();
    }
  }

  function pump() {
    if (!started || paused) return;
    while (active < concurrency && jobs.length) {
      void process(jobs.shift());
    }
  }

  async function start() {
    if (started) return;
    if (startPromise) return startPromise;
    startPromise = (async () => {
      let contents = "";
      try {
        contents = await fs.readFile(filePath, "utf8");
      } catch (error) {
        if (error.code !== "ENOENT") throw error;
      }
      const completeLength = contents.endsWith("\n")
        ? contents.length
        : contents.lastIndexOf("\n") + 1;
      if (completeLength !== contents.length) {
        console.warn("[MemberQueue] Ignoring an incomplete final journal entry.");
        await fs.truncate(filePath, Buffer.byteLength(contents.slice(0, completeLength)));
        contents = contents.slice(0, completeLength);
      }
      const lines = contents.split("\n");
      if (lines[lines.length - 1] === "") lines.pop();
      for (const line of lines) {
        if (!line) continue;
        const record = JSON.parse(line);
        if (record.type === "enqueue" && record.job?.id) {
          pending.set(record.job.id, record.job);
        } else if (record.type === "ack" && typeof record.id === "string") {
          pending.delete(record.id);
        } else {
          throw new Error("Member join journal contains an invalid record.");
        }
      }
      jobs.push(...pending.values());
      started = true;
      pump();
    })();
    return startPromise;
  }

  async function enqueue(job) {
    if (!job || typeof job.id !== "string" || !job.id) {
      throw new TypeError("A queue job must have a non-empty id.");
    }
    if (!accepting) throw new Error("The member join queue is shutting down.");
    await start();
    if (pending.has(job.id)) return;
    pending.set(job.id, job);
    try {
      await appendRecord({ type: "enqueue", job });
    } catch (error) {
      pending.delete(job.id);
      throw error;
    }
    jobs.push(job);
    pump();
  }

  async function waitForIdle() {
    while (
      active ||
      jobs.length ||
      pending.size ||
      journalRecords.length ||
      journalFlush
    ) {
      await new Promise((resolve) => setTimeout(resolve, 5));
    }
  }

  async function pauseAndFlush() {
    accepting = false;
    paused = true;
    if (journalTimer) {
      clearTimeout(journalTimer);
      journalTimer = null;
    }
    if (journalRecords.length) await flushJournal();
    if (journalFlush) await journalFlush;
    if (fileHandle) {
      await fileHandle.sync();
      await fileHandle.close();
      fileHandle = null;
    }
  }

  return {
    enqueue,
    pauseAndFlush,
    start,
    waitForIdle,
    get pendingCount() {
      return pending.size;
    },
  };
}

module.exports = { createPersistentQueue };
