import test from "node:test";
import assert from "node:assert/strict";

import { buildEvidencePack } from "../src/evidence/buildEvidencePack.js";
import { buildRedactors, redactLine } from "../src/evidence/redact.js";

test("redaction removes secrets from lines", () => {
  const redactors = buildRedactors(["(?i)password=\\S+"]);
  const redacted = redactLine("user=alice password=hunter2", redactors);
  assert.equal(redacted, "user=alice [REDACTED]");
});

test("evidence pack dedupes repeated lines", () => {
  const evidence = buildEvidencePack(
    {
      id: "inc-1",
      fingerprint: "fp",
      state: "new",
      firstSeen: "2026-04-02T00:00:00.000Z",
      lastSeen: "2026-04-02T00:00:10.000Z",
      source: {
        watcherId: "auth",
        sourceType: "file-tail",
        sourceName: "/var/log/auth.log",
        category: "security"
      },
      triggerType: "keyword",
      eventCount: 2,
      events: [
        { timestamp: "2026-04-02T00:00:01.000Z", message: "Failed password for root from 203.0.113.10" },
        { timestamp: "2026-04-02T00:00:02.000Z", message: "Failed password for root from 203.0.113.10" }
      ],
      llmFailed: false,
      notificationStatus: "pending"
    },
    []
  );

  assert.equal(evidence.recentLines.length, 1);
});
