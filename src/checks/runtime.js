import { createCheckResult, runtimeSnapshot, tryExec } from './helpers.js';

async function checkNodeRuntime() {
  const major = Number(process.versions.node.split('.')[0]);
  const details = runtimeSnapshot();

  if (major < 20) {
    return createCheckResult({
      id: 'runtime.node',
      title: 'Node.js runtime',
      status: 'fail',
      riskLevel: 'high',
      evidenceType: 'observed',
      source: 'local',
      summary: 'Node.js 20 or newer is required',
      details,
      suggestion: 'Upgrade Node.js to version 20 or newer.',
    });
  }

  return createCheckResult({
    id: 'runtime.node',
    title: 'Node.js runtime',
    status: 'pass',
    riskLevel: 'low',
    evidenceType: 'observed',
    source: 'local',
    summary: 'Node.js version is compatible',
    details,
    suggestion: 'No action needed.',
  });
}

async function checkNpmAvailability() {
  const result = await tryExec('npm', ['-v']);

  if (!result.ok) {
    return createCheckResult({
      id: 'runtime.npm',
      title: 'npm availability',
      status: 'fail',
      riskLevel: 'high',
      evidenceType: 'observed',
      source: 'local',
      summary: 'npm is not available in the current shell',
      details: [result.message],
      suggestion: 'Install npm or ensure it is available on PATH.',
    });
  }

  return createCheckResult({
    id: 'runtime.npm',
    title: 'npm availability',
    status: 'pass',
    riskLevel: 'low',
    evidenceType: 'observed',
    source: 'local',
    summary: 'npm is available',
    details: [`npm=${result.stdout}`],
    suggestion: 'No action needed.',
  });
}

async function checkPathHealth() {
  const pathValue = process.env.PATH ?? '';
  const segments = pathValue.split(':').filter(Boolean);
  const duplicates = segments.filter((segment, index) => segments.indexOf(segment) !== index);

  if (duplicates.length) {
    return createCheckResult({
      id: 'runtime.path',
      title: 'PATH consistency',
      status: 'warn',
      riskLevel: 'medium',
      evidenceType: 'observed',
      source: 'local',
      summary: 'PATH contains duplicated entries',
      details: duplicates.map((entry) => `duplicate=${entry}`),
      suggestion: 'Clean up duplicated PATH entries to reduce command resolution ambiguity.',
    });
  }

  return createCheckResult({
    id: 'runtime.path',
    title: 'PATH consistency',
    status: 'pass',
    riskLevel: 'low',
    evidenceType: 'observed',
    source: 'local',
    summary: 'PATH does not contain obvious duplication',
    details: [`segments=${segments.length}`],
    suggestion: 'No action needed.',
  });
}

export const runtimeModule = {
  id: 'runtime',
  title: 'Runtime',
  async run() {
    return [
      await checkNodeRuntime(),
      await checkNpmAvailability(),
      await checkPathHealth(),
    ];
  },
};
