import {
  createCheckResult,
  fetchJson as defaultFetchJson,
  proxyEnvSnapshot as defaultProxyEnvSnapshot,
  resolveHost as defaultResolveHost,
} from './helpers.js';

const CONNECTIVITY_URL = 'https://api.ipify.org?format=json';
const GEO_URL = 'https://ipapi.co/json/';
const TARGET_HOSTS = ['api.anthropic.com', 'console.anthropic.com'];

function createRemoteDisabledCheck(id, title, suggestion) {
  return createCheckResult({
    id,
    titleKey: title,
    status: 'skip',
    riskLevel: 'unknown',
    evidenceType: 'unknown',
    source: 'remote',
    summaryKey: 'check.network.remoteDisabled',
    suggestionKey: suggestion,
  });
}

async function checkConnectivity(context, fetchJson) {
  if (!context.remote) {
    return createRemoteDisabledCheck(
      'network.connectivity',
      'check.network.connectivity.title',
      'check.network.connectivity.suggestion.disabled',
    );
  }

  const ipResult = await fetchJson(CONNECTIVITY_URL, context.timeoutMs);
  if (!ipResult.ok || !ipResult.data?.ip) {
    return createCheckResult({
      id: 'network.connectivity',
      titleKey: 'check.network.connectivity.title',
      status: 'fail',
      riskLevel: 'high',
      evidenceType: 'observed',
      source: 'remote',
      summaryKey: 'check.network.connectivity.summary.fail',
      details: [ipResult.error ?? `status=${ipResult.status}`],
      suggestionKey: 'check.network.connectivity.suggestion.fail',
    });
  }

  return createCheckResult({
    id: 'network.connectivity',
    titleKey: 'check.network.connectivity.title',
    status: 'pass',
    riskLevel: 'low',
    evidenceType: 'observed',
    source: 'remote',
    summaryKey: 'check.network.connectivity.summary.pass',
    details: [`ip=${ipResult.data.ip}`],
    suggestionKey: 'check.common.noAction',
  });
}

async function checkEgressProfile(context, fetchJson) {
  if (!context.remote) {
    return createRemoteDisabledCheck(
      'network.egress-profile',
      'check.network.egress.title',
      'check.network.egress.suggestion.disabled',
    );
  }

  const ipResult = await fetchJson(CONNECTIVITY_URL, context.timeoutMs);
  if (!ipResult.ok || !ipResult.data?.ip) {
    return createCheckResult({
      id: 'network.egress-profile',
      titleKey: 'check.network.egress.title',
      status: 'warn',
      riskLevel: 'medium',
      evidenceType: 'observed',
      source: 'remote',
      summaryKey: 'check.network.egress.summary.fail',
      details: [ipResult.error ?? `status=${ipResult.status}`],
      suggestionKey: 'check.network.egress.suggestion.fail',
    });
  }

  const geoResult = await fetchJson(GEO_URL, context.timeoutMs);
  const details = [`ip=${ipResult.data.ip}`];

  if (geoResult.ok && geoResult.data) {
    details.push(`country=${geoResult.data.country_name ?? 'unknown'}`);
    details.push(`region=${geoResult.data.region ?? 'unknown'}`);
    details.push(`city=${geoResult.data.city ?? 'unknown'}`);
    details.push(`asn=${geoResult.data.asn ?? 'unknown'}`);
    details.push(`org=${geoResult.data.org ?? 'unknown'}`);
  } else {
    return createCheckResult({
      id: 'network.egress-profile',
      titleKey: 'check.network.egress.title',
      status: 'warn',
      riskLevel: 'medium',
      evidenceType: 'observed',
      source: 'remote',
      summaryKey: 'check.network.egress.summary.partial',
      details,
      suggestionKey: 'check.network.egress.suggestion.partial',
    });
  }

  return createCheckResult({
    id: 'network.egress-profile',
    titleKey: 'check.network.egress.title',
    status: 'pass',
    riskLevel: 'low',
    evidenceType: 'observed',
    source: 'remote',
    summaryKey: 'check.network.egress.summary.pass',
    details,
    suggestionKey: 'check.network.egress.suggestion.pass',
  });
}

async function checkDnsBaseline(resolveHost) {
  const resolutions = await Promise.all(TARGET_HOSTS.map((hostname) => resolveHost(hostname)));
  const details = [];
  let hasFailure = false;

  resolutions.forEach((resolution, index) => {
    const hostname = TARGET_HOSTS[index];
    if (!resolution.ok || (!resolution.v4.length && !resolution.v6.length)) {
      hasFailure = true;
      details.push(`${hostname}=unresolved`);
      return;
    }

    details.push(`${hostname}.ipv4=${resolution.v4.length}`);
    details.push(`${hostname}.ipv6=${resolution.v6.length}`);
  });

  if (hasFailure) {
    return createCheckResult({
      id: 'network.dns-baseline',
      titleKey: 'check.network.dnsBaseline.title',
      status: 'fail',
      riskLevel: 'high',
      evidenceType: 'observed',
      source: 'mixed',
      summaryKey: 'check.network.dnsBaseline.summary.fail',
      details,
      suggestionKey: 'check.network.dnsBaseline.suggestion.fail',
    });
  }

  return createCheckResult({
    id: 'network.dns-baseline',
    titleKey: 'check.network.dnsBaseline.title',
    status: 'pass',
    riskLevel: 'low',
    evidenceType: 'observed',
    source: 'mixed',
    summaryKey: 'check.network.dnsBaseline.summary.pass',
    details,
    suggestionKey: 'check.common.noAction',
  });
}

async function checkDnsFamily(resolveHost) {
  const resolutions = await Promise.all(TARGET_HOSTS.map((hostname) => resolveHost(hostname)));
  const details = [];
  let partial = false;
  let knownHostCount = 0;

  resolutions.forEach((resolution, index) => {
    const hostname = TARGET_HOSTS[index];
    if (!resolution.ok || (!resolution.v4.length && !resolution.v6.length)) {
      details.push(`${hostname}=unknown`);
      return;
    }

    knownHostCount += 1;
    if (!resolution.v4.length || !resolution.v6.length) {
      partial = true;
    }

    details.push(`${hostname}.ipv4=${resolution.v4.length}`);
    details.push(`${hostname}.ipv6=${resolution.v6.length}`);
  });

  if (knownHostCount === 0) {
    return createCheckResult({
      id: 'network.dns-family',
      titleKey: 'check.network.dnsFamily.title',
      status: 'skip',
      riskLevel: 'unknown',
      evidenceType: 'unknown',
      source: 'mixed',
      summaryKey: 'check.network.dnsFamily.summary.skip',
      details,
      suggestionKey: 'check.network.dnsFamily.suggestion.skip',
    });
  }

  if (partial) {
    return createCheckResult({
      id: 'network.dns-family',
      titleKey: 'check.network.dnsFamily.title',
      status: 'warn',
      riskLevel: 'medium',
      evidenceType: 'observed',
      source: 'mixed',
      summaryKey: 'check.network.dnsFamily.summary.warn',
      details,
      suggestionKey: 'check.network.dnsFamily.suggestion.warn',
    });
  }

  return createCheckResult({
    id: 'network.dns-family',
    titleKey: 'check.network.dnsFamily.title',
    status: 'pass',
    riskLevel: 'low',
    evidenceType: 'observed',
    source: 'mixed',
    summaryKey: 'check.network.dnsFamily.summary.pass',
    details,
    suggestionKey: 'check.common.noAction',
  });
}

function checkProxyConsistency(proxyEnvSnapshot) {
  const details = proxyEnvSnapshot();

  if (!details.length) {
    return createCheckResult({
      id: 'network.proxy-env',
      titleKey: 'check.network.proxy.title',
      status: 'pass',
      riskLevel: 'low',
      evidenceType: 'observed',
      source: 'local',
      summaryKey: 'check.network.proxy.summary.unset',
      details: ['proxy=unset'],
      suggestionKey: 'check.network.proxy.suggestion.unset',
    });
  }

  const hasHttp = details.some((entry) => entry.startsWith('HTTP_PROXY='));
  const hasHttps = details.some((entry) => entry.startsWith('HTTPS_PROXY='));

  if (hasHttp !== hasHttps) {
    return createCheckResult({
      id: 'network.proxy-env',
      titleKey: 'check.network.proxy.title',
      status: 'warn',
      riskLevel: 'medium',
      evidenceType: 'observed',
      source: 'local',
      summaryKey: 'check.network.proxy.summary.warn',
      details,
      suggestionKey: 'check.network.proxy.suggestion.warn',
    });
  }

  return createCheckResult({
    id: 'network.proxy-env',
    titleKey: 'check.network.proxy.title',
    status: 'pass',
    riskLevel: 'low',
    evidenceType: 'observed',
    source: 'local',
    summaryKey: 'check.network.proxy.summary.pass',
    details,
    suggestionKey: 'check.network.proxy.suggestion.pass',
  });
}

export function createNetworkModule({
  fetchJson = defaultFetchJson,
  resolveHost = defaultResolveHost,
  proxyEnvSnapshot = defaultProxyEnvSnapshot,
} = {}) {
  return {
    id: 'network',
    titleKey: 'module.network',
    async run(context) {
      return [
        await checkConnectivity(context, fetchJson),
        await checkEgressProfile(context, fetchJson),
        await checkDnsBaseline(resolveHost),
        await checkDnsFamily(resolveHost),
        checkProxyConsistency(proxyEnvSnapshot),
      ];
    },
  };
}

export const networkModule = createNetworkModule();
