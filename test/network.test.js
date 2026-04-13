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
      'network.external-ip-signal',
      'network.dns-baseline',
      'network.dns-family',
      'network.proxy-env',
    ],
  );
  assert.equal(checks[0].riskLevel, 'low');
  assert.equal(checks[1].riskLevel, 'low');
  assert.equal(checks[2].riskLevel, 'low');
  assert.equal(checks[3].riskLevel, 'high');
  assert.equal(checks[4].riskLevel, 'medium');
  assert.equal(checks[5].riskLevel, 'medium');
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

test('network module reports high external ip risk when multiple strong signals are present', async () => {
  const module = createNetworkModule({
    fetchJson: async (url) => {
      if (url.includes('ipify')) {
        return {
          ok: true,
          data: { ip: '1.2.3.4' },
        };
      }

      if (url.includes('ipapi.co')) {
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
      }

      return {
        ok: true,
        data: {
          risk: 'high',
          risk_score: 92,
          is_proxy: true,
          is_vpn: true,
          is_datacenter: true,
          asn: 'AS64512',
          org: 'Shared Proxy Network',
          ip_type: 'hosting',
        },
      };
    },
    resolveHost: async () => ({
      ok: true,
      v4: ['1.1.1.1'],
      v6: ['2606:4700::1111'],
    }),
    proxyEnvSnapshot: () => [],
  });

  const checks = await module.run({
    remote: true,
    timeoutMs: 1000,
  });

  const externalSignal = checks.find((check) => check.id === 'network.external-ip-signal');
  assert.equal(externalSignal.status, 'warn');
  assert.equal(externalSignal.riskLevel, 'high');
  assert.equal(externalSignal.evidenceType, 'inferred');
});

test('network module marks external ip risk as unknown when external metadata is unavailable', async () => {
  const module = createNetworkModule({
    fetchJson: async (url) => {
      if (url.includes('ipify')) {
        return {
          ok: true,
          data: { ip: '1.2.3.4' },
        };
      }

      if (url.includes('ipapi.co')) {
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
      }

      return {
        ok: false,
        error: 'upstream unavailable',
      };
    },
    resolveHost: async () => ({
      ok: true,
      v4: ['1.1.1.1'],
      v6: ['2606:4700::1111'],
    }),
    proxyEnvSnapshot: () => [],
  });

  const checks = await module.run({
    remote: true,
    timeoutMs: 1000,
  });

  const externalSignal = checks.find((check) => check.id === 'network.external-ip-signal');
  assert.equal(externalSignal.status, 'warn');
  assert.equal(externalSignal.riskLevel, 'unknown');
  assert.equal(externalSignal.source, 'remote');
});

test('network module parses ping0 text response into a low-risk external signal', async () => {
  const module = createNetworkModule({
    fetchJson: async (url) => {
      if (url.includes('ipify')) {
        return {
          ok: true,
          data: { ip: '1.2.3.4' },
        };
      }

      if (url.includes('ipapi.co')) {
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
      }

      throw new Error('unexpected json request');
    },
    fetchText: async (url) => {
      assert.equal(url, 'https://ping0.cc/geo');
      return {
        ok: true,
        text: '1.2.3.4\nUnited States California San Jose\nAS64512\nExample ISP',
      };
    },
    resolveHost: async () => ({
      ok: true,
      v4: ['1.1.1.1'],
      v6: ['2606:4700::1111'],
    }),
    proxyEnvSnapshot: () => [],
  });

  const checks = await module.run({
    remote: true,
    timeoutMs: 1000,
  });

  const externalSignal = checks.find((check) => check.id === 'network.external-ip-signal');
  assert.equal(externalSignal.status, 'pass');
  assert.equal(externalSignal.riskLevel, 'low');
  assert.deepEqual(externalSignal.details, [
    'ip=1.2.3.4',
    'location=United States California San Jose',
    'asn=AS64512',
    'org=Example ISP',
  ]);
});
