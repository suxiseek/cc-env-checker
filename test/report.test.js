import test from 'node:test';
import assert from 'node:assert/strict';

import {
  aggregateOverallRiskLevel,
  buildRecommendedActions,
  summarizeModule,
} from '../src/report.js';
import { renderHumanReport } from '../src/render.js';
import { createTranslator } from '../src/i18n.js';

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
