import { buildRecommendedActions, rankFindings, summarizeModule, aggregateOverallRiskLevel } from './report.js';

export async function createDoctorReport({ modules, context }) {
  const moduleReports = [];
  const allChecks = [];

  for (const module of modules) {
    const checks = await module.run(context);
    const moduleSummary = summarizeModule(module.id, checks);
    moduleReports.push({
      id: module.id,
      title: module.title,
      ...moduleSummary,
    });
    allChecks.push(...checks);
  }

  const topFindings = rankFindings(allChecks).slice(0, 5);

  return {
    generatedAt: new Date().toISOString(),
    overallRiskLevel: aggregateOverallRiskLevel(allChecks),
    modules: moduleReports,
    topFindings,
    recommendedActions: buildRecommendedActions(topFindings),
    context: {
      remote: context.remote,
      timeoutMs: context.timeoutMs,
      verbose: context.verbose,
    },
  };
}
