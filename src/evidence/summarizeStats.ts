import type { EvidenceStats } from "../types.js";
import { extractTopIps } from "../incidents/fingerprint.js";

const ERROR_PREFIX = /\b(error|fatal|panic|segfault|oom|backup failed|disk full)\b/i;

export function summarizeStats(lines: string[], growthDeltaBytes?: number): EvidenceStats | undefined {
  const topIps = extractTopIps(lines);
  const errorCounts = new Map<string, number>();

  for (const line of lines) {
    if (!ERROR_PREFIX.test(line)) {
      continue;
    }
    const key = line.toLowerCase().slice(0, 120);
    errorCounts.set(key, (errorCounts.get(key) ?? 0) + 1);
  }

  const topErrorStrings = [...errorCounts.entries()]
    .sort((left, right) => right[1] - left[1])
    .slice(0, 5)
    .map(([value, count]) => ({ value, count }));

  if (!topIps.length && !topErrorStrings.length && growthDeltaBytes === undefined) {
    return undefined;
  }

  return {
    topIps: topIps.length ? topIps : undefined,
    topErrorStrings: topErrorStrings.length ? topErrorStrings : undefined,
    growthDeltaBytes
  };
}
