# cc-env-checker

`cc-env-checker` is a CLI for checking Claude Code environment risk and health.

## Commands

```bash
cc-env-checker doctor
cc-env-checker network
cc-env-checker runtime
cc-env-checker install
cc-env-checker config
cc-env-checker report --json
```

## Options

```bash
--verbose     Show detailed evidence and observed values
--json        Print machine-readable JSON output
--no-remote   Skip live network probes
--timeout     Set remote probe timeout in milliseconds
```

## Risk model

- `low`: no obvious issue or only minor concerns
- `medium`: a confirmed issue that may affect stability or consistency
- `high`: a confirmed issue on a critical path that should be fixed first
- `unknown`: not enough evidence to judge

The overall environment risk uses a highest-finding-wins rule.
