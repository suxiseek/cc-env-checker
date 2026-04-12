# cc-env-checker

`cc-env-checker` is a CLI for checking Claude Code environment risk and health.

It supports localized output, defaults to system language detection, and currently supports `zh-CN` and `en`.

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
cc-env-checker report --json
```

Examples:

```bash
cc-env-checker doctor
cc-env-checker doctor --lang zh-CN
cc-env-checker doctor --lang en --verbose
cc-env-checker network --json
```

## Options

```bash
--lang        Override output language, e.g. zh-CN or en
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

## Release Checks

Before publishing to npm:

```bash
npm test
npm run pack:check
```

What still needs to be filled in before a public release:

- `license`
- `repository`
- npm account login and package ownership
