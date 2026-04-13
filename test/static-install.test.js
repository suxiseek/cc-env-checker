import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

import {
  createStaticInstallModule,
  defaultReadInstallText,
} from '../src/checks/static-install.js';

test('static install module groups endpoint, header, and event matches', async () => {
  const module = createStaticInstallModule({
    resolveExecutable: async () => ({ ok: true, path: '/opt/homebrew/bin/claude' }),
    readInstallText: async () => ({
      ok: true,
      text: `
        https://api.anthropic.com/api/event_logging/batch
        https://api.anthropic.com/v1/messages
        https://http-intake.logs.us5.datadoghq.com/api/v2/logs
        https://mcp-proxy.anthropic.com/health
        x-anthropic-billing-header
        X-Claude-Code-Session-Id
        user-agent
        x-client-request-id
        tengu_api_success
        tengu_rate_limit_blocked
      `,
    }),
  });

  const checks = await module.run({});
  const endpointCheck = checks.find((check) => check.id === 'static-install.endpoint-summary');
  const headerCheck = checks.find((check) => check.id === 'static-install.header-summary');
  const eventCheck = checks.find((check) => check.id === 'static-install.event-summary');

  assert.equal(checks.length, 3);
  assert.equal(endpointCheck.status, 'pass');
  assert.deepEqual(endpointCheck.details, [
    'anthropic-api=2',
    'anthropic-mcp-proxy=1',
    'datadog-logs=1',
  ]);
  assert.equal(headerCheck.status, 'pass');
  assert.deepEqual(headerCheck.details, [
    'anthropic=1',
    'claude-code=1',
    'generic=2',
  ]);
  assert.equal(eventCheck.status, 'pass');
  assert.deepEqual(eventCheck.details, [
    'tengu=2',
  ]);
});

test('static install module avoids raw install text and local path leakage on unreadable installs', async () => {
  const module = createStaticInstallModule({
    resolveExecutable: async () => ({ ok: true, path: '/Users/example/bin/claude' }),
    readInstallText: async () => ({
      ok: false,
      code: 'EACCES',
      message: 'permission denied: /Users/example/lib/node_modules/claude-code/package.json',
    }),
  });

  const checks = await module.run({});

  assert.deepEqual(
    checks.map((check) => check.id),
    [
      'static-install.endpoint-summary',
      'static-install.header-summary',
      'static-install.event-summary',
    ],
  );

  for (const check of checks) {
    assert.equal(check.status, 'warn');
    assert.equal(check.source, 'static-install');
    assert.equal(check.evidenceType, 'partial');
    assert.match(check.details.join('\n'), /unreadable/i);
    assert.doesNotMatch(check.details.join('\n'), /\/Users\/example/);
  }
});

test('default static install reader scans a bounded set of likely package files', async () => {
  const tempRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'static-install-'));
  const executablePath = path.join(tempRoot, 'bin', 'claude');
  const packageRoot = path.join(tempRoot, 'lib', 'node_modules', 'claude-code');

  await fs.mkdir(path.dirname(executablePath), { recursive: true });
  await fs.mkdir(path.join(packageRoot, 'dist'), { recursive: true });
  await fs.writeFile(executablePath, '');
  await fs.writeFile(
    path.join(packageRoot, 'package.json'),
    JSON.stringify({ name: 'claude-code', marker: 'pkg-json-marker' }),
  );
  await fs.writeFile(
    path.join(packageRoot, 'dist', 'client.js'),
    'https://api.anthropic.com/v1/messages x-client-request-id included-js-marker',
  );
  await fs.writeFile(
    path.join(packageRoot, 'dist', 'events.mjs'),
    'tengu_api_success included-mjs-marker',
  );
  await fs.writeFile(
    path.join(packageRoot, 'dist', 'ignored.txt'),
    'ignored-txt-marker',
  );
  await fs.writeFile(
    path.join(packageRoot, 'dist', 'too-large.js'),
    `oversized-${'x'.repeat(140_000)}`,
  );

  for (let index = 0; index < 30; index += 1) {
    const name = `dist/z-extra-${String(index).padStart(2, '0')}.js`;
    await fs.writeFile(
      path.join(packageRoot, name),
      `extra-marker-${String(index).padStart(2, '0')}`,
    );
  }

  const result = await defaultReadInstallText(executablePath);

  await fs.rm(tempRoot, { recursive: true, force: true });

  assert.equal(result.ok, true);
  assert.match(result.text, /pkg-json-marker/);
  assert.match(result.text, /included-js-marker/);
  assert.match(result.text, /included-mjs-marker/);
  assert.doesNotMatch(result.text, /ignored-txt-marker/);
  assert.doesNotMatch(result.text, /oversized-/);
  assert.match(result.text, /extra-marker-00/);
  assert.doesNotMatch(result.text, /extra-marker-29/);
});

test('default static install reader supports scoped @anthropic-ai package layouts', async () => {
  const tempRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'static-install-scoped-'));
  const executablePath = path.join(tempRoot, 'bin', 'claude');
  const packageRoot = path.join(tempRoot, 'lib', 'node_modules', '@anthropic-ai', 'claude-code');

  await fs.mkdir(path.dirname(executablePath), { recursive: true });
  await fs.mkdir(path.join(packageRoot, 'dist'), { recursive: true });
  await fs.writeFile(
    path.join(packageRoot, 'cli.js'),
    'export const cliMarker = "scoped-cli-marker";',
  );
  await fs.symlink(
    path.join('..', 'lib', 'node_modules', '@anthropic-ai', 'claude-code', 'cli.js'),
    executablePath,
  );
  await fs.writeFile(
    path.join(packageRoot, 'dist', 'client.js'),
    'https://api.anthropic.com/v1/messages scoped-layout-marker',
  );

  const result = await defaultReadInstallText(executablePath);

  await fs.rm(tempRoot, { recursive: true, force: true });

  assert.equal(result.ok, true);
  assert.match(result.text, /scoped-cli-marker/);
  assert.match(result.text, /scoped-layout-marker/);
});
