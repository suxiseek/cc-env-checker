export const RISK_LEVELS = ['low', 'medium', 'high', 'unknown'];
export const STATUSES = ['pass', 'warn', 'fail', 'skip'];
export const EVIDENCE_SOURCES = ['local', 'remote', 'mixed', 'local-file', 'runtime-env', 'static-install', 'inference'];
export const EVIDENCE_CONFIDENCE = ['observed', 'derived', 'partial', 'unverifiable'];

export const RISK_PRIORITY = {
  unknown: 0,
  low: 1,
  medium: 2,
  high: 3,
};

export const STATUS_PRIORITY = {
  pass: 0,
  skip: 1,
  warn: 2,
  fail: 3,
};
