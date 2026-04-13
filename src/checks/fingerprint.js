import process from 'node:process';

import { createCheckResult, runtimeSnapshot, tryExec } from './helpers.js';

const INVENTORY_COMMANDS = ['bun', 'deno', 'npm', 'pnpm', 'yarn'];
const FALSEY_ENV_VALUES = new Set(['false', '0', 'no', 'off']);

function isTruthyEnvFlag(value) {
  if (value === undefined || value === null) {
    return false;
  }

  const normalized = String(value).trim().toLowerCase();
  if (!normalized) {
    return false;
  }

  return !FALSEY_ENV_VALUES.has(normalized);
}

function detectIde(env) {
  if (isTruthyEnvFlag(env.CURSOR_TRACE_ID)) {
    return 'cursor';
  }

  if (isTruthyEnvFlag(env.VSCODE_GIT_IPC_HANDLE) || isTruthyEnvFlag(env.VSCODE_IPC_HOOK_CLI) || String(env.TERM_PROGRAM ?? '').toLowerCase() === 'vscode') {
    return 'vscode';
  }

  if (isTruthyEnvFlag(env.JETBRAINS_IDE) || isTruthyEnvFlag(env.IDEA_INITIAL_DIRECTORY) || isTruthyEnvFlag(env.PYCHARM_HOSTED)) {
    return 'jetbrains';
  }

  return 'unknown';
}

function summarizeGitRemote(result) {
  if (!result.ok || !result.stdout) {
    return 'unavailable';
  }

  const remote = String(result.stdout).trim().toLowerCase();
  if (remote.startsWith('git@') || remote.startsWith('ssh://')) {
    return 'present:ssh';
  }

  if (remote.startsWith('https://') || remote.startsWith('http://')) {
    return 'present:https';
  }

  if (remote.startsWith('file://')) {
    return 'present:file';
  }

  return 'present:other';
}

function formatBooleanDetail(key, value) {
  return `${key}=${Boolean(value)}`;
}

function summarizeRuntimeSnapshot() {
  return runtimeSnapshot().filter((entry) => !entry.startsWith('hostname='));
}

async function probeRuntimeVersion(command, exec) {
  const result = await exec(command, ['--version']);
  if (!result.ok || !result.stdout) {
    return `${command}=absent`;
  }

  const firstLine = String(result.stdout).split(/\r?\n/, 1)[0].trim();
  const versionToken = firstLine.match(/v?\d+(?:\.\d+){0,3}(?:[-+][0-9A-Za-z.-]+)?/);

  if (versionToken) {
    return `${command}=present:${versionToken[0]}`;
  }

  return `${command}=present`;
}

async function buildRuntimeInventory(exec) {
  const details = [`node=${process.version}`];
  const probes = await Promise.all(INVENTORY_COMMANDS.map((command) => probeRuntimeVersion(command, exec)));
  details.push(...probes);
  return details;
}

async function buildGitRemoteSummary(exec) {
  const result = await exec('git', ['remote', 'get-url', 'origin']);
  return summarizeGitRemote(result);
}

function buildEnvironmentDetails({
  env,
  isTTY,
  gitRemoteSummary,
}) {
  return [
    ...summarizeRuntimeSnapshot(),
    formatBooleanDetail('ci', isTruthyEnvFlag(env.CI)),
    formatBooleanDetail('ssh', isTruthyEnvFlag(env.SSH_CONNECTION) || isTruthyEnvFlag(env.SSH_CLIENT) || isTruthyEnvFlag(env.SSH_TTY)),
    formatBooleanDetail('tmux', isTruthyEnvFlag(env.TMUX)),
    formatBooleanDetail('screen', isTruthyEnvFlag(env.STY)),
    formatBooleanDetail('tty', isTTY),
    `ide=${detectIde(env)}`,
    `gitRemote=${gitRemoteSummary}`,
  ];
}

function hasAutomationSignals(env) {
  return isTruthyEnvFlag(env.CI)
    || isTruthyEnvFlag(env.SSH_CONNECTION)
    || isTruthyEnvFlag(env.SSH_CLIENT)
    || isTruthyEnvFlag(env.SSH_TTY)
    || isTruthyEnvFlag(env.TMUX)
    || isTruthyEnvFlag(env.STY);
}

function resolveEnvironmentRisk(env) {
  if (isTruthyEnvFlag(env.SSH_CONNECTION) || isTruthyEnvFlag(env.SSH_CLIENT) || isTruthyEnvFlag(env.SSH_TTY)) {
    return {
      status: 'warn',
      riskLevel: 'high',
    };
  }

  if (isTruthyEnvFlag(env.CI) || isTruthyEnvFlag(env.TMUX) || isTruthyEnvFlag(env.STY)) {
    return {
      status: 'warn',
      riskLevel: 'medium',
    };
  }

  return {
    status: 'pass',
    riskLevel: 'low',
  };
}

export function createFingerprintModule({
  env = process.env,
  isTTY = Boolean(process.stdout.isTTY),
  tryExec: exec = tryExec,
} = {}) {
  return {
    id: 'fingerprint',
    titleKey: 'module.fingerprint',
    async run() {
      const [runtimeDetails, gitRemoteHash] = await Promise.all([
        buildRuntimeInventory(exec),
        buildGitRemoteSummary(exec),
      ]);
      const environmentDetails = buildEnvironmentDetails({
        env,
        isTTY,
        gitRemoteSummary: gitRemoteHash,
      });
      const environmentRisk = resolveEnvironmentRisk(env);
      const environmentSummaryKey = environmentRisk.status === 'warn'
        ? 'check.fingerprint.environment.summary.warn'
        : 'check.fingerprint.environment.summary.pass';

      return [
        createCheckResult({
          id: 'fingerprint.environment-signals',
          titleKey: 'check.fingerprint.environment.title',
          status: environmentRisk.status,
          riskLevel: environmentRisk.riskLevel,
          evidenceType: 'observed',
          source: 'runtime-env',
          summaryKey: environmentSummaryKey,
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
          suggestionKey: hasAutomationSignals(env) ? 'check.fingerprint.runtime.suggestion.review' : 'check.common.noAction',
        }),
      ];
    },
  };
}

export const fingerprintModule = createFingerprintModule();
