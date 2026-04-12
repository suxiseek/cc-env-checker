import test from 'node:test';
import assert from 'node:assert/strict';

import { createDoctorReport } from '../src/doctor.js';

function createStubModule(id, results) {
  return {
    id,
    title: id,
    async run() {
      return results;
    },
  };
}

test('createDoctorReport returns overall high when one module contains a high risk check', async () => {
  const modules = [
    createStubModule('network', [
      {
        id: 'network.connectivity',
        title: 'Connectivity',
        status: 'pass',
        riskLevel: 'low',
        evidenceType: 'observed',
        source: 'remote',
        summary: 'OK',
        details: [],
        suggestion: 'None',
      },
    ]),
    createStubModule('runtime', [
      {
        id: 'runtime.node',
        title: 'Node.js',
        status: 'fail',
        riskLevel: 'high',
        evidenceType: 'observed',
        source: 'local',
        summary: 'Node missing',
        details: [],
        suggestion: 'Install Node.js',
      },
    ]),
  ];

  const report = await createDoctorReport({
    modules,
    context: {
      verbose: false,
      json: false,
      remote: true,
      timeoutMs: 1000,
    },
  });

  assert.equal(report.overallRiskLevel, 'high');
  assert.equal(report.modules.length, 2);
  assert.equal(report.topFindings[0].id, 'runtime.node');
});
