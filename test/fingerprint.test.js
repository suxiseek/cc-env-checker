import test from 'node:test';
import assert from 'node:assert/strict';

import { createFingerprintModule } from '../src/checks/fingerprint.js';

test('fingerprint module reports local signals, runtime inventory, and coarse git remote summaries', async () => {
  const gitRemote = 'git@github.com:org/repo.git';
  const module = createFingerprintModule({
    env: {
      CI: 'true',
      SSH_CONNECTION: '1 2 3 4',
      SSH_TTY: '/dev/ttys000',
      TMUX: '/tmp/tmux-1000/default,1234,0',
      STY: 'screen-1234.pts-0.hostname',
      TERM_PROGRAM: 'vscode',
      VSCODE_GIT_IPC_HANDLE: '/tmp/vscode-git-ipc',
    },
    isTTY: true,
    tryExec: async (command) => {
      if (command === 'git') {
        return { ok: true, stdout: gitRemote };
      }

      if (['bun', 'deno', 'npm', 'pnpm', 'yarn'].includes(command)) {
        return { ok: true, stdout: `${command} v1.2.3` };
      }

      return { ok: false, message: `${command} unavailable` };
    },
  });

  const checks = await module.run({});
  assert.deepEqual(checks.map((check) => check.id), [
    'fingerprint.environment-signals',
    'fingerprint.runtime-inventory',
  ]);

  const envCheck = checks.find((check) => check.id === 'fingerprint.environment-signals');
  const runtimeCheck = checks.find((check) => check.id === 'fingerprint.runtime-inventory');
  const envDetails = envCheck.details.join('\n');
  const runtimeDetails = runtimeCheck.details.join('\n');

  assert.equal(envCheck.status, 'warn');
  assert.equal(envCheck.riskLevel, 'high');
  assert.equal(envCheck.source, 'runtime-env');
  assert.equal(envCheck.evidenceType, 'observed');
  assert.match(envDetails, /ci=true/);
  assert.match(envDetails, /ssh=true/);
  assert.match(envDetails, /tmux=true/);
  assert.match(envDetails, /screen=true/);
  assert.match(envDetails, /tty=true/);
  assert.match(envDetails, /ide=vscode/);
  assert.match(envDetails, /gitRemote=present:ssh/);
  assert.doesNotMatch(envDetails, /git@github\.com:org\/repo\.git|org\/repo/);

  assert.equal(runtimeCheck.status, 'pass');
  assert.equal(runtimeCheck.riskLevel, 'low');
  assert.equal(runtimeCheck.source, 'runtime-env');
  assert.equal(runtimeCheck.evidenceType, 'observed');
  assert.match(runtimeDetails, /node=v\d+\.\d+\.\d+/);
  assert.match(runtimeDetails, /bun=present:v1\.2\.3/);
  assert.match(runtimeDetails, /deno=present:v1\.2\.3/);
  assert.match(runtimeDetails, /npm=present:v1\.2\.3/);
  assert.match(runtimeDetails, /pnpm=present:v1\.2\.3/);
  assert.match(runtimeDetails, /yarn=present:v1\.2\.3/);
  assert.doesNotMatch(runtimeDetails, /git@github\.com:org\/repo\.git|org\/repo/);
});

test('fingerprint module treats falsey env strings as absent signals and avoids stable host identifiers', async () => {
  const module = createFingerprintModule({
    env: {
      CI: 'false',
      SSH_CONNECTION: '0',
      SSH_CLIENT: 'no',
      SSH_TTY: 'off',
      TMUX: 'False',
      STY: 'NO',
      TERM_PROGRAM: 'terminal',
    },
    isTTY: false,
    tryExec: async () => ({ ok: false, message: 'unavailable' }),
  });

  const envCheck = (await module.run({})).find((check) => check.id === 'fingerprint.environment-signals');
  const envDetails = envCheck.details.join('\n');

  assert.equal(envCheck.status, 'pass');
  assert.equal(envCheck.riskLevel, 'low');
  assert.equal(envCheck.source, 'runtime-env');
  assert.equal(envCheck.evidenceType, 'observed');
  assert.match(envDetails, /ci=false/);
  assert.match(envDetails, /ssh=false/);
  assert.match(envDetails, /tmux=false/);
  assert.match(envDetails, /screen=false/);
  assert.match(envDetails, /tty=false/);
  assert.doesNotMatch(envDetails, /hostname=/);
  assert.doesNotMatch(envDetails, /git@github\.com|org\/repo|\/tmp\/tmux-1000/);
});

test('fingerprint module ignores falsey IDE markers and never echoes arbitrary TERM_PROGRAM values', async () => {
  const module = createFingerprintModule({
    env: {
      CURSOR_TRACE_ID: '0',
      VSCODE_GIT_IPC_HANDLE: 'false',
      VSCODE_IPC_HOOK_CLI: 'no',
      JETBRAINS_IDE: 'off',
      TERM_PROGRAM: 'xterm-256color',
    },
    isTTY: false,
    tryExec: async () => ({ ok: false, message: 'unavailable' }),
  });

  const envCheck = (await module.run({})).find((check) => check.id === 'fingerprint.environment-signals');
  const envDetails = envCheck.details.join('\n');

  assert.match(envDetails, /ide=unknown/);
  assert.doesNotMatch(envDetails, /ide=(cursor|vscode|jetbrains|xterm-256color)/);
  assert.doesNotMatch(envDetails, /cursor|vscode|jetbrains|xterm-256color/);
});

test('fingerprint module sanitizes noisy runtime stdout into a single-line token', async () => {
  const module = createFingerprintModule({
    env: {},
    tryExec: async (command) => {
      if (command === 'pnpm') {
        return {
          ok: true,
          stdout: 'pnpm 9.0.0\n/Users/ly/private/token=abc123\nwrapper noise',
        };
      }

      return { ok: false, message: 'unavailable' };
    },
  });

  const runtimeCheck = (await module.run({})).find((check) => check.id === 'fingerprint.runtime-inventory');
  const pnpmDetail = runtimeCheck.details.find((detail) => detail.startsWith('pnpm='));

  assert.equal(pnpmDetail, 'pnpm=present:9.0.0');
  assert.equal(pnpmDetail.includes('\n'), false);
  assert.doesNotMatch(pnpmDetail, /\/Users\/ly|token=abc123|wrapper noise/);
});
