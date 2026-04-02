import test from "node:test";
import assert from "node:assert/strict";

import { resolveAutoDiscoveredWatchers } from "../src/config/autoDiscover.js";
import type { AppConfig } from "../src/types.js";

function baseConfig(): AppConfig {
  return {
    server: {
      timezone: "America/Chicago",
      stateDir: ".tmp",
      logLevel: "info"
    },
    llm: {
      endpoint: "http://127.0.0.1:11434/api/generate",
      modelName: "qwen3.5:0.8b",
      timeoutMs: 1000,
      maxPromptChars: 1000,
      maxResponseChars: 1000
    },
    ntfy: {
      baseUrl: "https://ntfy.wally.dev",
      topic: "sherwood-vps",
      tokenEnvVar: "NTFY_TOKEN",
      immediatePriority: "high",
      digestPriority: "default"
    },
    triage: {
      digestEveryMinutes: 10,
      dedupeWindowSeconds: 60,
      incidentMergeWindowSeconds: 300,
      redactPatterns: []
    },
    autoDiscover: {
      enabled: true,
      authLogs: true,
      systemLogs: true,
      webLogs: true,
      journalUnits: true,
      growthWatchers: true
    },
    watchers: [],
    actions: []
  };
}

test("auto-discovery adds standard watchers for existing files", async () => {
  const config = await resolveAutoDiscoveredWatchers(baseConfig(), async (path) =>
    ["/var/log/auth.log", "/var/log/syslog", "/var/log/nginx/error.log"].includes(path)
  );

  const ids = config.watchers.map((watcher) => watcher.id);
  assert.ok(ids.includes("auto-auth-log"));
  assert.ok(ids.includes("auto-auth-log-growth"));
  assert.ok(ids.includes("auto-syslog"));
  assert.ok(ids.includes("auto-syslog-growth"));
  assert.ok(ids.includes("auto-nginx-error"));
  assert.ok(ids.includes("auto-ssh-journal"));
});

test("explicit watchers suppress duplicate auto-discovered watchers", async () => {
  const config = await resolveAutoDiscoveredWatchers(
    {
      ...baseConfig(),
      watchers: [
        {
          id: "auth-log",
          type: "file-tail",
          path: "/var/log/auth.log"
        }
      ]
    },
    async (path) => path === "/var/log/auth.log"
  );

  const authWatchers = config.watchers.filter(
    (watcher) => watcher.type === "file-tail" && "path" in watcher && watcher.path === "/var/log/auth.log"
  );
  assert.equal(authWatchers.length, 1);
});
