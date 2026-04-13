import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

import { createCheckResult, maskValue, safeReadJson, summarizeDirectory } from './helpers.js';

async function defaultStatMtime(filePath) {
  try {
    const stat = await fs.stat(filePath);
    return {
      ok: true,
      mtime: stat.mtime.toISOString(),
    };
  } catch (error) {
    return {
      ok: false,
      code: error.code,
      message: error.message,
    };
  }
}

function buildMtimeDetail(statResult) {
  if (!statResult.ok) {
    return null;
  }

  return `mtime=${statResult.mtime}`;
}

function summarizeHomeArtifactPath(segment) {
  return `path=${path.posix.join('~', String(segment))}`;
}

function summarizeClaudeArtifactPath(...segments) {
  return `path=${path.posix.join('~', '.claude', ...segments.map((segment) => String(segment)))}`;
}

function isMissingError(result) {
  return Boolean(result && !result.ok && result.code === 'ENOENT');
}

function buildIdentityDetails({
  configResult,
  mtimeResult,
}) {
  if (!configResult.ok) {
    return [
      summarizeHomeArtifactPath('.claude.json'),
      `error=${configResult.code ?? 'unavailable'}`,
    ];
  }

  const details = [
    summarizeHomeArtifactPath('.claude.json'),
    `keys=${Object.keys(configResult.data ?? {}).length}`,
    `userID=${configResult.data?.userID ? 'present' : 'absent'}`,
    `accountUuid=${configResult.data?.accountUuid ? maskValue(configResult.data.accountUuid) : 'absent'}`,
    `email=${configResult.data?.email ? maskValue(configResult.data.email, { start: 2, end: 10 }) : 'absent'}`,
  ];

  const mtimeDetail = buildMtimeDetail(mtimeResult);
  if (mtimeDetail) {
    details.push(mtimeDetail);
  }

  return details;
}

function buildDirectoryDetails({
  dirLabel,
  summaryResult,
  mtimeResult,
}) {
  if (!summaryResult.ok) {
    return [
      summarizeClaudeArtifactPath(dirLabel),
      `error=${summaryResult.code ?? 'unavailable'}`,
    ];
  }

  const details = [
    summarizeClaudeArtifactPath(dirLabel),
    `entries=${summaryResult.entryCount}`,
  ];

  if ((summaryResult.sample ?? []).length > 0) {
    details.push(`sampleCount=${summaryResult.sample.length}`);
  }

  const mtimeDetail = buildMtimeDetail(mtimeResult);
  if (mtimeDetail) {
    details.push(mtimeDetail);
  }

  return details;
}

function hasNonMissingProbeFailure(result) {
  return Boolean(result && !result.ok && result.code && result.code !== 'ENOENT');
}

function hasMissingProbe(result) {
  return isMissingError(result);
}

function buildCredentialsDetails({
  credentialsPath,
  present,
  readResult,
  mtimeResult,
}) {
  if (!present) {
    const errorDetails = [];
    if (hasNonMissingProbeFailure(readResult)) {
      errorDetails.push(`readError=${readResult.code}`);
    }
    if (hasNonMissingProbeFailure(mtimeResult)) {
      errorDetails.push(`statError=${mtimeResult.code}`);
    }
    if (errorDetails.length) {
      return [`path=${credentialsPath}`, ...errorDetails];
    }

    return [`path=${credentialsPath}`, 'credentials-file=absent'];
  }

  const details = [`path=${credentialsPath}`, 'credentials-file=present'];
  const mtimeDetail = buildMtimeDetail(mtimeResult);
  if (mtimeDetail) {
    details.push(mtimeDetail);
  }

  return details;
}

function resolveDirectoryState(summaryResult) {
  if (summaryResult.ok) {
    return {
      status: 'pass',
      riskLevel: summaryResult.entryCount > 0 ? 'low' : 'low',
      evidenceType: 'observed',
      summaryKey: 'check.artifacts.projects.summary.pass',
      suggestionKey: 'check.artifacts.projects.suggestion.review',
    };
  }

  if (hasNonMissingProbeFailure(summaryResult)) {
    return {
      status: 'warn',
      riskLevel: 'high',
      evidenceType: 'partial',
      summaryKey: 'check.artifacts.projects.summary.warn',
      suggestionKey: 'check.artifacts.projects.suggestion.review',
    };
  }

  return {
    status: 'skip',
    riskLevel: 'unknown',
    evidenceType: 'unverifiable',
    summaryKey: 'check.artifacts.projects.summary.skip',
    suggestionKey: 'check.artifacts.projects.suggestion.review',
  };
}

function resolveCredentialsState({
  readResult,
  mtimeResult,
}) {
  if (readResult.ok || mtimeResult.ok) {
    return {
      status: 'warn',
      riskLevel: 'high',
      evidenceType: 'observed',
      summaryKey: 'check.artifacts.credentials.summary.warn',
      suggestionKey: 'check.artifacts.credentials.suggestion.warn',
      present: true,
    };
  }

  if (hasNonMissingProbeFailure(readResult) || hasNonMissingProbeFailure(mtimeResult)) {
    return {
      status: 'warn',
      riskLevel: 'high',
      evidenceType: 'partial',
      summaryKey: 'check.artifacts.credentials.summary.warn',
      suggestionKey: 'check.artifacts.credentials.suggestion.warn',
      present: false,
    };
  }

  if (hasMissingProbe(readResult) && hasMissingProbe(mtimeResult)) {
    return {
      status: 'pass',
      riskLevel: 'low',
      evidenceType: 'partial',
      summaryKey: 'check.artifacts.credentials.summary.pass',
      suggestionKey: 'check.common.noAction',
      present: false,
    };
  }

  return {
    status: 'warn',
    riskLevel: 'high',
    evidenceType: 'partial',
    summaryKey: 'check.artifacts.credentials.summary.warn',
    suggestionKey: 'check.artifacts.credentials.suggestion.warn',
    present: false,
  };
}

export function createArtifactsModule({
  homeDir = os.homedir(),
  safeReadJson: readJson = safeReadJson,
  summarizeDirectory: summarizeDir = summarizeDirectory,
  statMtime = defaultStatMtime,
} = {}) {
  const claudeJsonPath = path.join(homeDir, '.claude.json');
  const claudeDir = path.join(homeDir, '.claude');
  const telemetryDir = path.join(claudeDir, 'telemetry');
  const projectsDir = path.join(claudeDir, 'projects');
  const credentialsPath = path.join(claudeDir, '.credentials.json');

  return {
    id: 'artifacts',
    titleKey: 'module.artifacts',
    async run() {
      const configResult = await readJson(claudeJsonPath);
      const telemetryResult = await summarizeDir(telemetryDir);
      const projectsResult = await summarizeDir(projectsDir);
      const credentialsResult = await readJson(credentialsPath);

      const [configMtime, telemetryMtime, projectsMtime, credentialsMtime] = await Promise.all([
        statMtime(claudeJsonPath),
        statMtime(telemetryDir),
        statMtime(projectsDir),
        statMtime(credentialsPath),
      ]);
      const credentialsState = resolveCredentialsState({
        readResult: credentialsResult,
        mtimeResult: credentialsMtime,
      });

      return [
        createCheckResult({
          id: 'artifacts.identity-summary',
          titleKey: 'check.artifacts.identity.title',
          status: configResult.ok ? 'pass' : 'warn',
          riskLevel: configResult.ok ? 'low' : 'medium',
          evidenceType: configResult.ok ? 'observed' : 'partial',
          source: 'local-file',
          summaryKey: configResult.ok
            ? 'check.artifacts.identity.summary.pass'
            : 'check.artifacts.identity.summary.warn',
          details: buildIdentityDetails({
            configResult,
            mtimeResult: configMtime,
          }),
          suggestionKey: configResult.ok
            ? 'check.common.noAction'
            : 'check.artifacts.identity.suggestion.warn',
        }),
        createCheckResult({
          id: 'artifacts.telemetry-cache',
          titleKey: 'check.artifacts.telemetry.title',
          status: telemetryResult.ok ? 'pass' : 'warn',
          riskLevel: telemetryResult.ok && telemetryResult.entryCount > 0 ? 'medium' : 'low',
          evidenceType: telemetryResult.ok ? 'observed' : 'partial',
          source: 'local-file',
          summaryKey: telemetryResult.ok
            ? 'check.artifacts.telemetry.summary.pass'
            : 'check.artifacts.telemetry.summary.warn',
          details: buildDirectoryDetails({
            dirLabel: 'telemetry',
            summaryResult: telemetryResult,
            mtimeResult: telemetryMtime,
          }),
          suggestionKey: 'check.artifacts.telemetry.suggestion.review',
        }),
        createCheckResult({
          id: 'artifacts.projects-history',
          titleKey: 'check.artifacts.projects.title',
          status: resolveDirectoryState(projectsResult).status,
          riskLevel: resolveDirectoryState(projectsResult).riskLevel,
          evidenceType: resolveDirectoryState(projectsResult).evidenceType,
          source: 'local-file',
          summaryKey: resolveDirectoryState(projectsResult).summaryKey,
          details: buildDirectoryDetails({
            dirLabel: 'projects',
            summaryResult: projectsResult,
            mtimeResult: projectsMtime,
          }),
          suggestionKey: resolveDirectoryState(projectsResult).suggestionKey,
        }),
        createCheckResult({
          id: 'artifacts.credentials-file',
          titleKey: 'check.artifacts.credentials.title',
          status: credentialsState.status,
          riskLevel: credentialsState.riskLevel,
          evidenceType: credentialsState.evidenceType,
          source: 'local-file',
          summaryKey: credentialsState.summaryKey,
          details: buildCredentialsDetails({
            credentialsPath: summarizeClaudeArtifactPath('.credentials.json'),
            present: credentialsState.present,
            readResult: credentialsResult,
            mtimeResult: credentialsMtime,
          }),
          suggestionKey: credentialsState.suggestionKey,
        }),
      ];
    },
  };
}

export const artifactsModule = createArtifactsModule();
