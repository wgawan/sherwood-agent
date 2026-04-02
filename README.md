# Sherwood

Sherwood is a small VPS guard dog: it watches selected logs, groups suspicious behavior into incidents, builds compact evidence packs, asks a local LLM for triage, and sends useful `ntfy` alerts without turning every log line into a push notification.

The design is intentionally narrow. Traditional log watching does the heavy lifting, the LLM is only used on incident candidates, actions are allowlisted, and all local interfaces bind to `127.0.0.1` by default.

## Architecture

```text
log files / journal / docker / growth checks
        -> detectors
        -> incident collector + deduper
        -> evidence builder + redaction
        -> local LLM triage with heuristic fallback
        -> ntfy immediate alerts or digests
        -> local CLI / localhost API / optional safe actions
```

## Features

- File tail watchers that survive rotation and missing files.
- Journal watchers via `journalctl -f`.
- Docker watchers via `docker logs -f`.
- Growth watchers for sudden log size spikes.
- Keyword and burst detection.
- Incident grouping and cooldown-based dedupe.
- Compact evidence packs with secret redaction and basic IP/error summarization.
- Strict JSON LLM triage with one repair attempt and deterministic fallback heuristics.
- `ntfy` immediate alerts and digest batching.
- Persistent local JSON state for incidents, dedupe history, digest queue, action audit, and health.
- CLI for validation, tests, triage, digest runs, incident review, and resolution.
- Local HTTP API for `/health`, `/incidents`, `/digest/run`, and safe action execution.

## Install

1. Install Node.js 20+.
2. Copy the project to the VPS and run `npm install`.
3. Build with `npm run build`.
4. Copy `config.example.yaml` to a real config path such as `/etc/sherwood/config.yaml`.
5. Set `server.stateDir` to a writable directory such as `/var/lib/sherwood`.
6. Export `NTFY_TOKEN` if your `ntfy` server requires auth.
7. Point `llm.endpoint` at your local model endpoint. The example config targets local Ollama at `http://127.0.0.1:11434/api/generate` with `qwen3.5:0.8b`.

## Configure watchers

Watchers live in YAML under `watchers:`. Supported types are:

- `file-tail`: poll appended bytes from a log file and handle rotation/truncation.
- `journal`: follow one `systemd` unit through `journalctl`.
- `docker`: follow one container through `docker logs`.
- `growth`: sample file size deltas on an interval.

Each watcher can define:

- `includePatterns`
- `excludePatterns`
- `burstRules`
- `category`
- `notifySeverityAtOrAbove`

If you do not want to list standard Linux logs manually, enable auto-discovery:

```yaml
autoDiscover:
  enabled: true
  authLogs: true
  systemLogs: true
  webLogs: true
  journalUnits: true
  growthWatchers: true

watchers: []
```

Sherwood will add watchers for standard paths that actually exist, such as `/var/log/auth.log`, `/var/log/secure`, `/var/log/syslog`, `/var/log/messages`, `/var/log/kern.log`, and common web error logs. Explicit watchers still win; auto-discovered watchers only fill gaps.

Example auth watcher:

```yaml
- id: auth-log
  type: file-tail
  path: /var/log/auth.log
  category: security
  includePatterns:
    - '(?i)failed password'
    - '(?i)invalid user'
  burstRules:
    - pattern: '(?i)failed password'
      threshold: 20
      windowSeconds: 300
  notifySeverityAtOrAbove: medium
```

## LLM endpoint

Sherwood sends a single prompt to the configured HTTP endpoint and expects a JSON response body containing one of:

- `content`
- `response`
- `choices[0].text`

This matches Ollama `generate` responses and common local completion-style endpoints. If the response is malformed or the endpoint is down, Sherwood falls back to deterministic heuristics and still records the incident.

## ntfy

Set:

- `ntfy.baseUrl`
- `ntfy.topic`
- `ntfy.tokenEnvVar`
- or `ntfy.username` + `ntfy.passwordEnvVar`

Optional email notifications support either SMTP via `nodemailer` or a local send-only MTA via `sendmail`. Typical uses are critical alerts, digests, or fallback when `ntfy` delivery fails.

Example:

```yaml
email:
  enabled: true
  transport: smtp
  host: smtp.example.com
  port: 587
  secure: false
  userEnvVar: SMTP_USER
  passwordEnvVar: SMTP_PASS
  from: sherwood@example.com
  to:
    - you@example.com
  sendForSeverities:
    - critical
    - high
  sendDigest: true
  onNtfyFailure: true
```

Local send-only MTA example:

```yaml
email:
  enabled: true
  transport: sendmail
  sendmailPath: /usr/sbin/sendmail
  from: sherwood@example.com
  to:
    - you@example.com
  sendForSeverities:
    - critical
    - high
  sendDigest: true
  onNtfyFailure: true
  setupDomain: example.com
  setupHostname: mail.example.com
```

Test delivery:

```bash
export NTFY_PASSWORD='your-ntfy-password'
npm run build
node dist/src/cli/index.js test-ntfy --config /etc/sherwood/config.yaml
```

Test SMTP delivery:

```bash
export SMTP_USER='smtp-user'
export SMTP_PASS='smtp-password'
node dist/src/cli/index.js test-email --config /etc/sherwood/config.yaml
```

If you want a lightweight self-hosted send-only path, use a local MTA such as Postfix and point Sherwood at `/usr/sbin/sendmail`. A setup scaffold is included at `scripts/setup-sendmail.sh`.

## CLI

```bash
node dist/src/cli/index.js validate-config --config /etc/sherwood/config.yaml
node dist/src/cli/index.js daemon --config /etc/sherwood/config.yaml
node dist/src/cli/index.js recent-incidents --config /etc/sherwood/config.yaml --limit 20
node dist/src/cli/index.js resolve-incident --config /etc/sherwood/config.yaml --id <incident-id>
node dist/src/cli/index.js digest-now --config /etc/sherwood/config.yaml
node dist/src/cli/index.js test-llm --config /etc/sherwood/config.yaml
node dist/src/cli/index.js triage-file --config /etc/sherwood/config.yaml --file ./sample.log
node dist/src/cli/index.js actions list --config /etc/sherwood/config.yaml
node dist/src/cli/index.js actions execute --config /etc/sherwood/config.yaml --id restart-tunnel --approved
```

## Local API

By default the API binds to `127.0.0.1:<server.port>`.

- `GET /health`
- `GET /incidents`
- `GET /incidents/:id`
- `POST /digest/run`
- `GET /actions`
- `POST /actions/:id/execute`

Example:

```bash
curl http://127.0.0.1:9472/health
```

## State and review

Sherwood stores JSON state files under `server.stateDir`:

- `incidents.json`
- `dedupe.json`
- `digest-queue.json`
- `action-audit.json`
- `health.json`

This keeps state durable across restarts while staying lightweight for a small VPS.

## systemd

Adjust paths in `systemd/sherwood.service` for your host, then install it:

```bash
sudo cp systemd/sherwood.service /etc/systemd/system/sherwood.service
sudo systemctl daemon-reload
sudo systemctl enable --now sherwood.service
```

Recommended runtime setup:

- Create a dedicated `sherwood` user.
- Use `/var/lib/sherwood` as the writable state directory.
- Limit log/file permissions to only the sources you actually need.
- Expose the HTTP API only through loopback unless you add explicit auth and transport controls.

## Security notes

- No incident or notification data is interpolated into shell commands.
- Safe actions are fixed commands executed through `execFile`, not `exec`.
- Notifications contain summaries, not whole log dumps.
- Evidence passed to the LLM is line-capped, deduped, and redacted.
- Watcher failures degrade health but do not crash the whole daemon.
- The service file includes basic hardening flags and runs well under a dedicated Linux user.
