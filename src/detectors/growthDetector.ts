import type { DetectionEvent, GrowthSample, GrowthWatcherConfig } from "../types.js";

export function detectGrowth(sample: GrowthSample, watcher: GrowthWatcherConfig): DetectionEvent | undefined {
  const baselineExceeded =
    sample.baselineBytes !== undefined &&
    watcher.baselineMultiplier !== undefined &&
    sample.deltaBytes > sample.baselineBytes * watcher.baselineMultiplier;
  const thresholdExceeded = sample.deltaBytes >= watcher.growthThresholdBytes;

  if (!thresholdExceeded && !baselineExceeded) {
    return undefined;
  }

  return {
    watcherId: watcher.id,
    sourceType: watcher.type,
    sourceName: watcher.path,
    category: watcher.category ?? "system",
    timestamp: sample.timestamp,
    triggerType: "growth",
    message: `Log growth spike detected: ${sample.deltaBytes} bytes`,
    severityHint:
      watcher.criticalThresholdBytes && sample.deltaBytes >= watcher.criticalThresholdBytes ? "critical" : "high",
    fingerprintHints: [watcher.path],
    metadata: {
      deltaBytes: sample.deltaBytes,
      previousSize: sample.previousSize,
      currentSize: sample.currentSize,
      baselineBytes: sample.baselineBytes
    }
  };
}
