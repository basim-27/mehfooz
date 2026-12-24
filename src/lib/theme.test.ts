import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_THEME_ID,
  THEME_OPTIONS,
  getThemeOption,
  parseThemeId,
} from './theme';

test('parseThemeId accepts valid themes and falls back safely', () => {
  assert.equal(parseThemeId('obsidian-cyan'), 'obsidian-cyan');
  assert.equal(parseThemeId('slate-gold'), 'slate-gold');
  assert.equal(parseThemeId('nordic-emerald'), 'nordic-emerald');
  assert.equal(parseThemeId('neon-red'), DEFAULT_THEME_ID);
  assert.equal(parseThemeId(null), DEFAULT_THEME_ID);
  assert.equal(parseThemeId(undefined), DEFAULT_THEME_ID);
  assert.equal(parseThemeId(42), DEFAULT_THEME_ID);
});

test('THEME_OPTIONS exposes Obsidian Cyan, Slate Gold, and Nordic Emerald swatches', () => {
  assert.equal(THEME_OPTIONS.length, 3);
  const obsidian = getThemeOption('obsidian-cyan');
  assert.equal(obsidian.name, 'Obsidian Cyan');
  assert.equal(obsidian.swatch.canvas, '#090C12');
  assert.equal(obsidian.swatch.surface, '#111622');
  assert.equal(obsidian.swatch.accent, '#22D3EE');

  assert.equal(getThemeOption('slate-gold').name, 'Slate Gold');
  assert.equal(getThemeOption('nordic-emerald').name, 'Nordic Emerald');
});
