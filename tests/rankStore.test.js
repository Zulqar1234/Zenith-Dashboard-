"use strict";

const assert = require("node:assert/strict");
const { spawnSync } = require("node:child_process");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { test } = require("node:test");

const projectRoot = path.join(__dirname, "..");
const rankStorePath = path.join(projectRoot, "rankStore.js");

function runRankStoreScript(script, directory) {
  const result = spawnSync(process.execPath, ["-e", script], {
    cwd: projectRoot,
    encoding: "utf8",
    env: {
      ...process.env,
      ZENITH_RANK_STORE_DIR: directory,
    },
  });
  assert.equal(result.status, 0, result.stderr);
  return result.stdout.trim();
}

test("journals XP updates and safely compacts them into a restartable snapshot", (t) => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), "zenith-rank-store-"));
  t.after(() => fs.rmSync(directory, { recursive: true, force: true }));

  runRankStoreScript(
    [
      `const store = require(${JSON.stringify(rankStorePath)});`,
      "for (let index = 0; index < 5; index += 1) {",
      "  store.recordTextMessage('guild', String(index), { username: `member-${index}` }, `meaningful message ${index}`, Date.now() + index * 100000, { xpPerMessage: 25, cooldownSeconds: 0 });",
      "}",
    ].join("\n"),
    directory,
  );

  const snapshotPath = path.join(directory, "leaderboard.json");
  const journalPath = path.join(directory, "leaderboard.jsonl");
  assert.equal(fs.existsSync(snapshotPath), false);
  assert.equal(fs.readFileSync(journalPath, "utf8").trim().split("\n").length, 5);

  const secondRun = runRankStoreScript(
    [
      `const store = require(${JSON.stringify(rankStorePath)});`,
      "const restored = store.getLeaderboard('guild', 'text', 1000).length;",
      "for (let index = 5; index < 1000; index += 1) {",
      "  store.recordTextMessage('guild', String(index), { username: `member-${index}` }, `meaningful message ${index}`, Date.now() + index * 100000, { xpPerMessage: 25, cooldownSeconds: 0 });",
      "}",
      `console.log(restored + ':' + require(${JSON.stringify(rankStorePath)}).getLeaderboard('guild', 'text', 1000).length);`,
    ].join("\n"),
    directory,
  );
  assert.equal(secondRun, "5:1000");
  assert.equal(JSON.parse(fs.readFileSync(snapshotPath, "utf8")).guild && Object.keys(JSON.parse(fs.readFileSync(snapshotPath, "utf8")).guild).length, 1000);
  assert.equal(fs.readFileSync(journalPath, "utf8"), "");

  assert.equal(
    runRankStoreScript(
      `console.log(require(${JSON.stringify(rankStorePath)}).getLeaderboard('guild', 'text', 1000).length);`,
      directory,
    ),
    "1000",
  );
});
