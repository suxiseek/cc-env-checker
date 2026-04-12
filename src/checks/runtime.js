import { createCheckResult, runtimeSnapshot, tryExec } from './helpers.js';

async function checkNodeRuntime() {
  const major = Number(process.versions.node.split('.')[0]);
  const details = runtimeSnapshot();

  if (major < 20) {
    return createCheckResult({
      id: 'runtime.node',
      titleKey: 'check.runtime.node.title',
      status: 'fail',
      riskLevel: 'high',
      evidenceType: 'observed',
      source: 'local',
      summaryKey: 'check.runtime.node.summary.fail',
      details,
      suggestionKey: 'check.runtime.node.suggestion.fail',
    });
  }

  return createCheckResult({
    id: 'runtime.node',
    titleKey: 'check.runtime.node.title',
    status: 'pass',
    riskLevel: 'low',
    evidenceType: 'observed',
    source: 'local',
    summaryKey: 'check.runtime.node.summary.pass',
    details,
    suggestionKey: 'check.common.noAction',
  });
}

async function checkNpmAvailability() {
  const result = await tryExec('npm', ['-v']);

  if (!result.ok) {
    return createCheckResult({
      id: 'runtime.npm',
      titleKey: 'check.runtime.npm.title',
      status: 'fail',
      riskLevel: 'high',
      evidenceType: 'observed',
      source: 'local',
      summaryKey: 'check.runtime.npm.summary.fail',
      details: [result.message],
      suggestionKey: 'check.runtime.npm.suggestion.fail',
    });
  }

  return createCheckResult({
    id: 'runtime.npm',
    titleKey: 'check.runtime.npm.title',
    status: 'pass',
    riskLevel: 'low',
    evidenceType: 'observed',
    source: 'local',
    summaryKey: 'check.runtime.npm.summary.pass',
    details: [`npm=${result.stdout}`],
    suggestionKey: 'check.common.noAction',
  });
}

async function checkPathHealth() {
  const pathValue = process.env.PATH ?? '';
  const segments = pathValue.split(':').filter(Boolean);
  const duplicates = segments.filter((segment, index) => segments.indexOf(segment) !== index);

  if (duplicates.length) {
    return createCheckResult({
      id: 'runtime.path',
      titleKey: 'check.runtime.path.title',
      status: 'warn',
      riskLevel: 'medium',
      evidenceType: 'observed',
      source: 'local',
      summaryKey: 'check.runtime.path.summary.warn',
      details: duplicates.map((entry) => `duplicate=${entry}`),
      suggestionKey: 'check.runtime.path.suggestion.warn',
    });
  }

  return createCheckResult({
    id: 'runtime.path',
    titleKey: 'check.runtime.path.title',
    status: 'pass',
    riskLevel: 'low',
    evidenceType: 'observed',
    source: 'local',
    summaryKey: 'check.runtime.path.summary.pass',
    details: [`segments=${segments.length}`],
    suggestionKey: 'check.common.noAction',
  });
}

export const runtimeModule = {
  id: 'runtime',
  titleKey: 'module.runtime',
  async run() {
    return [
      await checkNodeRuntime(),
      await checkNpmAvailability(),
      await checkPathHealth(),
    ];
  },
};
