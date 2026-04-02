import type { DetectionEvent } from "../types.js";

const IP_PATTERN = /\b(?:\d{1,3}\.){3}\d{1,3}\b/g;

export function fingerprintEvent(event: DetectionEvent): string {
  const normalizedMessage = event.matchedPattern
    ? event.matchedPattern
    : event.message
        .toLowerCase()
        .replace(IP_PATTERN, "<ip>")
        .replace(/\d+/g, "<n>")
        .replace(/\s+/g, " ")
        .slice(0, 160);

  const parts = [
    event.sourceType,
    event.watcherId,
    event.category ?? "unknown",
    event.triggerType,
    normalizedMessage,
    ...(event.fingerprintHints ?? [])
  ];

  return parts.join("|");
}

export function extractTopIps(lines: string[]): Array<{ value: string; count: number }> {
  const counts = new Map<string, number>();
  for (const line of lines) {
    for (const match of line.matchAll(IP_PATTERN)) {
      const ip = match[0];
      counts.set(ip, (counts.get(ip) ?? 0) + 1);
    }
  }

  return [...counts.entries()]
    .sort((left, right) => right[1] - left[1])
    .slice(0, 5)
    .map(([value, count]) => ({ value, count }));
}
