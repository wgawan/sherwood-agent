import { randomUUID } from "node:crypto";

import type { DetectionEvent, IncidentEvent, IncidentRecord } from "../types.js";
import type { IncidentStore } from "./incidentStore.js";
import { Deduper } from "./deduper.js";
import { fingerprintEvent } from "./fingerprint.js";

export interface CollectorResult {
  incident: IncidentRecord;
  fingerprint: string;
  created: boolean;
  shouldTriage: boolean;
}

export class IncidentCollector {
  private readonly deduper: Deduper;

  constructor(
    private readonly store: IncidentStore,
    private readonly dedupeWindowSeconds: number,
    private readonly incidentMergeWindowSeconds: number
  ) {
    this.deduper = new Deduper(this.store.getDeduperState());
  }

  async ingest(event: DetectionEvent): Promise<CollectorResult> {
    const fingerprint = fingerprintEvent(event);
    const mergeTargetId = this.deduper.findOpenIncidentId(
      fingerprint,
      event.timestamp,
      this.incidentMergeWindowSeconds,
      this.store.getLastSeenByIncidentId()
    );

    const incident = mergeTargetId ? this.store.getIncident(mergeTargetId) : undefined;
    const created = !incident;
    const next = incident ?? this.createIncident(event, fingerprint);

    next.lastSeen = event.timestamp;
    next.state = next.state === "resolved" ? "new" : next.state;
    next.eventCount += 1;
    if (!next.matchedPattern && event.matchedPattern) {
      next.matchedPattern = event.matchedPattern;
    }
    if (!next.severityHint && event.severityHint) {
      next.severityHint = event.severityHint;
    }

    const incidentEvent: IncidentEvent = {
      timestamp: event.timestamp,
      message: event.message,
      metadata: event.metadata
    };
    next.events.push(incidentEvent);
    next.events = next.events.slice(-100);

    if (event.sampleLines?.length) {
      for (const line of event.sampleLines) {
        next.events.push({ timestamp: event.timestamp, message: line });
      }
      next.events = next.events.slice(-100);
    }

    await this.store.upsertIncident(next);
    this.deduper.rememberOpenIncident(fingerprint, next.id);
    await this.store.persistDeduperState();

    return {
      incident: next,
      fingerprint,
      created,
      shouldTriage: created || event.triggerType !== "keyword" || next.eventCount % 10 === 0
    };
  }

  shouldNotify(fingerprint: string, nowIso: string): boolean {
    return this.deduper.shouldNotify(fingerprint, nowIso, this.dedupeWindowSeconds);
  }

  async markNotified(fingerprint: string, nowIso: string): Promise<void> {
    this.deduper.markNotified(fingerprint, nowIso);
    await this.store.persistDeduperState();
  }

  private createIncident(event: DetectionEvent, fingerprint: string): IncidentRecord {
    return {
      id: randomUUID(),
      fingerprint,
      state: "new",
      firstSeen: event.timestamp,
      lastSeen: event.timestamp,
      source: {
        watcherId: event.watcherId,
        sourceType: event.sourceType,
        sourceName: event.sourceName,
        category: event.category
      },
      triggerType: event.triggerType,
      matchedPattern: event.matchedPattern,
      severityHint: event.severityHint,
      eventCount: 0,
      events: [],
      llmFailed: false,
      notificationStatus: "pending"
    };
  }
}
