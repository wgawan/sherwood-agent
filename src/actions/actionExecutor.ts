import { execFile } from "node:child_process";
import { promisify } from "node:util";

import type { ActionAuditEntry } from "../types.js";
import type { IncidentStore } from "../incidents/incidentStore.js";
import { nowIso } from "../util/time.js";
import { ActionRegistry } from "./actionRegistry.js";

const execFileAsync = promisify(execFile);

export class ActionExecutor {
  constructor(private readonly registry: ActionRegistry, private readonly store: IncidentStore) {}

  async execute(actionId: string, approved = false): Promise<ActionAuditEntry> {
    const action = this.registry.get(actionId);
    if (!action) {
      throw new Error(`Unknown action: ${actionId}`);
    }

    if (action.requiresApproval && !approved) {
      throw new Error(`Action ${actionId} requires approval`);
    }

    try {
      const { stdout, stderr } = await execFileAsync(action.command, action.args ?? [], {
        timeout: 60_000,
        shell: false
      });

      const audit: ActionAuditEntry = {
        actionId,
        executedAt: nowIso(),
        success: true,
        stdout: stdout.trim() || undefined,
        stderr: stderr.trim() || undefined
      };
      await this.store.appendActionAudit(audit);
      return audit;
    } catch (error) {
      const failure = error as NodeJS.ErrnoException & { stdout?: string; stderr?: string };
      const audit: ActionAuditEntry = {
        actionId,
        executedAt: nowIso(),
        success: false,
        stdout: failure.stdout?.trim() || undefined,
        stderr: failure.stderr?.trim() || undefined,
        error: failure.message
      };
      await this.store.appendActionAudit(audit);
      return audit;
    }
  }
}
