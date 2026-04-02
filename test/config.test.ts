import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { validateConfig } from "../src/config/loadConfig.js";

test("validateConfig returns issues for invalid config", async () => {
  const dir = await mkdtemp(join(tmpdir(), "sherwood-config-"));
  const path = join(dir, "config.yaml");
  await writeFile(path, "server:\n  timezone: America/Chicago\n", "utf8");

  const result = await validateConfig(path);
  assert.ok(result.issues.length > 0);
});
