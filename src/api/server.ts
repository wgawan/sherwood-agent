import http from "node:http";

import type { ActionExecutor } from "../actions/actionExecutor.js";
import type { ActionRegistry } from "../actions/actionRegistry.js";
import type { IncidentStore } from "../incidents/incidentStore.js";

interface ApiDeps {
  bindAddress: string;
  port: number;
  store: IncidentStore;
  actionRegistry: ActionRegistry;
  actionExecutor: ActionExecutor;
  triggerDigest: () => Promise<void>;
}

export function createApiServer(deps: ApiDeps): http.Server {
  return http.createServer(async (request, response) => {
    const url = new URL(request.url ?? "/", "http://127.0.0.1");
    response.setHeader("content-type", "application/json");

    if (request.method === "GET" && url.pathname === "/health") {
      response.end(JSON.stringify(deps.store.getHealthStatus()));
      return;
    }

    if (request.method === "GET" && url.pathname === "/incidents") {
      response.end(JSON.stringify(deps.store.getRecentIncidents(50)));
      return;
    }

    if (request.method === "GET" && url.pathname.startsWith("/incidents/")) {
      const id = decodeURIComponent(url.pathname.replace("/incidents/", ""));
      const incident = deps.store.getIncident(id);
      response.statusCode = incident ? 200 : 404;
      response.end(JSON.stringify(incident ?? { error: "not found" }));
      return;
    }

    if (request.method === "POST" && url.pathname === "/digest/run") {
      await deps.triggerDigest();
      response.end(JSON.stringify({ ok: true }));
      return;
    }

    if (request.method === "GET" && url.pathname === "/actions") {
      response.end(JSON.stringify(deps.actionRegistry.list()));
      return;
    }

    if (request.method === "POST" && /^\/actions\/[^/]+\/execute$/.test(url.pathname)) {
      const actionId = decodeURIComponent(url.pathname.split("/")[2] ?? "");
      const chunks: Buffer[] = [];
      for await (const chunk of request) {
        chunks.push(Buffer.from(chunk));
      }
      const payload = chunks.length ? (JSON.parse(Buffer.concat(chunks).toString("utf8")) as { approved?: boolean }) : {};
      const result = await deps.actionExecutor.execute(actionId, Boolean(payload.approved));
      response.end(JSON.stringify(result));
      return;
    }

    response.statusCode = 404;
    response.end(JSON.stringify({ error: "not found" }));
  }).listen(deps.port, deps.bindAddress);
}
