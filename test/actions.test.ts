import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, writeFile, chmod } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { ActionExecutor } from "../src/actions/actionExecutor.js";
import { ActionRegistry } from "../src/actions/actionRegistry.js";
import { IncidentStore } from "../src/incidents/incidentStore.js";

test("action executor enforces approval and runs fixed command", async () => {
  const dir = await mkdtemp(join(tmpdir(), "sherwood-action-"));
  const script = join(dir, "echo.sh");
  await writeFile(script, "#!/usr/bin/env bash\necho safe\n", "utf8");
  await chmod(script, 0o755);

  const store = new IncidentStore(dir);
  await store.init();
  const executor = new ActionExecutor(
    new ActionRegistry([
      {
        id: "safe",
        label: "Safe",
        command: script,
        requiresApproval: true,
        risk: "low"
      }
    ]),
    store
  );

  await assert.rejects(() => executor.execute("safe", false), /requires approval/);
  const audit = await executor.execute("safe", true);
  assert.equal(audit.success, true);
});
