import test from "node:test";
import assert from "node:assert/strict";

import { shouldSendEmailImmediately } from "../src/notifications/notificationPolicy.js";

test("email policy sends when severity matches configured threshold list", () => {
  assert.equal(
    shouldSendEmailImmediately(
      {
        severity: "high",
        category: "security",
        summary: "x",
        likely_cause: "y",
        recommendation: "z",
        notify: true,
        confidence: 0.9,
        benignness: "dangerous"
      },
      {
        enabled: true,
        host: "smtp.example.com",
        port: 587,
        secure: false,
        from: "sherwood@example.com",
        to: ["you@example.com"],
        sendForSeverities: ["critical", "high"]
      }
    ),
    true
  );

  assert.equal(
    shouldSendEmailImmediately(
      {
        severity: "medium",
        category: "security",
        summary: "x",
        likely_cause: "y",
        recommendation: "z",
        notify: true,
        confidence: 0.9,
        benignness: "dangerous"
      },
      {
        enabled: true,
        host: "smtp.example.com",
        port: 587,
        secure: false,
        from: "sherwood@example.com",
        to: ["you@example.com"],
        sendForSeverities: ["critical", "high"]
      }
    ),
    false
  );
});
