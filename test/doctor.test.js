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
  const progressEvents = [];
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
    onProgress(event) {
      progressEvents.push(event);
    },
  });

  assert.equal(report.overallRiskLevel, 'high');
  assert.equal(report.modules.length, 2);
  assert.equal(report.topFindings[0].id, 'runtime.node');
  assert.equal(report.summary.moduleCount, 2);
  assert.equal(report.summary.highRiskCount, 1);
  assert.deepEqual(progressEvents, [
    { type: 'module:start', moduleId: 'network', title: 'network' },
    { type: 'module:finish', moduleId: 'network', title: 'network', riskLevel: 'low', status: 'pass' },
    { type: 'module:start', moduleId: 'runtime', title: 'runtime' },
    { type: 'module:finish', moduleId: 'runtime', title: 'runtime', riskLevel: 'high', status: 'fail' },
  ]);
});
