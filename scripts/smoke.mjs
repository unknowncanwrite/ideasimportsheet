#!/usr/bin/env node
/**
 * smoke.mjs — boots index.html in jsdom, renders every view, clicks through
 * filters and the detail drawer, and fails on any console error or exception.
 *
 * Requires jsdom (dev-only, not vendored):
 *   npm install --no-save jsdom
 * Usage: node scripts/smoke.mjs
 */
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(__dirname, '..');

let JSDOM;
try {
  ({ JSDOM } = await import('jsdom'));
} catch {
  try {
    ({ JSDOM } = await import(pathToFileURL('/tmp/smoke/node_modules/jsdom/lib/api.js').href));
  } catch {
    console.error('jsdom not installed — run: npm install --no-save jsdom');
    process.exit(2);
  }
}

const errors = [];
const html = readFileSync(resolve(ROOT, 'index.html'), 'utf8')
  // jsdom cannot fetch the Google font stylesheet in a sandbox; drop it.
  .replace(/<link[^>]*fonts\.(googleapis|gstatic)[^>]*>/g, '');

const dom = new JSDOM(html, {
  url: 'http://localhost/',
  runScripts: 'dangerously',
  resources: undefined,
  pretendToBeVisual: true,
  beforeParse(win) {
    win.matchMedia = () => ({ matches: false, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {} });
    win.requestAnimationFrame = (cb) => setTimeout(() => cb(Date.now()), 0);
    win.cancelAnimationFrame = (id) => clearTimeout(id);
    win.scrollTo = () => {};
    win.print = () => {};
    win.URL.createObjectURL = () => 'blob:mock';
    win.URL.revokeObjectURL = () => {};
    const origErr = win.console.error;
    win.console.error = (...a) => { errors.push(a.join(' ')); origErr.apply(win.console, a); };
    win.addEventListener('error', (e) => errors.push('window error: ' + (e.error?.stack || e.message)));
    win.addEventListener('unhandledrejection', (e) => errors.push('unhandled rejection: ' + e.reason));
  },
});

const { window } = dom;
const { document } = window;

// Inject the four local scripts by hand (jsdom won't fetch relative files).
for (const src of ['assets/js/data.js', 'assets/js/lib.js', 'assets/js/charts.js', 'assets/js/app.js']) {
  const el = document.createElement('script');
  el.textContent = readFileSync(resolve(ROOT, src), 'utf8');
  document.body.appendChild(el);
}
document.dispatchEvent(new window.Event('DOMContentLoaded', { bubbles: true }));
await new Promise((r) => setTimeout(r, 300));

/* ----------------------------------------------------------------- checks */
let fails = 0;
const ok = (name, cond, extra) => {
  if (cond) console.log('  ✓ ' + name);
  else { console.log('  ✗ ' + name + (extra ? '  — ' + extra : '')); fails++; }
};
const $ = (s) => document.querySelector(s);
const $$ = (s) => [...document.querySelectorAll(s)];
const click = (el) => el && el.dispatchEvent(new window.MouseEvent('click', { bubbles: true }));

console.log('\nIDEAS Import Deck — smoke test\n' + '─'.repeat(52));

ok('boots without throwing', !!$('#view'));
ok('nav rendered (7 views)', $$('.nav-item').length === 7, $$('.nav-item').length + ' found');
ok('filter bar rendered', $$('#filterbar .chip').length > 0);
ok('status chips have counts', $$('#filterbar .chip .ct').length > 0);
ok('KPI cards present', $$('.kpi').length >= 4);
ok('deck has charts', $('#view svg') != null);

const views = ['deck', 'flow', 'palette', 'partners', 'money', 'audit', 'grid'];
for (const v of views) {
  click($(`.nav-item[data-view="${v}"]`));
  await new Promise((r) => setTimeout(r, 60));
  const host = $('#view');
  const hasContent = host && host.innerHTML.length > 800;
  const hasVisual = host.querySelector('svg, table, .palette, .bar-row, .timeline-row');
  ok(`view "${v}" renders`, hasContent && !!hasVisual,
    `len=${host ? host.innerHTML.length : 0} visual=${!!hasVisual}`);
}

// grid: sorting
click($('.nav-item[data-view="grid"]'));
await new Promise((r) => setTimeout(r, 50));
const rowsBefore = $$('#view tbody tr').length;
ok('grid lists rows', rowsBefore > 100, rowsBefore + ' rows');
click($('#view th[data-sort="amount"]'));
await new Promise((r) => setTimeout(r, 50));
ok('grid sorts without error', $$('#view tbody tr').length === rowsBefore);

// drawer
const firstRow = $('#view tbody tr[data-open]');
click(firstRow);
await new Promise((r) => setTimeout(r, 50));
ok('detail drawer opens', $('#drawer').classList.contains('on'));
ok('drawer has content', $('#drawerBody').innerHTML.length > 400);
click($('#drawerX'));
await new Promise((r) => setTimeout(r, 50));
ok('drawer closes', !$('#drawer').classList.contains('on'));

// filters
const chip = $('#filterbar .chip');
const label = chip.textContent.trim();
click(chip);
await new Promise((r) => setTimeout(r, 80));
const filteredCount = $$('#view tbody tr').length;
ok('status filter narrows results', filteredCount > 0 && filteredCount <= rowsBefore, `${label} -> ${filteredCount}`);
click($('#clearF'));
await new Promise((r) => setTimeout(r, 80));
ok('clear filters restores rows', $$('#view tbody tr').length === rowsBefore);

// search
const search = $('#search');
search.value = 'coral';
search.dispatchEvent(new window.Event('input', { bubbles: true }));
await new Promise((r) => setTimeout(r, 260));
const sc = $$('#view tbody tr').length;
ok('search filters rows', sc > 0 && sc < rowsBefore, `"coral" -> ${sc}`);
search.value = '';
search.dispatchEvent(new window.Event('input', { bubbles: true }));
await new Promise((r) => setTimeout(r, 260));

// audit interactions
click($('.nav-item[data-view="audit"]'));
await new Promise((r) => setTimeout(r, 80));
ok('audit table populated', $$('#auditTbl tbody tr').length > 0);
const flagRow = $('[data-flag]');
click(flagRow);
await new Promise((r) => setTimeout(r, 60));
ok('flag drill-down works', $$('#auditTbl tbody tr').length > 0);

// keyboard shortcuts
document.dispatchEvent(new window.KeyboardEvent('keydown', { key: '3', bubbles: true }));
await new Promise((r) => setTimeout(r, 80));
ok('keyboard shortcut switches view', $('#pageTitle').textContent === 'Colour Wall', $('#pageTitle').textContent);
ok('colour wall has swatches', $$('.pal-card').length > 5, $$('.pal-card').length + ' tiles');

// palette tile filters everything
click($('.pal-card'));
await new Promise((r) => setTimeout(r, 80));
ok('palette tile applies filter', $('#filterbar select[data-sel="product"]').value !== '');

// tooltips exist on chart marks
click($('.nav-item[data-view="deck"]'));
await new Promise((r) => setTimeout(r, 80));
ok('chart marks carry tooltips', $$('#view [data-tip]').length > 5, $$('#view [data-tip]').length + ' marks');

/* ------------------------------------------------------------------ done */
const realErrors = errors.filter((e) => !/Could not load|Not implemented|css|stylesheet/i.test(e));
if (realErrors.length) {
  console.log('─'.repeat(52));
  console.log('  console errors:');
  realErrors.slice(0, 12).forEach((e) => console.log('   ! ' + String(e).slice(0, 260)));
  fails += realErrors.length;
}

console.log('─'.repeat(52));
if (fails) { console.log(`\n✗ ${fails} problem(s)\n`); process.exit(1); }
console.log('\n✓ all smoke checks passed\n');
dom.window.close();
