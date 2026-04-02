import type { Server } from "node:http";

import { ActionExecutor } from "./actions/actionExecutor.js";
import { ActionRegistry } from "./actions/actionRegistry.js";
import { createApiServer } from "./api/server.js";
import { KeywordDetector } from "./detectors/keywordDetector.js";
import { BurstDetector } from "./detectors/burstDetector.js";
import { detectGrowth } from "./detectors/growthDetector.js";
import { buildEvidencePack } from "./evidence/buildEvidencePack.js";
import { buildRedactors } from "./evidence/redact.js";
import { IncidentCollector } from "./incidents/incidentCollector.js";
import { IncidentStore } from "./incidents/incidentStore.js";
import { buildDigestMessage, buildDigestSubject } from "./notifications/digestBuilder.js";
import { EmailNotifier } from "./notifications/emailNotifier.js";
import { NtfyClient } from "./notifications/ntfyClient.js";
import { shouldNotifyImmediately, shouldSendEmailImmediately } from "./notifications/notificationPolicy.js";
import { loadConfig } from "./config/loadConfig.js";
import { LlmClient } from "./triage/llmClient.js";
import { TriageEngine } from "./triage/triageEngine.js";
import type {
  AppConfig,
  DetectionEvent,
  GrowthSample,
  IncidentRecord,
  LogEntry,
  WatcherConfig
} from "./types.js";
import { Logger } from "./util/logger.js";
import { minutesToMs, nowIso } from "./util/time.js";
import { createWatcher } from "./watchers/index.js";
import type { Watcher } from "./watchers/types.js";

export class SherwoodApp {
  private readonly logger: Logger;
  private readonly store: IncidentStore;
  private readonly collector: IncidentCollector;
  private readonly triageEngine: TriageEngine;
  private readonly ntfyClient: NtfyClient;
  private readonly emailNotifier: EmailNotifier | undefined;
  private readonly actionRegistry: ActionRegistry;
  private readonly actionExecutor: ActionExecutor;
  private readonly keywordDetector = new KeywordDetector();
  private readonly burstDetector = new BurstDetector();
  private readonly redactors: RegExp[];
  private readonly watchers: Watcher[] = [];
  private queue: DetectionEvent[] = [];
  private processing = false;
  private digestTimer: NodeJS.Timeout | undefined;
  private apiServer: Server | undefined;

  constructor(private readonly config: AppConfig) {
    this.logger = new Logger(config.server.logLevel, { service: "sherwood" });
    this.store = new IncidentStore(config.server.stateDir);
    this.collector = new IncidentCollector(
      this.store,
      config.triage.dedupeWindowSeconds,
      config.triage.incidentMergeWindowSeconds
    );
    this.triageEngine = new TriageEngine(new LlmClient(config.llm), config.llm.maxPromptChars);
    this.ntfyClient = new NtfyClient(config.ntfy);
    this.emailNotifier = config.email?.enabled ? new EmailNotifier(config.email) : undefined;
    this.actionRegistry = new ActionRegistry(config.actions);
    this.actionExecutor = new ActionExecutor(this.actionRegistry, this.store);
    this.redactors = buildRedactors(config.triage.redactPatterns);
  }

  static async fromConfigPath(path: string): Promise<SherwoodApp> {
    const config = await loadConfig(path);
    return new SherwoodApp(config);
  }

  async init(): Promise<void> {
    await this.store.init();
    for (const watcherConfig of this.config.watchers) {
      this.logger.info("watcher configured", {
        watcherId: watcherConfig.id,
        type: watcherConfig.type,
        source:
          "path" in watcherConfig
            ? watcherConfig.path
            : "unit" in watcherConfig
              ? watcherConfig.unit
              : watcherConfig.container
      });
      this.watchers.push(
        createWatcher(watcherConfig, {
          onLogEntry: (entry) => this.handleLogEntry(entry),
          onGrowthSample: (sample) => this.handleGrowthSample(sample),
          onHealth: (watcherId, status, detail) =>
            this.store.setHealthStatus({
              watchers: {
                [watcherId]: {
                  status,
                  detail
                }
              }
            })
        })
      );
    }
  }

  async start(): Promise<void> {
    await this.init();
    await Promise.all(this.watchers.map((watcher) => watcher.start()));

    this.digestTimer = setInterval(() => {
      void this.runDigest();
    }, minutesToMs(this.config.triage.digestEveryMinutes));

    this.apiServer = createApiServer({
      bindAddress: this.config.server.bindAddress ?? "127.0.0.1",
      port: this.config.server.port ?? 9472,
      store: this.store,
      actionRegistry: this.actionRegistry,
      actionExecutor: this.actionExecutor,
      triggerDigest: () => this.runDigest()
    });
    this.logger.info("sherwood started", { watchers: this.config.watchers.length });
  }

  async stop(): Promise<void> {
    if (this.digestTimer) {
      clearInterval(this.digestTimer);
      this.digestTimer = undefined;
    }
    await Promise.all(this.watchers.map((watcher) => watcher.stop()));
    await new Promise<void>((resolve, reject) => {
      if (!this.apiServer) {
        resolve();
        return;
      }
      this.apiServer.close((error) => {
        if (error) {
          reject(error);
          return;
        }
        resolve();
      });
    });
  }

  getStore(): IncidentStore {
    return this.store;
  }

  getActionRegistry(): ActionRegistry {
    return this.actionRegistry;
  }

  getActionExecutor(): ActionExecutor {
    return this.actionExecutor;
  }

  async runDigest(): Promise<void> {
    const queue = this.store.getDigestQueue();
    if (!queue.length) {
      return;
    }

    const incidents = queue
      .map((item) => this.store.getIncident(item.incidentId))
      .filter((incident): incident is IncidentRecord => Boolean(incident));
    if (!incidents.length) {
      await this.store.clearDigestQueue(queue.map((item) => item.incidentId));
      return;
    }

    const body = buildDigestMessage(incidents, `${this.config.triage.digestEveryMinutes} minutes`);
    this.logger.info("sending digest", { incidentCount: incidents.length, topic: this.config.ntfy.topic });
    await this.ntfyClient.send({
      title: "Sherwood digest",
      body,
      priority: this.config.ntfy.digestPriority,
      tags: ["digest", "ops"],
      markdown: true
    });
    if (this.config.email?.enabled && this.config.email.sendDigest) {
      await this.emailNotifier?.send({
        subject: buildDigestSubject(`${this.config.triage.digestEveryMinutes} minutes`, incidents.length),
        text: body
      });
      this.logger.info("digest email sent", { incidentCount: incidents.length });
    }
    await this.store.clearDigestQueue(incidents.map((incident) => incident.id));
  }

  async testNtfy(): Promise<void> {
    await this.ntfyClient.send({
      title: "Sherwood test alert",
      body: "Sherwood can reach ntfy.",
      priority: this.config.ntfy.immediatePriority,
      tags: ["test"],
      markdown: false
    });
  }

  async testEmail(): Promise<void> {
    if (!this.emailNotifier || !this.config.email?.enabled) {
      throw new Error("email notifications are not enabled");
    }
    await this.emailNotifier.verify();
    await this.emailNotifier.send({
      subject: "Sherwood test email",
      text: "Sherwood can reach SMTP."
    });
  }

  async testLlm(): Promise<boolean> {
    const result = await this.triageEngine.triage({
      incidentId: "health-check",
      watcherId: "health-check",
      sourceType: "file-tail",
      sourceName: "health-check",
      triggerType: "keyword",
      firstSeen: nowIso(),
      lastSeen: nowIso(),
      count: 1,
      recentLines: ["Failed password for invalid user root from 203.0.113.10 port 22 ssh2"]
    });
    return !result.llmFailed;
  }

  async triageLines(lines: string[], watcherId = "manual"): Promise<unknown> {
    const evidence = {
      incidentId: "manual-triage",
      watcherId,
      sourceType: "file-tail" as const,
      sourceName: watcherId,
      category: "unknown" as const,
      triggerType: "keyword" as const,
      firstSeen: nowIso(),
      lastSeen: nowIso(),
      count: lines.length,
      recentLines: lines
    };
    return await this.triageEngine.triage(evidence);
  }

  private async handleLogEntry(entry: LogEntry): Promise<void> {
    const watcher = this.findWatcherConfig(entry.watcherId);
    if (!watcher) {
      return;
    }
    const detectionEvents = [
      ...this.keywordDetector.evaluate(entry, watcher),
      ...this.burstDetector.evaluate(entry, watcher)
    ];

    for (const event of detectionEvents) {
      await this.enqueue(event);
    }
  }

  private async handleGrowthSample(sample: GrowthSample): Promise<void> {
    const watcher = this.findWatcherConfig(sample.watcherId);
    if (!watcher || watcher.type !== "growth") {
      return;
    }

    const event = detectGrowth(sample, watcher);
    if (event) {
      await this.enqueue(event);
    }
  }

  private async enqueue(event: DetectionEvent): Promise<void> {
    const maxQueueSize = this.config.server.maxQueueSize ?? 200;
    this.logger.info("detection queued", {
      watcherId: event.watcherId,
      triggerType: event.triggerType,
      message: event.message,
      severityHint: event.severityHint
    });
    if (this.queue.length >= maxQueueSize) {
      if (event.severityHint === "low" || event.severityHint === "info") {
        this.logger.warn("dropping low-priority detection because queue is full", {
          watcherId: event.watcherId,
          queueDepth: this.queue.length
        });
        return;
      }
      this.queue = this.queue.slice(-Math.floor(maxQueueSize / 2));
    }

    this.queue.push(event);
    await this.store.setHealthStatus({ queueDepth: this.queue.length });

    if (!this.processing) {
      void this.processQueue();
    }
  }

  private async processQueue(): Promise<void> {
    this.processing = true;

    while (this.queue.length) {
      const event = this.queue.shift();
      if (!event) {
        continue;
      }

      const watcher = this.findWatcherConfig(event.watcherId);
      const collectResult = await this.collector.ingest(event);
      if (!collectResult.shouldTriage) {
        continue;
      }

      const evidence = buildEvidencePack(collectResult.incident, this.redactors);
      const triage = await this.triageEngine.triage(evidence);
      collectResult.incident.llmResult = triage.result;
      collectResult.incident.llmFailed = triage.llmFailed;
      collectResult.incident.state = "triaged";
      collectResult.incident.summaryStats = evidence.summaryStats;
      await this.store.upsertIncident(collectResult.incident);
      this.logger.info("incident triaged", {
        incidentId: collectResult.incident.id,
        fingerprint: collectResult.fingerprint,
        triggerType: collectResult.incident.triggerType,
        severity: triage.result.severity,
        category: triage.result.category,
        llmFailed: triage.llmFailed,
        notifySuggested: triage.result.notify,
        eventCount: collectResult.incident.eventCount
      });

      const passesDedupe = this.collector.shouldNotify(collectResult.fingerprint, event.timestamp);
      const policyWantsImmediate = shouldNotifyImmediately(collectResult.incident, triage.result, watcher);
      const notifyNow = passesDedupe && policyWantsImmediate;

      if (notifyNow) {
        await this.sendImmediateNotification(collectResult.incident, triage.result);
        await this.collector.markNotified(collectResult.fingerprint, event.timestamp);
      } else {
        if (!passesDedupe) {
          this.logger.info("notification suppressed by dedupe window", {
            incidentId: collectResult.incident.id,
            fingerprint: collectResult.fingerprint
          });
        } else {
          this.logger.info("incident queued for digest", {
            incidentId: collectResult.incident.id,
            severity: triage.result.severity,
            policyWantsImmediate,
            modelNotify: triage.result.notify
          });
        }
        await this.store.enqueueDigest(collectResult.incident.id);
        collectResult.incident.notificationStatus = "queued_digest";
        await this.store.upsertIncident(collectResult.incident);
      }
    }

    this.processing = false;
    await this.store.setHealthStatus({ queueDepth: 0 });
  }

  private async sendImmediateNotification(incident: IncidentRecord, triage: NonNullable<IncidentRecord["llmResult"]>): Promise<void> {
    const body = [
      `Severity: ${triage.severity}`,
      `Category: ${triage.category}`,
      `Summary: ${triage.summary}`,
      `Likely cause: ${triage.likely_cause}`,
      `Recommended action: ${triage.recommendation}`,
      `Source: ${incident.source.sourceName}`,
      `Count: ${incident.eventCount}`,
      `Incident id: ${incident.id}`
    ].join("\n");

    let emailSent = false;
    try {
      this.logger.info("sending immediate notification", {
        incidentId: incident.id,
        severity: triage.severity,
        category: triage.category,
        topic: this.config.ntfy.topic,
        baseUrl: this.config.ntfy.baseUrl
      });
      await this.ntfyClient.send({
        title: `Sherwood ${triage.severity} ${triage.category} alert`,
        body,
        priority: this.config.ntfy.immediatePriority,
        tags: ["sherwood", triage.category, triage.severity],
        markdown: false
      });
      incident.notificationStatus = "sent";
      incident.state = "notified";
      await this.store.setHealthStatus({ ntfy: "ok" });
      this.logger.info("notification sent", { incidentId: incident.id });
    } catch (error) {
      incident.notificationStatus = "failed";
      incident.notificationError = String(error);
      await this.store.enqueueDigest(incident.id);
      await this.store.setHealthStatus({ ntfy: "degraded" });
      this.logger.error("notification failed", {
        incidentId: incident.id,
        error: String(error),
        baseUrl: this.config.ntfy.baseUrl,
        topic: this.config.ntfy.topic
      });
      if (this.emailNotifier && this.config.email?.enabled && this.config.email.onNtfyFailure) {
        await this.sendEmailAlert(incident, triage, "ntfy delivery failed");
        emailSent = true;
      }
    }
    if (!emailSent && this.emailNotifier && shouldSendEmailImmediately(triage, this.config.email)) {
      await this.sendEmailAlert(incident, triage, "severity policy matched");
    }
    incident.notificationLastTriedAt = nowIso();
    await this.store.upsertIncident(incident);
  }

  private async sendEmailAlert(
    incident: IncidentRecord,
    triage: NonNullable<IncidentRecord["llmResult"]>,
    reason: string
  ): Promise<void> {
    if (!this.emailNotifier) {
      return;
    }

    this.logger.info("sending email notification", {
      incidentId: incident.id,
      severity: triage.severity,
      reason
    });
    await this.emailNotifier.send({
      subject: `Sherwood ${triage.severity} ${triage.category} alert`,
      text: [
        `Reason: ${reason}`,
        `Severity: ${triage.severity}`,
        `Category: ${triage.category}`,
        `Summary: ${triage.summary}`,
        `Likely cause: ${triage.likely_cause}`,
        `Recommended action: ${triage.recommendation}`,
        `Source: ${incident.source.sourceName}`,
        `Count: ${incident.eventCount}`,
        `Incident id: ${incident.id}`
      ].join("\n")
    });
  }

  private findWatcherConfig(watcherId: string): WatcherConfig | undefined {
    return this.config.watchers.find((watcher) => watcher.id === watcherId);
  }
}
