import { createReadStream } from "node:fs";
import { stat } from "node:fs/promises";

import type { FileTailWatcherConfig, LogEntry } from "../types.js";
import { nowIso } from "../util/time.js";
import type { Watcher, WatcherHandlers } from "./types.js";

interface FileIdentity {
  ino?: number;
  position: number;
}

export class FileTailWatcher implements Watcher {
  private timer: NodeJS.Timeout | undefined;
  private identity: FileIdentity = { position: 0 };
  private partial = "";
  private running = false;

  constructor(private readonly config: FileTailWatcherConfig, private readonly handlers: WatcherHandlers) {}

  async start(): Promise<void> {
    this.running = true;
    await this.initializePosition();
    this.timer = setInterval(() => {
      void this.poll();
    }, this.config.pollIntervalMs ?? 1000);
  }

  async stop(): Promise<void> {
    this.running = false;
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = undefined;
    }
  }

  private async initializePosition(): Promise<void> {
    try {
      const stats = await stat(this.config.path);
      this.identity = {
        ino: stats.ino,
        position: this.config.startAtBeginning ? 0 : stats.size
      };
      await this.handlers.onHealth(this.config.id, "ok");
    } catch (error) {
      const code = (error as NodeJS.ErrnoException).code;
      await this.handlers.onHealth(this.config.id, "degraded", code === "ENOENT" ? "file missing at startup" : String(error));
    }
  }

  private async poll(): Promise<void> {
    if (!this.running) {
      return;
    }

    try {
      const stats = await stat(this.config.path);
      const rotated = this.identity.ino !== undefined && this.identity.ino !== stats.ino;
      const truncated = stats.size < this.identity.position;

      if (rotated || truncated) {
        this.identity.position = 0;
        this.identity.ino = stats.ino;
        this.partial = "";
      }

      if (stats.size === this.identity.position) {
        await this.handlers.onHealth(this.config.id, "ok");
        return;
      }

      const content = await this.readChunk(this.identity.position, stats.size - 1);
      this.identity.position = stats.size;
      this.identity.ino = stats.ino;
      await this.handlers.onHealth(this.config.id, "ok");
      await this.emitLines(content);
    } catch (error) {
      const code = (error as NodeJS.ErrnoException).code;
      await this.handlers.onHealth(this.config.id, "degraded", code === "ENOENT" ? "file not found" : String(error));
    }
  }

  private async readChunk(start: number, end: number): Promise<string> {
    return await new Promise<string>((resolve, reject) => {
      let buffer = "";
      const stream = createReadStream(this.config.path, {
        start,
        end,
        encoding: "utf8"
      });

      stream.on("data", (chunk: string | Buffer) => {
        buffer += chunk.toString();
      });
      stream.on("error", reject);
      stream.on("end", () => resolve(buffer));
    });
  }

  private async emitLines(content: string): Promise<void> {
    const combined = `${this.partial}${content}`;
    const lines = combined.split(/\r?\n/);
    this.partial = lines.pop() ?? "";
    for (const line of lines) {
      const entry: LogEntry = {
        watcherId: this.config.id,
        sourceType: "file-tail",
        sourceName: this.config.path,
        category: this.config.category,
        timestamp: nowIso(),
        message: line
      };
      await this.handlers.onLogEntry(entry);
    }
  }
}
