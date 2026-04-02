import type { DetectionEvent, LogEntry, Severity, WatcherConfig } from "../types.js";
import { compilePattern } from "../util/regex.js";

export class KeywordDetector {
  evaluate(entry: LogEntry, watcher: WatcherConfig): DetectionEvent[] {
    const includePatterns = (watcher.includePatterns ?? []).map((pattern) =>
      compilePattern(pattern, Boolean(watcher.caseSensitive), true)
    );
    const excludePatterns = (watcher.excludePatterns ?? []).map((pattern) =>
      compilePattern(pattern, Boolean(watcher.caseSensitive), true)
    );

    if (!includePatterns.length) {
      return [];
    }

    if (excludePatterns.some((regex) => regex.test(entry.message))) {
      return [];
    }

    const matches = includePatterns.filter((regex) => regex.test(entry.message));
    if (!matches.length) {
      return [];
    }

    return matches.map((match) => ({
      watcherId: watcher.id,
      sourceType: watcher.type,
      sourceName: "path" in watcher ? watcher.path : "unit" in watcher ? watcher.unit : watcher.container,
      category: watcher.category,
      timestamp: entry.timestamp,
      triggerType: "keyword",
      message: entry.message,
      matchedPattern: match.source,
      severityHint: defaultSeverityFor(entry.message),
      fingerprintHints: [],
      metadata: {}
    }));
  }
}

function defaultSeverityFor(message: string): Severity {
  const lower = message.toLowerCase();
  if (/\bfatal|panic|segfault|oom|disk full|backup failed\b/.test(lower)) {
    return "high";
  }
  if (/\bfailed password|invalid user|connection refused\b/.test(lower)) {
    return "medium";
  }
  return "low";
}
