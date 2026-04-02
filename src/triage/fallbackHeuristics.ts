import type { EvidencePack, TriageResult } from "../types.js";

function severityFor(lines: string): TriageResult {
  const lower = lines.toLowerCase();

  if (/\bdisk full|no space left|out of disk\b/.test(lower)) {
    return {
      severity: "high",
      category: "storage",
      summary: "Storage exhaustion symptoms detected.",
      likely_cause: "A filesystem or log volume appears full or nearly full.",
      recommendation: "Check disk usage, identify the largest growth source, and free or expand storage.",
      notify: true,
      confidence: 0.78,
      benignness: "dangerous"
    };
  }

  if (/\boom|out of memory|killed process\b/.test(lower)) {
    return {
      severity: "high",
      category: "system",
      summary: "Out-of-memory behavior detected.",
      likely_cause: "A service or workload exceeded available memory on the VPS.",
      recommendation: "Inspect memory pressure, restart only the affected service if needed, and reduce workload or increase memory.",
      notify: true,
      confidence: 0.76,
      benignness: "dangerous"
    };
  }

  if (/\bbackup failed|backup error|snapshot failed\b/.test(lower)) {
    return {
      severity: "high",
      category: "backup",
      summary: "Backup failure detected.",
      likely_cause: "A scheduled backup job reported an error or incomplete run.",
      recommendation: "Verify the backup job status, storage target, and rerun after confirming the failure cause.",
      notify: true,
      confidence: 0.74,
      benignness: "abnormal"
    };
  }

  if (/\bfailed password|invalid user\b/.test(lower)) {
    const highSeverity = /\bfailed password\b/g.test(lower) && lower.split("failed password").length - 1 >= 10;
    return {
      severity: highSeverity ? "high" : "medium",
      category: "security",
      summary: "SSH authentication probing detected.",
      likely_cause: "Repeated failed SSH login attempts or username enumeration from external hosts.",
      recommendation: "Review source IPs, confirm SSH hardening and fail2ban or firewall rules, and block persistent offenders if needed.",
      notify: true,
      confidence: 0.81,
      benignness: highSeverity ? "dangerous" : "suspicious"
    };
  }

  if (/\bsegfault|panic|fatal\b/.test(lower)) {
    return {
      severity: "high",
      category: "application",
      summary: "Application crash symptoms detected.",
      likely_cause: "A service is crashing or entering an unstable loop.",
      recommendation: "Check the affected service logs, recent deploys, and restart behavior before applying a controlled restart.",
      notify: true,
      confidence: 0.73,
      benignness: "abnormal"
    };
  }

  if (/\bconnection refused|network is unreachable|timeout\b/.test(lower)) {
    return {
      severity: "medium",
      category: "network",
      summary: "Network instability symptoms detected.",
      likely_cause: "A dependent service or remote endpoint appears unavailable or intermittently failing.",
      recommendation: "Check upstream reachability, local firewall changes, and service health on both sides of the connection.",
      notify: false,
      confidence: 0.62,
      benignness: "abnormal"
    };
  }

  return {
    severity: "low",
    category: "unknown",
    summary: "Low-confidence log anomaly detected.",
    likely_cause: "The evidence is limited and does not clearly identify a single cause.",
    recommendation: "Review the recent log lines and watch whether the pattern repeats before taking action.",
    notify: false,
    confidence: 0.35,
    benignness: "unknown"
  };
}

export function fallbackHeuristics(evidence: EvidencePack): TriageResult {
  return severityFor(evidence.recentLines.join("\n"));
}
