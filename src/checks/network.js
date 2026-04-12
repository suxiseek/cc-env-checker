import { createCheckResult, fetchJson, proxyEnvSnapshot, resolveHost } from './helpers.js';

const CONNECTIVITY_URL = 'https://api.ipify.org?format=json';
const GEO_URL = 'https://ipapi.co/json/';
const TARGET_HOSTS = ['api.anthropic.com', 'console.anthropic.com'];

async function checkPublicIp(context) {
  if (!context.remote) {
    return createCheckResult({
      id: 'network.public-ip',
      title: 'Public IP visibility',
      status: 'skip',
      riskLevel: 'unknown',
      evidenceType: 'unknown',
      source: 'remote',
      summary: 'Remote checks are disabled',
      suggestion: 'Run without --no-remote to include live network checks.',
    });
  }

  const ipResult = await fetchJson(CONNECTIVITY_URL, context.timeoutMs);
  if (!ipResult.ok || !ipResult.data?.ip) {
    return createCheckResult({
      id: 'network.public-ip',
      title: 'Public IP visibility',
      status: 'fail',
      riskLevel: 'high',
      evidenceType: 'observed',
      source: 'remote',
      summary: 'Unable to determine the current public IP',
      details: [ipResult.error ?? `status=${ipResult.status}`],
      suggestion: 'Check your outbound connectivity, proxy settings, and DNS resolution.',
    });
  }

  const geoResult = await fetchJson(GEO_URL, context.timeoutMs);
  const details = [`ip=${ipResult.data.ip}`];

  if (geoResult.ok && geoResult.data) {
    details.push(`country=${geoResult.data.country_name ?? 'unknown'}`);
    details.push(`asn=${geoResult.data.asn ?? 'unknown'}`);
    details.push(`org=${geoResult.data.org ?? 'unknown'}`);
  }

  return createCheckResult({
    id: 'network.public-ip',
    title: 'Public IP visibility',
    status: 'pass',
    riskLevel: 'low',
    evidenceType: 'observed',
    source: 'remote',
    summary: 'Public IP lookup completed successfully',
    details,
    suggestion: 'Review the exposed country and ASN values to confirm they match your expectation.',
  });
}

async function checkDnsReachability() {
  const resolutions = await Promise.all(TARGET_HOSTS.map((hostname) => resolveHost(hostname)));
  const details = [];
  let hasFailure = false;
  let partial = false;

  resolutions.forEach((resolution, index) => {
    const hostname = TARGET_HOSTS[index];
    if (!resolution.ok || (!resolution.v4.length && !resolution.v6.length)) {
      hasFailure = true;
      details.push(`${hostname}=unresolved`);
      return;
    }

    if (!resolution.v4.length || !resolution.v6.length) {
      partial = true;
    }

    details.push(`${hostname}.ipv4=${resolution.v4.length}`);
    details.push(`${hostname}.ipv6=${resolution.v6.length}`);
  });

  if (hasFailure) {
    return createCheckResult({
      id: 'network.dns',
      title: 'DNS resolution',
      status: 'fail',
      riskLevel: 'high',
      evidenceType: 'observed',
      source: 'mixed',
      summary: 'One or more target hosts could not be resolved',
      details,
      suggestion: 'Check your DNS servers, proxy DNS behavior, and IPv4/IPv6 network availability.',
    });
  }

  if (partial) {
    return createCheckResult({
      id: 'network.dns',
      title: 'DNS resolution',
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
    id: 'network.dns',
    title: 'DNS resolution',
    status: 'pass',
    riskLevel: 'low',
    evidenceType: 'observed',
    source: 'mixed',
    summary: 'Target hosts resolve on both IPv4 and IPv6',
    details,
    suggestion: 'No action needed.',
  });
}

function checkProxyConsistency() {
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

export const networkModule = {
  id: 'network',
  title: 'Network',
  async run(context) {
    return [
      await checkPublicIp(context),
      await checkDnsReachability(context),
      checkProxyConsistency(),
    ];
  },
};
