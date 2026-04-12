import { createDoctorReport } from './doctor.js';
import { defaultModules, selectModules } from './modules.js';
import { renderHumanReport, renderJsonReport } from './render.js';

function normalizeArgs(argv) {
  const flags = {
    verbose: false,
    json: false,
    remote: true,
    timeoutMs: 4000,
  };
  const positionals = [];

  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === '--verbose') {
      flags.verbose = true;
      continue;
    }
    if (arg === '--json') {
      flags.json = true;
      continue;
    }
    if (arg === '--no-remote') {
      flags.remote = false;
      continue;
    }
    if (arg === '--timeout') {
      const next = argv[index + 1];
      if (next) {
        flags.timeoutMs = Number(next);
        index += 1;
      }
      continue;
    }
    positionals.push(arg);
  }

  const command = positionals[0] ?? 'doctor';

  return { command, flags };
}

export function buildCli({
  modules = defaultModules,
  stdout = process.stdout,
  stderr = process.stderr,
} = {}) {
  return {
    async run(argv = []) {
      const { command, flags } = normalizeArgs(argv);
      const selectedModules = selectModules(
        modules,
        command === 'report' ? undefined : command,
      );

      if (!selectedModules.length) {
        stderr.write(`Unknown command: ${command}\n`);
        return 1;
      }

      const report = await createDoctorReport({
        modules: selectedModules,
        context: flags,
        onProgress(event) {
          if (flags.json) {
            return;
          }

          if (event.type === 'module:start') {
            stdout.write(`Running ${event.moduleId} checks...\n`);
          }
        },
      });

      const payload = flags.json || command === 'report'
        ? renderJsonReport(report)
        : renderHumanReport(report, flags);

      stdout.write(payload);
      if (!payload.endsWith('\n')) {
        stdout.write('\n');
      }

      return report.overallRiskLevel === 'high' ? 2 : 0;
    },
  };
}
