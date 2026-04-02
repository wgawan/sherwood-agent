import type { JournalWatcherConfig } from "../types.js";
import type { WatcherHandlers } from "./types.js";
import { ProcessWatcherBase } from "./processWatcherBase.js";

export class JournalWatcher extends ProcessWatcherBase {
  constructor(private readonly config: JournalWatcherConfig, handlers: WatcherHandlers) {
    super(config.id, "journal", config.unit, config.category, handlers);
  }

  protected command(): { file: string; args: string[] } {
    return {
      file: "journalctl",
      args: ["-f", "-n", "0", "-o", "short-iso", "--unit", this.config.unit]
    };
  }
}
