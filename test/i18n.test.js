import test from 'node:test';
import assert from 'node:assert/strict';

import { createTranslator, normalizeLocale, resolveLocale } from '../src/i18n.js';

test('normalizeLocale supports zh-CN and en families', () => {
  assert.equal(normalizeLocale('zh-TW'), 'zh-CN');
  assert.equal(normalizeLocale('en-US'), 'en');
  assert.equal(normalizeLocale('fr-FR'), null);
});

test('resolveLocale falls back to zh-CN for unsupported locales', () => {
  assert.equal(resolveLocale('fr-FR'), 'zh-CN');
});

test('createTranslator returns localized strings', () => {
  const zh = createTranslator('zh-CN');
  const en = createTranslator('en');

  assert.equal(zh.t('ui.overallRisk'), '整体环境风险');
  assert.equal(en.t('ui.overallRisk'), 'Overall environment risk');
});
