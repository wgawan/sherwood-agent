import { stat } from "node:fs/promises";

import type { GrowthSample, GrowthWatcherConfig } from "../types.js";
import { nowIso, secondsToMs } from "../util/time.js";
import type { Watcher, WatcherHandlers } from "./types.js";

export class GrowthWatcher implements Watcher {
  private timer: NodeJS.Timeout | undefined;
  private previousSize = 0;
  private baseline: number[] = [];

  constructor(private readonly config: GrowthWatcherConfig, private readonly handlers: WatcherHandlers) {}

  async start(): Promise<void> {
    await this.initialize();
    this.timer = setInterval(() => {
      void this.poll();
    }, secondsToMs(this.config.checkEverySeconds));
  }

  async stop(): Promise<void> {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = undefined;
    }
  }

  private async initialize(): Promise<void> {
    try {
      const stats = await stat(this.config.path);
      this.previousSize = stats.size;
      await this.handlers.onHealth(this.config.id, "ok");
    } catch (error) {
      await this.handlers.onHealth(this.config.id, "degraded", String(error));
    }
  }

  private async poll(): Promise<void> {
    try {
      const stats = await stat(this.config.path);
      const deltaBytes = Math.max(0, stats.size - this.previousSize);
      const baselineBytes =
        this.baseline.length > 0 ? this.baseline.reduce((sum, value) => sum + value, 0) / this.baseline.length : undefined;

      const sample: GrowthSample = {
        watcherId: this.config.id,
        sourceType: "growth",
        sourceName: this.config.path,
        category: this.config.category,
        timestamp: nowIso(),
        path: this.config.path,
        previousSize: this.previousSize,
        currentSize: stats.size,
        deltaBytes,
        baselineBytes
      };

      this.previousSize = stats.size;
      this.baseline.push(deltaBytes);
      this.baseline = this.baseline.slice(-(this.config.baselineWindowSamples ?? 10));
      await this.handlers.onGrowthSample(sample);
      await this.handlers.onHealth(this.config.id, "ok");
    } catch (error) {
      await this.handlers.onHealth(this.config.id, "degraded", String(error));
    }
  }
}
