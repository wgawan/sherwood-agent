# Log Watch + AI Triage Agent for Small VPS

## Goal

Build a lightweight VPS-resident incident triage system that watches selected logs, detects suspicious or abnormal behavior, forwards tightly scoped evidence to a small local language model, classifies the incident, and sends actionable alerts through `ntfy`.

The system must be optimized for a **4 GB VPS** and designed so that:

- traditional Unix/Linux tooling handles the heavy lifting for log watching
- the LLM is only invoked when needed
- command execution is strictly controlled through an allowlist
- notifications are useful, structured, and low-noise
- the whole system can run unattended on a small server

This project is not a generic autonomous agent framework. It is a **practical personal ops/security triage service**.

---

## Primary Use Cases

### 1. Security monitoring
Watch auth and firewall related logs and detect:
- repeated failed SSH logins
- invalid user probing
- suspicious bursts of authentication attempts
- repeated access attempts from the same IP or small cluster of IPs
- unusual service errors that may indicate attack traffic

### 2. App/system anomaly detection
Watch application and infrastructure logs and detect:
- crash loops
- repeated stack traces
- sudden log growth
- memory or disk related failures
- network or tunnel instability
- backup failures
- container restart loops

### 3. Actionable notifications
When an incident is detected, the system should produce:
- severity
- category
- short explanation of what happened
- likely cause
- immediate recommended action
- whether the issue deserves an immediate `ntfy` push or inclusion in a digest

### 4. Optional human-in-the-loop actions
Some notifications may include approved actions that the user can trigger later using a separate command interface.
Examples:
- restart a service
- rotate logs
- run a deeper scan
- archive an incident bundle

No arbitrary shell execution is allowed.

---

## High Level Architecture

```text
Log sources / journal / docker logs
        ↓
Watchers + detectors
        ↓
Incident collector / deduper / rate limiter
        ↓
Evidence pack builder
        ↓
Local LLM triage engine
        ↓
Structured classification result
        ↓
Notifier (ntfy)
        ↓
Optional safe action workflow
```

### Design principle
The LLM is a **decision and summarization layer**, not a streaming parser of entire logs.

---

## Required Technology Choices

Use the following unless there is a strong reason not to:

- **Language:** TypeScript on Node.js
- **Runtime:** Node 20+
- **LLM runtime:** local `llama.cpp` server or compatible local HTTP endpoint
- **Notification channel:** `ntfy`
- **Process supervision:** `systemd`
- **Config format:** YAML
- **Storage:** local filesystem JSON/JSONL/SQLite acceptable; prefer simple local durable storage

The build should remain deployable on a small Ubuntu/Debian VPS.

---

## Functional Requirements

## 1. Watch sources
Support these source types:

### A. File tail watchers
Examples:
- `/var/log/auth.log`
- `/var/log/syslog`
- `/var/log/nginx/error.log`
- app-specific log files

Must support:
- tailing appended lines
- surviving log rotation
- handling missing file at startup gracefully
- configurable include/exclude regex filters

### B. Journal watchers
Support reading systemd journal entries for specific units.
Examples:
- `ssh`
- `docker`
- `ntfy`
- custom service units

### C. Docker log watchers
Support watching logs for configured containers.

### D. Periodic file growth checks
Support checking file size deltas on intervals.
Examples:
- grew more than X KB/MB in Y minutes
- exceeded baseline multiple

---

## 2. Detection modes
Support all of the following.

### A. Keyword / regex trigger mode
Trigger when patterns match.
Examples:
- `Failed password`
- `Invalid user`
- `fatal`
- `panic`
- `segfault`
- `OOM`
- `disk full`
- `connection refused`

Requirements:
- configurable per watcher
- case-sensitive or insensitive option
- support multiple patterns per source
- support tagging patterns with categories such as `security`, `app`, `system`, `network`

### B. Burst trigger mode
Trigger when a pattern occurs N times within a sliding time window.
Examples:
- 20 failed password attempts in 5 minutes
- 50 HTTP 500 errors in 2 minutes
- 10 container restarts in 10 minutes

Requirements:
- sliding window implementation
- configurable thresholds
- dedupe repeated incidents

### C. Growth trigger mode
Trigger when a log grows faster than expected.
Examples:
- auth log grows > 5 MB in 10 minutes
- app log growth exceeds 10x baseline

Requirements:
- configurable thresholds per source
- compare against absolute thresholds and optional rolling baseline

### D. Scheduled triage mode
Every N minutes, gather suspicious entries from one or more sources and ask the LLM for a digest.

Requirements:
- configurable schedule
- configurable line cap per source
- digest should reduce spam

---

## 3. Incident lifecycle
Every detection should create an **incident candidate**.

Incident flow:
1. detector emits event
2. collector groups related events
3. deduper decides whether to merge with an existing open incident
4. evidence pack is built
5. LLM triage is invoked
6. final incident classification is stored
7. notifier decides immediate push vs digest

### Incident grouping requirements
Group by a configurable fingerprint derived from fields such as:
- source type
- watcher id
- normalized message pattern
- category
- IP address if relevant
- service name

### Deduplication requirements
- avoid one notification per matching line
- configurable cool-down window per fingerprint
- allow incident updates without resending the same alert endlessly

### Incident states
Use at least:
- `new`
- `triaged`
- `notified`
- `suppressed`
- `resolved`

Resolution can initially be time-based or manual.

---

## 4. Evidence pack builder
Before sending anything to the model, build a compact structured evidence pack.

Each evidence pack should include:
- incident id
- watcher id
- source type
- source name/path/unit/container
- category if known
- trigger type
- first seen timestamp
- last seen timestamp
- count of matching events
- recent relevant lines
- optional surrounding context lines
- summary stats if applicable
  - top IPs
  - top error strings
  - growth delta
  - container restart count
- optional baseline note such as `this source is normally quiet`

### Constraints
- cap total prompt size aggressively
- default line count target: 20 to 100 relevant lines depending on source
- remove obvious duplicates before LLM invocation
- redact secrets if they appear in logs

---

## 5. LLM triage engine
The local model is responsible for classification and summarization.

### LLM responsibilities
Given the evidence pack, return:
- severity
- category
- summary
- likely cause
- recommended next step
- notify now vs digest later
- confidence
- whether this appears benign routine noise vs abnormal vs dangerous

### Output format
The model must return strict JSON.

Required JSON schema:

```json
{
  "severity": "info | low | medium | high | critical",
  "category": "security | application | system | network | storage | backup | container | unknown",
  "summary": "string",
  "likely_cause": "string",
  "recommendation": "string",
  "notify": true,
  "confidence": 0.0,
  "benignness": "routine_noise | suspicious | abnormal | dangerous | unknown"
}
```

### Prompting requirements
- use a rigid system prompt focused on operational/security triage
- instruct model not to invent facts outside provided evidence
- instruct model to be concise
- instruct model to favor conservative recommendations
- instruct model never to recommend destructive actions as automatic defaults
- if uncertain, the model should say so in `likely_cause` or `recommendation`

### Fallback behavior
If model output fails parsing or model is unavailable:
- fall back to deterministic heuristic severity mapping
- still create an incident
- still notify if the detector says severity is high enough
- mark incident as `llm_failed: true`

---

## 6. Notifications
Use `ntfy` for outbound notifications.

### Immediate notification conditions
Configurable, but default examples:
- severity `high` or `critical`
- security incidents above threshold
- auth bursts suggesting attack traffic
- backup failure
- disk full / out-of-memory / crash loop
- log growth spike beyond configured critical threshold

### Digest notification conditions
Non-urgent incidents should be grouped into digests.
Examples:
- repeated warnings
- minor app errors
- routine bot traffic
- periodic summary of low/medium incidents

### Notification payload requirements
Immediate alert should include:
- title
- severity
- category
- concise summary
- likely cause
- recommended action
- source
- count / timeframe if relevant
- incident id

Digest should include:
- time window
- grouped incidents
- short bullets per incident

### Nice to have
Support `priority`, `tags`, and markdown formatting for `ntfy` messages.

---

## 7. Optional safe actions
Do not implement arbitrary remote shell execution.

Instead, support a configurable allowlist of safe actions.
Examples:
- `restart-tunnel`
- `restart-ntfy`
- `rotate-logs`
- `backup-vaultwarden`
- `run-lynis`
- `docker-prune-safe`

### Requirements
- actions mapped by symbolic id to fixed command/script
- each action has metadata:
  - label
  - description
  - risk level
  - requires approval
- action execution logged as audit events
- no string interpolation into shell commands from external input
- use `spawn`/`execFile`, not raw `exec(userInput)`

This can be a second phase, but architecture should make room for it.

---

## 8. Configuration
Provide a single YAML config file.

Suggested shape:

```yaml
server:
  timezone: America/Chicago
  stateDir: /var/lib/log-watch-agent
  logLevel: info

llm:
  endpoint: http://127.0.0.1:8080/completion
  modelName: qwen-small-local
  timeoutMs: 20000
  maxPromptChars: 16000
  maxResponseChars: 3000

ntfy:
  baseUrl: https://ntfy.example.com
  topic: ops-alerts
  tokenEnvVar: NTFY_TOKEN
  immediatePriority: high
  digestPriority: default

triage:
  digestEveryMinutes: 10
  dedupeWindowSeconds: 900
  incidentMergeWindowSeconds: 1800
  redactPatterns:
    - '(?i)authorization:\s*bearer\s+[A-Za-z0-9\-\._]+'
    - '(?i)password=\S+'

watchers:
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

  - id: syslog-growth
    type: growth
    path: /var/log/syslog
    category: system
    checkEverySeconds: 60
    growthThresholdBytes: 5242880
    criticalThresholdBytes: 10485760

  - id: docker-app
    type: journal
    unit: myapp.service
    category: application
    includePatterns:
      - '(?i)error'
      - '(?i)fatal'
      - '(?i)panic'

actions:
  - id: restart-tunnel
    label: Restart tunnel
    command: /opt/log-watch-agent/scripts/restart-tunnel.sh
    requiresApproval: true
    risk: medium
```

### Requirements
- validate config on startup
- clear error messages for invalid config
- hot reload optional but not required

---

## 9. Storage and state
Persist enough local state to avoid spam and preserve incident history.

At minimum store:
- incidents
- detector counters/window state
- digest queue
- dedupe history
- action audit log
- health status

SQLite is acceptable and probably ideal. JSONL plus local state files is also acceptable if done carefully.

### Minimum incident record
- incident id
- fingerprint
- first seen
- last seen
- source info
- raw trigger metadata
- evidence summary
- llm result
- notification status
- resolution status

---

## 10. Admin / local interface
Build at least a minimal local interface.

### Required
At least one of:
- local CLI
- local-only HTTP API bound to `127.0.0.1`

Preferred: both.

### CLI capabilities
- validate config
- run one-shot triage on a file snippet
- show recent incidents
- resolve an incident
- trigger digest now
- test ntfy delivery
- test LLM health

### Optional HTTP API capabilities
- `/health`
- `/incidents`
- `/incidents/:id`
- `/digest/run`
- `/actions`
- `/actions/:id/execute`

HTTP API must be localhost-only unless explicitly configured otherwise.

---

## Non-Functional Requirements

## 11. Performance constraints
This is intended for a **4 GB VPS**.

Requirements:
- idle memory use should be modest
- no constant large prompt generation
- avoid high-frequency polling where file streaming is possible
- batch and dedupe aggressively
- allow the system to operate even when the LLM is slow

Design for:
- one LLM request at a time by default
- bounded work queues
- graceful degradation under log storms

### Backpressure behavior
If too many incidents occur:
- merge aggressively
- prioritize high severity/security incidents
- optionally skip LLM for low priority events and use heuristics
- emit internal health warning if queue backlog grows too large

---

## 12. Reliability
- watcher failures should not crash the entire process
- individual source errors should be isolated
- startup should succeed even if some optional watchers are unavailable
- LLM failure should not disable detection
- ntfy failure should queue retryable notifications where reasonable

Use structured logging internally.

---

## 13. Security requirements
This is important.

### Must do
- no arbitrary shell command execution
- no raw user input interpolated into shell
- default bind local interfaces to `127.0.0.1`
- redact secrets in prompts and notifications
- do not leak entire logs into notifications
- support running under a dedicated Linux user
- document least-privilege recommendations

### Nice to have
- systemd hardening options
- seccomp/no-new-privileges where practical
- optional token auth for any future command endpoint

---

## Suggested Internal Module Breakdown

Suggested project structure:

```text
src/
  config/
    loadConfig.ts
    schema.ts
  watchers/
    fileTailWatcher.ts
    journalWatcher.ts
    dockerWatcher.ts
    growthWatcher.ts
  detectors/
    keywordDetector.ts
    burstDetector.ts
    growthDetector.ts
    scheduledDigestDetector.ts
  incidents/
    incidentCollector.ts
    fingerprint.ts
    deduper.ts
    incidentStore.ts
  evidence/
    buildEvidencePack.ts
    redact.ts
    summarizeStats.ts
  triage/
    llmClient.ts
    triageEngine.ts
    prompt.ts
    fallbackHeuristics.ts
    schema.ts
  notifications/
    ntfyClient.ts
    digestBuilder.ts
    notificationPolicy.ts
  actions/
    actionRegistry.ts
    actionExecutor.ts
  api/
    server.ts
  cli/
    index.ts
  util/
    logger.ts
    time.ts
    retry.ts
    health.ts
  main.ts
```

---

## Prompt Spec for the Local Model

Use a rigid system prompt similar to:

> You are a cautious log triage assistant for a Linux VPS. Classify incidents only from provided evidence. Do not invent unseen facts. Return strict JSON only. Be concise. Prefer conservative operational recommendations. Do not recommend destructive or irreversible remediation unless the evidence strongly supports it.

User prompt structure should include:
- source metadata
- trigger metadata
- counts and timing
- condensed relevant log lines
- explicit output schema

The triage engine should reject malformed JSON and retry once with a repair prompt if needed.

---

## Heuristic Fallback Rules

If the LLM is down or output is invalid, apply deterministic rules.

Examples:
- `failed password` burst above threshold => severity `medium` or `high`, category `security`
- `disk full` => `high`, `storage`
- `oom` / `out of memory` => `high`, `system`
- `segfault` / `panic` repeated => `high`, `application`
- backup failure strings => `high`, `backup`
- single isolated warning => `low`

Fallback should still produce the same JSON schema, with a marker that heuristics were used.

---

## Testing Requirements

## 14. Unit tests
Cover:
- config validation
- fingerprint generation
- dedupe logic
- burst window logic
- growth threshold logic
- evidence redaction
- LLM JSON parsing and repair path
- notification policy
- action allowlist enforcement

## 15. Integration tests
Cover:
- file tail watcher with rotating test logs
- journal watcher on a test unit if feasible
- burst incident creation
- digest generation
- LLM timeout/failure fallback
- ntfy delivery using mocked endpoint

## 16. End-to-end scenarios
Simulate at least:
1. repeated SSH failed passwords
2. invalid user probing
3. app crash loop with repeated stack traces
4. log growth spike
5. backup failure
6. disk full style error
7. LLM unavailable
8. ntfy unavailable

---

## Deliverables

## 17. Code deliverables
Ship:
- complete TypeScript app
- config schema and example config
- systemd service file
- systemd timer file if digest scheduler needs one
- sample safe action scripts
- README with deployment instructions
- `.env.example` if needed

## 18. Documentation deliverables
README must include:
- purpose and architecture
- installation
- required permissions
- how to configure watchers
- how to point to local `llama.cpp`
- how to test `ntfy`
- how to run with systemd
- how to review incidents
- security notes

---

## Suggested Phases

## Phase 1: core MVP
Implement:
- file tail watcher
- keyword detection
- burst detection
- incident dedupe
- evidence packing
- local LLM triage
- ntfy notifications
- SQLite or JSON persistence
- CLI with validate/test/status

This phase should already support auth log monitoring and app log triage.

## Phase 2: better coverage
Add:
- growth watchers
- scheduled digests
- journal watchers
- Docker log watchers
- fallback heuristics improvements
- incident resolution flow

## Phase 3: safe actions
Add:
- action registry
- allowlisted command execution
- action audit logging
- optional approval flow hooks

## Phase 4: local API / dashboard
Add:
- localhost HTTP API
- simple incident browser
- action trigger UI or CLI improvements

---

## Acceptance Criteria

The project is complete when all of the following are true:

1. The app can watch `/var/log/auth.log` and detect repeated failed SSH logins.
2. Repeated matching lines do not produce one notification per line.
3. The app can bundle evidence and send it to a local LLM endpoint.
4. The LLM response is parsed into strict structured incident JSON.
5. If the LLM fails, fallback heuristics still classify the incident.
6. `ntfy` alerts are sent for urgent incidents.
7. Lower urgency incidents can be batched into a digest.
8. State persists across process restarts.
9. Config is validated on startup.
10. No part of the system executes arbitrary shell from incident data or notification input.
11. The system can run under `systemd` on a small Linux VPS.
12. Memory and CPU behavior remain reasonable on a 4 GB machine.

---

## Implementation Notes for the Coding Agent

### Preferred libraries
Use pragmatic mature libraries where appropriate. Reasonable choices include:
- `zod` for schema validation
- `yaml` for config parsing
- `better-sqlite3` or another lightweight local DB
- file watching/tailing library that tolerates rotation, or implement carefully around stream reading
- `execa` or `child_process.spawn/execFile` for fixed command execution
- lightweight HTTP framework only if API is implemented

### Coding style constraints
- strong typing throughout
- narrow interfaces
- avoid over-engineering
- keep modules testable
- fail closed on unsafe action execution
- structured logs, not noisy console spam
- produce clear comments around detection and dedupe behavior

### Important implementation preference
Prioritize **robustness and simplicity** over feature breadth. This should feel like a dependable Unix-friendly service, not a sprawling framework.

---

## Nice Extras

Not required for MVP, but good additions if time permits:
- top offender IP extraction for auth incidents
- optional ASN/geolocation enrichment for suspicious IPs
- markdown incident report formatting
- local web UI
- per-source adaptive baseline growth detection
- incident export bundle for debugging
- auto-silencing of known noisy patterns
- notification threading/grouping conventions

---

## Final Product Intent

The finished system should behave like a **small, dependable AI-assisted incident triage daemon** for a VPS:

- cheap to run
- low-noise
- safe
- useful on day one
- easy to extend later

The result should feel operationally sharp, not experimental.
