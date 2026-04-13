import os from 'node:os';
import dns from 'node:dns/promises';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);

export function createCheckResult({
  id,
  title,
  titleKey,
  status,
  riskLevel,
  evidenceType,
  source,
  summary,
  summaryKey,
  details = [],
  suggestion = '',
  suggestionKey,
  messageParams = {},
}) {
  return {
    id,
    title,
    titleKey,
    status,
    riskLevel,
    evidenceType,
    source,
    summary,
    summaryKey,
    details,
    suggestion,
    suggestionKey,
    messageParams,
  };
}

export async function tryExec(command, args = []) {
  try {
    const result = await execFileAsync(command, args, {
      timeout: 5_000,
      env: process.env,
    });

    return {
      ok: true,
      stdout: result.stdout.trim(),
      stderr: result.stderr.trim(),
    };
  } catch (error) {
    return {
      ok: false,
      code: error.code,
      stdout: String(error.stdout ?? '').trim(),
      stderr: String(error.stderr ?? '').trim(),
      message: error.message,
    };
  }
}

export function proxyEnvSnapshot(env = process.env) {
  return ['HTTP_PROXY', 'HTTPS_PROXY', 'ALL_PROXY', 'NO_PROXY']
    .filter((key) => env[key])
    .map((key) => `${key}=${env[key]}`);
}

export function runtimeSnapshot() {
  return [
    `platform=${process.platform}`,
    `arch=${process.arch}`,
    `node=${process.version}`,
    `hostname=${os.hostname()}`,
  ];
}

export async function resolveHost(hostname) {
  try {
    const [v4, v6] = await Promise.allSettled([
      dns.resolve4(hostname),
      dns.resolve6(hostname),
    ]);

    return {
      ok: true,
      v4: v4.status === 'fulfilled' ? v4.value : [],
      v6: v6.status === 'fulfilled' ? v6.value : [],
    };
  } catch (error) {
    return {
      ok: false,
      error: error.message,
      v4: [],
      v6: [],
    };
  }
}

export async function fetchJson(url, timeoutMs) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const response = await fetch(url, {
      signal: controller.signal,
      headers: {
        'user-agent': 'cc-env-checker/0.1.0',
      },
    });

    return {
      ok: response.ok,
      status: response.status,
      data: await response.json(),
    };
  } catch (error) {
    return {
      ok: false,
      error: error.name === 'AbortError' ? 'request timed out' : error.message,
    };
  } finally {
    clearTimeout(timer);
  }
}

export async function fetchText(url, timeoutMs) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const response = await fetch(url, {
      signal: controller.signal,
      headers: {
        'user-agent': 'cc-env-checker/0.1.0',
      },
    });

    return {
      ok: response.ok,
      status: response.status,
      text: await response.text(),
    };
  } catch (error) {
    return {
      ok: false,
      error: error.name === 'AbortError' ? 'request timed out' : error.message,
    };
  } finally {
    clearTimeout(timer);
  }
}
