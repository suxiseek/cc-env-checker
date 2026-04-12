import test from 'node:test';
import assert from 'node:assert/strict';

import {
  aggregateOverallRiskLevel,
  summarizeModule,
} from '../src/report.js';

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
