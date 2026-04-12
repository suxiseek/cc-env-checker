import { RISK_PRIORITY, STATUS_PRIORITY } from './types.js';

function compareRisk(a, b) {
  return (RISK_PRIORITY[b.riskLevel] ?? 0) - (RISK_PRIORITY[a.riskLevel] ?? 0);
}

export function aggregateOverallRiskLevel(results) {
  if (results.some((result) => result.riskLevel === 'high')) {
    return 'high';
  }

  if (results.some((result) => result.riskLevel === 'medium')) {
    return 'medium';
  }

  if (results.some((result) => result.riskLevel === 'low')) {
    return 'low';
  }

  return 'unknown';
}

export function summarizeModule(id, checks) {
  const status = checks.reduce((current, check) => {
    return (STATUS_PRIORITY[check.status] ?? 0) > (STATUS_PRIORITY[current] ?? 0)
      ? check.status
      : current;
  }, 'pass');

  return {
    id,
    status,
    riskLevel: aggregateOverallRiskLevel(checks),
    checks,
  };
}

export function rankFindings(results) {
  return [...results]
    .filter((result) => result.riskLevel !== 'low' || result.status !== 'pass')
    .sort((left, right) => {
      const riskDiff = compareRisk(left, right);
      if (riskDiff !== 0) {
        return riskDiff;
      }

      return (STATUS_PRIORITY[right.status] ?? 0) - (STATUS_PRIORITY[left.status] ?? 0);
    });
}

export function buildRecommendedActions(findings, limit = 3) {
  return findings
    .filter((finding) => finding.suggestion)
    .slice(0, limit)
    .map((finding) => ({
      id: finding.id,
      priority: finding.riskLevel === 'high' || finding.status === 'fail'
        ? 'fix_now'
        : finding.riskLevel === 'medium' || finding.status === 'warn'
          ? 'review_soon'
          : 'optional',
      suggestion: finding.suggestion,
      ...(finding.suggestionKey ? { suggestionKey: finding.suggestionKey } : {}),
      ...(finding.messageParams ? { messageParams: finding.messageParams } : {}),
    }));
}
