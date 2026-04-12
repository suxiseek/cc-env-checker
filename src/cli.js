#!/usr/bin/env node

import { cac } from 'cac';

import { buildCli } from './cli-app.js';

const cli = cac('cc-env-checker');
const app = buildCli();

function registerCommand(name, description) {
  cli
    .command(name, description)
    .option('--verbose', 'show detailed evidence and raw observations')
    .option('--json', 'print machine-readable JSON output')
    .option('--no-remote', 'disable live network probes')
    .option('--timeout <ms>', 'remote check timeout in milliseconds', {
      default: 4000,
    })
    .action(async (options) => {
      const args = [name];
      if (options.verbose) args.push('--verbose');
      if (options.json) args.push('--json');
      if (options.remote === false) args.push('--no-remote');
      if (options.timeout) args.push('--timeout', String(options.timeout));
      const exitCode = await app.run(args);
      process.exitCode = exitCode;
    });
}

registerCommand('doctor', 'run the full environment risk check');
registerCommand('network', 'run only network checks');
registerCommand('runtime', 'run only runtime checks');
registerCommand('install', 'run only installation checks');
registerCommand('config', 'run only configuration checks');
registerCommand('report', 'print the full report');

cli.help();
cli.parse();
