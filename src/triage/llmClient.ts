import type { LlmConfig } from "../types.js";

export class LlmClient {
  constructor(private readonly config: LlmConfig) {}

  async complete(prompt: string): Promise<string> {
    if (this.config.endpoint.includes("/api/generate")) {
      return await this.completeOllama(prompt);
    }

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), this.config.timeoutMs);
    try {
      const headers: Record<string, string> = {
        "content-type": "application/json"
      };
      if (this.config.authTokenEnvVar && process.env[this.config.authTokenEnvVar]) {
        headers.authorization = `Bearer ${process.env[this.config.authTokenEnvVar]}`;
      }

      const response = await fetch(this.config.endpoint, {
        method: "POST",
        headers,
        body: JSON.stringify({
          model: this.config.modelName,
          prompt,
          temperature: 0.1,
          n_predict: 512,
          stream: false
        }),
        signal: controller.signal
      });

      if (!response.ok) {
        throw new Error(`LLM request failed with ${response.status}`);
      }

      const data = (await response.json()) as Record<string, unknown>;
      const text =
        (typeof data.content === "string" && data.content) ||
        (typeof data.response === "string" && data.response) ||
        (Array.isArray(data.choices) &&
          typeof data.choices[0] === "object" &&
          data.choices[0] !== null &&
          typeof (data.choices[0] as { text?: unknown }).text === "string" &&
          ((data.choices[0] as { text: string }).text)) ||
        "";

      if (!text) {
        throw new Error("LLM response did not include text");
      }

      return text.slice(0, this.config.maxResponseChars);
    } finally {
      clearTimeout(timeout);
    }
  }

  private async completeOllama(prompt: string): Promise<string> {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), this.config.timeoutMs);
    try {
      const headers: Record<string, string> = {
        "content-type": "application/json"
      };
      if (this.config.authTokenEnvVar && process.env[this.config.authTokenEnvVar]) {
        headers.authorization = `Bearer ${process.env[this.config.authTokenEnvVar]}`;
      }

      const response = await fetch(this.config.endpoint, {
        method: "POST",
        headers,
        body: JSON.stringify({
          model: this.config.modelName,
          prompt,
          stream: true,
          think: false,
          options: {
            temperature: 0,
            num_predict: Math.min(256, Math.max(64, Math.floor(this.config.maxResponseChars / 8)))
          }
        }),
        signal: controller.signal
      });

      if (!response.ok) {
        throw new Error(`LLM request failed with ${response.status}`);
      }

      if (!response.body) {
        throw new Error("LLM response body missing");
      }

      const decoder = new TextDecoder();
      let buffer = "";
      let aggregated = "";

      for await (const chunk of response.body) {
        buffer += decoder.decode(chunk, { stream: true });
        let newlineIndex = buffer.indexOf("\n");
        while (newlineIndex !== -1) {
          const line = buffer.slice(0, newlineIndex).trim();
          buffer = buffer.slice(newlineIndex + 1);
          if (line) {
            const data = JSON.parse(line) as { response?: string; done?: boolean };
            aggregated += data.response ?? "";
            if (aggregated.length >= this.config.maxResponseChars) {
              controller.abort();
              return aggregated.slice(0, this.config.maxResponseChars);
            }
            if (data.done) {
              return aggregated.slice(0, this.config.maxResponseChars);
            }
          }
          newlineIndex = buffer.indexOf("\n");
        }
      }

      const trimmed = buffer.trim();
      if (trimmed) {
        const data = JSON.parse(trimmed) as { response?: string };
        aggregated += data.response ?? "";
      }

      if (!aggregated) {
        throw new Error("LLM response did not include text");
      }

      return aggregated.slice(0, this.config.maxResponseChars);
    } finally {
      clearTimeout(timeout);
    }
  }
}
