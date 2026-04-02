import type { BurstRuleConfig, DetectionEvent, LogEntry, WatcherConfig } from "../types.js";
import { compilePattern } from "../util/regex.js";

interface BurstState {
  timestamps: number[];
  lastTriggeredAt?: number;
}

export class BurstDetector {
  private readonly state = new Map<string, BurstState>();

  evaluate(entry: LogEntry, watcher: WatcherConfig): DetectionEvent[] {
    const events: DetectionEvent[] = [];
    for (const rule of watcher.burstRules ?? []) {
      const regex = compilePattern(rule.pattern, Boolean(rule.caseSensitive ?? watcher.caseSensitive), true);
      if (!regex.test(entry.message)) {
        continue;
      }

      const key = `${watcher.id}:${rule.pattern}`;
      const burstState = this.state.get(key) ?? { timestamps: [] };
      const now = new Date(entry.timestamp).getTime();
      burstState.timestamps.push(now);
      burstState.timestamps = burstState.timestamps.filter((value) => now - value <= rule.windowSeconds * 1000);

      const thresholdHit = burstState.timestamps.length >= rule.threshold;
      const recentlyTriggered =
        burstState.lastTriggeredAt !== undefined && now - burstState.lastTriggeredAt <= rule.windowSeconds * 1000;

      if (thresholdHit && !recentlyTriggered) {
        burstState.lastTriggeredAt = now;
        events.push(this.buildBurstEvent(entry, watcher, rule, burstState.timestamps.length));
      }

      this.state.set(key, burstState);
    }

    return events;
  }

  private buildBurstEvent(
    entry: LogEntry,
    watcher: WatcherConfig,
    rule: BurstRuleConfig,
    count: number
  ): DetectionEvent {
    return {
      watcherId: watcher.id,
      sourceType: watcher.type,
      sourceName: "path" in watcher ? watcher.path : "unit" in watcher ? watcher.unit : watcher.container,
      category: rule.category ?? watcher.category,
      timestamp: entry.timestamp,
      triggerType: "burst",
      message: `Burst detected for ${rule.pattern}: ${count} matches within ${rule.windowSeconds}s`,
      matchedPattern: rule.pattern,
      severityHint: count >= rule.threshold * 2 ? "high" : "medium",
      fingerprintHints: [rule.pattern],
      metadata: {
        count,
        windowSeconds: rule.windowSeconds
      },
      sampleLines: [entry.message]
    };
  }
}
