"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { test } = require("node:test");
const { createPersistentQueue } = require("../memberJoinQueue");

function createTempDirectory(t) {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), "zenith-join-queue-"));
  t.after(() => fs.rmSync(directory, { recursive: true, force: true }));
  return directory;
}

test("queues 1000 mocked joins with bounded concurrency and durable acknowledgements", async (t) => {
  const directory = createTempDirectory(t);
  const filePath = path.join(directory, "joins.jsonl");
  let active = 0;
  let maximumActive = 0;
  let mockedWelcomeCount = 0;
  let mockedRoleCount = 0;
  const queue = createPersistentQueue({
    filePath,
    concurrency: 4,
    handler: async () => {
      active += 1;
      maximumActive = Math.max(maximumActive, active);
      await new Promise((resolve) => setImmediate(resolve));
      mockedRoleCount += 1;
      mockedWelcomeCount += 1;
      active -= 1;
    },
  });

  await queue.start();
  await Promise.all(
    Array.from({ length: 1000 }, (_, index) =>
      queue.enqueue({
        id: `guild:${index}`,
        guildId: "guild",
        memberId: String(index),
      }),
    ),
  );
  await queue.waitForIdle();

  assert.equal(mockedWelcomeCount, 1000);
  assert.equal(mockedRoleCount, 1000);
  assert.ok(maximumActive <= 4);
  assert.equal(queue.pendingCount, 0);
  const records = fs.readFileSync(filePath, "utf8").trim().split("\n");
  assert.equal(records.filter((line) => JSON.parse(line).type === "enqueue").length, 1000);
  assert.equal(records.filter((line) => JSON.parse(line).type === "ack").length, 1000);
  await queue.pauseAndFlush();
});

test("restores an interrupted join without contacting Discord", async (t) => {
  const directory = createTempDirectory(t);
  const filePath = path.join(directory, "joins.jsonl");
  let releaseFirstHandler;
  let firstHandlerStarted;
  const firstStarted = new Promise((resolve) => {
    firstHandlerStarted = resolve;
  });
  const firstQueue = createPersistentQueue({
    filePath,
    concurrency: 1,
    handler: () =>
      new Promise((resolve) => {
        releaseFirstHandler = resolve;
        firstHandlerStarted();
      }),
  });

  await firstQueue.start();
  await firstQueue.enqueue({
    id: "guild:member",
    guildId: "guild",
    memberId: "member",
  });
  await firstStarted;
  await firstQueue.pauseAndFlush();
  releaseFirstHandler();
  await new Promise((resolve) => setImmediate(resolve));

  const recovered = [];
  const secondQueue = createPersistentQueue({
    filePath,
    handler: async (job) => recovered.push(job.id),
  });
  await secondQueue.start();
  await secondQueue.waitForIdle();
  assert.deepEqual(recovered, ["guild:member"]);
  await secondQueue.pauseAndFlush();
});
