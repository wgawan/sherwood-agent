import { spawn, type ChildProcess } from "node:child_process";
import readline from "node:readline";

import type { Category, LogEntry, SourceType } from "../types.js";
import { nowIso, secondsToMs } from "../util/time.js";
import type { Watcher, WatcherHandlers } from "./types.js";

export abstract class ProcessWatcherBase implements Watcher {
  private child: ChildProcess | undefined;
  private stopped = false;

  constructor(
    private readonly watcherId: string,
    private readonly sourceType: SourceType,
    private readonly sourceName: string,
    private readonly category: Category | undefined,
    private readonly handlers: WatcherHandlers
  ) {}

  protected abstract command(): { file: string; args: string[] };

  async start(): Promise<void> {
    this.stopped = false;
    this.spawnChild();
  }

  async stop(): Promise<void> {
    this.stopped = true;
    this.child?.kill("SIGTERM");
  }

  private spawnChild(): void {
    const { file, args } = this.command();
    const child = spawn(file, args, {
      stdio: ["ignore", "pipe", "pipe"]
    });
    this.child = child;

    const reader = readline.createInterface({ input: child.stdout });
    reader.on("line", (line) => {
      const entry: LogEntry = {
        watcherId: this.watcherId,
        sourceType: this.sourceType,
        sourceName: this.sourceName,
        category: this.category,
        timestamp: nowIso(),
        message: line
      };
      void this.handlers.onLogEntry(entry);
    });

    child.stderr.on("data", (chunk) => {
      void this.handlers.onHealth(this.watcherId, "degraded", chunk.toString("utf8").trim());
    });

    child.on("spawn", () => {
      void this.handlers.onHealth(this.watcherId, "ok");
    });

    child.on("exit", (code, signal) => {
      if (this.stopped) {
        return;
      }
      void this.handlers.onHealth(
        this.watcherId,
        "degraded",
        `process exited code=${code ?? "null"} signal=${signal ?? "null"}`
      );
      setTimeout(() => this.spawnChild(), secondsToMs(5));
    });
  }
}
