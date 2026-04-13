import test from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

import { buildCli } from '../src/cli-app.js';

const execFileAsync = promisify(execFile);
const STRIP_ANSI_PATTERN = /\u001b\[[0-9;]*m/g;

function createModule(id) {
  return {
    id,
    title: id,
    async run() {
      return [
        {
          id: `${id}.check`,
          title: `${id} check`,
          status: 'pass',
          riskLevel: 'low',
          evidenceType: 'observed',
          source: 'local',
          summary: `${id} ok`,
          details: [],
          suggestion: 'None',
        },
      ];
    },
  };
}

test('doctor command runs every module and prints overall risk', async () => {
  const writes = [];
  const cli = buildCli({
    modules: [
      createModule('network'),
      createModule('runtime'),
      createModule('install'),
      createModule('config'),
    ],
    stdout: { write: (chunk) => writes.push(chunk) },
    stderr: { write: (chunk) => writes.push(chunk) },
  });

  await cli.run(['doctor']);

  const output = writes.join('').replaceAll(STRIP_ANSI_PATTERN, '');
  assert.match(output, /Running network checks/i);
  assert.match(output, /Overall environment risk: low/i);
  assert.match(output, /Modules checked: 4/i);
  assert.match(output, /Top findings/i);
  assert.doesNotMatch(output, /path=|hostname=|version=/i);
});

test('doctor command supports zh-CN output via --lang override', async () => {
  const writes = [];
  const cli = buildCli({
    modules: [createModule('runtime'), createModule('static-install')],
    stdout: { write: (chunk) => writes.push(chunk) },
    stderr: { write: (chunk) => writes.push(chunk) },
  });

  await cli.run(['doctor', '--lang', 'zh-CN']);

  const output = writes.join('').replaceAll(STRIP_ANSI_PATTERN, '');
  assert.match(output, /整体环境风险/);
  assert.match(output, /正在检查 运行时 模块/);
  assert.match(output, /正在检查 静态安装 模块/);
});

test('network command only runs network module', async () => {
  const writes = [];
  const calls = [];
  const cli = buildCli({
    modules: [
      {
        ...createModule('network'),
        async run() {
          calls.push('network');
          return createModule('network').run();
        },
      },
      {
        ...createModule('runtime'),
        async run() {
          calls.push('runtime');
          return createModule('runtime').run();
        },
      },
    ],
    stdout: { write: (chunk) => writes.push(chunk) },
    stderr: { write: (chunk) => writes.push(chunk) },
  });

  await cli.run(['network', '--json']);

  assert.deepEqual(calls, ['network']);
  const parsed = JSON.parse(writes.join(''));
  assert.equal(parsed.modules.length, 1);
  assert.equal(parsed.modules[0].id, 'network');
});

test('published cli entry accepts cac options for runtime command', async () => {
  const result = await execFileAsync('node', ['./src/cli.js', 'runtime', '--json'], {
    cwd: process.cwd(),
  });

  const parsed = JSON.parse(result.stdout);
  assert.equal(parsed.modules.length, 1);
  assert.equal(parsed.modules[0].id, 'runtime');
});

test('doctor json output includes additive evidence and coverage fields', async () => {
  const writes = [];
  const cli = buildCli({
    modules: [createModule('runtime')],
    stdout: { write: (chunk) => writes.push(chunk) },
    stderr: { write: (chunk) => writes.push(chunk) },
  });

  await cli.run(['doctor', '--json']);

  const parsed = JSON.parse(writes.join(''));
  assert.equal(parsed.articleModel, 'claude-code-client-risk-v1');
  assert.deepEqual(parsed.evidenceSummary, {
    sources: {
      local: 1,
    },
    confidence: {
      observed: 1,
    },
  });
  assert.ok(Array.isArray(parsed.coverageMatrix));
});
