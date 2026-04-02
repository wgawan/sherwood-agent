import { join } from "node:path";

import type {
  ActionAuditEntry,
  DeduperState,
  DigestQueueItem,
  HealthStatus,
  IncidentRecord
} from "../types.js";
import { ensureDir, readJsonFile, writeJsonFileAtomic } from "../util/fs.js";
import { nowIso } from "../util/time.js";

interface IncidentStateFiles {
  incidents: string;
  dedupe: string;
  digest: string;
  audit: string;
  health: string;
}

export class IncidentStore {
  private readonly files: IncidentStateFiles;
  private incidents = new Map<string, IncidentRecord>();
  private dedupeState: DeduperState = {
    openIncidentIdsByFingerprint: {},
    lastNotifiedAtByFingerprint: {}
  };
  private digestQueue: DigestQueueItem[] = [];
  private actionAudit: ActionAuditEntry[] = [];
  private healthStatus: HealthStatus = {
    updatedAt: nowIso(),
    queueDepth: 0,
    llm: "ok",
    ntfy: "ok",
    watchers: {}
  };

  constructor(private readonly stateDir: string) {
    this.files = {
      incidents: join(stateDir, "incidents.json"),
      dedupe: join(stateDir, "dedupe.json"),
      digest: join(stateDir, "digest-queue.json"),
      audit: join(stateDir, "action-audit.json"),
      health: join(stateDir, "health.json")
    };
  }

  async init(): Promise<void> {
    await ensureDir(this.stateDir);
    const [incidents, dedupeState, digestQueue, actionAudit, healthStatus] = await Promise.all([
      readJsonFile<IncidentRecord[]>(this.files.incidents, []),
      readJsonFile<DeduperState>(this.files.dedupe, {
        openIncidentIdsByFingerprint: {},
        lastNotifiedAtByFingerprint: {}
      }),
      readJsonFile<DigestQueueItem[]>(this.files.digest, []),
      readJsonFile<ActionAuditEntry[]>(this.files.audit, []),
      readJsonFile<HealthStatus>(this.files.health, {
        updatedAt: nowIso(),
        queueDepth: 0,
        llm: "ok",
        ntfy: "ok",
        watchers: {}
      })
    ]);

    this.incidents = new Map(incidents.map((incident) => [incident.id, incident]));
    this.dedupeState = dedupeState;
    this.digestQueue = digestQueue;
    this.actionAudit = actionAudit;
    this.healthStatus = healthStatus;
  }

  getDeduperState(): DeduperState {
    return this.dedupeState;
  }

  getAllIncidents(): IncidentRecord[] {
    return [...this.incidents.values()].sort((left, right) => (left.lastSeen < right.lastSeen ? 1 : -1));
  }

  getRecentIncidents(limit = 20): IncidentRecord[] {
    return this.getAllIncidents().slice(0, limit);
  }

  getIncident(id: string): IncidentRecord | undefined {
    return this.incidents.get(id);
  }

  getLastSeenByIncidentId(): Record<string, string> {
    return Object.fromEntries([...this.incidents.values()].map((incident) => [incident.id, incident.lastSeen]));
  }

  async upsertIncident(incident: IncidentRecord): Promise<void> {
    this.incidents.set(incident.id, incident);
    await this.flushIncidents();
  }

  async resolveIncident(id: string): Promise<IncidentRecord | undefined> {
    const incident = this.incidents.get(id);
    if (!incident) {
      return undefined;
    }

    incident.state = "resolved";
    incident.resolvedAt = nowIso();
    await this.flushIncidents();
    return incident;
  }

  async enqueueDigest(incidentId: string): Promise<void> {
    if (this.digestQueue.some((item) => item.incidentId === incidentId)) {
      return;
    }
    this.digestQueue.push({ incidentId, queuedAt: nowIso() });
    await this.flushDigestQueue();
  }

  getDigestQueue(): DigestQueueItem[] {
    return [...this.digestQueue];
  }

  async clearDigestQueue(incidentIds: string[]): Promise<void> {
    const incidentIdSet = new Set(incidentIds);
    this.digestQueue = this.digestQueue.filter((item) => !incidentIdSet.has(item.incidentId));
    await this.flushDigestQueue();
  }

  async appendActionAudit(entry: ActionAuditEntry): Promise<void> {
    this.actionAudit.push(entry);
    this.actionAudit = this.actionAudit.slice(-200);
    await writeJsonFileAtomic(this.files.audit, this.actionAudit);
  }

  getActionAudit(): ActionAuditEntry[] {
    return [...this.actionAudit];
  }

  async setHealthStatus(status: Partial<HealthStatus>): Promise<void> {
    this.healthStatus = {
      ...this.healthStatus,
      ...status,
      watchers: {
        ...this.healthStatus.watchers,
        ...status.watchers
      },
      updatedAt: nowIso()
    };
    await writeJsonFileAtomic(this.files.health, this.healthStatus);
  }

  getHealthStatus(): HealthStatus {
    return this.healthStatus;
  }

  async persistDeduperState(): Promise<void> {
    await writeJsonFileAtomic(this.files.dedupe, this.dedupeState);
  }

  private async flushIncidents(): Promise<void> {
    await writeJsonFileAtomic(this.files.incidents, this.getAllIncidents());
  }

  private async flushDigestQueue(): Promise<void> {
    await writeJsonFileAtomic(this.files.digest, this.digestQueue);
  }
}
