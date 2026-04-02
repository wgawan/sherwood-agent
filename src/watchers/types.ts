import type { GrowthSample, LogEntry } from "../types.js";

export interface WatcherHandlers {
  onLogEntry(entry: LogEntry): Promise<void>;
  onGrowthSample(sample: GrowthSample): Promise<void>;
  onHealth(watcherId: string, status: "ok" | "degraded" | "down", detail?: string): Promise<void>;
}

export interface Watcher {
  start(): Promise<void>;
  stop(): Promise<void>;
}
