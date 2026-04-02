#!/usr/bin/env node
import { spawn } from "node:child_process";
import { readFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";

import { SherwoodApp } from "../app.js";
import { loadConfig, validateConfig } from "../config/loadConfig.js";
import { IncidentStore } from "../incidents/incidentStore.js";
import { runDaemon } from "../main.js";

function getFlag(args: string[], name: string, fallback?: string): string | undefined {
  const index = args.indexOf(name);
  if (index === -1) {
    return fallback;
  }
  return args[index + 1];
}

async function main(): Promise<void> {
  const [, , command = "help", ...args] = process.argv;
  const configPath = getFlag(args, "--config", "config.example.yaml")!;
  const cliDir = dirname(fileURLToPath(import.meta.url));
  const projectRoot = resolve(cliDir, "..", "..", "..");

  switch (command) {
    case "daemon": {
      await runDaemon(configPath);
      return;
    }

    case "validate-config": {
      const result = await validateConfig(configPath);
      if (result.issues.length) {
        process.stderr.write(`${result.issues.join("\n")}\n`);
        process.exitCode = 1;
        return;
      }
      process.stdout.write("config is valid\n");
      return;
    }

    case "recent-incidents": {
      const config = await loadConfig(configPath);
      const store = new IncidentStore(config.server.stateDir);
      await store.init();
      const limit = Number(getFlag(args, "--limit", "20"));
      process.stdout.write(`${JSON.stringify(store.getRecentIncidents(limit), null, 2)}\n`);
      return;
    }

    case "resolve-incident": {
      const config = await loadConfig(configPath);
      const store = new IncidentStore(config.server.stateDir);
      await store.init();
      const incidentId = getFlag(args, "--id");
      if (!incidentId) {
        throw new Error("--id is required");
      }
      const incident = await store.resolveIncident(incidentId);
      process.stdout.write(`${JSON.stringify(incident ?? { error: "not found" }, null, 2)}\n`);
      return;
    }

    case "digest-now": {
      const app = await SherwoodApp.fromConfigPath(configPath);
      await app.init();
      await app.runDigest();
      process.stdout.write("digest triggered\n");
      return;
    }

    case "test-ntfy": {
      const app = await SherwoodApp.fromConfigPath(configPath);
      await app.init();
      await app.testNtfy();
      process.stdout.write("ntfy test sent\n");
      return;
    }

    case "test-email": {
      const app = await SherwoodApp.fromConfigPath(configPath);
      await app.init();
      await app.testEmail();
      process.stdout.write("email test sent\n");
      return;
    }

    case "setup-sendmail": {
      const domain = getFlag(args, "--domain");
      const hostname = getFlag(args, "--hostname");
      if (!domain || !hostname) {
        throw new Error("--domain and --hostname are required");
      }
      const scriptPath = resolve(projectRoot, "scripts", "setup-sendmail.sh");
      await new Promise<void>((resolvePromise, reject) => {
        const child = spawn(scriptPath, [domain, hostname], {
          stdio: "inherit"
        });
        child.on("exit", (code) => {
          if (code === 0) {
            resolvePromise();
            return;
          }
          reject(new Error(`setup-sendmail exited with code ${code ?? "null"}`));
        });
        child.on("error", reject);
      });
      return;
    }

    case "test-llm": {
      const app = await SherwoodApp.fromConfigPath(configPath);
      await app.init();
      const ok = await app.testLlm();
      process.stdout.write(`${ok ? "llm reachable" : "llm fallback used"}\n`);
      return;
    }

    case "triage-file": {
      const app = await SherwoodApp.fromConfigPath(configPath);
      await app.init();
      const filePath = getFlag(args, "--file");
      if (!filePath) {
        throw new Error("--file is required");
      }
      const watcherId = getFlag(args, "--watcher", "manual")!;
      const content = await readFile(filePath, "utf8");
      const lines = content.split(/\r?\n/).filter(Boolean).slice(-50);
      const result = await app.triageLines(lines, watcherId);
      process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
      return;
    }

    case "actions": {
      const subcommand = args[0];
      const app = await SherwoodApp.fromConfigPath(configPath);
      await app.init();
      if (subcommand === "list") {
        process.stdout.write(`${JSON.stringify(app.getActionRegistry().list(), null, 2)}\n`);
        return;
      }
      if (subcommand === "execute") {
        const actionId = getFlag(args, "--id");
        if (!actionId) {
          throw new Error("--id is required");
        }
        const approved = args.includes("--approved");
        const result = await app.getActionExecutor().execute(actionId, approved);
        process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
        return;
      }
      throw new Error("usage: actions list | actions execute --id <action-id> [--approved]");
    }

    default: {
      process.stdout.write(
        [
          "sherwood commands:",
          "  daemon --config <path>",
          "  validate-config --config <path>",
          "  recent-incidents --config <path> [--limit <n>]",
          "  resolve-incident --config <path> --id <incident-id>",
          "  digest-now --config <path>",
          "  test-ntfy --config <path>",
          "  test-email --config <path>",
          "  test-llm --config <path>",
          "  setup-sendmail --domain <domain> --hostname <mail-hostname>",
          "  triage-file --config <path> --file <path> [--watcher <id>]",
          "  actions list --config <path>",
          "  actions execute --config <path> --id <action-id> [--approved]"
        ].join("\n") + "\n"
      );
    }
  }
}

void main().catch((error: unknown) => {
  process.stderr.write(`${String(error)}\n`);
  process.exit(1);
});
