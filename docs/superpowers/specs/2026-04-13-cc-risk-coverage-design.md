# Claude Code Risk Coverage Design

Date: 2026-04-13
Branch: `feat-cc-risk-coverage`
Status: Approved for planning

## Goal

Expand `cc-env-checker` from a lightweight environment health checker into a local evidence and risk-mapping CLI for Claude Code client-side observability.

The first version should help users answer:

- What local Claude Code artifacts exist on this machine?
- Which client-side signals from the reference article are directly observable here?
- Which claims are only partially supported?
- Which claims cannot be verified from local evidence alone?

The tool must remain honest about epistemic limits. It should not present client-side observations as proof of server-side ban rules.

## Non-Goals

This version does not:

- capture live traffic or perform packet inspection
- modify Claude Code behavior or headers
- emulate client requests to Anthropic services
- claim real server-side ban thresholds or enforcement rules
- print raw secrets, tokens, full emails, or stable account identifiers

## Product Shape

The CLI remains report-first and module-based.

Existing commands continue to work:

- `doctor`
- `network`
- `runtime`
- `install`
- `config`
- `report`

The new version adds client-risk-oriented modules and extends the aggregated report so users can inspect both point findings and article-coverage status.

## User Experience

### Human-readable output

Human-readable output should continue to show:

- overall risk level
- top findings
- recommended actions

It should additionally show:

- coverage summary against the article model
- evidence source categories
- confidence labels for conclusions

### JSON output

JSON output should add structured sections for:

- `coverageMatrix`
- `evidenceSummary`
- `articleModel`

These fields must be additive and not break current top-level report consumers beyond the presence of new keys.

## Evidence Model

Every new conclusion must be tagged with both evidence source and confidence.

### Evidence source

Allowed source values for first version:

- `local-file`
- `runtime-env`
- `static-install`
- `remote`
- `mixed`
- `inference`

### Confidence labels

Allowed confidence values:

- `observed`
- `derived`
- `partial`
- `unverifiable`

Definitions:

- `observed`: directly read from a local file, command output, or runtime environment
- `derived`: computed from directly observed values, such as a remote hash summary or risk mapping
- `partial`: evidence indicates some part of the article claim but not the full claim
- `unverifiable`: the article claim cannot be established from local client-side evidence

## Scope

First version ships in two layers:

1. local evidence and article coverage MVP
2. static install analysis core extraction

The second layer is still part of the same feature branch, but the implementation plan should prioritize the first layer so the tool becomes useful early.

## New Modules

### 1. Artifacts module

Purpose:
Inspect local Claude Code traces and storage locations.

Initial checks:

- `~/.claude.json` exists and parses
- key presence summary for likely identity-related fields, without printing raw values
- `~/.claude/telemetry/` presence, entry count, retry/cache artifact hints
- `~/.claude/projects/` presence, project count or history hints
- `~/.claude/.credentials.json` presence and safety warning if present
- selected artifact mtimes for recency hints

Output expectations:

- never print full credential content
- never print full email or account UUID
- show counts, booleans, masked values, and path references only

### 2. Fingerprint module

Purpose:
Detect client-side environment fingerprint dimensions that are locally observable.

Initial checks:

- OS and architecture
- Node runtime and package managers
- available runtimes such as `node`, `bun`, `deno`
- CI indicators
- container indicators such as Docker
- terminal and session indicators such as TTY, tmux, screen, SSH
- IDE indicators such as VS Code, Cursor, JetBrains
- VCS type and hashed Git remote summary
- proxy and network environment markers

Output expectations:

- report concrete observed dimensions
- distinguish absent evidence from negative evidence
- use inference only when the conclusion is clearly derived from observed values

### 3. Static install module

Purpose:
Extract observable constants from the locally installed Claude Code client or package files.

Initial checks:

- locate the `claude` executable path
- infer likely install root
- scan text assets or bundled files for known endpoint patterns
- scan for header names, event names, feature flag keys, and version markers
- summarize hits into categories instead of dumping raw blobs

Target observable categories:

- API endpoints
- telemetry endpoints
- remote settings endpoints
- policy/config endpoints
- event name families
- request header names
- feature-flag-related identifiers

Output expectations:

- summarize discovered strings by category
- include counts and representative examples
- avoid claiming that a discovered string proves runtime use in every execution path

## Coverage Matrix

The report adds a matrix mapping article claims to what this tool can say.

### Coverage states

- `covered`
- `partial`
- `not_covered`
- `unverifiable`

### Initial article sections

The matrix should cover at least these claim groups:

- persistent identifiers
- message/request fingerprinting
- environment fingerprint collection
- telemetry/event logging
- third-party analytics channels
- remote policy/settings control
- identity-linking risk
- rate-limit abuse signals
- automation-abuse signals
- client-tampering signals

### Matrix row shape

Each matrix row should include:

- stable claim id
- title
- state
- rationale
- evidence sources involved
- related check ids

## Risk Model Changes

The existing highest-finding-wins model remains for `overallRiskLevel`.

New checks may contribute risk when they expose clear local risk, for example:

- plaintext local credentials artifact present
- heavy local telemetry footprint
- high-confidence automation indicators combined with non-interactive execution
- strong proxy/datacenter exit risk

Coverage state itself does not increase risk. It is informational unless linked to an actual finding.

## Architecture

### Module boundaries

- keep each module responsible for one evidence family
- preserve current `module.run(context) -> check[]` contract
- avoid cross-module file reads when one module already owns a path family

### Shared helpers

Add shared helpers for:

- safe JSON reads
- masked identifier formatting
- directory summaries
- executable discovery
- simple text-pattern extraction
- Git remote hashing

### Report assembly

`createDoctorReport` should continue to aggregate module results and now also compute:

- article coverage matrix
- evidence summary counts by source/confidence

## Safety Rules

- no raw secret printing
- no raw token printing
- no raw full-email printing
- no raw stable account or organization identifier printing
- mask sensitive values consistently
- treat missing paths as normal observations, not exceptional failures, unless the path is required for a claimed check

## Testing Strategy

Add targeted unit tests for:

- masking helpers
- safe artifact summarization
- coverage matrix state computation
- static install extraction categorization
- report JSON shape with new sections
- negative cases where paths do not exist

Prefer deterministic fixtures and injected dependencies over real user-home reads.

## Acceptance Criteria

The first implementation is acceptable when:

1. `doctor` and `report --json` include the new modules without breaking existing commands.
2. The tool can produce masked local evidence for Claude artifact paths.
3. The tool can detect a meaningful set of environment fingerprint signals.
4. The tool can extract at least a core set of install-time observable endpoints or header/event strings when a local Claude installation is present.
5. The report includes a coverage matrix with the four defined states.
6. Tests cover the new behavior and pass locally.

## Open Decisions Resolved For V1

- The tool is framed as a client-side evidence and risk-mapping tool, not a ban-proof detector.
- We prefer additive report schema changes over replacing existing fields.
- We prioritize local evidence MVP before deeper static install extraction.

## Implementation Order

Recommended order:

1. shared helper additions
2. artifacts module
3. fingerprint module
4. report schema extensions for evidence and coverage
5. static install module
6. test expansion

This order provides useful output early and keeps static extraction isolated from report plumbing risk.
