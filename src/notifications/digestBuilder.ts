import type { IncidentRecord } from "../types.js";

export function buildDigestMessage(incidents: IncidentRecord[], windowDescription: string): string {
  const lines = incidents.map((incident) => {
    const summary = incident.llmResult?.summary ?? incident.events[incident.events.length - 1]?.message ?? "No summary";
    const severity = incident.llmResult?.severity ?? incident.severityHint ?? "low";
    const category = incident.llmResult?.category ?? incident.source.category ?? "unknown";
    return `- [${severity}/${category}] ${summary} (${incident.source.sourceName}, id: ${incident.id})`;
  });

  return [`Sherwood digest for ${windowDescription}`, "", ...lines].join("\n");
}

export function buildDigestSubject(windowDescription: string, count: number): string {
  return `Sherwood digest: ${count} incidents in ${windowDescription}`;
}
