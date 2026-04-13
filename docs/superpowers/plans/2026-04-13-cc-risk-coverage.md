# Claude Code Risk Coverage Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Expand `cc-env-checker` into a client-side evidence and risk-mapping CLI that inspects local Claude Code artifacts, observable fingerprint signals, and static install indicators, then maps those findings to article-coverage states.

**Architecture:** Keep the existing module contract and report flow intact, then add three focused modules: `artifacts`, `fingerprint`, and `static-install`. Introduce shared helpers for safe artifact inspection and string extraction, then extend report assembly to compute additive evidence and coverage sections for both human and JSON output.

**Tech Stack:** Node.js 20+, ES modules, built-in `node:test`, `cac`

---

## File Structure

Existing files to modify:

- `src/modules.js` - register new modules in default doctor runs
- `src/doctor.js` - aggregate new report sections
- `src/report.js` - compute evidence summary and article coverage helpers
- `src/render.js` - print additive coverage/evidence sections in human output
- `src/types.js` - extend shared enum-like constants if needed
- `src/checks/helpers.js` - add safe JSON reads, masking, directory summary, executable discovery, hashing, static text extraction
- `src/i18n.js` - add messages for new modules, checks, and summary labels
- `README.md` - document new modules and output shape
- `test/doctor.test.js` - validate aggregation behavior
- `test/report.test.js` - validate ranking, coverage summary, render behavior
- `test/cli.test.js` - validate command output and JSON shape

New files to create:

- `src/checks/artifacts.js` - local Claude artifact inspection
- `src/checks/fingerprint.js` - environment fingerprint inspection
- `src/checks/static-install.js` - local Claude install static extraction
- `test/artifacts.test.js` - unit tests for artifact module
- `test/fingerprint.test.js` - unit tests for fingerprint module
- `test/static-install.test.js` - unit tests for static install module

---

### Task 1: Add shared helper primitives for safe evidence collection

**Files:**
- Modify: `src/checks/helpers.js`
- Modify: `src/types.js`
- Test: `test/report.test.js`

- [ ] **Step 1: Write the failing helper contract test**

Add a new test block near the bottom of `test/report.test.js` to lock the intended helper-adjacent data shapes used by later report tasks:

```js
test('aggregateOverallRiskLevel ignores informational coverage-only data', () => {
  const results = [
    { riskLevel: 'low' },
    { riskLevel: 'medium' },
  ];

  assert.equal(aggregateOverallRiskLevel(results), 'medium');
});
```

Expected reason for failure after the next edit: the test file will need new imports or updated helper behavior to reflect the future report extensions.

- [ ] **Step 2: Run test to verify the baseline before helper edits**

Run: `node --test test/report.test.js`
Expected: PASS before helper changes, confirming the current report layer is stable.

- [ ] **Step 3: Add minimal helper primitives in `src/checks/helpers.js`**

Append focused helpers without changing current helper signatures:

```js
import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';

export async function safeReadJson(filePath) {
  try {
    const content = await fs.readFile(filePath, 'utf8');
    return { ok: true, data: JSON.parse(content) };
  } catch (error) {
    return { ok: false, code: error.code, message: error.message };
  }
}

export function maskValue(value, { start = 4, end = 4 } = {}) {
  const text = String(value ?? '');
  if (!text) return 'masked:empty';
  if (text.length <= start + end) return `${text.slice(0, 1)}***`;
  return `${text.slice(0, start)}***${text.slice(-end)}`;
}

export async function summarizeDirectory(dirPath) {
  try {
    const entries = await fs.readdir(dirPath, { withFileTypes: true });
    const names = entries.map((entry) => entry.name).sort();
    return {
      ok: true,
      entryCount: entries.length,
      sample: names.slice(0, 5),
    };
  } catch (error) {
    return { ok: false, code: error.code, message: error.message };
  }
}

export function sha256Prefix(value, length = 16) {
  return crypto.createHash('sha256').update(String(value)).digest('hex').slice(0, length);
}

export async function resolveExecutable(command) {
  const result = await tryExec('which', [command]);
  return result.ok ? { ok: true, path: result.stdout } : { ok: false, message: result.message };
}

export async function readTextIfExists(filePath) {
  try {
    return { ok: true, text: await fs.readFile(filePath, 'utf8') };
  } catch (error) {
    return { ok: false, code: error.code, message: error.message };
  }
}

export function extractMatches(text, patterns) {
  const matches = new Set();
  for (const pattern of patterns) {
    for (const match of String(text).matchAll(pattern)) {
      matches.add(match[0]);
    }
  }
  return [...matches].sort();
}
```

- [ ] **Step 4: Extend `src/types.js` with additive source constants**

Keep existing risk and status arrays unchanged and add exported source/confidence arrays:

```js
export const EVIDENCE_SOURCES = [
  'local',
  'remote',
  'mixed',
  'local-file',
  'runtime-env',
  'static-install',
  'inference',
];

export const EVIDENCE_CONFIDENCE = [
  'observed',
  'derived',
  'partial',
  'unverifiable',
];
```

- [ ] **Step 5: Run focused tests**

Run: `node --test test/report.test.js`
Expected: PASS

- [ ] **Step 6: Commit**

```bash
git add src/checks/helpers.js src/types.js test/report.test.js
git commit -m "feat: add evidence helper primitives"
```

---

### Task 2: Implement the artifacts module with masking and path summaries

**Files:**
- Create: `src/checks/artifacts.js`
- Modify: `src/modules.js`
- Test: `test/artifacts.test.js`

- [ ] **Step 1: Write failing artifact tests**

Create `test/artifacts.test.js`:

```js
import test from 'node:test';
import assert from 'node:assert/strict';

import { createArtifactsModule } from '../src/checks/artifacts.js';

test('artifacts module summarizes claude.json identity fields without leaking raw values', async () => {
  const module = createArtifactsModule({
    homeDir: '/tmp/home',
    safeReadJson: async (filePath) => ({
      ok: true,
      data: {
        userID: 'abcdef1234567890',
        accountUuid: '7616b4d3-1234-5678-90ab-feedfacecafe',
        email: 'person@example.com',
      },
    }),
    summarizeDirectory: async () => ({ ok: true, entryCount: 3, sample: ['a', 'b', 'c'] }),
    statMtime: async () => '2026-04-13T00:00:00.000Z',
  });

  const checks = await module.run({});
  const configCheck = checks.find((check) => check.id === 'artifacts.identity-summary');

  assert.equal(configCheck.status, 'pass');
  assert.match(configCheck.details.join('\n'), /userID=present/);
  assert.doesNotMatch(configCheck.details.join('\n'), /person@example.com|7616b4d3/);
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `node --test test/artifacts.test.js`
Expected: FAIL with module not found

- [ ] **Step 3: Implement `src/checks/artifacts.js`**

Create the module with dependency injection so tests do not hit the real home directory:

```js
import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs/promises';

import { createCheckResult, maskValue, safeReadJson, summarizeDirectory } from './helpers.js';

async function defaultStatMtime(filePath) {
  const stat = await fs.stat(filePath);
  return stat.mtime.toISOString();
}

export function createArtifactsModule({
  homeDir = os.homedir(),
  safeReadJson: readJson = safeReadJson,
  summarizeDirectory: summarizeDir = summarizeDirectory,
  statMtime = defaultStatMtime,
} = {}) {
  const claudeJsonPath = path.join(homeDir, '.claude.json');
  const claudeDir = path.join(homeDir, '.claude');

  return {
    id: 'artifacts',
    titleKey: 'module.artifacts',
    async run() {
      const config = await readJson(claudeJsonPath);
      const telemetry = await summarizeDir(path.join(claudeDir, 'telemetry'));
      const projects = await summarizeDir(path.join(claudeDir, 'projects'));
      const credentials = await readJson(path.join(claudeDir, '.credentials.json'));

      const identityDetails = config.ok
        ? [
            `path=${claudeJsonPath}`,
            `userID=${config.data.userID ? 'present' : 'absent'}`,
            `accountUuid=${config.data.accountUuid ? maskValue(config.data.accountUuid) : 'absent'}`,
            `email=${config.data.email ? maskValue(config.data.email, { start: 2, end: 10 }) : 'absent'}`,
          ]
        : [`path=${claudeJsonPath}`, `status=${config.code ?? 'missing'}`];

      return [
        createCheckResult({
          id: 'artifacts.identity-summary',
          titleKey: 'check.artifacts.identity.title',
          status: config.ok ? 'pass' : 'warn',
          riskLevel: config.ok ? 'low' : 'medium',
          evidenceType: config.ok ? 'observed' : 'partial',
          source: 'local-file',
          summaryKey: config.ok ? 'check.artifacts.identity.summary.pass' : 'check.artifacts.identity.summary.warn',
          details: identityDetails,
          suggestionKey: config.ok ? 'check.common.noAction' : 'check.artifacts.identity.suggestion.warn',
        }),
        createCheckResult({
          id: 'artifacts.telemetry-cache',
          titleKey: 'check.artifacts.telemetry.title',
          status: telemetry.ok ? 'pass' : 'warn',
          riskLevel: telemetry.ok && telemetry.entryCount > 0 ? 'medium' : 'low',
          evidenceType: telemetry.ok ? 'observed' : 'partial',
          source: 'local-file',
          summaryKey: telemetry.ok ? 'check.artifacts.telemetry.summary.pass' : 'check.artifacts.telemetry.summary.warn',
          details: telemetry.ok ? [`entries=${telemetry.entryCount}`, ...telemetry.sample.map((name) => `sample=${name}`)] : [telemetry.message],
          suggestionKey: 'check.artifacts.telemetry.suggestion.review',
        }),
        createCheckResult({
          id: 'artifacts.projects-history',
          titleKey: 'check.artifacts.projects.title',
          status: projects.ok ? 'pass' : 'skip',
          riskLevel: projects.ok ? 'low' : 'unknown',
          evidenceType: projects.ok ? 'observed' : 'unverifiable',
          source: 'local-file',
          summaryKey: projects.ok ? 'check.artifacts.projects.summary.pass' : 'check.artifacts.projects.summary.skip',
          details: projects.ok ? [`entries=${projects.entryCount}`] : [projects.message],
          suggestionKey: 'check.artifacts.projects.suggestion.review',
        }),
        createCheckResult({
          id: 'artifacts.credentials-file',
          titleKey: 'check.artifacts.credentials.title',
          status: credentials.ok ? 'warn' : 'pass',
          riskLevel: credentials.ok ? 'high' : 'low',
          evidenceType: credentials.ok ? 'observed' : 'partial',
          source: 'local-file',
          summaryKey: credentials.ok ? 'check.artifacts.credentials.summary.warn' : 'check.artifacts.credentials.summary.pass',
          details: credentials.ok ? [`path=${path.join(claudeDir, '.credentials.json')}`] : ['credentials-file=absent'],
          suggestionKey: credentials.ok ? 'check.artifacts.credentials.suggestion.warn' : 'check.common.noAction',
        }),
      ];
    },
  };
}

export const artifactsModule = createArtifactsModule();
```

- [ ] **Step 4: Register the module**

Update `src/modules.js`:

```js
import { artifactsModule } from './checks/artifacts.js';

export const defaultModules = [
  networkModule,
  runtimeModule,
  installModule,
  configModule,
  artifactsModule,
];
```

- [ ] **Step 5: Run tests**

Run: `node --test test/artifacts.test.js test/cli.test.js`
Expected: PASS

- [ ] **Step 6: Commit**

```bash
git add src/checks/artifacts.js src/modules.js test/artifacts.test.js
git commit -m "feat: add local claude artifacts checks"
```

---

### Task 3: Implement the fingerprint module for locally observable signals

**Files:**
- Create: `src/checks/fingerprint.js`
- Modify: `src/modules.js`
- Test: `test/fingerprint.test.js`

- [ ] **Step 1: Write failing fingerprint tests**

Create `test/fingerprint.test.js`:

```js
import test from 'node:test';
import assert from 'node:assert/strict';

import { createFingerprintModule } from '../src/checks/fingerprint.js';

test('fingerprint module reports CI, SSH, IDE, runtimes, and git remote hash', async () => {
  const module = createFingerprintModule({
    env: {
      CI: 'true',
      SSH_CONNECTION: '1 2 3 4',
      TERM_PROGRAM: 'vscode',
      TMUX: '/tmp/tmux',
    },
    tryExec: async (command) => {
      if (command === 'git') return { ok: true, stdout: 'git@github.com:org/repo.git' };
      return { ok: true, stdout: '/usr/bin/node' };
    },
  });

  const checks = await module.run({});
  const envCheck = checks.find((check) => check.id === 'fingerprint.environment-signals');

  assert.equal(envCheck.status, 'warn');
  assert.match(envCheck.details.join('\n'), /ci=true/);
  assert.match(envCheck.details.join('\n'), /ssh=true/);
  assert.match(envCheck.details.join('\n'), /ide=vscode/);
  assert.match(envCheck.details.join('\n'), /tmux=true/);
  assert.match(envCheck.details.join('\n'), /gitRemoteHash=/);
  assert.doesNotMatch(envCheck.details.join('\n'), /org\/repo/);
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `node --test test/fingerprint.test.js`
Expected: FAIL with module not found

- [ ] **Step 3: Implement `src/checks/fingerprint.js`**

Create a single focused module that derives one clear environment summary and one runtime inventory:

```js
import process from 'node:process';

import { createCheckResult, runtimeSnapshot, sha256Prefix, tryExec } from './helpers.js';

async function binaryPresent(command, exec = tryExec) {
  const result = await exec('which', [command]);
  return result.ok && Boolean(result.stdout);
}

export function createFingerprintModule({
  env = process.env,
  exec = tryExec,
} = {}) {
  return {
    id: 'fingerprint',
    titleKey: 'module.fingerprint',
    async run() {
      const runtimeDetails = [];
      for (const runtime of ['node', 'bun', 'deno']) {
        runtimeDetails.push(`${runtime}=${await binaryPresent(runtime, exec)}`);
      }
      for (const manager of ['npm', 'pnpm', 'yarn']) {
        runtimeDetails.push(`${manager}=${await binaryPresent(manager, exec)}`);
      }

      const gitRemote = await exec('git', ['remote', 'get-url', 'origin']);
      const gitRemoteHash = gitRemote.ok ? sha256Prefix(gitRemote.stdout) : 'unavailable';

      const environmentDetails = [
        ...runtimeSnapshot(),
        `ci=${Boolean(env.CI)}`,
        `ssh=${Boolean(env.SSH_CONNECTION || env.SSH_CLIENT)}`,
        `tmux=${Boolean(env.TMUX)}`,
        `screen=${Boolean(env.STY)}`,
        `tty=${Boolean(process.stdout.isTTY)}`,
        `ide=${env.TERM_PROGRAM ?? (env.VSCODE_GIT_IPC_HANDLE ? 'vscode' : env.CURSOR_TRACE_ID ? 'cursor' : env.TERMINAL_EMULATOR ?? 'unknown')}`,
        `gitRemoteHash=${gitRemoteHash}`,
      ];

      return [
        createCheckResult({
          id: 'fingerprint.environment-signals',
          titleKey: 'check.fingerprint.environment.title',
          status: Boolean(env.CI || env.SSH_CONNECTION || env.CURSOR_TRACE_ID) ? 'warn' : 'pass',
          riskLevel: Boolean(env.CI) ? 'medium' : 'low',
          evidenceType: 'derived',
          source: 'runtime-env',
          summaryKey: Boolean(env.CI) ? 'check.fingerprint.environment.summary.warn' : 'check.fingerprint.environment.summary.pass',
          details: environmentDetails,
          suggestionKey: 'check.fingerprint.environment.suggestion.review',
        }),
        createCheckResult({
          id: 'fingerprint.runtime-inventory',
          titleKey: 'check.fingerprint.runtime.title',
          status: 'pass',
          riskLevel: 'low',
          evidenceType: 'observed',
          source: 'runtime-env',
          summaryKey: 'check.fingerprint.runtime.summary.pass',
          details: runtimeDetails,
          suggestionKey: 'check.common.noAction',
        }),
      ];
    },
  };
}

export const fingerprintModule = createFingerprintModule();
```

- [ ] **Step 4: Register the module**

Update `src/modules.js`:

```js
import { fingerprintModule } from './checks/fingerprint.js';

export const defaultModules = [
  networkModule,
  runtimeModule,
  installModule,
  configModule,
  artifactsModule,
  fingerprintModule,
];
```

- [ ] **Step 5: Run tests**

Run: `node --test test/fingerprint.test.js test/cli.test.js`
Expected: PASS

- [ ] **Step 6: Commit**

```bash
git add src/checks/fingerprint.js src/modules.js test/fingerprint.test.js
git commit -m "feat: add observable fingerprint checks"
```

---

### Task 4: Extend report assembly with evidence summary and coverage matrix

**Files:**
- Modify: `src/doctor.js`
- Modify: `src/report.js`
- Modify: `src/render.js`
- Test: `test/doctor.test.js`
- Test: `test/report.test.js`
- Test: `test/cli.test.js`

- [ ] **Step 1: Write failing aggregation tests**

Add to `test/doctor.test.js`:

```js
test('createDoctorReport includes evidence summary and coverage matrix', async () => {
  const modules = [
    {
      id: 'artifacts',
      title: 'artifacts',
      async run() {
        return [
          {
            id: 'artifacts.identity-summary',
            title: 'Identity summary',
            status: 'pass',
            riskLevel: 'low',
            evidenceType: 'observed',
            source: 'local-file',
            summary: 'Observed local identity artifacts',
            details: [],
            suggestion: 'None',
          },
        ];
      },
    },
  ];

  const report = await createDoctorReport({
    modules,
    context: { verbose: false, json: true, remote: false, timeoutMs: 1000 },
  });

  assert.ok(Array.isArray(report.coverageMatrix));
  assert.ok(report.evidenceSummary);
});
```

- [ ] **Step 2: Run targeted tests to verify failure**

Run: `node --test test/doctor.test.js test/report.test.js test/cli.test.js`
Expected: FAIL because `coverageMatrix` and `evidenceSummary` do not exist yet

- [ ] **Step 3: Add coverage and evidence helpers in `src/report.js`**

Add additive helpers:

```js
const ARTICLE_MODEL = [
  { id: 'persistent-identifiers', title: 'Persistent identifiers', relatedCheckIds: ['artifacts.identity-summary'] },
  { id: 'environment-fingerprinting', title: 'Environment fingerprint collection', relatedCheckIds: ['fingerprint.environment-signals', 'fingerprint.runtime-inventory'] },
  { id: 'telemetry-event-logging', title: 'Telemetry and event logging', relatedCheckIds: ['artifacts.telemetry-cache', 'static-install.endpoint-summary'] },
  { id: 'request-fingerprinting', title: 'Message and request fingerprinting', relatedCheckIds: ['static-install.header-summary'] },
  { id: 'remote-control', title: 'Remote policy and settings control', relatedCheckIds: ['static-install.endpoint-summary'] },
  { id: 'automation-signals', title: 'Automation-abuse signals', relatedCheckIds: ['fingerprint.environment-signals'] },
  { id: 'tampering-signals', title: 'Client-tampering signals', relatedCheckIds: ['static-install.header-summary'] },
];

export function summarizeEvidence(results) {
  return results.reduce((summary, result) => {
    summary.sources[result.source] = (summary.sources[result.source] ?? 0) + 1;
    summary.confidence[result.evidenceType] = (summary.confidence[result.evidenceType] ?? 0) + 1;
    return summary;
  }, { sources: {}, confidence: {} });
}

export function buildCoverageMatrix(results) {
  return ARTICLE_MODEL.map((claim) => {
    const related = results.filter((result) => claim.relatedCheckIds.includes(result.id));
    const state = !related.length
      ? 'not_covered'
      : related.some((result) => result.evidenceType === 'unverifiable')
        ? 'unverifiable'
        : related.every((result) => result.status === 'pass')
          ? 'covered'
          : 'partial';

    return {
      id: claim.id,
      title: claim.title,
      state,
      rationale: related.length ? `Mapped from ${related.length} related checks` : 'No local checks implemented yet',
      evidenceSources: [...new Set(related.map((result) => result.source))],
      relatedCheckIds: related.map((result) => result.id),
    };
  });
}
```

- [ ] **Step 4: Wire new sections into `src/doctor.js`**

Update imports and return payload:

```js
import {
  aggregateOverallRiskLevel,
  buildCoverageMatrix,
  buildRecommendedActions,
  rankFindings,
  summarizeEvidence,
  summarizeModule,
} from './report.js';

// ...
  return {
    generatedAt: new Date().toISOString(),
    overallRiskLevel: aggregateOverallRiskLevel(allChecks),
    summary: { /* existing summary */ },
    modules: moduleReports,
    topFindings,
    recommendedActions: buildRecommendedActions(topFindings),
    articleModel: 'claude-code-client-risk-v1',
    evidenceSummary: summarizeEvidence(allChecks),
    coverageMatrix: buildCoverageMatrix(allChecks),
    context: {
      remote: context.remote,
      timeoutMs: context.timeoutMs,
      verbose: context.verbose,
    },
  };
```

- [ ] **Step 5: Extend `src/render.js` human output**

Add two small sections below top findings:

```js
  if (localized.coverageMatrix?.length) {
    output += line(`${ANSI.bold}${t('ui.coverageMatrix')}:${ANSI.reset}`);
    for (const row of localized.coverageMatrix.slice(0, 5)) {
      output += line(`- ${row.title}: ${row.state}`);
    }
    output += line();
  }

  if (localized.evidenceSummary) {
    output += line(`${ANSI.bold}${t('ui.evidenceSummary')}:${ANSI.reset}`);
    for (const [source, count] of Object.entries(localized.evidenceSummary.sources ?? {})) {
      output += line(`- ${source}: ${count}`);
    }
    output += line();
  }
```

- [ ] **Step 6: Run tests**

Run: `node --test test/doctor.test.js test/report.test.js test/cli.test.js`
Expected: PASS

- [ ] **Step 7: Commit**

```bash
git add src/doctor.js src/report.js src/render.js test/doctor.test.js test/report.test.js test/cli.test.js
git commit -m "feat: add evidence summary and coverage matrix"
```

---

### Task 5: Implement static install analysis for observable endpoints and headers

**Files:**
- Create: `src/checks/static-install.js`
- Modify: `src/modules.js`
- Test: `test/static-install.test.js`

- [ ] **Step 1: Write failing static analysis tests**

Create `test/static-install.test.js`:

```js
import test from 'node:test';
import assert from 'node:assert/strict';

import { createStaticInstallModule } from '../src/checks/static-install.js';

test('static install module groups endpoint and header matches', async () => {
  const module = createStaticInstallModule({
    resolveExecutable: async () => ({ ok: true, path: '/usr/local/bin/claude' }),
    readInstallText: async () => ({
      ok: true,
      text: `
        https://api.anthropic.com/api/event_logging/batch
        https://http-intake.logs.us5.datadoghq.com/api/v2/logs
        x-anthropic-billing-header
        X-Claude-Code-Session-Id
        tengu_api_success
      `,
    }),
  });

  const checks = await module.run({});
  const endpointCheck = checks.find((check) => check.id === 'static-install.endpoint-summary');
  const headerCheck = checks.find((check) => check.id === 'static-install.header-summary');

  assert.equal(endpointCheck.status, 'pass');
  assert.match(endpointCheck.details.join('\n'), /api\.anthropic\.com/);
  assert.match(endpointCheck.details.join('\n'), /datadoghq/);
  assert.match(headerCheck.details.join('\n'), /x-anthropic-billing-header/i);
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `node --test test/static-install.test.js`
Expected: FAIL with module not found

- [ ] **Step 3: Implement `src/checks/static-install.js`**

Create a dependency-injected module that summarizes string matches instead of raw blobs:

```js
import path from 'node:path';

import {
  createCheckResult,
  extractMatches,
  readTextIfExists,
  resolveExecutable,
} from './helpers.js';

const ENDPOINT_PATTERNS = [
  /https:\/\/api\.anthropic\.com\/[^\s"'`]+/g,
  /https:\/\/http-intake\.logs\.[^\s"'`]+/g,
  /https:\/\/mcp-proxy\.anthropic\.com[^\s"'`]*/g,
];

const HEADER_PATTERNS = [
  /\bx-anthropic-billing-header\b/gi,
  /\bX-Claude-Code-Session-Id\b/g,
  /\bx-client-request-id\b/gi,
  /\buser-agent\b/gi,
];

const EVENT_PATTERNS = [
  /\btengu_[a-z0-9_]+\b/g,
];

async function defaultReadInstallText(executable) {
  const candidate = path.resolve(path.dirname(executable), '..', 'lib', 'node_modules', 'claude-code', 'package.json');
  return readTextIfExists(candidate);
}

export function createStaticInstallModule({
  resolveExecutable: resolve = resolveExecutable,
  readInstallText = defaultReadInstallText,
} = {}) {
  return {
    id: 'static-install',
    titleKey: 'module.staticInstall',
    async run() {
      const executable = await resolve('claude');
      if (!executable.ok) {
        return [
          createCheckResult({
            id: 'static-install.endpoint-summary',
            titleKey: 'check.staticInstall.endpoint.title',
            status: 'skip',
            riskLevel: 'unknown',
            evidenceType: 'unverifiable',
            source: 'static-install',
            summaryKey: 'check.staticInstall.endpoint.summary.skip',
            details: [executable.message],
            suggestionKey: 'check.staticInstall.endpoint.suggestion.skip',
          }),
        ];
      }

      const textResult = await readInstallText(executable.path);
      if (!textResult.ok) {
        return [
          createCheckResult({
            id: 'static-install.endpoint-summary',
            titleKey: 'check.staticInstall.endpoint.title',
            status: 'warn',
            riskLevel: 'unknown',
            evidenceType: 'partial',
            source: 'static-install',
            summaryKey: 'check.staticInstall.endpoint.summary.warn',
            details: [textResult.message],
            suggestionKey: 'check.staticInstall.endpoint.suggestion.warn',
          }),
        ];
      }

      const endpoints = extractMatches(textResult.text, ENDPOINT_PATTERNS);
      const headers = extractMatches(textResult.text, HEADER_PATTERNS);
      const events = extractMatches(textResult.text, EVENT_PATTERNS);

      return [
        createCheckResult({
          id: 'static-install.endpoint-summary',
          titleKey: 'check.staticInstall.endpoint.title',
          status: endpoints.length ? 'pass' : 'warn',
          riskLevel: 'low',
          evidenceType: endpoints.length ? 'observed' : 'partial',
          source: 'static-install',
          summaryKey: endpoints.length ? 'check.staticInstall.endpoint.summary.pass' : 'check.staticInstall.endpoint.summary.warn',
          details: endpoints.length ? endpoints.map((value) => `endpoint=${value}`) : ['endpoint=none-found'],
          suggestionKey: 'check.staticInstall.endpoint.suggestion.review',
        }),
        createCheckResult({
          id: 'static-install.header-summary',
          titleKey: 'check.staticInstall.header.title',
          status: headers.length ? 'pass' : 'warn',
          riskLevel: 'low',
          evidenceType: headers.length ? 'observed' : 'partial',
          source: 'static-install',
          summaryKey: headers.length ? 'check.staticInstall.header.summary.pass' : 'check.staticInstall.header.summary.warn',
          details: headers.length ? headers.map((value) => `header=${value}`) : ['header=none-found'],
          suggestionKey: 'check.staticInstall.header.suggestion.review',
        }),
        createCheckResult({
          id: 'static-install.event-summary',
          titleKey: 'check.staticInstall.events.title',
          status: events.length ? 'pass' : 'warn',
          riskLevel: 'low',
          evidenceType: events.length ? 'observed' : 'partial',
          source: 'static-install',
          summaryKey: events.length ? 'check.staticInstall.events.summary.pass' : 'check.staticInstall.events.summary.warn',
          details: events.length ? events.slice(0, 10).map((value) => `event=${value}`) : ['event=none-found'],
          suggestionKey: 'check.staticInstall.events.suggestion.review',
        }),
      ];
    },
  };
}

export const staticInstallModule = createStaticInstallModule();
```

- [ ] **Step 4: Register the module**

Update `src/modules.js`:

```js
import { staticInstallModule } from './checks/static-install.js';

export const defaultModules = [
  networkModule,
  runtimeModule,
  installModule,
  configModule,
  artifactsModule,
  fingerprintModule,
  staticInstallModule,
];
```

- [ ] **Step 5: Run tests**

Run: `node --test test/static-install.test.js test/doctor.test.js test/cli.test.js`
Expected: PASS

- [ ] **Step 6: Commit**

```bash
git add src/checks/static-install.js src/modules.js test/static-install.test.js
git commit -m "feat: add static install analysis"
```

---

### Task 6: Localize new output and document the expanded CLI

**Files:**
- Modify: `src/i18n.js`
- Modify: `README.md`
- Test: `test/cli.test.js`
- Test: `test/report.test.js`

- [ ] **Step 1: Write the failing output test**

Add to `test/cli.test.js`:

```js
test('doctor json output includes additive evidence and coverage sections', async () => {
  const writes = [];
  const cli = buildCli({
    modules: [
      {
        id: 'artifacts',
        title: 'artifacts',
        async run() {
          return [{
            id: 'artifacts.identity-summary',
            title: 'Identity summary',
            status: 'pass',
            riskLevel: 'low',
            evidenceType: 'observed',
            source: 'local-file',
            summary: 'Observed local identity artifacts',
            details: [],
            suggestion: 'None',
          }];
        },
      },
    ],
    stdout: { write: (chunk) => writes.push(chunk) },
    stderr: { write: () => {} },
  });

  await cli.run(['doctor', '--json']);

  const parsed = JSON.parse(writes.join(''));
  assert.ok(parsed.coverageMatrix);
  assert.ok(parsed.evidenceSummary);
});
```

- [ ] **Step 2: Run focused tests to verify failure or missing localized labels**

Run: `node --test test/cli.test.js test/report.test.js`
Expected: FAIL or render incomplete labels for the new sections

- [ ] **Step 3: Add translation keys in `src/i18n.js`**

Add the new module names, check titles, summary lines, and section labels. Keep the additions minimal and parallel between `en` and `zh-CN`, for example:

```js
module.artifacts
module.fingerprint
module.staticInstall
ui.coverageMatrix
ui.evidenceSummary
check.artifacts.identity.title
check.fingerprint.environment.title
check.staticInstall.endpoint.title
```

- [ ] **Step 4: Update `README.md`**

Document the expanded command intent:

```md
## New coverage areas

- local Claude Code artifacts
- observable environment fingerprint signals
- static install indicators such as endpoint, header, and event-name strings
- article coverage matrix in JSON and human output

## Output schema additions

- `coverageMatrix`
- `evidenceSummary`
- `articleModel`
```

- [ ] **Step 5: Run full test suite**

Run: `npm test`
Expected: all tests pass

- [ ] **Step 6: Commit**

```bash
git add src/i18n.js README.md test/cli.test.js test/report.test.js
git commit -m "docs: describe risk coverage output"
```

---

## Self-Review

Spec coverage check:

- local artifacts: covered by Task 2
- environment fingerprint signals: covered by Task 3
- report evidence and coverage matrix: covered by Task 4
- static install extraction: covered by Task 5
- documentation and output clarity: covered by Task 6

Placeholder scan:

- no `TODO`, `TBD`, or cross-task “same as above” shortcuts remain
- each task names concrete files and commands

Type consistency:

- new modules keep `module.run(context) -> check[]`
- new report fields are `articleModel`, `evidenceSummary`, `coverageMatrix`
- static-install check ids referenced by coverage mapping are defined in Task 5

## Execution Handoff

Plan complete and saved to `docs/superpowers/plans/2026-04-13-cc-risk-coverage.md`.

Two execution options:

1. Subagent-Driven (recommended) - I dispatch a fresh subagent per task, review between tasks, fast iteration
2. Inline Execution - Execute tasks in this session using executing-plans, batch execution with checkpoints

Which approach?
