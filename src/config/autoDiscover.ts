import { access } from "node:fs/promises";
import { constants } from "node:fs";

import type { AppConfig, GrowthWatcherConfig, JournalWatcherConfig, WatcherConfig } from "../types.js";

async function pathExists(path: string): Promise<boolean> {
  try {
    await access(path, constants.R_OK);
    return true;
  } catch {
    return false;
  }
}

type PathExistsFn = (path: string) => Promise<boolean>;

function watcherIdentity(watcher: WatcherConfig): string {
  if ("path" in watcher) {
    return `${watcher.type}:${watcher.path}`;
  }
  if ("unit" in watcher) {
    return `${watcher.type}:${watcher.unit}`;
  }
  return `${watcher.type}:${watcher.container}`;
}

function mergeWatchers(explicit: WatcherConfig[], discovered: WatcherConfig[]): WatcherConfig[] {
  const identities = new Set(explicit.map(watcherIdentity));
  const ids = new Set(explicit.map((watcher) => watcher.id));
  const merged = [...explicit];

  for (const watcher of discovered) {
    const identity = watcherIdentity(watcher);
    if (identities.has(identity) || ids.has(watcher.id)) {
      continue;
    }
    merged.push(watcher);
    identities.add(identity);
    ids.add(watcher.id);
  }

  return merged;
}

async function discoverFileWatchers(config: AppConfig, exists: PathExistsFn): Promise<WatcherConfig[]> {
  const discovered: WatcherConfig[] = [];
  const auto = config.autoDiscover;
  if (!auto?.enabled) {
    return discovered;
  }

  if (auto.authLogs !== false) {
    const authCandidates = [
      { id: "auto-auth-log", path: "/var/log/auth.log" },
      { id: "auto-secure-log", path: "/var/log/secure" }
    ];
    for (const candidate of authCandidates) {
      if (!(await exists(candidate.path))) {
        continue;
      }
      discovered.push({
        id: candidate.id,
        type: "file-tail",
        path: candidate.path,
        category: "security",
        includePatterns: ["(?i)failed password", "(?i)invalid user", "(?i)authentication failure"],
        burstRules: [{ pattern: "(?i)failed password", threshold: 10, windowSeconds: 300 }],
        notifySeverityAtOrAbove: "medium",
        pollIntervalMs: 1000
      });
      if (auto.growthWatchers !== false) {
        discovered.push(buildGrowthWatcher(candidate.id, candidate.path, "security"));
      }
      break;
    }
  }

  if (auto.systemLogs !== false) {
    const systemCandidates = [
      { id: "auto-syslog", path: "/var/log/syslog" },
      { id: "auto-messages", path: "/var/log/messages" },
      { id: "auto-kern-log", path: "/var/log/kern.log" }
    ];
    for (const candidate of systemCandidates) {
      if (!(await exists(candidate.path))) {
        continue;
      }
      discovered.push({
        id: candidate.id,
        type: "file-tail",
        path: candidate.path,
        category: "system",
        includePatterns: [
          "(?i)error",
          "(?i)fatal",
          "(?i)panic",
          "(?i)segfault",
          "(?i)out of memory",
          "(?i)disk full",
          "(?i)oom"
        ],
        notifySeverityAtOrAbove: "high",
        pollIntervalMs: 1000
      });
      if (auto.growthWatchers !== false) {
        discovered.push(buildGrowthWatcher(candidate.id, candidate.path, "system"));
      }
      break;
    }
  }

  if (auto.webLogs !== false) {
    const webCandidates = [
      { id: "auto-nginx-error", path: "/var/log/nginx/error.log", category: "application" as const },
      { id: "auto-apache-error", path: "/var/log/apache2/error.log", category: "application" as const },
      { id: "auto-httpd-error", path: "/var/log/httpd/error_log", category: "application" as const }
    ];
    for (const candidate of webCandidates) {
      if (!(await exists(candidate.path))) {
        continue;
      }
      discovered.push({
        id: candidate.id,
        type: "file-tail",
        path: candidate.path,
        category: candidate.category,
        includePatterns: ["(?i)error", "(?i)fatal", "(?i)panic", "(?i)upstream timed out", "(?i)connection refused"],
        notifySeverityAtOrAbove: "medium",
        pollIntervalMs: 1000
      });
    }
  }

  if (auto.journalUnits !== false) {
    const journalCandidates: JournalWatcherConfig[] = [
      {
        id: "auto-ssh-journal",
        type: "journal",
        unit: "ssh.service",
        category: "security",
        includePatterns: ["(?i)failed password", "(?i)invalid user", "(?i)authentication failure"],
        burstRules: [{ pattern: "(?i)failed password", threshold: 10, windowSeconds: 300 }],
        notifySeverityAtOrAbove: "medium"
      },
      {
        id: "auto-sshd-journal",
        type: "journal",
        unit: "sshd.service",
        category: "security",
        includePatterns: ["(?i)failed password", "(?i)invalid user", "(?i)authentication failure"],
        burstRules: [{ pattern: "(?i)failed password", threshold: 10, windowSeconds: 300 }],
        notifySeverityAtOrAbove: "medium"
      }
    ];
    discovered.push(...journalCandidates);
  }

  return discovered;
}

function buildGrowthWatcher(baseId: string, path: string, category: GrowthWatcherConfig["category"]): GrowthWatcherConfig {
  return {
    id: `${baseId}-growth`,
    type: "growth",
    path,
    category,
    checkEverySeconds: 60,
    growthThresholdBytes: 5 * 1024 * 1024,
    criticalThresholdBytes: 10 * 1024 * 1024,
    baselineWindowSamples: 10,
    baselineMultiplier: 10
  };
}

export async function resolveAutoDiscoveredWatchers(
  config: AppConfig,
  exists: PathExistsFn = pathExists
): Promise<AppConfig> {
  const discovered = await discoverFileWatchers(config, exists);
  if (!discovered.length) {
    return config;
  }

  return {
    ...config,
    watchers: mergeWatchers(config.watchers, discovered)
  };
}
