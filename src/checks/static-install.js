import fs from 'node:fs/promises';
import path from 'node:path';

import {
  createCheckResult,
  extractMatches,
  resolveExecutable,
} from './helpers.js';

const ENDPOINT_GROUPS = [
  {
    id: 'anthropic-api',
    patterns: [/https:\/\/api\.anthropic\.com\/[^\s"'`]+/g],
  },
  {
    id: 'anthropic-mcp-proxy',
    patterns: [/https:\/\/mcp-proxy\.anthropic\.com[^\s"'`]*/g],
  },
  {
    id: 'datadog-logs',
    patterns: [/https:\/\/http-intake\.logs\.[^\s"'`]+/g],
  },
];

const HEADER_GROUPS = [
  {
    id: 'anthropic',
    patterns: [/\bx-anthropic-[a-z0-9-]+\b/gi],
  },
  {
    id: 'claude-code',
    patterns: [/\bx-claude-code-[a-z0-9-]+\b/gi],
  },
  {
    id: 'generic',
    patterns: [/\bx-client-request-id\b/gi, /\buser-agent\b/gi],
  },
];

const EVENT_GROUPS = [
  {
    id: 'tengu',
    patterns: [/\btengu_[a-z0-9_]+\b/g],
  },
];

const DEFAULT_INSTALL_MAX_FILE_BYTES = 128 * 1024;
const DEFAULT_INSTALL_MAX_FILES = 24;
const READABLE_INSTALL_EXTENSIONS = new Set(['.js', '.mjs', '.cjs', '.json']);

function summarizeGroupMatches(text, groups) {
  return groups
    .map((group) => ({
      id: group.id,
      count: extractMatches(text, group.patterns).length,
    }))
    .filter((group) => group.count > 0);
}

function formatCategoryDetails(groups, prefix) {
  if (!groups.length) {
    return [`${prefix}=none-observed`];
  }

  return groups.map((group) => `${group.id}=${group.count}`);
}

function sanitizeErrorLabel(error) {
  if (error?.code) {
    return `unreadable:${error.code}`;
  }

  return 'unreadable:unknown';
}

function createSummaryCheck({
  id,
  titleKey,
  details,
  summaryKey,
  suggestionKey,
  evidenceType = 'observed',
  status = 'pass',
}) {
  return createCheckResult({
    id,
    titleKey,
    status,
    riskLevel: 'low',
    evidenceType,
    source: 'static-install',
    summaryKey,
    details,
    suggestionKey,
  });
}

function resolvePackageRoot(executablePath) {
  return path.resolve(
    path.dirname(executablePath),
    '..',
    'lib',
    'node_modules',
    'claude-code',
  );
}

async function resolvePackageRoots(executablePath) {
  const roots = [];
  const pushUnique = (candidate) => {
    if (candidate && !roots.includes(candidate)) {
      roots.push(candidate);
    }
  };

  pushUnique(resolvePackageRoot(executablePath));

  try {
    const realExecutablePath = await fs.realpath(executablePath);
    const scopedPackageRoot = path.dirname(realExecutablePath);
    pushUnique(scopedPackageRoot);

    if (path.basename(scopedPackageRoot) === 'bin') {
      pushUnique(path.resolve(scopedPackageRoot, '..'));
    }
  } catch {
    // Fall back to the legacy derived package root when realpath is unavailable.
  }

  return roots;
}

async function collectInstallTextFiles(rootPath, { maxFiles = DEFAULT_INSTALL_MAX_FILES } = {}) {
  const selected = [];
  const queue = [rootPath];

  while (queue.length > 0 && selected.length < maxFiles) {
    const currentPath = queue.shift();
    const entries = await fs.readdir(currentPath, { withFileTypes: true });
    entries.sort((left, right) => left.name.localeCompare(right.name));

    for (const entry of entries) {
      const entryPath = path.join(currentPath, entry.name);

      if (entry.isDirectory()) {
        queue.push(entryPath);
        continue;
      }

      if (!entry.isFile()) {
        continue;
      }

      if (!READABLE_INSTALL_EXTENSIONS.has(path.extname(entry.name))) {
        continue;
      }

      const stat = await fs.stat(entryPath);
      if (stat.size > DEFAULT_INSTALL_MAX_FILE_BYTES) {
        continue;
      }

      selected.push(entryPath);
      if (selected.length >= maxFiles) {
        break;
      }
    }
  }

  return selected;
}

export async function defaultReadInstallText(executablePath) {
  const packageRoots = await resolvePackageRoots(executablePath);
  let lastError = null;

  for (const packageRoot of packageRoots) {
    try {
      const selectedFiles = await collectInstallTextFiles(packageRoot);
      const chunks = await Promise.all(
        selectedFiles.map((filePath) => fs.readFile(filePath, 'utf8')),
      );

      return {
        ok: true,
        text: chunks.join('\n'),
      };
    } catch (error) {
      lastError = error;
    }
  }

  return {
    ok: false,
    code: lastError?.code,
    message: lastError?.message,
  };
}

function createFailureChecks({ status, evidenceType, summaryKey, suggestionKey, details }) {
  return [
    createSummaryCheck({
      id: 'static-install.endpoint-summary',
      titleKey: 'check.staticInstall.endpoint.title',
      status,
      evidenceType,
      summaryKey,
      suggestionKey,
      details,
    }),
    createSummaryCheck({
      id: 'static-install.header-summary',
      titleKey: 'check.staticInstall.header.title',
      status,
      evidenceType,
      summaryKey,
      suggestionKey,
      details,
    }),
    createSummaryCheck({
      id: 'static-install.event-summary',
      titleKey: 'check.staticInstall.event.title',
      status,
      evidenceType,
      summaryKey,
      suggestionKey,
      details,
    }),
  ];
}

export function createStaticInstallModule({
  resolveExecutable: resolve = resolveExecutable,
  readInstallText = defaultReadInstallText,
} = {}) {
  return {
    id: 'static-install',
    titleKey: 'module.staticInstall',
    async run() {
      const executable = await resolve('claude');

      if (!executable.ok) {
        return createFailureChecks({
          status: 'skip',
          evidenceType: 'unverifiable',
          summaryKey: 'check.staticInstall.summary.skip',
          suggestionKey: 'check.staticInstall.suggestion.skip',
          details: ['install-text=unavailable'],
        });
      }

      const textResult = await readInstallText(executable.path);

      if (!textResult.ok) {
        return createFailureChecks({
          status: 'warn',
          evidenceType: 'partial',
          summaryKey: 'check.staticInstall.summary.warn',
          suggestionKey: 'check.staticInstall.suggestion.warn',
          details: [`install-text=${sanitizeErrorLabel(textResult)}`],
        });
      }

      const endpointGroups = summarizeGroupMatches(textResult.text, ENDPOINT_GROUPS);
      const headerGroups = summarizeGroupMatches(textResult.text, HEADER_GROUPS);
      const eventGroups = summarizeGroupMatches(textResult.text, EVENT_GROUPS);

      return [
        createSummaryCheck({
          id: 'static-install.endpoint-summary',
          titleKey: 'check.staticInstall.endpoint.title',
          status: endpointGroups.length ? 'pass' : 'warn',
          evidenceType: endpointGroups.length ? 'observed' : 'partial',
          summaryKey: endpointGroups.length
            ? 'check.staticInstall.endpoint.summary.pass'
            : 'check.staticInstall.endpoint.summary.warn',
          details: formatCategoryDetails(endpointGroups, 'endpoint'),
          suggestionKey: 'check.staticInstall.endpoint.suggestion.review',
        }),
        createSummaryCheck({
          id: 'static-install.header-summary',
          titleKey: 'check.staticInstall.header.title',
          status: headerGroups.length ? 'pass' : 'warn',
          evidenceType: headerGroups.length ? 'observed' : 'partial',
          summaryKey: headerGroups.length
            ? 'check.staticInstall.header.summary.pass'
            : 'check.staticInstall.header.summary.warn',
          details: formatCategoryDetails(headerGroups, 'header'),
          suggestionKey: 'check.staticInstall.header.suggestion.review',
        }),
        createSummaryCheck({
          id: 'static-install.event-summary',
          titleKey: 'check.staticInstall.event.title',
          status: eventGroups.length ? 'pass' : 'warn',
          evidenceType: eventGroups.length ? 'observed' : 'partial',
          summaryKey: eventGroups.length
            ? 'check.staticInstall.event.summary.pass'
            : 'check.staticInstall.event.summary.warn',
          details: formatCategoryDetails(eventGroups, 'event'),
          suggestionKey: 'check.staticInstall.event.suggestion.review',
        }),
      ];
    },
  };
}

export const staticInstallModule = createStaticInstallModule();
