import type {
  EmailConfig,
  IncidentRecord,
  Severity,
  TriageResult,
  WatcherConfig
} from "../types.js";

const ORDER: Record<Severity, number> = {
  info: 10,
  low: 20,
  medium: 30,
  high: 40,
  critical: 50
};

export function severityAtOrAbove(left: Severity, right: Severity): boolean {
  return ORDER[left] >= ORDER[right];
}

export function shouldNotifyImmediately(incident: IncidentRecord, triage: TriageResult, watcher?: WatcherConfig): boolean {
  if (triage.severity === "critical" || triage.severity === "high") {
    return true;
  }

  if (incident.source.category === "security" && triage.notify && triage.benignness !== "routine_noise") {
    return true;
  }

  if (watcher?.notifySeverityAtOrAbove && severityAtOrAbove(triage.severity, watcher.notifySeverityAtOrAbove)) {
    return true;
  }

  return triage.notify && triage.severity === "medium" && incident.triggerType !== "keyword";
}

export function shouldSendEmailImmediately(triage: TriageResult, email?: EmailConfig): boolean {
  if (!email?.enabled) {
    return false;
  }
  const severities = email.sendForSeverities ?? ["critical"];
  return severities.some((severity) => severityAtOrAbove(triage.severity, severity));
}
