import test from 'node:test';
import assert from 'node:assert/strict';

import { installModule } from '../src/checks/install.js';

test('install module no longer includes npx fallback check', async () => {
  const checks = await installModule.run();

  assert.deepEqual(
    checks.map((check) => check.id),
    [
      'install.claude-binary',
      'install.claude-help',
    ],
  );
});
