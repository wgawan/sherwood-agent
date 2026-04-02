import type { DeduperState } from "../types.js";
import { diffMs } from "../util/time.js";

export class Deduper {
  constructor(private readonly state: DeduperState) {}

  findOpenIncidentId(
    fingerprint: string,
    nowIso: string,
    incidentMergeWindowSeconds: number,
    lastSeenByIncidentId: Record<string, string>
  ): string | undefined {
    const incidentId = this.state.openIncidentIdsByFingerprint[fingerprint];
    if (!incidentId) {
      return undefined;
    }

    const lastSeen = lastSeenByIncidentId[incidentId];
    if (!lastSeen) {
      delete this.state.openIncidentIdsByFingerprint[fingerprint];
      return undefined;
    }

    const withinWindow = diffMs(nowIso, lastSeen) <= incidentMergeWindowSeconds * 1000;
    if (!withinWindow) {
      delete this.state.openIncidentIdsByFingerprint[fingerprint];
      return undefined;
    }

    return incidentId;
  }

  rememberOpenIncident(fingerprint: string, incidentId: string): void {
    this.state.openIncidentIdsByFingerprint[fingerprint] = incidentId;
  }

  clearOpenIncident(fingerprint: string): void {
    delete this.state.openIncidentIdsByFingerprint[fingerprint];
  }

  shouldNotify(fingerprint: string, nowIso: string, dedupeWindowSeconds: number): boolean {
    const lastNotifiedAt = this.state.lastNotifiedAtByFingerprint[fingerprint];
    if (!lastNotifiedAt) {
      return true;
    }
    return diffMs(nowIso, lastNotifiedAt) > dedupeWindowSeconds * 1000;
  }

  markNotified(fingerprint: string, nowIso: string): void {
    this.state.lastNotifiedAtByFingerprint[fingerprint] = nowIso;
  }
}
