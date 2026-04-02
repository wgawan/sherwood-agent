import test from "node:test";
import assert from "node:assert/strict";

import { BurstDetector } from "../src/detectors/burstDetector.js";
import { detectGrowth } from "../src/detectors/growthDetector.js";

test("burst detector triggers once when threshold is reached", () => {
  const detector = new BurstDetector();
  const watcher = {
    id: "auth",
    type: "file-tail" as const,
    path: "/var/log/auth.log",
    category: "security" as const,
    burstRules: [{ pattern: "Failed password", threshold: 3, windowSeconds: 60 }]
  };

  const results = [1, 2, 3].flatMap((index) =>
    detector.evaluate(
      {
        watcherId: "auth",
        sourceType: "file-tail",
        sourceName: "/var/log/auth.log",
        category: "security",
        timestamp: `2026-04-02T00:00:0${index}.000Z`,
        message: "Failed password for root from 203.0.113.10"
      },
      watcher
    )
  );

  assert.equal(results.length, 1);
  assert.equal(results[0]?.triggerType, "burst");
});

test("growth detector emits event on critical growth", () => {
  const event = detectGrowth(
    {
      watcherId: "growth",
      sourceType: "growth",
      sourceName: "/var/log/syslog",
      timestamp: "2026-04-02T00:00:00.000Z",
      path: "/var/log/syslog",
      previousSize: 100,
      currentSize: 6000,
      deltaBytes: 5900,
      baselineBytes: 100
    },
    {
      id: "growth",
      type: "growth",
      path: "/var/log/syslog",
      checkEverySeconds: 60,
      growthThresholdBytes: 5000,
      criticalThresholdBytes: 5500
    }
  );

  assert.ok(event);
  assert.equal(event?.severityHint, "critical");
});
