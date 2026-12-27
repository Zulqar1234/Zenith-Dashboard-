const assert = require("node:assert/strict");
const { spawn } = require("node:child_process");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { test } = require("node:test");
const {
    readJsonSync,
    updateJsonSync,
    writeJsonSync
} = require("../src/utils/jsonPersistence");

function createTempDirectory(t) {
    const directory = fs.mkdtempSync(path.join(os.tmpdir(), "zenith-json-"));
    t.after(() => fs.rmSync(directory, { recursive: true, force: true }));
    return directory;
}

function waitForChild(child) {
    return new Promise((resolve, reject) => {
        let stderr = "";
        child.stderr?.setEncoding("utf8");
        child.stderr?.on("data", chunk => {
            stderr += chunk;
        });
        child.once("error", reject);
        child.once("exit", (code, signal) => {
            if (code === 0) {
                resolve();
                return;
            }
            reject(new Error(
                `Child exited with code ${code} and signal ${signal || "none"}: ${stderr.trim()}`
            ));
        });
    });
}

test("updateJsonSync serializes concurrent process updates", async t => {
    const directory = createTempDirectory(t);
    const file = path.join(directory, "music.json");
    const modulePath = require.resolve("../src/utils/jsonPersistence");
    const processCount = 4;
    const updatesPerProcess = 20;
    writeJsonSync(file, { count: 0 });

    const script = [
        `const { updateJsonSync } = require(${JSON.stringify(modulePath)});`,
        `const file = ${JSON.stringify(file)};`,
        `for (let i = 0; i < ${updatesPerProcess}; i += 1) {`,
        `  updateJsonSync(file, { defaultValue: { count: 0 } }, data => { data.count += 1; });`,
        "}"
    ].join("\n");
    const children = Array.from({ length: processCount }, () =>
        spawn(process.execPath, ["-e", script], { stdio: ["ignore", "ignore", "pipe"] })
    );

    await Promise.all(children.map(waitForChild));
    assert.equal(
        readJsonSync(file).count,
        processCount * updatesPerProcess
    );
});

test("writeJsonSync retries transient Windows rename locks", t => {
    const directory = createTempDirectory(t);
    const file = path.join(directory, "music.json");
    const originalRename = fs.renameSync;
    let failedAttempts = 0;
    fs.writeFileSync(file, JSON.stringify({ preserved: true }));

    fs.renameSync = function(source, target) {
        if (path.resolve(target) === path.resolve(file) && failedAttempts < 2) {
            failedAttempts += 1;
            const error = new Error("Temporary destination lock");
            error.code = "EPERM";
            throw error;
        }
        return originalRename.call(this, source, target);
    };

    try {
        writeJsonSync(file, { updated: true });
    } finally {
        fs.renameSync = originalRename;
    }

    assert.equal(failedAttempts, 2);
    assert.deepEqual(readJsonSync(file), { updated: true });
});

test("writeJsonSync preserves the previous file when rename remains blocked", t => {
    const directory = createTempDirectory(t);
    const file = path.join(directory, "music.json");
    const originalRename = fs.renameSync;
    const originalValue = { preserved: true };
    fs.writeFileSync(file, JSON.stringify(originalValue));

    fs.renameSync = function(source, target) {
        if (path.resolve(target) === path.resolve(file)) {
            const error = new Error("Persistent destination lock");
            error.code = "EPERM";
            throw error;
        }
        return originalRename.call(this, source, target);
    };

    try {
        assert.throws(
            () => writeJsonSync(file, { updated: true }),
            error => error.code === "EPERM"
        );
    } finally {
        fs.renameSync = originalRename;
    }

    assert.deepEqual(readJsonSync(file), originalValue);
    assert.deepEqual(fs.readdirSync(directory), ["music.json"]);
});
