import { readFile } from "node:fs/promises";
import YAML from "yaml";

import type { AppConfig } from "../types.js";
import { resolveAutoDiscoveredWatchers } from "./autoDiscover.js";
import { configSchema } from "./schema.js";

export async function loadConfig(path: string): Promise<AppConfig> {
  const raw = await readFile(path, "utf8");
  const parsed = YAML.parse(raw);
  return await resolveAutoDiscoveredWatchers(configSchema.parse(parsed));
}

export async function validateConfig(path: string): Promise<{ config: AppConfig; issues: string[] }> {
  const raw = await readFile(path, "utf8");
  const parsed = YAML.parse(raw);
  const result = configSchema.safeParse(parsed);

  if (result.success) {
    return { config: result.data, issues: [] };
  }

  return {
    config: parsed as AppConfig,
    issues: result.error.issues.map((issue) => `${issue.path.join(".") || "<root>"}: ${issue.message}`)
  };
}
