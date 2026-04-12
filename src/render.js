function line(text = '') {
  return `${text}\n`;
}

const ANSI = {
  reset: '\u001b[0m',
  red: '\u001b[31m',
  yellow: '\u001b[33m',
  green: '\u001b[32m',
  blue: '\u001b[34m',
  gray: '\u001b[90m',
  bold: '\u001b[1m',
};

function colorize(text, color) {
  return `${color}${text}${ANSI.reset}`;
}

function formatPriority(priority) {
  switch (priority) {
    case 'fix_now':
      return 'fix now';
    case 'review_soon':
      return 'review soon';
    default:
      return 'optional';
  }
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

function formatRiskLabel(riskLevel) {
  switch (riskLevel) {
    case 'high':
      return colorize(riskLevel, ANSI.red);
    case 'medium':
      return colorize(riskLevel, ANSI.yellow);
    case 'unknown':
      return colorize(riskLevel, ANSI.gray);
    default:
      return colorize(riskLevel, ANSI.green);
  }
}

function formatCheck(check, verbose) {
  const prefix = `${formatStatusSymbol(check.status)} ${check.title}`;
  let output = line(`${prefix}: ${check.summary}`);

  if (verbose) {
    output += line(`  risk: ${formatRiskLabel(check.riskLevel)}`);
    output += line(`  evidence: ${check.evidenceType}`);
    output += line(`  source: ${check.source}`);
    for (const detail of check.details) {
      output += line(`  - ${detail}`);
    }
    if (check.suggestion) {
      output += line(`  suggestion: ${check.suggestion}`);
    }
  }

  return output;
}

export function renderHumanReport(report, options = {}) {
  const verbose = Boolean(options.verbose);
  let output = '';

  output += line(`${ANSI.bold}Overall environment risk:${ANSI.reset} ${formatRiskLabel(report.overallRiskLevel)}`);
  output += line(`${colorize('Generated at:', ANSI.gray)} ${report.generatedAt}`);
  output += line(
    `Modules checked: ${report.summary.moduleCount} | Checks: ${report.summary.checkCount} | High: ${report.summary.highRiskCount} | Medium: ${report.summary.mediumRiskCount}`,
  );
  output += line();

  output += line(`${ANSI.bold}Top findings:${ANSI.reset}`);
  if (report.topFindings.length) {
    for (const finding of report.topFindings.slice(0, 3)) {
      output += line(`- ${finding.title}: ${finding.summary}`);
    }
  } else {
    output += line('- No significant findings.');
  }
  output += line();

  for (const module of report.modules) {
    output += line(`${ANSI.bold}${module.title}${ANSI.reset} (${formatRiskLabel(module.riskLevel)})`);
    for (const check of module.checks) {
      output += formatCheck(check, verbose);
    }
    output += line();
  }

  if (report.recommendedActions.length) {
    output += line(`${ANSI.bold}Recommended actions:${ANSI.reset}`);
    for (const action of report.recommendedActions) {
      output += line(`- [${formatPriority(action.priority)}] ${action.suggestion}`);
    }
  }

  return output;
}

export function renderJsonReport(report) {
  return JSON.stringify(report, null, 2);
}
