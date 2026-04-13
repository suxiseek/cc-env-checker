import test from 'node:test';
import assert from 'node:assert/strict';

import { createArtifactsModule } from '../src/checks/artifacts.js';

test('artifacts module summarizes identity and local artifacts without leaking raw values', async () => {
  const module = createArtifactsModule({
    homeDir: '/tmp/home',
    safeReadJson: async (filePath) => {
      if (filePath.endsWith('.claude.json')) {
        return {
          ok: true,
          data: {
            userID: 'user-abcdef1234567890',
            accountUuid: '7616b4d3-1234-5678-90ab-feedfacecafe',
            email: 'person@example.com',
            nested: { token: 'secret-token-value' },
          },
        };
      }

      return {
        ok: true,
        data: {
          accessToken: 'super-secret-access-token',
          refreshToken: 'super-secret-refresh-token',
        },
      };
    },
    summarizeDirectory: async (dirPath) => {
      if (dirPath.endsWith('/telemetry')) {
        return {
          ok: true,
          entryCount: 3,
          sample: ['cache.json', 'events.log', 'session.ndjson'],
        };
      }

      if (dirPath.endsWith('/projects')) {
        return {
          ok: true,
          entryCount: 2,
          sample: ['project-a', 'project-b'],
        };
      }

      return {
        ok: false,
        code: 'ENOENT',
        message: `ENOENT: no such file or directory, scandir ${dirPath}`,
      };
    },
    statMtime: async (filePath) => ({
      ok: true,
      mtime: filePath.endsWith('.claude.json')
        ? '2026-04-13T00:00:00.000Z'
        : filePath.endsWith('/telemetry')
          ? '2026-04-13T00:10:00.000Z'
          : filePath.endsWith('/projects')
            ? '2026-04-13T00:20:00.000Z'
            : '2026-04-13T00:30:00.000Z',
    }),
  });

  const checks = await module.run({});
  assert.deepEqual(checks.map((check) => check.id), [
    'artifacts.identity-summary',
    'artifacts.telemetry-cache',
    'artifacts.projects-history',
    'artifacts.credentials-file',
  ]);

  const identity = checks.find((check) => check.id === 'artifacts.identity-summary');
  const telemetry = checks.find((check) => check.id === 'artifacts.telemetry-cache');
  const projects = checks.find((check) => check.id === 'artifacts.projects-history');
  const credentials = checks.find((check) => check.id === 'artifacts.credentials-file');

  assert.equal(identity.status, 'pass');
  assert.equal(identity.source, 'local-file');
  assert.equal(identity.evidenceType, 'observed');
  assert.match(identity.details.join('\n'), /path=~\/\.claude\.json/);
  assert.match(identity.details.join('\n'), /userID=present/);
  assert.match(identity.details.join('\n'), /accountUuid=7616\*\*\*cafe/);
  assert.match(identity.details.join('\n'), /email=pe\*\*\*xample\.com/);
  assert.match(identity.details.join('\n'), /mtime=2026-04-13T00:00:00\.000Z/);
  assert.doesNotMatch(identity.details.join('\n'), /\/tmp\/home/);
  assert.doesNotMatch(identity.details.join('\n'), /person@example\.com|7616b4d3-1234-5678-90ab-feedfacecafe|secret-token-value/);

  assert.equal(telemetry.status, 'pass');
  assert.equal(telemetry.riskLevel, 'medium');
  assert.equal(telemetry.source, 'local-file');
  assert.equal(telemetry.evidenceType, 'observed');
  assert.match(telemetry.details.join('\n'), /path=~\/\.claude\/telemetry/);
  assert.match(telemetry.details.join('\n'), /entries=3/);
  assert.match(telemetry.details.join('\n'), /sampleCount=3/);
  assert.match(telemetry.details.join('\n'), /mtime=2026-04-13T00:10:00\.000Z/);
  assert.doesNotMatch(telemetry.details.join('\n'), /\/tmp\/home/);
  assert.doesNotMatch(telemetry.details.join('\n'), /cache\.json|events\.log|session\.ndjson/);

  assert.equal(projects.status, 'pass');
  assert.equal(projects.riskLevel, 'low');
  assert.equal(projects.source, 'local-file');
  assert.equal(projects.evidenceType, 'observed');
  assert.match(projects.details.join('\n'), /path=~\/\.claude\/projects/);
  assert.match(projects.details.join('\n'), /entries=2/);
  assert.match(projects.details.join('\n'), /sampleCount=2/);
  assert.match(projects.details.join('\n'), /mtime=2026-04-13T00:20:00\.000Z/);
  assert.doesNotMatch(projects.details.join('\n'), /\/tmp\/home/);
  assert.doesNotMatch(projects.details.join('\n'), /project-a|project-b/);

  assert.equal(credentials.status, 'warn');
  assert.equal(credentials.riskLevel, 'high');
  assert.equal(credentials.source, 'local-file');
  assert.equal(credentials.evidenceType, 'observed');
  assert.match(credentials.details.join('\n'), /credentials-file=present/);
  assert.match(credentials.details.join('\n'), /path=~\/\.claude\/\.credentials\.json/);
  assert.doesNotMatch(credentials.details.join('\n'), /path=path=/);
  assert.match(credentials.details.join('\n'), /mtime=2026-04-13T00:30:00\.000Z/);
  assert.doesNotMatch(credentials.details.join('\n'), /\/tmp\/home/);
  assert.doesNotMatch(credentials.details.join('\n'), /super-secret-access-token|super-secret-refresh-token/);
});

test('artifacts module warns on credential probe failures instead of treating them as absent', async () => {
  const module = createArtifactsModule({
    homeDir: '/tmp/home',
    safeReadJson: async (filePath) => {
      if (filePath.endsWith('.credentials.json')) {
        return {
          ok: false,
          code: 'EACCES',
          message: `EACCES: permission denied, open ${filePath}`,
        };
      }

      return {
        ok: false,
        code: 'ENOENT',
        message: `ENOENT: missing ${filePath}`,
      };
    },
    summarizeDirectory: async () => ({
      ok: false,
      code: 'ENOENT',
      message: 'ENOENT',
    }),
    statMtime: async (filePath) => {
      if (filePath.endsWith('.credentials.json')) {
        return {
          ok: false,
          code: 'EACCES',
          message: `EACCES: permission denied, stat ${filePath}`,
        };
      }

      return {
        ok: false,
        code: 'ENOENT',
        message: `ENOENT: missing ${filePath}`,
      };
    },
  });

  const credentials = (await module.run({})).find((check) => check.id === 'artifacts.credentials-file');

  assert.equal(credentials.status, 'warn');
  assert.equal(credentials.riskLevel, 'high');
  assert.equal(credentials.evidenceType, 'partial');
  assert.match(credentials.details.join('\n'), /path=~\/\.claude\/\.credentials\.json/);
  assert.doesNotMatch(credentials.details.join('\n'), /path=path=/);
  assert.match(credentials.details.join('\n'), /readError=EACCES/);
  assert.match(credentials.details.join('\n'), /statError=EACCES/);
  assert.doesNotMatch(credentials.details.join('\n'), /credentials-file=absent/);
});

test('artifacts module infers credential presence when read fails but stat succeeds', async () => {
  const module = createArtifactsModule({
    homeDir: '/tmp/home',
    safeReadJson: async (filePath) => {
      if (filePath.endsWith('.credentials.json')) {
        return {
          ok: false,
          code: 'EACCES',
          message: `EACCES: permission denied, open ${filePath}`,
        };
      }

      return {
        ok: false,
        code: 'ENOENT',
        message: `ENOENT: missing ${filePath}`,
      };
    },
    summarizeDirectory: async () => ({
      ok: false,
      code: 'ENOENT',
      message: 'ENOENT',
    }),
    statMtime: async (filePath) => {
      if (filePath.endsWith('.credentials.json')) {
        return {
          ok: true,
          mtime: '2026-04-13T00:00:00.000Z',
        };
      }

      return {
        ok: false,
        code: 'ENOENT',
        message: `ENOENT: missing ${filePath}`,
      };
    },
  });

  const credentials = (await module.run({})).find((check) => check.id === 'artifacts.credentials-file');

  assert.equal(credentials.status, 'warn');
  assert.equal(credentials.riskLevel, 'high');
  assert.equal(credentials.evidenceType, 'observed');
  assert.match(credentials.details.join('\n'), /credentials-file=present/);
  assert.match(credentials.details.join('\n'), /mtime=2026-04-13T00:00:00\.000Z/);
  assert.doesNotMatch(credentials.details.join('\n'), /access-token|refresh-token|secret/);
});

test('artifacts module infers credential presence when read succeeds but stat fails', async () => {
  const module = createArtifactsModule({
    homeDir: '/tmp/home',
    safeReadJson: async (filePath) => {
      if (filePath.endsWith('.credentials.json')) {
        return {
          ok: true,
          data: {
            accessToken: 'super-secret-access-token',
            refreshToken: 'super-secret-refresh-token',
          },
        };
      }

      return {
        ok: false,
        code: 'ENOENT',
        message: `ENOENT: missing ${filePath}`,
      };
    },
    summarizeDirectory: async () => ({
      ok: false,
      code: 'ENOENT',
      message: 'ENOENT',
    }),
    statMtime: async (filePath) => {
      if (filePath.endsWith('.credentials.json')) {
        return {
          ok: false,
          code: 'EACCES',
          message: `EACCES: permission denied, stat ${filePath}`,
        };
      }

      return {
        ok: false,
        code: 'ENOENT',
        message: `ENOENT: missing ${filePath}`,
      };
    },
  });

  const credentials = (await module.run({})).find((check) => check.id === 'artifacts.credentials-file');

  assert.equal(credentials.status, 'warn');
  assert.equal(credentials.riskLevel, 'high');
  assert.equal(credentials.evidenceType, 'observed');
  assert.match(credentials.details.join('\n'), /credentials-file=present/);
  assert.doesNotMatch(credentials.details.join('\n'), /super-secret-access-token|super-secret-refresh-token/);
});

test('artifacts projects failures on access errors stay warning rather than skip', async () => {
  const module = createArtifactsModule({
    homeDir: '/tmp/home',
    safeReadJson: async () => ({
      ok: false,
      code: 'ENOENT',
      message: 'ENOENT',
    }),
    summarizeDirectory: async (dirPath) => {
      if (dirPath.endsWith('/projects')) {
        return {
          ok: false,
          code: 'EACCES',
          message: 'EACCES: permission denied',
        };
      }

      return {
        ok: false,
        code: 'ENOENT',
        message: 'ENOENT',
      };
    },
    statMtime: async () => ({
      ok: false,
      code: 'ENOENT',
      message: 'ENOENT',
    }),
  });

  const projects = (await module.run({})).find((check) => check.id === 'artifacts.projects-history');

  assert.equal(projects.status, 'warn');
  assert.equal(projects.riskLevel, 'high');
  assert.equal(projects.evidenceType, 'partial');
  assert.match(projects.details.join('\n'), /path=~\/\.claude\/projects/);
  assert.match(projects.details.join('\n'), /error=EACCES/);
  assert.notEqual(projects.status, 'skip');
});

test('artifacts module marks missing artifacts without exposing raw credential data', async () => {
  const module = createArtifactsModule({
    homeDir: '/tmp/home',
    safeReadJson: async (filePath) => ({
      ok: false,
      code: 'ENOENT',
      message: `ENOENT: missing ${filePath}`,
    }),
    summarizeDirectory: async (dirPath) => ({
      ok: false,
      code: 'ENOENT',
      message: `ENOENT: missing ${dirPath}`,
    }),
    statMtime: async () => ({
      ok: false,
      code: 'ENOENT',
      message: 'missing',
    }),
  });

  const checks = await module.run({});
  const identity = checks.find((check) => check.id === 'artifacts.identity-summary');
  const telemetry = checks.find((check) => check.id === 'artifacts.telemetry-cache');
  const projects = checks.find((check) => check.id === 'artifacts.projects-history');
  const credentials = checks.find((check) => check.id === 'artifacts.credentials-file');

  assert.equal(identity.status, 'warn');
  assert.equal(identity.riskLevel, 'medium');
  assert.equal(identity.evidenceType, 'partial');
  assert.match(identity.details.join('\n'), /error=ENOENT/);

  assert.equal(telemetry.status, 'warn');
  assert.equal(telemetry.riskLevel, 'low');
  assert.equal(telemetry.evidenceType, 'partial');
  assert.match(telemetry.details.join('\n'), /error=ENOENT/);

  assert.equal(projects.status, 'skip');
  assert.equal(projects.riskLevel, 'unknown');
  assert.equal(projects.evidenceType, 'unverifiable');
  assert.match(projects.details.join('\n'), /error=ENOENT/);

  assert.equal(credentials.status, 'pass');
  assert.equal(credentials.riskLevel, 'low');
  assert.equal(credentials.evidenceType, 'partial');
  assert.match(credentials.details.join('\n'), /credentials-file=absent/);
});
