import type { EvidencePack, IncidentRecord } from "../types.js";
import { redactLine } from "./redact.js";
import { summarizeStats } from "./summarizeStats.js";

export function buildEvidencePack(
  incident: IncidentRecord,
  redactors: RegExp[],
  maxLines = 40
): EvidencePack {
  const dedupedLines = [...new Set(incident.events.map((event) => redactLine(event.message, redactors)))].slice(
    -maxLines
  );
  const growthDeltaBytes =
    typeof incident.events[incident.events.length - 1]?.metadata?.deltaBytes === "number"
      ? (incident.events[incident.events.length - 1]?.metadata?.deltaBytes as number)
      : undefined;

  return {
    incidentId: incident.id,
    watcherId: incident.source.watcherId,
    sourceType: incident.source.sourceType,
    sourceName: incident.source.sourceName,
    category: incident.source.category,
    triggerType: incident.triggerType,
    firstSeen: incident.firstSeen,
    lastSeen: incident.lastSeen,
    count: incident.eventCount,
    recentLines: dedupedLines,
    summaryStats: summarizeStats(dedupedLines, growthDeltaBytes),
    baselineNote: incident.eventCount <= 3 ? "This source appears relatively quiet in the current incident window." : undefined
  };
}
