import type { DockerWatcherConfig } from "../types.js";
import type { WatcherHandlers } from "./types.js";
import { ProcessWatcherBase } from "./processWatcherBase.js";

export class DockerWatcher extends ProcessWatcherBase {
  constructor(private readonly config: DockerWatcherConfig, handlers: WatcherHandlers) {
    super(config.id, "docker", config.container, config.category, handlers);
  }

  protected command(): { file: string; args: string[] } {
    return {
      file: "docker",
      args: ["logs", "-f", "--timestamps", this.config.container]
    };
  }
}
