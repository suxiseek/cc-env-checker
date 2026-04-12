function line(text = '') {
  return `${text}\n`;
}

function formatCheck(check, verbose) {
  const prefix = `[${check.status.toUpperCase()}|${check.riskLevel.toUpperCase()}]`;
  let output = line(`${prefix} ${check.title}: ${check.summary}`);

  if (verbose) {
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

  output += line(`Overall environment risk: ${report.overallRiskLevel}`);
  output += line(`Generated at: ${report.generatedAt}`);
  output += line(
    `Modules checked: ${report.summary.moduleCount} | Checks: ${report.summary.checkCount} | High: ${report.summary.highRiskCount} | Medium: ${report.summary.mediumRiskCount}`,
  );
  output += line();

  output += line('Top findings:');
  if (report.topFindings.length) {
    for (const finding of report.topFindings.slice(0, 3)) {
      output += line(`- ${finding.title}: ${finding.summary}`);
    }
  } else {
    output += line('- No significant findings.');
  }
  output += line();

  for (const module of report.modules) {
    output += line(`${module.title} (${module.riskLevel})`);
    for (const check of module.checks) {
      output += formatCheck(check, verbose);
    }
    output += line();
  }

  if (report.recommendedActions.length) {
    output += line('Recommended actions:');
    for (const action of report.recommendedActions) {
      output += line(`- ${action.suggestion}`);
    }
  }

  return output;
}

export function renderJsonReport(report) {
  return JSON.stringify(report, null, 2);
}
