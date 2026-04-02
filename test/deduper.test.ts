import test from "node:test";
import assert from "node:assert/strict";

import { Deduper } from "../src/incidents/deduper.js";

test("deduper respects merge windows and notify cooldown", () => {
  const deduper = new Deduper({
    openIncidentIdsByFingerprint: { abc: "inc-1" },
    lastNotifiedAtByFingerprint: {}
  });

  const mergeTarget = deduper.findOpenIncidentId("abc", "2026-04-02T00:05:00.000Z", 600, {
    "inc-1": "2026-04-02T00:00:00.000Z"
  });
  assert.equal(mergeTarget, "inc-1");

  assert.equal(deduper.shouldNotify("abc", "2026-04-02T00:05:00.000Z", 600), true);
  deduper.markNotified("abc", "2026-04-02T00:05:00.000Z");
  assert.equal(deduper.shouldNotify("abc", "2026-04-02T00:10:00.000Z", 600), false);
});
