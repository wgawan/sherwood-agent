import test from "node:test";
import assert from "node:assert/strict";

import { TriageEngine } from "../src/triage/triageEngine.js";

class FakeClient {
  private index = 0;

  constructor(private readonly responses: Array<string | Error>) {}

  async complete(): Promise<string> {
    const next = this.responses[this.index++];
    if (next instanceof Error) {
      throw next;
    }
    return next ?? "";
  }
}

const evidence = {
  incidentId: "inc-1",
  watcherId: "auth",
  sourceType: "file-tail" as const,
  sourceName: "/var/log/auth.log",
  category: "security" as const,
  triggerType: "keyword" as const,
  firstSeen: "2026-04-02T00:00:00.000Z",
  lastSeen: "2026-04-02T00:00:10.000Z",
  count: 3,
  recentLines: ["Failed password for invalid user root from 203.0.113.10"]
};

test("triage engine parses strict JSON", async () => {
  const engine = new TriageEngine(
    new FakeClient([
      JSON.stringify({
        severity: "medium",
        category: "security",
        summary: "SSH probing detected.",
        likely_cause: "Repeated failed logins from an external host.",
        recommendation: "Review SSH hardening and block persistent offenders.",
        notify: true,
        confidence: 0.9,
        benignness: "suspicious"
      })
    ]) as never,
    5000
  );

  const result = await engine.triage(evidence);
  assert.equal(result.llmFailed, false);
  assert.equal(result.result.category, "security");
});

test("triage engine falls back when LLM and repair fail", async () => {
  const engine = new TriageEngine(new FakeClient([new Error("down"), new Error("still down")]) as never, 5000);
  const result = await engine.triage(evidence);
  assert.equal(result.llmFailed, true);
  assert.equal(result.usedFallback, true);
});
