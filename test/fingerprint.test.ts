import test from "node:test";
import assert from "node:assert/strict";

import { fingerprintEvent } from "../src/incidents/fingerprint.js";

test("fingerprint normalizes IPs and numbers", () => {
  const fingerprint = fingerprintEvent({
    watcherId: "auth",
    sourceType: "file-tail",
    sourceName: "/var/log/auth.log",
    category: "security",
    timestamp: "2026-04-02T00:00:00.000Z",
    triggerType: "keyword",
    message: "Failed password for root from 203.0.113.10 port 22 ssh2"
  });

  assert.match(fingerprint, /<ip>/);
  assert.match(fingerprint, /<n>/);
});
