import test from 'node:test';
import assert from 'node:assert/strict';

import { createNetworkModule } from '../src/checks/network.js';

test('network module separates dns failures from egress hints', async () => {
  const module = createNetworkModule({
    fetchJson: async (url) => {
      if (url.includes('ipify')) {
        return {
          ok: true,
          data: { ip: '1.2.3.4' },
        };
      }

      return {
        ok: true,
        data: {
          country_name: 'United States',
          region: 'California',
          city: 'San Jose',
          asn: 'AS1234',
          org: 'Example ISP',
        },
      };
    },
    resolveHost: async (hostname) => {
      if (hostname === 'console.anthropic.com') {
        return {
          ok: true,
          v4: ['1.1.1.1'],
          v6: [],
        };
      }

      return {
        ok: false,
        v4: [],
        v6: [],
      };
    },
    proxyEnvSnapshot: () => ['HTTPS_PROXY=http://127.0.0.1:7890'],
  });

  const checks = await module.run({
    remote: true,
    timeoutMs: 1000,
  });

  assert.deepEqual(
    checks.map((check) => check.id),
    [
      'network.connectivity',
      'network.egress-profile',
      'network.dns-baseline',
      'network.dns-family',
      'network.proxy-env',
    ],
  );
  assert.equal(checks[0].riskLevel, 'low');
  assert.equal(checks[1].riskLevel, 'low');
  assert.equal(checks[2].riskLevel, 'high');
  assert.equal(checks[3].riskLevel, 'medium');
  assert.equal(checks[4].riskLevel, 'medium');
});

test('network dns family check becomes unknown when baseline resolution is unavailable', async () => {
  const module = createNetworkModule({
    fetchJson: async () => ({
      ok: false,
      error: 'fetch failed',
    }),
    resolveHost: async () => ({
      ok: false,
      v4: [],
      v6: [],
    }),
    proxyEnvSnapshot: () => [],
  });

  const checks = await module.run({
    remote: true,
    timeoutMs: 1000,
  });

  const dnsFamily = checks.find((check) => check.id === 'network.dns-family');
  assert.equal(dnsFamily.status, 'skip');
  assert.equal(dnsFamily.riskLevel, 'unknown');
});
