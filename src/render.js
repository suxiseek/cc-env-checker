function line(text = '') {
  return `${text}\n`;
}

const ANSI = {
  reset: '\u001b[0m',
  red: '\u001b[31m',
  yellow: '\u001b[33m',
  green: '\u001b[32m',
  gray: '\u001b[90m',
  bold: '\u001b[1m',
};

function colorize(text, color) {
  return `${color}${text}${ANSI.reset}`;
}

function formatGeneratedAt(timestamp, locale) {
  const date = new Date(timestamp);
  if (Number.isNaN(date.getTime())) {
    return timestamp;
  }

  return new Intl.DateTimeFormat(locale, {
    year: 'numeric',
    month: 'numeric',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  }).format(date);
}

function formatPriority(priority, t) {
  return t(`ui.priority.${priority}`);
}

function formatStatusSymbol(status) {
  switch (status) {
    case 'fail':
      return colorize('✖', ANSI.red);
    case 'warn':
      return colorize('▲', ANSI.yellow);
    case 'skip':
      return colorize('•', ANSI.gray);
    default:
      return colorize('✔', ANSI.green);
  }
}

function formatRiskLabel(riskLevel, t) {
  const label = t(`risk.${riskLevel}`);
  switch (riskLevel) {
    case 'high':
      return colorize(label, ANSI.red);
    case 'medium':
      return colorize(label, ANSI.yellow);
    case 'unknown':
      return colorize(label, ANSI.gray);
    default:
      return colorize(label, ANSI.green);
  }
}

function localizeMessage(key, fallback, params, t) {
  if (key) {
    return t(key, params);
  }
  return fallback ?? '';
}

function localizeCheck(check, t) {
  return {
    ...check,
    title: localizeMessage(check.titleKey, check.title, check.messageParams, t),
    summary: localizeMessage(check.summaryKey, check.summary, check.messageParams, t),
    suggestion: localizeMessage(check.suggestionKey, check.suggestion, check.messageParams, t),
  };
}

function localizeReport(report, t) {
  return {
    ...report,
    coverageMatrix: (report.coverageMatrix ?? []).map((row) => ({
      ...row,
      title: localizeMessage(row.titleKey ?? `coverage.${row.id}.title`, row.title, {}, t),
      state: localizeMessage(row.stateKey ?? `coverage.state.${row.state}`, row.state, {}, t),
    })),
    modules: report.modules.map((module) => ({
      ...module,
      title: localizeMessage(module.titleKey, module.title, {}, t),
      checks: module.checks.map((check) => localizeCheck(check, t)),
    })),
    topFindings: report.topFindings.map((check) => localizeCheck(check, t)),
    recommendedActions: report.recommendedActions.map((action) => ({
      ...action,
      suggestion: localizeMessage(action.suggestionKey, action.suggestion, action.messageParams, t),
    })),
  };
}

function formatSummaryEntries(entries) {
  const pairs = Object.entries(entries ?? {});
  if (!pairs.length) {
    return 'none';
  }

  return pairs.map(([label, count]) => `${label}: ${count}`).join(', ');
}

function formatCheck(check, verbose, t) {
  const prefix = `${formatStatusSymbol(check.status)} ${check.title}`;
  let output = line(`${prefix}: ${check.summary}`);

  if (verbose) {
    output += line(`  ${t('ui.detail.risk')}: ${formatRiskLabel(check.riskLevel, t)}`);
    output += line(`  ${t('ui.detail.evidence')}: ${check.evidenceType}`);
    output += line(`  ${t('ui.detail.source')}: ${check.source}`);
    for (const detail of check.details) {
      output += line(`  - ${detail}`);
    }
    if (check.suggestion) {
      output += line(`  ${t('ui.detail.suggestion')}: ${check.suggestion}`);
    }
  }

  return output;
}

export function renderHumanReport(report, options = {}) {
  const verbose = Boolean(options.verbose);
  const t = options.t ?? ((key) => key);
  const locale = options.lang ?? 'zh-CN';
  const localized = localizeReport(report, t);
  let output = '';

  output += line(`${ANSI.bold}${t('ui.overallRisk')}:${ANSI.reset} ${formatRiskLabel(localized.overallRiskLevel, t)}`);
  output += line(`${colorize(`${t('ui.generatedAt')}:`, ANSI.gray)} ${formatGeneratedAt(localized.generatedAt, locale)}`);
  output += line(t('ui.modulesChecked', localized.summary));
  output += line();

  output += line(`${ANSI.bold}${t('ui.topFindings')}:${ANSI.reset}`);
  if (localized.topFindings.length) {
    for (const finding of localized.topFindings.slice(0, 3)) {
      output += line(`- ${finding.title}: ${finding.summary}`);
    }
  } else {
    output += line(`- ${t('ui.noFindings')}`);
  }
  output += line();

  if (localized.coverageMatrix?.length) {
    output += line(`${ANSI.bold}${t('ui.coverageMatrix')}:${ANSI.reset}`);
    for (const row of localized.coverageMatrix.slice(0, 5)) {
      output += line(`- ${row.title}: ${row.state}`);
    }
    output += line();
  }

  if (localized.evidenceSummary) {
    output += line(`${ANSI.bold}${t('ui.evidenceSummary')}:${ANSI.reset}`);
    output += line(`- ${t('ui.evidenceSources')}: ${formatSummaryEntries(localized.evidenceSummary.sources)}`);
    output += line(`- ${t('ui.evidenceConfidence')}: ${formatSummaryEntries(localized.evidenceSummary.confidence)}`);
    output += line();
  }

  for (const module of localized.modules) {
    output += line(`${ANSI.bold}${module.title}${ANSI.reset} (${formatRiskLabel(module.riskLevel, t)})`);
    for (const check of module.checks) {
      output += formatCheck(check, verbose, t);
    }
    output += line();
  }

  if (localized.recommendedActions.length) {
    output += line(`${ANSI.bold}${t('ui.recommendedActions')}:${ANSI.reset}`);
    for (const action of localized.recommendedActions) {
      output += line(`- [${formatPriority(action.priority, t)}] ${action.suggestion}`);
    }
  }

  return output;
}

export function renderJsonReport(report, options = {}) {
  const t = options.t ?? ((key) => key);
  return JSON.stringify(localizeReport(report, t), null, 2);
}
