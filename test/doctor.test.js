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

test('createDoctorReport includes article model, evidence summary, and coverage matrix', async () => {
  const modules = [
    createStubModule('artifacts', [
      {
        id: 'artifacts.identity-summary',
        title: 'Identity summary',
        status: 'pass',
        riskLevel: 'low',
        evidenceType: 'observed',
        source: 'local-file',
        summary: 'Observed local identity artifacts',
        details: [],
        suggestion: 'None',
      },
      {
        id: 'artifacts.telemetry-cache',
        title: 'Telemetry cache',
        status: 'warn',
        riskLevel: 'medium',
        evidenceType: 'partial',
        source: 'local-file',
        summary: 'Telemetry cache is present',
        details: [],
        suggestion: 'Review',
      },
    ]),
    createStubModule('fingerprint', [
      {
        id: 'fingerprint.environment-signals',
        title: 'Environment signals',
        status: 'warn',
        riskLevel: 'medium',
        evidenceType: 'derived',
        source: 'runtime-env',
        summary: 'Derived environment signals are present',
        details: [],
        suggestion: 'Review',
      },
    ]),
  ];

  const report = await createDoctorReport({
    modules,
    context: {
      verbose: false,
      json: true,
      remote: false,
      timeoutMs: 1000,
    },
  });

  assert.equal(report.articleModel, 'claude-code-client-risk-v1');
  assert.deepEqual(report.evidenceSummary, {
    sources: {
      'local-file': 2,
      'runtime-env': 1,
    },
    confidence: {
      observed: 1,
      partial: 1,
      derived: 1,
    },
  });
  assert.ok(Array.isArray(report.coverageMatrix));

  const persistentIds = report.coverageMatrix.find((row) => row.id === 'persistent-identifiers');
  assert.deepEqual(persistentIds, {
    id: 'persistent-identifiers',
    title: 'Persistent identifiers',
    titleKey: 'coverage.persistent-identifiers.title',
    state: 'covered',
    stateKey: 'coverage.state.covered',
    rationale: 'Mapped from 1 related checks',
    evidenceSources: ['local-file'],
    relatedCheckIds: ['artifacts.identity-summary'],
  });

  const telemetry = report.coverageMatrix.find((row) => row.id === 'telemetry-event-logging');
  assert.deepEqual(telemetry, {
    id: 'telemetry-event-logging',
    title: 'Telemetry and event logging',
    titleKey: 'coverage.telemetry-event-logging.title',
    state: 'partial',
    stateKey: 'coverage.state.partial',
    rationale: 'Mapped from 1 related checks',
    evidenceSources: ['local-file'],
    relatedCheckIds: ['artifacts.telemetry-cache'],
  });
});
