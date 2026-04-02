import { z } from "zod";

export const triageResultSchema = z.object({
  severity: z.enum(["info", "low", "medium", "high", "critical"]),
  category: z.enum([
    "security",
    "application",
    "system",
    "network",
    "storage",
    "backup",
    "container",
    "unknown"
  ]),
  summary: z.string().min(1),
  likely_cause: z.string().min(1),
  recommendation: z.string().min(1),
  notify: z.boolean(),
  confidence: z.number().min(0).max(1),
  benignness: z.enum(["routine_noise", "suspicious", "abnormal", "dangerous", "unknown"])
});
