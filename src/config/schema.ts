import { z } from "zod";

const severitySchema = z.enum(["info", "low", "medium", "high", "critical"]);
const categorySchema = z.enum([
  "security",
  "application",
  "system",
  "network",
  "storage",
  "backup",
  "container",
  "unknown"
]);

const burstRuleSchema = z.object({
  pattern: z.string().min(1),
  threshold: z.number().int().positive(),
  windowSeconds: z.number().int().positive(),
  category: categorySchema.optional(),
  caseSensitive: z.boolean().optional()
});

const watcherBase = z.object({
  id: z.string().min(1),
  category: categorySchema.optional(),
  includePatterns: z.array(z.string().min(1)).optional().default([]),
  excludePatterns: z.array(z.string().min(1)).optional().default([]),
  burstRules: z.array(burstRuleSchema).optional().default([]),
  notifySeverityAtOrAbove: severitySchema.optional(),
  caseSensitive: z.boolean().optional()
});

const fileTailWatcherSchema = watcherBase.extend({
  type: z.literal("file-tail"),
  path: z.string().min(1),
  pollIntervalMs: z.number().int().positive().optional().default(1000),
  startAtBeginning: z.boolean().optional().default(false)
});

const journalWatcherSchema = watcherBase.extend({
  type: z.literal("journal"),
  unit: z.string().min(1)
});

const dockerWatcherSchema = watcherBase.extend({
  type: z.literal("docker"),
  container: z.string().min(1)
});

const growthWatcherSchema = watcherBase.extend({
  type: z.literal("growth"),
  path: z.string().min(1),
  checkEverySeconds: z.number().int().positive(),
  growthThresholdBytes: z.number().int().positive(),
  criticalThresholdBytes: z.number().int().positive().optional(),
  baselineWindowSamples: z.number().int().positive().optional().default(10),
  baselineMultiplier: z.number().positive().optional().default(10)
});

export const configSchema = z.object({
  server: z.object({
    timezone: z.string().min(1),
    stateDir: z.string().min(1),
    logLevel: z.enum(["debug", "info", "warn", "error"]).default("info"),
    bindAddress: z.string().optional().default("127.0.0.1"),
    port: z.number().int().positive().optional().default(9472),
    maxQueueSize: z.number().int().positive().optional().default(200)
  }),
  llm: z.object({
    endpoint: z.string().url(),
    modelName: z.string().min(1),
    timeoutMs: z.number().int().positive(),
    maxPromptChars: z.number().int().positive(),
    maxResponseChars: z.number().int().positive(),
    authTokenEnvVar: z.string().optional()
  }),
  ntfy: z.object({
    baseUrl: z.string().url(),
    topic: z.string().min(1),
    tokenEnvVar: z.string().optional(),
    username: z.string().optional(),
    passwordEnvVar: z.string().optional(),
    immediatePriority: z.string().min(1).default("high"),
    digestPriority: z.string().min(1).default("default")
  }),
  email: z
    .object({
      enabled: z.boolean().default(false),
      transport: z.enum(["smtp", "sendmail"]).optional().default("smtp"),
      host: z.string().min(1).optional(),
      port: z.number().int().positive().optional(),
      secure: z.boolean().optional().default(false),
      userEnvVar: z.string().optional(),
      passwordEnvVar: z.string().optional(),
      from: z.string().email(),
      to: z.array(z.string().email()).min(1),
      sendForSeverities: z.array(severitySchema).optional().default(["critical"]),
      sendDigest: z.boolean().optional().default(false),
      onNtfyFailure: z.boolean().optional().default(true),
      sendmailPath: z.string().optional().default("/usr/sbin/sendmail"),
      setupDomain: z.string().optional(),
      setupHostname: z.string().optional()
    })
    .refine(
      (value) =>
        value.transport === "sendmail" ||
        (Boolean(value.host) && Boolean(value.port)),
      "email.host and email.port are required when email.transport is smtp"
    )
    .optional(),
  triage: z.object({
    digestEveryMinutes: z.number().int().positive(),
    dedupeWindowSeconds: z.number().int().positive(),
    incidentMergeWindowSeconds: z.number().int().positive(),
    redactPatterns: z.array(z.string().min(1)).default([]),
    digestLineCapPerSource: z.number().int().positive().optional().default(30)
  }),
  autoDiscover: z
    .object({
      enabled: z.boolean().default(false),
      authLogs: z.boolean().optional().default(true),
      systemLogs: z.boolean().optional().default(true),
      webLogs: z.boolean().optional().default(true),
      journalUnits: z.boolean().optional().default(true),
      growthWatchers: z.boolean().optional().default(true)
    })
    .optional(),
  watchers: z.array(
    z.discriminatedUnion("type", [
      fileTailWatcherSchema,
      journalWatcherSchema,
      dockerWatcherSchema,
      growthWatcherSchema
    ])
  ).default([]),
  actions: z
    .array(
      z.object({
        id: z.string().min(1),
        label: z.string().min(1),
        description: z.string().optional(),
        command: z.string().min(1),
        args: z.array(z.string()).optional().default([]),
        requiresApproval: z.boolean().default(true),
        risk: z.enum(["low", "medium", "high"]).default("medium")
      })
    )
    .default([])
});

export type ParsedConfig = z.infer<typeof configSchema>;
