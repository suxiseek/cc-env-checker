import { artifactsModule } from './checks/artifacts.js';
import { configModule } from './checks/config.js';
import { fingerprintModule } from './checks/fingerprint.js';
import { installModule } from './checks/install.js';
import { networkModule } from './checks/network.js';
import { runtimeModule } from './checks/runtime.js';

export const defaultModules = [
  networkModule,
  runtimeModule,
  installModule,
  configModule,
  artifactsModule,
  fingerprintModule,
];

export function selectModules(modules, targetId) {
  if (!targetId || targetId === 'doctor') {
    return modules;
  }

  return modules.filter((module) => module.id === targetId);
}
