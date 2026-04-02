import type { EvidencePack } from "../types.js";

export const SYSTEM_PROMPT =
  "You are a cautious Linux VPS log triage assistant. Use only the provided evidence. Return strict minified JSON only. No markdown. No prose outside JSON. Be brief and conservative. Do not recommend destructive actions by default.";

export function buildTriagePrompt(evidence: EvidencePack): string {
  return [
    SYSTEM_PROMPT,
    "Keys: severity,category,summary,likely_cause,recommendation,notify,confidence,benignness.",
    "Enums: severity=[info,low,medium,high,critical], category=[security,application,system,network,storage,backup,container,unknown], benignness=[routine_noise,suspicious,abnormal,dangerous,unknown].",
    "Keep summary, likely_cause, and recommendation short.",
    `Evidence=${JSON.stringify(evidence)}`
  ].join("\n");
}

export function buildRepairPrompt(rawResponse: string): string {
  return [
    SYSTEM_PROMPT,
    "Repair this into valid minified JSON with the required keys only.",
    rawResponse
  ].join("\n");
}
