import test from 'node:test';
import assert from 'node:assert/strict';
import { constants as fsConstants } from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import {
  aggregateOverallRiskLevel,
  buildCoverageMatrix,
  buildRecommendedActions,
  summarizeEvidence,
  summarizeModule,
} from '../src/report.js';
import { renderHumanReport } from '../src/render.js';
import { createTranslator } from '../src/i18n.js';
import {
  extractMatches,
  resolveExecutable,
  safeReadJson,
} from '../src/checks/helpers.js';

const STRIP_ANSI_PATTERN = /\u001b\[[0-9;]*m/g;

test('aggregateOverallRiskLevel returns high when any critical result is high', () => {
  const results = [
    { riskLevel: 'low' },
    { riskLevel: 'high' },
    { riskLevel: 'medium' },
  ];

  assert.equal(aggregateOverallRiskLevel(results), 'high');
});

test('aggregateOverallRiskLevel returns medium when no high results exist', () => {
  const results = [
    { riskLevel: 'low' },
    { riskLevel: 'medium' },
  ];

  assert.equal(aggregateOverallRiskLevel(results), 'medium');
});

test('summarizeModule marks module warning when a check warns', () => {
  const moduleResult = summarizeModule('network', [
    {
      id: 'network.ipv4',
      status: 'pass',
      riskLevel: 'low',
    },
    {
      id: 'network.dns',
      status: 'warn',
      riskLevel: 'medium',
    },
  ]);

  assert.equal(moduleResult.status, 'warn');
  assert.equal(moduleResult.riskLevel, 'medium');
});

test('buildRecommendedActions assigns priority labels from risk and status', () => {
  const actions = buildRecommendedActions([
    {
      id: 'network.dns-baseline',
      status: 'fail',
      riskLevel: 'high',
      suggestion: 'Fix DNS now',
    },
    {
      id: 'runtime.path',
      status: 'warn',
      riskLevel: 'medium',
      suggestion: 'Review PATH soon',
    },
    {
      id: 'config.no-proxy',
      status: 'pass',
      riskLevel: 'low',
      suggestion: 'Optional review',
    },
  ], 3);

  assert.deepEqual(actions, [
    {
      id: 'network.dns-baseline',
      priority: 'fix_now',
      suggestion: 'Fix DNS now',
    },
    {
      id: 'runtime.path',
      priority: 'review_soon',
      suggestion: 'Review PATH soon',
    },
    {
      id: 'config.no-proxy',
      priority: 'optional',
      suggestion: 'Optional review',
    },
  ]);
});

test('summarizeEvidence counts evidence sources and confidence levels', () => {
  const summary = summarizeEvidence([
    { source: 'local-file', evidenceType: 'observed' },
    { source: 'runtime-env', evidenceType: 'derived' },
    { source: 'local-file', evidenceType: 'partial' },
  ]);

  assert.deepEqual(summary, {
    sources: {
      'local-file': 2,
      'runtime-env': 1,
    },
    confidence: {
      observed: 1,
      derived: 1,
      partial: 1,
    },
  });
});

test('buildCoverageMatrix maps claim groups to related checks and coverage states', () => {
  const matrix = buildCoverageMatrix([
    {
      id: 'artifacts.identity-summary',
      status: 'pass',
      evidenceType: 'observed',
      source: 'local-file',
    },
    {
      id: 'fingerprint.environment-signals',
      status: 'warn',
      evidenceType: 'derived',
      source: 'runtime-env',
    },
    {
      id: 'static-install.endpoint-summary',
      status: 'skip',
      evidenceType: 'unverifiable',
      source: 'static-install',
    },
  ]);

  assert.deepEqual(matrix.find((row) => row.id === 'persistent-identifiers'), {
    id: 'persistent-identifiers',
    title: 'Persistent identifiers',
    titleKey: 'coverage.persistent-identifiers.title',
    state: 'covered',
    stateKey: 'coverage.state.covered',
    rationale: 'Mapped from 1 related checks',
    evidenceSources: ['local-file'],
    relatedCheckIds: ['artifacts.identity-summary'],
  });
  assert.deepEqual(matrix.find((row) => row.id === 'environment-fingerprinting'), {
    id: 'environment-fingerprinting',
    title: 'Environment fingerprint collection',
    titleKey: 'coverage.environment-fingerprinting.title',
    state: 'partial',
    stateKey: 'coverage.state.partial',
    rationale: 'Mapped from 1 related checks',
    evidenceSources: ['runtime-env'],
    relatedCheckIds: ['fingerprint.environment-signals'],
  });
  assert.deepEqual(matrix.find((row) => row.id === 'telemetry-event-logging'), {
    id: 'telemetry-event-logging',
    title: 'Telemetry and event logging',
    titleKey: 'coverage.telemetry-event-logging.title',
    state: 'unverifiable',
    stateKey: 'coverage.state.unverifiable',
    rationale: 'Mapped from 1 related checks',
    evidenceSources: ['static-install'],
    relatedCheckIds: ['static-install.endpoint-summary'],
  });
  assert.deepEqual(matrix.find((row) => row.id === 'message-request-fingerprinting'), {
    id: 'message-request-fingerprinting',
    title: 'Message and request fingerprinting',
    titleKey: 'coverage.message-request-fingerprinting.title',
    state: 'not_covered',
    stateKey: 'coverage.state.not_covered',
    rationale: 'No local checks implemented yet',
    evidenceSources: [],
    relatedCheckIds: [],
  });
});

test('renderHumanReport prints recommended actions with priority labels', () => {
  const translator = createTranslator('en');
  const output = renderHumanReport({
    generatedAt: '2026-04-12T00:00:00.000Z',
    overallRiskLevel: 'high',
    summary: {
      moduleCount: 1,
      checkCount: 1,
      highRiskCount: 1,
      mediumRiskCount: 0,
    },
    topFindings: [],
    modules: [],
    recommendedActions: [
      {
        id: 'network.dns-baseline',
        priority: 'fix_now',
        suggestion: 'Fix DNS now',
      },
      {
        id: 'runtime.path',
        priority: 'review_soon',
        suggestion: 'Review PATH soon',
      },
      {
        id: 'config.no-proxy',
        priority: 'optional',
        suggestion: 'Optional review',
      },
    ],
  }, { t: translator.t, lang: 'en' });

  const plain = output.replaceAll(STRIP_ANSI_PATTERN, '');
  assert.match(plain, /\[fix now\] Fix DNS now/i);
  assert.match(plain, /\[review soon\] Review PATH soon/i);
  assert.match(plain, /\[optional\] Optional review/i);
});

test('renderHumanReport prints coverage matrix and evidence summary sections', () => {
  const translator = createTranslator('en');
  const output = renderHumanReport({
    generatedAt: '2026-04-12T00:00:00.000Z',
    overallRiskLevel: 'medium',
    articleModel: 'claude-code-client-risk-v1',
    summary: {
      moduleCount: 1,
      checkCount: 2,
      highRiskCount: 0,
      mediumRiskCount: 1,
    },
    topFindings: [],
    evidenceSummary: {
      sources: {
        'local-file': 1,
        'runtime-env': 1,
      },
      confidence: {
        observed: 1,
        derived: 1,
      },
    },
    coverageMatrix: [
      {
        id: 'persistent-identifiers',
        title: 'Persistent identifiers',
        state: 'covered',
        rationale: 'Mapped from 1 related checks',
        evidenceSources: ['local-file'],
        relatedCheckIds: ['artifacts.identity-summary'],
      },
      {
        id: 'environment-fingerprinting',
        title: 'Environment fingerprint collection',
        state: 'partial',
        rationale: 'Mapped from 1 related checks',
        evidenceSources: ['runtime-env'],
        relatedCheckIds: ['fingerprint.environment-signals'],
      },
    ],
    modules: [],
    recommendedActions: [],
  }, { t: translator.t, lang: 'en' });

  const plain = output.replaceAll(STRIP_ANSI_PATTERN, '');
  assert.match(plain, /Coverage matrix:/i);
  assert.match(plain, /Persistent identifiers: covered/i);
  assert.match(plain, /Environment fingerprint collection: partial/i);
  assert.match(plain, /Evidence summary:/i);
  assert.match(plain, /local-file: 1/i);
  assert.match(plain, /runtime-env: 1/i);
});

test('renderHumanReport localizes coverage matrix rows in zh-CN output', () => {
  const translator = createTranslator('zh-CN');
  const output = renderHumanReport({
    generatedAt: '2026-04-12T00:00:00.000Z',
    overallRiskLevel: 'medium',
    articleModel: 'claude-code-client-risk-v1',
    summary: {
      moduleCount: 1,
      checkCount: 1,
      highRiskCount: 0,
      mediumRiskCount: 1,
    },
    topFindings: [],
    evidenceSummary: {
      sources: {
        'local-file': 1,
      },
      confidence: {
        observed: 1,
      },
    },
    coverageMatrix: [
      {
        id: 'persistent-identifiers',
        title: 'Persistent identifiers',
        state: 'covered',
        rationale: 'Mapped from 1 related checks',
        evidenceSources: ['local-file'],
        relatedCheckIds: ['artifacts.identity-summary'],
      },
      {
        id: 'telemetry-event-logging',
        title: 'Telemetry and event logging',
        state: 'partial',
        rationale: 'Mapped from 1 related checks',
        evidenceSources: ['static-install'],
        relatedCheckIds: ['static-install.endpoint-summary'],
      },
    ],
    modules: [],
    recommendedActions: [],
  }, { t: translator.t, lang: 'zh-CN' });

  const plain = output.replaceAll(STRIP_ANSI_PATTERN, '');
  assert.match(plain, /持久化标识: 已覆盖/);
  assert.match(plain, /遥测与事件日志: 部分覆盖/);
});

test('renderHumanReport adds ansi colors and status symbols in human output', () => {
  const translator = createTranslator('en');
  const output = renderHumanReport({
    generatedAt: '2026-04-12T00:00:00.000Z',
    overallRiskLevel: 'high',
    summary: {
      moduleCount: 1,
      checkCount: 2,
      highRiskCount: 1,
      mediumRiskCount: 1,
    },
    topFindings: [
      {
        title: 'DNS baseline',
        summary: 'One or more target hosts could not be resolved',
      },
    ],
    modules: [
      {
        title: 'Network',
        riskLevel: 'high',
        checks: [
          {
            title: 'DNS baseline',
            status: 'fail',
            riskLevel: 'high',
            summary: 'One or more target hosts could not be resolved',
            details: [],
          },
          {
            title: 'PATH consistency',
            status: 'warn',
            riskLevel: 'medium',
            summary: 'PATH contains duplicated entries',
            details: [],
          },
        ],
      },
    ],
    recommendedActions: [],
  }, { t: translator.t, lang: 'en' });

  assert.match(output, /\u001b\[/);
  const plain = output.replaceAll(STRIP_ANSI_PATTERN, '');
  assert.match(plain, /✖ DNS baseline/i);
  assert.match(plain, /▲ PATH consistency/i);
});

test('renderHumanReport formats generatedAt in a human-readable localized form', () => {
  const zhTranslator = createTranslator('zh-CN');
  const enTranslator = createTranslator('en');

  const zhOutput = renderHumanReport({
    generatedAt: '2026-04-12T09:08:47.416Z',
    overallRiskLevel: 'low',
    summary: { moduleCount: 0, checkCount: 0, highRiskCount: 0, mediumRiskCount: 0 },
    topFindings: [],
    modules: [],
    recommendedActions: [],
  }, { t: zhTranslator.t, lang: 'zh-CN' }).replaceAll(STRIP_ANSI_PATTERN, '');

  const enOutput = renderHumanReport({
    generatedAt: '2026-04-12T09:08:47.416Z',
    overallRiskLevel: 'low',
    summary: { moduleCount: 0, checkCount: 0, highRiskCount: 0, mediumRiskCount: 0 },
    topFindings: [],
    modules: [],
    recommendedActions: [],
  }, { t: enTranslator.t, lang: 'en' }).replaceAll(STRIP_ANSI_PATTERN, '');

  assert.doesNotMatch(zhOutput, /2026-04-12T09:08:47.416Z/);
  assert.doesNotMatch(enOutput, /2026-04-12T09:08:47.416Z/);
  assert.match(zhOutput, /生成时间:/);
  assert.match(enOutput, /Generated at:/);
});

test('renderHumanReport hides sensitive detail lines unless verbose is enabled', () => {
  const translator = createTranslator('en');
  const report = {
    generatedAt: '2026-04-12T09:08:47.416Z',
    overallRiskLevel: 'medium',
    summary: { moduleCount: 1, checkCount: 1, highRiskCount: 0, mediumRiskCount: 1 },
    topFindings: [],
    modules: [
      {
        title: 'Runtime',
        riskLevel: 'medium',
        checks: [
          {
            title: 'Node.js runtime',
            status: 'warn',
            riskLevel: 'medium',
            summary: 'Node.js version is compatible',
            details: ['hostname=MacBook-Pro.local', 'path=/Users/example/.claude.json'],
            suggestion: 'Review',
          },
        ],
      },
    ],
    recommendedActions: [],
  };

  const normal = renderHumanReport(report, { t: translator.t, lang: 'en' }).replaceAll(STRIP_ANSI_PATTERN, '');
  const verbose = renderHumanReport(report, { t: translator.t, lang: 'en', verbose: true }).replaceAll(STRIP_ANSI_PATTERN, '');

  assert.doesNotMatch(normal, /hostname=|path=/);
  assert.match(verbose, /hostname=|path=/);
});

test('aggregateOverallRiskLevel returns medium for low and medium results', () => {
  const results = [
    { riskLevel: 'low' },
    { riskLevel: 'medium' },
  ];

  assert.equal(aggregateOverallRiskLevel(results), 'medium');
});

test('helper primitives resolve Windows executable candidates and keep literal string matches', async () => {
  const attempts = [];
  const access = async (candidate) => {
    attempts.push(candidate);

    if (candidate === 'C:\\bin\\node.exe') {
      return;
    }

    throw Object.assign(new Error('missing'), { code: 'ENOENT' });
  };

  const explicit = await resolveExecutable('node.exe', {
    access,
    platform: 'win32',
    env: {
      PATH: 'C:\\bin',
      PATHEXT: '.EXE;.CMD',
    },
  });

  assert.equal(explicit.ok, true);
  assert.equal(explicit.path, 'C:\\bin\\node.exe');
  assert.ok(attempts.includes('C:\\bin\\node.exe'));
  assert.ok(!attempts.some((candidate) => candidate.endsWith('.exe.exe')));

  attempts.length = 0;
  const extensionless = await resolveExecutable('node', {
    access,
    platform: 'win32',
    env: {
      PATH: 'C:\\bin',
      PATHEXT: '.EXE;.CMD',
    },
  });

  assert.equal(extensionless.ok, true);
  assert.equal(extensionless.path, 'C:\\bin\\node.exe');
  assert.ok(!attempts.some((candidate) => candidate.endsWith('.exe.exe')));

  assert.deepEqual(
    extractMatches('a.c a*c (abc)', ['a.c', 'a*c', '(abc)']),
    ['(abc)', 'a*c', 'a.c'],
  );
});

test('resolveExecutable uses X_OK on posix and skips PATH for explicit paths', async () => {
  const calls = [];
  const access = async (candidate, mode) => {
    calls.push({ candidate, mode });

    if (candidate === '/tmp/tool') {
      return;
    }

    throw Object.assign(new Error('missing'), { code: 'ENOENT' });
  };

  const posixResult = await resolveExecutable('tool', {
    access,
    platform: 'linux',
    env: { PATH: '/tmp' },
  });

  assert.equal(posixResult.ok, true);
  assert.equal(calls[0].candidate, '/tmp/tool');
  assert.equal(calls[0].mode, fsConstants.X_OK);

  calls.length = 0;
  const explicitPathResult = await resolveExecutable('./tool', {
    access,
    platform: 'linux',
    env: { PATH: '/tmp' },
  });

  assert.equal(explicitPathResult.ok, false);
  assert.deepEqual(
    calls.map((call) => call.candidate),
    ['./tool'],
  );
});

test('resolveExecutable uses PATHEXT for explicit win32 paths without extension', async () => {
  const calls = [];
  const access = async (candidate) => {
    calls.push(candidate);

    if (candidate === './tool.exe' || candidate === 'C:\\bin\\tool.exe') {
      return;
    }

    throw Object.assign(new Error('missing'), { code: 'ENOENT' });
  };

  const relativeDot = await resolveExecutable('./tool', {
    access,
    platform: 'win32',
    env: { PATH: 'C:\\bin', PATHEXT: '.EXE;.CMD' },
  });

  assert.equal(relativeDot.ok, true);
  assert.deepEqual(calls, ['./tool', './tool.exe']);

  calls.length = 0;
  const absolutePath = await resolveExecutable('C:\\bin\\tool', {
    access,
    platform: 'win32',
    env: { PATH: 'C:\\other', PATHEXT: '.EXE;.CMD' },
  });

  assert.equal(absolutePath.ok, true);
  assert.deepEqual(calls, ['C:\\bin\\tool', 'C:\\bin\\tool.exe']);
  assert.ok(!calls.some((candidate) => candidate.startsWith('C:\\other')));
});

test('safeReadJson returns an error for a missing file', async () => {
  const result = await safeReadJson(path.join(os.tmpdir(), `cc-env-checker-missing-${Date.now()}.json`));

  assert.equal(result.ok, false);
  assert.equal(result.code, 'ENOENT');
});
