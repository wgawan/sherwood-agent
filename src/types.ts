export type Severity = "info" | "low" | "medium" | "high" | "critical";

export type Category =
  | "security"
  | "application"
  | "system"
  | "network"
  | "storage"
  | "backup"
  | "container"
  | "unknown";

export type Benignness =
  | "routine_noise"
  | "suspicious"
  | "abnormal"
  | "dangerous"
  | "unknown";

export type SourceType = "file-tail" | "journal" | "docker" | "growth";

export type TriggerType = "keyword" | "burst" | "growth" | "scheduled-digest";

export type IncidentState = "new" | "triaged" | "notified" | "suppressed" | "resolved";

export interface BurstRuleConfig {
  pattern: string;
  threshold: number;
  windowSeconds: number;
  category?: Category | undefined;
  caseSensitive?: boolean | undefined;
}

export interface WatcherBaseConfig {
  id: string;
  type: SourceType;
  category?: Category | undefined;
  includePatterns?: string[] | undefined;
  excludePatterns?: string[] | undefined;
  burstRules?: BurstRuleConfig[] | undefined;
  notifySeverityAtOrAbove?: Severity | undefined;
  caseSensitive?: boolean | undefined;
}

export interface FileTailWatcherConfig extends WatcherBaseConfig {
  type: "file-tail";
  path: string;
  pollIntervalMs?: number | undefined;
  startAtBeginning?: boolean | undefined;
}

export interface JournalWatcherConfig extends WatcherBaseConfig {
  type: "journal";
  unit: string;
}

export interface DockerWatcherConfig extends WatcherBaseConfig {
  type: "docker";
  container: string;
}

export interface GrowthWatcherConfig extends WatcherBaseConfig {
  type: "growth";
  path: string;
  checkEverySeconds: number;
  growthThresholdBytes: number;
  criticalThresholdBytes?: number | undefined;
  baselineWindowSamples?: number | undefined;
  baselineMultiplier?: number | undefined;
}

export type WatcherConfig =
  | FileTailWatcherConfig
  | JournalWatcherConfig
  | DockerWatcherConfig
  | GrowthWatcherConfig;

export interface ServerConfig {
  timezone: string;
  stateDir: string;
  logLevel: "debug" | "info" | "warn" | "error";
  bindAddress?: string | undefined;
  port?: number | undefined;
  maxQueueSize?: number | undefined;
}

export interface LlmConfig {
  endpoint: string;
  modelName: string;
  timeoutMs: number;
  maxPromptChars: number;
  maxResponseChars: number;
  authTokenEnvVar?: string | undefined;
}

export interface NtfyConfig {
  baseUrl: string;
  topic: string;
  tokenEnvVar?: string | undefined;
  username?: string | undefined;
  passwordEnvVar?: string | undefined;
  immediatePriority: string;
  digestPriority: string;
}

export interface EmailConfig {
  enabled: boolean;
  transport?: "smtp" | "sendmail" | undefined;
  host?: string | undefined;
  port?: number | undefined;
  secure?: boolean | undefined;
  userEnvVar?: string | undefined;
  passwordEnvVar?: string | undefined;
  from: string;
  to: string[];
  sendForSeverities?: Severity[] | undefined;
  sendDigest?: boolean | undefined;
  onNtfyFailure?: boolean | undefined;
  sendmailPath?: string | undefined;
  setupDomain?: string | undefined;
  setupHostname?: string | undefined;
}

export interface TriageConfig {
  digestEveryMinutes: number;
  dedupeWindowSeconds: number;
  incidentMergeWindowSeconds: number;
  redactPatterns: string[];
  digestLineCapPerSource?: number | undefined;
}

export interface ActionConfig {
  id: string;
  label: string;
  description?: string | undefined;
  command: string;
  args?: string[] | undefined;
  requiresApproval: boolean;
  risk: "low" | "medium" | "high";
}

export interface AutoDiscoverConfig {
  enabled: boolean;
  authLogs?: boolean | undefined;
  systemLogs?: boolean | undefined;
  webLogs?: boolean | undefined;
  journalUnits?: boolean | undefined;
  growthWatchers?: boolean | undefined;
}

export interface AppConfig {
  server: ServerConfig;
  llm: LlmConfig;
  ntfy: NtfyConfig;
  email?: EmailConfig | undefined;
  triage: TriageConfig;
  watchers: WatcherConfig[];
  actions: ActionConfig[];
  autoDiscover?: AutoDiscoverConfig | undefined;
}

export interface LogSourceRef {
  watcherId: string;
  sourceType: SourceType;
  sourceName: string;
  category?: Category | undefined;
}

export interface LogEntry extends LogSourceRef {
  timestamp: string;
  message: string;
}

export interface GrowthSample extends LogSourceRef {
  timestamp: string;
  path: string;
  previousSize: number;
  currentSize: number;
  deltaBytes: number;
  baselineBytes?: number | undefined;
}

export interface DetectionEvent extends LogSourceRef {
  timestamp: string;
  triggerType: TriggerType;
  message: string;
  matchedPattern?: string | undefined;
  severityHint?: Severity | undefined;
  fingerprintHints?: string[] | undefined;
  metadata?: Record<string, unknown> | undefined;
  sampleLines?: string[] | undefined;
}

export interface IncidentEvent {
  timestamp: string;
  message: string;
  metadata?: Record<string, unknown> | undefined;
}

export interface EvidenceStats {
  topIps?: Array<{ value: string; count: number }> | undefined;
  topErrorStrings?: Array<{ value: string; count: number }> | undefined;
  growthDeltaBytes?: number | undefined;
}

export interface EvidencePack {
  incidentId: string;
  watcherId: string;
  sourceType: SourceType;
  sourceName: string;
  category?: Category | undefined;
  triggerType: TriggerType;
  firstSeen: string;
  lastSeen: string;
  count: number;
  recentLines: string[];
  summaryStats?: EvidenceStats | undefined;
  baselineNote?: string | undefined;
}

export interface TriageResult {
  severity: Severity;
  category: Category;
  summary: string;
  likely_cause: string;
  recommendation: string;
  notify: boolean;
  confidence: number;
  benignness: Benignness;
}

export interface TriageOutcome {
  result: TriageResult;
  llmFailed: boolean;
  usedFallback: boolean;
  rawResponse?: string | undefined;
}

export interface IncidentRecord {
  id: string;
  fingerprint: string;
  state: IncidentState;
  firstSeen: string;
  lastSeen: string;
  source: LogSourceRef;
  triggerType: TriggerType;
  matchedPattern?: string | undefined;
  severityHint?: Severity | undefined;
  eventCount: number;
  events: IncidentEvent[];
  summaryStats?: EvidenceStats | undefined;
  llmResult?: TriageResult | undefined;
  llmFailed: boolean;
  notificationStatus: "pending" | "queued_digest" | "sent" | "failed";
  notificationLastTriedAt?: string | undefined;
  notificationError?: string | undefined;
  resolvedAt?: string | undefined;
}

export interface DeduperState {
  openIncidentIdsByFingerprint: Record<string, string>;
  lastNotifiedAtByFingerprint: Record<string, string>;
}

export interface DigestQueueItem {
  incidentId: string;
  queuedAt: string;
}

export interface ActionAuditEntry {
  actionId: string;
  executedAt: string;
  success: boolean;
  stdout?: string | undefined;
  stderr?: string | undefined;
  error?: string | undefined;
}

export interface HealthStatus {
  updatedAt: string;
  queueDepth: number;
  llm: "ok" | "degraded" | "down";
  ntfy: "ok" | "degraded" | "down";
  watchers: Record<string, { status: "ok" | "degraded" | "down"; detail?: string | undefined }>;
}
