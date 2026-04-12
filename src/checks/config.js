import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

import { createCheckResult } from './helpers.js';

const CLAUDE_CONFIG_PATH = path.join(os.homedir(), '.claude.json');
const CLAUDE_DIR_PATH = path.join(os.homedir(), '.claude');

async function checkClaudeConfigPresence() {
  try {
    const content = await fs.readFile(CLAUDE_CONFIG_PATH, 'utf8');
    const parsed = JSON.parse(content);

    const details = [
      `path=${CLAUDE_CONFIG_PATH}`,
      `keys=${Object.keys(parsed).length}`,
    ];

    return createCheckResult({
      id: 'config.claude-json',
      titleKey: 'check.config.json.title',
      status: 'pass',
      riskLevel: 'low',
      evidenceType: 'observed',
      source: 'local',
      summaryKey: 'check.config.json.summary.pass',
      details,
      suggestionKey: 'check.common.noAction',
    });
  } catch (error) {
    if (error.code === 'ENOENT') {
      return createCheckResult({
        id: 'config.claude-json',
        titleKey: 'check.config.json.title',
        status: 'warn',
        riskLevel: 'medium',
        evidenceType: 'observed',
        source: 'local',
        summaryKey: 'check.config.json.summary.missing',
        details: [`path=${CLAUDE_CONFIG_PATH}`],
        suggestionKey: 'check.config.json.suggestion.missing',
      });
    }

    return createCheckResult({
      id: 'config.claude-json',
      titleKey: 'check.config.json.title',
      status: 'fail',
      riskLevel: 'high',
      evidenceType: 'observed',
      source: 'local',
      summaryKey: 'check.config.json.summary.fail',
      details: [error.message],
      suggestionKey: 'check.config.json.suggestion.fail',
    });
  }
}

async function checkClaudeDirectory() {
  try {
    const stat = await fs.stat(CLAUDE_DIR_PATH);
    if (!stat.isDirectory()) {
      return createCheckResult({
        id: 'config.claude-dir',
        titleKey: 'check.config.dir.title',
        status: 'fail',
        riskLevel: 'high',
        evidenceType: 'observed',
        source: 'local',
        summaryKey: 'check.config.dir.summary.invalid',
        details: [`path=${CLAUDE_DIR_PATH}`],
        suggestionKey: 'check.config.dir.suggestion.invalid',
      });
    }

    const entries = await fs.readdir(CLAUDE_DIR_PATH);
    return createCheckResult({
      id: 'config.claude-dir',
      titleKey: 'check.config.dir.title',
      status: 'pass',
      riskLevel: 'low',
      evidenceType: 'observed',
      source: 'local',
      summaryKey: 'check.config.dir.summary.pass',
      details: [`path=${CLAUDE_DIR_PATH}`, `entries=${entries.length}`],
      suggestionKey: 'check.common.noAction',
    });
  } catch (error) {
    if (error.code === 'ENOENT') {
      return createCheckResult({
        id: 'config.claude-dir',
        titleKey: 'check.config.dir.title',
        status: 'warn',
        riskLevel: 'medium',
        evidenceType: 'observed',
        source: 'local',
        summaryKey: 'check.config.dir.summary.missing',
        details: [`path=${CLAUDE_DIR_PATH}`],
        suggestionKey: 'check.config.dir.suggestion.missing',
      });
    }

    return createCheckResult({
      id: 'config.claude-dir',
      titleKey: 'check.config.dir.title',
      status: 'fail',
      riskLevel: 'high',
      evidenceType: 'observed',
      source: 'local',
      summaryKey: 'check.config.dir.summary.fail',
      details: [error.message],
      suggestionKey: 'check.config.dir.suggestion.fail',
    });
  }
}

function checkProxyNoProxyRelationship() {
  const noProxy = process.env.NO_PROXY;

  if (!noProxy) {
    return createCheckResult({
      id: 'config.no-proxy',
      titleKey: 'check.config.noProxy.title',
      status: 'pass',
      riskLevel: 'low',
      evidenceType: 'observed',
      source: 'local',
      summaryKey: 'check.config.noProxy.summary.unset',
      details: ['NO_PROXY=unset'],
      suggestionKey: 'check.config.noProxy.suggestion.unset',
    });
  }

  const entries = noProxy.split(',').map((entry) => entry.trim()).filter(Boolean);

  if (!entries.length) {
    return createCheckResult({
      id: 'config.no-proxy',
      titleKey: 'check.config.noProxy.title',
      status: 'warn',
      riskLevel: 'medium',
      evidenceType: 'observed',
      source: 'local',
      summaryKey: 'check.config.noProxy.summary.empty',
      details: [`NO_PROXY=${noProxy}`],
      suggestionKey: 'check.config.noProxy.suggestion.empty',
    });
  }

  return createCheckResult({
    id: 'config.no-proxy',
    titleKey: 'check.config.noProxy.title',
    status: 'pass',
    riskLevel: 'low',
    evidenceType: 'observed',
    source: 'local',
    summaryKey: 'check.config.noProxy.summary.pass',
    details: entries.slice(0, 5).map((entry) => `entry=${entry}`),
    suggestionKey: 'check.config.noProxy.suggestion.pass',
  });
}

export const configModule = {
  id: 'config',
  titleKey: 'module.config',
  async run() {
    return [
      await checkClaudeConfigPresence(),
      await checkClaudeDirectory(),
      checkProxyNoProxyRelationship(),
    ];
  },
};
