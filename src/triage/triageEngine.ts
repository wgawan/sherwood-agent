import type { EvidencePack, TriageOutcome } from "../types.js";
import { triageResultSchema } from "./schema.js";
import { buildRepairPrompt, buildTriagePrompt } from "./prompt.js";
import { fallbackHeuristics } from "./fallbackHeuristics.js";
import { LlmClient } from "./llmClient.js";

function extractJson(text: string): string {
  const firstBrace = text.indexOf("{");
  const lastBrace = text.lastIndexOf("}");
  if (firstBrace === -1 || lastBrace === -1 || lastBrace <= firstBrace) {
    return text;
  }
  return text.slice(firstBrace, lastBrace + 1);
}

function normalizeCandidate(input: unknown): unknown {
  if (!input || typeof input !== "object") {
    return input;
  }

  const candidate = { ...(input as Record<string, unknown>) };

  if (typeof candidate.severity === "string") {
    candidate.severity = candidate.severity.toLowerCase();
  }
  if (typeof candidate.category === "string") {
    candidate.category = candidate.category.toLowerCase();
  }
  if (typeof candidate.benignness === "string") {
    candidate.benignness = candidate.benignness.toLowerCase();
  }

  if (typeof candidate.notify === "string") {
    const value = candidate.notify.toLowerCase();
    candidate.notify = ["true", "yes", "now", "admin", "immediate"].includes(value);
  }

  if (typeof candidate.confidence === "string") {
    const value = candidate.confidence.toLowerCase();
    if (["high", "strong"].includes(value)) {
      candidate.confidence = 0.85;
    } else if (["medium", "moderate"].includes(value)) {
      candidate.confidence = 0.6;
    } else if (["low", "weak"].includes(value)) {
      candidate.confidence = 0.35;
    }
  }

  return candidate;
}

export class TriageEngine {
  constructor(private readonly client: LlmClient, private readonly maxPromptChars: number) {}

  async triage(evidence: EvidencePack): Promise<TriageOutcome> {
    const prompt = buildTriagePrompt(evidence).slice(0, this.maxPromptChars);
    let rawResponse: string | undefined;

    try {
      rawResponse = await this.client.complete(prompt);
      const parsed = triageResultSchema.parse(normalizeCandidate(JSON.parse(extractJson(rawResponse))));
      return {
        result: parsed,
        llmFailed: false,
        usedFallback: false,
        rawResponse
      };
    } catch (firstError) {
      try {
        const repairResponse = await this.client.complete(buildRepairPrompt(rawResponse ?? String(firstError)));
        const parsed = triageResultSchema.parse(normalizeCandidate(JSON.parse(extractJson(repairResponse))));
        return {
          result: parsed,
          llmFailed: false,
          usedFallback: false,
          rawResponse: repairResponse
        };
      } catch {
        return {
          result: fallbackHeuristics(evidence),
          llmFailed: true,
          usedFallback: true
        };
      }
    }
  }
}
