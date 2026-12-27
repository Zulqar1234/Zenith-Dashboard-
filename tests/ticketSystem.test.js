"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const test = require("node:test");
const ticketSystem = require("../ticketSystem");

test("ticket panel counter settings seed and reset the persisted counter", (t) => {
  const writes = [];
  t.mock.method(fs, "writeFileSync", (_filename, content) => {
    writes.push(JSON.parse(content));
  });
  t.mock.method(fs, "renameSync", () => {});

  const guildId = "853456789012345692";
  const panelId = "counter-test-panel";
  const counterKey = `${guildId}:${panelId}`;
  ticketSystem.syncTicketCounters(guildId, {
    tickets: {
      panels: [{ id: panelId, ticketCount: 14 }],
    },
  });
  let persisted = writes[writes.length - 1];
  assert.equal(persisted.counters[counterKey], 14);
  assert.equal(persisted.counterSeeds[counterKey], 14);

  const writeCount = writes.length;
  ticketSystem.syncTicketCounters(guildId, {
    tickets: {
      panels: [{ id: panelId, ticketCount: 14 }],
    },
  });
  assert.equal(writes.length, writeCount);

  ticketSystem.syncTicketCounters(guildId, {
    tickets: {
      panels: [{ id: panelId, ticketCount: 3 }],
    },
  });
  persisted = writes[writes.length - 1];
  assert.equal(persisted.counters[counterKey], 3);
  assert.equal(persisted.counterSeeds[counterKey], 3);
});
