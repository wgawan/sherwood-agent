import type { WatcherConfig } from "../types.js";
import { DockerWatcher } from "./dockerWatcher.js";
import { FileTailWatcher } from "./fileTailWatcher.js";
import { GrowthWatcher } from "./growthWatcher.js";
import { JournalWatcher } from "./journalWatcher.js";
import type { Watcher, WatcherHandlers } from "./types.js";

export function createWatcher(config: WatcherConfig, handlers: WatcherHandlers): Watcher {
  switch (config.type) {
    case "file-tail":
      return new FileTailWatcher(config, handlers);
    case "journal":
      return new JournalWatcher(config, handlers);
    case "docker":
      return new DockerWatcher(config, handlers);
    case "growth":
      return new GrowthWatcher(config, handlers);
    default:
      throw new Error(`Unsupported watcher type: ${(config as WatcherConfig).type}`);
  }
}
