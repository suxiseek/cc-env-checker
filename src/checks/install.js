import { createCheckResult, tryExec } from './helpers.js';

async function checkClaudeBinary() {
  const versionResult = await tryExec('claude', ['--version']);

  if (!versionResult.ok) {
    return createCheckResult({
      id: 'install.claude-binary',
      title: 'Claude Code binary',
      status: 'fail',
      riskLevel: 'high',
      evidenceType: 'observed',
      source: 'local',
      summary: 'Claude Code CLI is not available from the current shell',
      details: [versionResult.message],
      suggestion: 'Install Claude Code CLI and ensure the `claude` command is on PATH.',
    });
  }

  return createCheckResult({
    id: 'install.claude-binary',
    title: 'Claude Code binary',
    status: 'pass',
    riskLevel: 'low',
    evidenceType: 'observed',
    source: 'local',
    summary: 'Claude Code CLI is available',
    details: [`version=${versionResult.stdout || 'unknown'}`],
    suggestion: 'No action needed.',
  });
}

async function checkClaudeHelp() {
  const helpResult = await tryExec('claude', ['--help']);

  if (!helpResult.ok) {
    return createCheckResult({
      id: 'install.claude-help',
      title: 'Claude Code execution',
      status: 'warn',
      riskLevel: 'medium',
      evidenceType: 'observed',
      source: 'local',
      summary: 'Claude Code CLI exists but help output failed',
      details: [helpResult.message],
      suggestion: 'Reinstall Claude Code CLI or inspect the current installation for corruption.',
    });
  }

  return createCheckResult({
    id: 'install.claude-help',
    title: 'Claude Code execution',
    status: 'pass',
    riskLevel: 'low',
    evidenceType: 'observed',
    source: 'local',
    summary: 'Claude Code CLI responds to basic execution',
    details: [`output-bytes=${helpResult.stdout.length}`],
    suggestion: 'No action needed.',
  });
}

async function checkNpxFallback() {
  const npxResult = await tryExec('npx', ['claude', '--version']);

  if (!npxResult.ok) {
    return createCheckResult({
      id: 'install.npx-fallback',
      title: 'NPX fallback',
      status: 'warn',
      riskLevel: 'medium',
      evidenceType: 'observed',
      source: 'local',
      summary: 'NPX fallback is not currently usable',
      details: [npxResult.message],
      suggestion: 'If you rely on npx-based execution, verify your npm installation and package availability.',
    });
  }

  return createCheckResult({
    id: 'install.npx-fallback',
    title: 'NPX fallback',
    status: 'pass',
    riskLevel: 'low',
    evidenceType: 'observed',
    source: 'local',
    summary: 'NPX fallback can resolve Claude Code CLI',
    details: [`version=${npxResult.stdout || 'unknown'}`],
    suggestion: 'No action needed.',
  });
}

export const installModule = {
  id: 'install',
  title: 'Install',
  async run() {
    return [
      await checkClaudeBinary(),
      await checkClaudeHelp(),
      await checkNpxFallback(),
    ];
  },
};
