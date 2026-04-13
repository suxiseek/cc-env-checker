import {
  aggregateOverallRiskLevel,
  buildCoverageMatrix,
  buildRecommendedActions,
  rankFindings,
  summarizeEvidence,
  summarizeModule,
} from './report.js';

export async function createDoctorReport({ modules, context, onProgress }) {
  const moduleReports = [];
  const allChecks = [];

  for (const module of modules) {
    onProgress?.({
      type: 'module:start',
      moduleId: module.id,
      title: module.title,
      ...(module.titleKey ? { titleKey: module.titleKey } : {}),
    });
    const checks = await module.run(context);
    const moduleSummary = summarizeModule(module.id, checks);
    moduleReports.push({
      id: module.id,
      title: module.title,
      titleKey: module.titleKey,
      ...moduleSummary,
    });
    allChecks.push(...checks);
    onProgress?.({
      type: 'module:finish',
      moduleId: module.id,
      title: module.title,
      ...(module.titleKey ? { titleKey: module.titleKey } : {}),
      riskLevel: moduleSummary.riskLevel,
      status: moduleSummary.status,
    });
  }

  const topFindings = rankFindings(allChecks).slice(0, 5);
  const highRiskCount = allChecks.filter((check) => check.riskLevel === 'high').length;
  const mediumRiskCount = allChecks.filter((check) => check.riskLevel === 'medium').length;
  const actionableCount = allChecks.filter((check) => check.status === 'warn' || check.status === 'fail').length;

  return {
    generatedAt: new Date().toISOString(),
    overallRiskLevel: aggregateOverallRiskLevel(allChecks),
    summary: {
      moduleCount: moduleReports.length,
      checkCount: allChecks.length,
      highRiskCount,
      mediumRiskCount,
      actionableCount,
    },
    modules: moduleReports,
    topFindings,
    recommendedActions: buildRecommendedActions(topFindings),
    articleModel: 'claude-code-client-risk-v1',
    evidenceSummary: summarizeEvidence(allChecks),
    coverageMatrix: buildCoverageMatrix(allChecks),
    context: {
      remote: context.remote,
      timeoutMs: context.timeoutMs,
      verbose: context.verbose,
    },
  };
}
