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
      title: 'Claude config file',
      status: 'pass',
      riskLevel: 'low',
      evidenceType: 'observed',
      source: 'local',
      summary: 'Claude config file exists and is valid JSON',
      details,
      suggestion: 'No action needed.',
    });
  } catch (error) {
    if (error.code === 'ENOENT') {
      return createCheckResult({
        id: 'config.claude-json',
        title: 'Claude config file',
        status: 'warn',
        riskLevel: 'medium',
        evidenceType: 'observed',
        source: 'local',
        summary: 'Claude config file was not found',
        details: [`path=${CLAUDE_CONFIG_PATH}`],
        suggestion: 'Run Claude Code once to generate config, or verify you are using the expected user profile.',
      });
    }

    return createCheckResult({
      id: 'config.claude-json',
      title: 'Claude config file',
      status: 'fail',
      riskLevel: 'high',
      evidenceType: 'observed',
      source: 'local',
      summary: 'Claude config file exists but cannot be parsed',
      details: [error.message],
      suggestion: 'Repair or recreate the config file before relying on this environment.',
    });
  }
}

async function checkClaudeDirectory() {
  try {
    const stat = await fs.stat(CLAUDE_DIR_PATH);
    if (!stat.isDirectory()) {
      return createCheckResult({
        id: 'config.claude-dir',
        title: 'Claude data directory',
        status: 'fail',
        riskLevel: 'high',
        evidenceType: 'observed',
        source: 'local',
        summary: 'The Claude data path exists but is not a directory',
        details: [`path=${CLAUDE_DIR_PATH}`],
        suggestion: 'Remove the invalid path and allow Claude Code to recreate its data directory.',
      });
    }

    const entries = await fs.readdir(CLAUDE_DIR_PATH);
    return createCheckResult({
      id: 'config.claude-dir',
      title: 'Claude data directory',
      status: 'pass',
      riskLevel: 'low',
      evidenceType: 'observed',
      source: 'local',
      summary: 'Claude data directory is present',
      details: [`path=${CLAUDE_DIR_PATH}`, `entries=${entries.length}`],
      suggestion: 'No action needed.',
    });
  } catch (error) {
    if (error.code === 'ENOENT') {
      return createCheckResult({
        id: 'config.claude-dir',
        title: 'Claude data directory',
        status: 'warn',
        riskLevel: 'medium',
        evidenceType: 'observed',
        source: 'local',
        summary: 'Claude data directory was not found',
        details: [`path=${CLAUDE_DIR_PATH}`],
        suggestion: 'Run Claude Code at least once to initialize user data.',
      });
    }

    return createCheckResult({
      id: 'config.claude-dir',
      title: 'Claude data directory',
      status: 'fail',
      riskLevel: 'high',
      evidenceType: 'observed',
      source: 'local',
      summary: 'Claude data directory could not be inspected',
      details: [error.message],
      suggestion: 'Review permissions and user directory health.',
    });
  }
}

function checkProxyNoProxyRelationship() {
  const noProxy = process.env.NO_PROXY;

  if (!noProxy) {
    return createCheckResult({
      id: 'config.no-proxy',
      title: 'NO_PROXY configuration',
      status: 'pass',
      riskLevel: 'low',
      evidenceType: 'observed',
      source: 'local',
      summary: 'NO_PROXY is not set',
      details: ['NO_PROXY=unset'],
      suggestion: 'No action needed unless your environment requires proxy bypass rules.',
    });
  }

  const entries = noProxy.split(',').map((entry) => entry.trim()).filter(Boolean);

  if (!entries.length) {
    return createCheckResult({
      id: 'config.no-proxy',
      title: 'NO_PROXY configuration',
      status: 'warn',
      riskLevel: 'medium',
      evidenceType: 'observed',
      source: 'local',
      summary: 'NO_PROXY is set but empty after parsing',
      details: [`NO_PROXY=${noProxy}`],
      suggestion: 'Clean up NO_PROXY to avoid ambiguous proxy bypass behavior.',
    });
  }

  return createCheckResult({
    id: 'config.no-proxy',
    title: 'NO_PROXY configuration',
    status: 'pass',
    riskLevel: 'low',
    evidenceType: 'observed',
    source: 'local',
    summary: 'NO_PROXY contains explicit bypass rules',
    details: entries.slice(0, 5).map((entry) => `entry=${entry}`),
    suggestion: 'Verify the bypass list still matches your network design.',
  });
}

export const configModule = {
  id: 'config',
  title: 'Config',
  async run() {
    return [
      await checkClaudeConfigPresence(),
      await checkClaudeDirectory(),
      checkProxyNoProxyRelationship(),
    ];
  },
};
