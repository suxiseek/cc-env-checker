import { createCheckResult, tryExec } from './helpers.js';

async function checkClaudeBinary() {
  const versionResult = await tryExec('claude', ['--version']);

  if (!versionResult.ok) {
    return createCheckResult({
      id: 'install.claude-binary',
      titleKey: 'check.install.binary.title',
      status: 'fail',
      riskLevel: 'high',
      evidenceType: 'observed',
      source: 'local',
      summaryKey: 'check.install.binary.summary.fail',
      details: [versionResult.message],
      suggestionKey: 'check.install.binary.suggestion.fail',
    });
  }

  return createCheckResult({
    id: 'install.claude-binary',
    titleKey: 'check.install.binary.title',
    status: 'pass',
    riskLevel: 'low',
    evidenceType: 'observed',
    source: 'local',
    summaryKey: 'check.install.binary.summary.pass',
    details: [`version=${versionResult.stdout || 'unknown'}`],
    suggestionKey: 'check.common.noAction',
  });
}

async function checkClaudeHelp() {
  const helpResult = await tryExec('claude', ['--help']);

  if (!helpResult.ok) {
    return createCheckResult({
      id: 'install.claude-help',
      titleKey: 'check.install.help.title',
      status: 'warn',
      riskLevel: 'medium',
      evidenceType: 'observed',
      source: 'local',
      summaryKey: 'check.install.help.summary.warn',
      details: [helpResult.message],
      suggestionKey: 'check.install.help.suggestion.warn',
    });
  }

  return createCheckResult({
    id: 'install.claude-help',
    titleKey: 'check.install.help.title',
    status: 'pass',
    riskLevel: 'low',
    evidenceType: 'observed',
    source: 'local',
    summaryKey: 'check.install.help.summary.pass',
    details: [`output-bytes=${helpResult.stdout.length}`],
    suggestionKey: 'check.common.noAction',
  });
}

export const installModule = {
  id: 'install',
  titleKey: 'module.install',
  async run() {
    return [
      await checkClaudeBinary(),
      await checkClaudeHelp(),
    ];
  },
};
