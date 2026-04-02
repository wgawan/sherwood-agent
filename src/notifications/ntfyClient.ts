import type { NtfyConfig } from "../types.js";

export interface NtfyMessage {
  title: string;
  body: string;
  priority: string;
  tags?: string[];
  markdown?: boolean;
}

export class NtfyClient {
  constructor(private readonly config: NtfyConfig) {}

  async send(message: NtfyMessage): Promise<void> {
    const headers: Record<string, string> = {
      "content-type": "text/plain; charset=utf-8",
      title: message.title,
      priority: message.priority
    };

    if (message.tags?.length) {
      headers.tags = message.tags.join(",");
    }

    if (message.markdown) {
      headers.markdown = "yes";
    }

    if (this.config.username && this.config.passwordEnvVar && process.env[this.config.passwordEnvVar]) {
      const basic = Buffer.from(`${this.config.username}:${process.env[this.config.passwordEnvVar]}`, "utf8").toString(
        "base64"
      );
      headers.authorization = `Basic ${basic}`;
    } else {
      const token = this.resolveToken();
      if (token) {
        headers.authorization = `Bearer ${token}`;
      }
    }

    const url = `${this.config.baseUrl.replace(/\/$/, "")}/${this.config.topic}`;
    const response = await fetch(url, {
      method: "POST",
      headers,
      body: message.body
    });

    if (!response.ok) {
      throw new Error(`ntfy request failed with ${response.status}`);
    }
  }

  private resolveToken(): string | undefined {
    const value = this.config.tokenEnvVar;
    if (!value) {
      return undefined;
    }

    if (process.env[value]) {
      return process.env[value];
    }

    if (value.startsWith("tk_")) {
      return value;
    }

    return undefined;
  }
}
