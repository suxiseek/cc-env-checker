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
    title,
    status: 'skip',
    riskLevel: 'unknown',
    evidenceType: 'unknown',
    source: 'remote',
    summary: 'Remote checks are disabled',
    suggestion,
  });
}

async function checkConnectivity(context, fetchJson) {
  if (!context.remote) {
    return createRemoteDisabledCheck(
      'network.connectivity',
      'Network connectivity',
      'Run without --no-remote to include live network checks.',
    );
  }

  const ipResult = await fetchJson(CONNECTIVITY_URL, context.timeoutMs);
  if (!ipResult.ok || !ipResult.data?.ip) {
    return createCheckResult({
      id: 'network.connectivity',
      title: 'Network connectivity',
      status: 'fail',
      riskLevel: 'high',
      evidenceType: 'observed',
      source: 'remote',
      summary: 'Unable to complete the outbound connectivity probe',
      details: [ipResult.error ?? `status=${ipResult.status}`],
      suggestion: 'Check your outbound connectivity, proxy settings, and DNS resolution.',
    });
  }

  return createCheckResult({
    id: 'network.connectivity',
    title: 'Network connectivity',
    status: 'pass',
    riskLevel: 'low',
    evidenceType: 'observed',
    source: 'remote',
    summary: 'Outbound connectivity probe completed successfully',
    details: [`ip=${ipResult.data.ip}`],
    suggestion: 'No action needed.',
  });
}

async function checkEgressProfile(context, fetchJson) {
  if (!context.remote) {
    return createRemoteDisabledCheck(
      'network.egress-profile',
      'Egress profile',
      'Run without --no-remote to include region and ASN hints.',
    );
  }

  const ipResult = await fetchJson(CONNECTIVITY_URL, context.timeoutMs);
  if (!ipResult.ok || !ipResult.data?.ip) {
    return createCheckResult({
      id: 'network.egress-profile',
      title: 'Egress profile',
      status: 'warn',
      riskLevel: 'medium',
      evidenceType: 'observed',
      source: 'remote',
      summary: 'Egress profile could not be determined because the IP probe failed',
      details: [ipResult.error ?? `status=${ipResult.status}`],
      suggestion: 'Restore outbound connectivity before relying on region or ASN hints.',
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
      title: 'Egress profile',
      status: 'warn',
      riskLevel: 'medium',
      evidenceType: 'observed',
      source: 'remote',
      summary: 'Public IP was detected, but geographic and ASN hints were unavailable',
      details,
      suggestion: 'Retry the egress profile check to confirm region and ASN metadata.',
    });
  }

  return createCheckResult({
    id: 'network.egress-profile',
    title: 'Egress profile',
    status: 'pass',
    riskLevel: 'low',
    evidenceType: 'observed',
    source: 'remote',
    summary: 'Public IP, region, and ASN hints were collected successfully',
    details,
    suggestion: 'Review the exposed country and ASN values to confirm they match your expectation.',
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
      title: 'DNS baseline',
      status: 'fail',
      riskLevel: 'high',
      evidenceType: 'observed',
      source: 'mixed',
      summary: 'One or more target hosts could not be resolved',
      details,
      suggestion: 'Check your DNS servers, proxy DNS behavior, and IPv4/IPv6 network availability.',
    });
  }

  return createCheckResult({
    id: 'network.dns-baseline',
    title: 'DNS baseline',
    status: 'pass',
    riskLevel: 'low',
    evidenceType: 'observed',
    source: 'mixed',
    summary: 'Target hosts resolve successfully',
    details,
    suggestion: 'No action needed.',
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
      title: 'Address family consistency',
      status: 'skip',
      riskLevel: 'unknown',
      evidenceType: 'unknown',
      source: 'mixed',
      summary: 'Address family consistency could not be assessed because DNS baseline resolution failed',
      details,
      suggestion: 'Restore DNS resolution before relying on IPv4 or IPv6 consistency hints.',
    });
  }

  if (partial) {
    return createCheckResult({
      id: 'network.dns-family',
      title: 'Address family consistency',
      status: 'warn',
      riskLevel: 'medium',
      evidenceType: 'observed',
      source: 'mixed',
      summary: 'Target hosts resolve, but address families are inconsistent',
      details,
      suggestion: 'Review IPv4 and IPv6 routing to avoid inconsistent reachability.',
    });
  }

  return createCheckResult({
    id: 'network.dns-family',
    title: 'Address family consistency',
    status: 'pass',
    riskLevel: 'low',
    evidenceType: 'observed',
    source: 'mixed',
    summary: 'Target hosts resolve on both IPv4 and IPv6',
    details,
    suggestion: 'No action needed.',
  });
}

function checkProxyConsistency(proxyEnvSnapshot) {
  const details = proxyEnvSnapshot();

  if (!details.length) {
    return createCheckResult({
      id: 'network.proxy-env',
      title: 'Proxy environment',
      status: 'pass',
      riskLevel: 'low',
      evidenceType: 'observed',
      source: 'local',
      summary: 'No proxy environment variables are set',
      details: ['proxy=unset'],
      suggestion: 'No action needed if you expect direct network access.',
    });
  }

  const hasHttp = details.some((entry) => entry.startsWith('HTTP_PROXY='));
  const hasHttps = details.some((entry) => entry.startsWith('HTTPS_PROXY='));

  if (hasHttp !== hasHttps) {
    return createCheckResult({
      id: 'network.proxy-env',
      title: 'Proxy environment',
      status: 'warn',
      riskLevel: 'medium',
      evidenceType: 'observed',
      source: 'local',
      summary: 'HTTP and HTTPS proxy variables are not aligned',
      details,
      suggestion: 'Set both HTTP_PROXY and HTTPS_PROXY consistently, or clear both if not required.',
    });
  }

  return createCheckResult({
    id: 'network.proxy-env',
    title: 'Proxy environment',
    status: 'pass',
    riskLevel: 'low',
    evidenceType: 'observed',
    source: 'local',
    summary: 'Proxy environment variables are present and aligned',
    details,
    suggestion: 'Confirm the proxy endpoints are the ones you intend to use.',
  });
}

export function createNetworkModule({
  fetchJson = defaultFetchJson,
  resolveHost = defaultResolveHost,
  proxyEnvSnapshot = defaultProxyEnvSnapshot,
} = {}) {
  return {
    id: 'network',
    title: 'Network',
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
