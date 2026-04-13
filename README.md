# cc-env-checker

`cc-env-checker` is a CLI for checking Claude Code environment risk and health.

It supports localized output, defaults to system language detection, and currently supports `zh-CN` and `en`.

It now covers both environment-health checks and client-side evidence mapping for Claude Code artifacts, observable fingerprint signals, and static install indicators.

## Install

```bash
npm install -g cc-env-checker
```

Or run locally inside the repo:

```bash
npm install
node ./src/cli.js doctor
```

## Commands

```bash
cc-env-checker doctor
cc-env-checker network
cc-env-checker runtime
cc-env-checker install
cc-env-checker config
cc-env-checker artifacts
cc-env-checker fingerprint
cc-env-checker static-install
cc-env-checker report --json
```

Examples:

```bash
cc-env-checker doctor
cc-env-checker doctor --lang zh-CN
cc-env-checker doctor --lang en --verbose
cc-env-checker network --json
cc-env-checker report --json
```

## Coverage Areas

- Local Claude artifacts: `~/.claude.json`, telemetry cache, projects history, credentials-file presence
- Observable fingerprint signals: CI, SSH, tmux/screen, TTY, IDE hints, runtime inventory, coarse git remote transport summary
- Static install indicators: observable endpoint groups, header groups, and event-name groups from the local Claude installation
- Article mapping: additive coverage matrix and evidence summary in both human and JSON output

## Output Schema Additions

`report --json` and `doctor --json` now include:

- `articleModel`: stable identifier for the current claim-mapping model
- `evidenceSummary`: counts grouped by evidence source and evidence confidence
- `coverageMatrix`: per-claim coverage rows with `state`, `rationale`, `evidenceSources`, and `relatedCheckIds`

## Options

```bash
--lang        Override output language, e.g. zh-CN or en
--verbose     Show detailed evidence and observed values
--json        Print machine-readable JSON output
--no-remote   Skip live network probes
--timeout     Set remote probe timeout in milliseconds
```

## Privacy Note

By default, remote checks may contact third-party services to inspect public IP, network metadata, and external IP risk hints.

- Use `--no-remote` to disable live remote probes.
- Sensitive local detail lines are intended for `--verbose` output when you need deeper troubleshooting.

## Risk model

- `low`: no obvious issue or only minor concerns
- `medium`: a confirmed issue that may affect stability or consistency
- `high`: a confirmed issue on a critical path that should be fixed first
- `unknown`: not enough evidence to judge

The overall environment risk uses a highest-finding-wins rule.

## Release Checks

Before publishing to npm:

```bash
npm test
npm run pack:check
```

What still needs to be filled in before a public release:

- `repository`
- npm account login and package ownership
