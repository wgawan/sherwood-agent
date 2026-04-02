import test from "node:test";
import assert from "node:assert/strict";

import { shouldNotifyImmediately } from "../src/notifications/notificationPolicy.js";

test("security incidents notify immediately by default when suspicious", () => {
  const result = shouldNotifyImmediately(
    {
      id: "inc-1",
      fingerprint: "fp",
      state: "triaged",
      firstSeen: "2026-04-02T00:00:00.000Z",
      lastSeen: "2026-04-02T00:00:10.000Z",
      source: {
        watcherId: "auth",
        sourceType: "file-tail",
        sourceName: "/var/log/auth.log",
        category: "security"
      },
      triggerType: "burst",
      eventCount: 10,
      events: [],
      llmFailed: false,
      notificationStatus: "pending"
    },
    {
      severity: "medium",
      category: "security",
      summary: "SSH probing",
      likely_cause: "Bot traffic",
      recommendation: "Review IPs",
      notify: true,
      confidence: 0.9,
      benignness: "suspicious"
    }
  );

  assert.equal(result, true);
});
