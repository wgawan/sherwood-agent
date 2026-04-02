import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rename, writeFile, appendFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { FileTailWatcher } from "../src/watchers/fileTailWatcher.js";

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

test("file tail watcher follows appended lines across rotation", async () => {
  const dir = await mkdtemp(join(tmpdir(), "sherwood-tail-"));
  const file = join(dir, "auth.log");
  const rotated = join(dir, "auth.log.1");
  await writeFile(file, "", "utf8");

  const lines: string[] = [];
  const watcher = new FileTailWatcher(
    {
      id: "auth",
      type: "file-tail",
      path: file,
      pollIntervalMs: 50
    },
    {
      async onLogEntry(entry) {
        lines.push(entry.message);
      },
      async onGrowthSample() {},
      async onHealth() {}
    }
  );

  await watcher.start();
  await appendFile(file, "first line\n", "utf8");
  await sleep(120);
  await rename(file, rotated);
  await writeFile(file, "second line\n", "utf8");
  await sleep(150);
  await watcher.stop();

  assert.deepEqual(lines, ["first line", "second line"]);
});
