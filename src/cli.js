#!/usr/bin/env node

import { cac } from 'cac';

import { buildCli } from './cli-app.js';
import { createTranslator, resolveLocale } from './i18n.js';

function parseRequestedLang(argv) {
  const index = argv.indexOf('--lang');
  if (index >= 0 && argv[index + 1]) {
    return argv[index + 1];
  }
  return undefined;
}

const translator = createTranslator(resolveLocale(parseRequestedLang(process.argv.slice(2))));
const cli = cac('cc-env-checker');
const app = buildCli();

function registerCommand(name) {
  cli
    .command(name, translator.t(`cli.description.${name}`))
    .option('--verbose', translator.t('cli.option.verbose'))
    .option('--json', translator.t('cli.option.json'))
    .option('--lang <locale>', translator.t('cli.option.lang'))
    .option('--no-remote', translator.t('cli.option.noRemote'))
    .option('--timeout <ms>', translator.t('cli.option.timeout'), {
      default: 4000,
    })
    .action(async (options) => {
      const args = [name];
      if (options.verbose) args.push('--verbose');
      if (options.json) args.push('--json');
      if (options.lang) args.push('--lang', String(options.lang));
      if (options.remote === false) args.push('--no-remote');
      if (options.timeout) args.push('--timeout', String(options.timeout));
      const exitCode = await app.run(args);
      process.exitCode = exitCode;
    });
}

registerCommand('doctor');
registerCommand('network');
registerCommand('runtime');
registerCommand('install');
registerCommand('config');
registerCommand('report');

cli.help();
cli.parse();
