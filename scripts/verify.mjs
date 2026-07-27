#!/usr/bin/env node
/**
 * verify.mjs — sanity checks + a printed profile of the dataset.
 * Runs lib.js (the browser data layer) under Node so the numbers shown in the
 * app are proven to be reproducible outside it.
 *
 * Usage: node scripts/verify.mjs [--json]
 */
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(__dirname, '..');

const sandbox = { console, module: { exports: {} } };
sandbox.window = sandbox;
sandbox.globalThis = sandbox;
vm.createContext(sandbox);
vm.runInContext(readFileSync(resolve(ROOT, 'assets/js/data.js'), 'utf8'), sandbox);
vm.runInContext(readFileSync(resolve(ROOT, 'assets/js/lib.js'), 'utf8'), sandbox);

const L = sandbox.IdeasLib;
const snap = sandbox.IDEAS_SNAPSHOT;
const TODAY = new Date(Date.UTC(2026, 6, 27)); // demo "today" — matches the deck
const items = L.normalise(snap, TODAY);

const uniq = (f) => [...new Set(items.map(f).filter(Boolean))];
const byStatus = {};
items.forEach((i) => { byStatus[i.status] = (byStatus[i.status] || 0) + 1; });
const flags = {};
items.forEach((i) => i.flags.forEach((f) => { flags[f] = (flags[f] || 0) + 1; }));

const impDates = items.map((i) => i.importDate).filter(Boolean).sort((a, b) => a - b);
const etaDates = items.map((i) => i.eta).filter(Boolean).sort((a, b) => a - b);

const profile = {
  rows: items.length,
  containers: uniq((i) => i.container).length,
  status: byStatus,
  totalValue: L.sum(items, (i) => i.amount),
  totalWeight: L.sum(items, (i) => i.weight),
  avgPricePerLb: L.avg(items, (i) => i.unitPrice),
  shippingLines: uniq((i) => i.line),
  forwarders: uniq((i) => i.forwarder),
  agents: uniq((i) => i.agent),
  consignees: uniq((i) => i.consignee),
  products: uniq((i) => i.product).length,
  families: uniq((i) => i.family),
  importRange: [L.fmtDate(impDates[0]), L.fmtDate(impDates.at(-1))],
  etaRange: [L.fmtDate(etaDates[0]), L.fmtDate(etaDates.at(-1))],
  flags,
};

if (process.argv.includes('--json')) {
  console.log(JSON.stringify(profile, null, 2));
} else {
  const line = (k, v) => console.log('  ' + k.padEnd(20) + v);
  console.log('\nIDEAS Import Deck — dataset profile\n' + '─'.repeat(52));
  line('rows', profile.rows);
  line('containers', profile.containers);
  line('total value', L.fmtMoney(profile.totalValue));
  line('total weight', L.fmtNum(profile.totalWeight) + ' lb');
  line('avg $/lb', '$' + profile.avgPricePerLb.toFixed(3));
  line('import range', profile.importRange.join('  →  '));
  line('ETA range', profile.etaRange.join('  →  '));
  line('products', profile.products + ' (' + profile.families.length + ' families)');
  console.log('─'.repeat(52));
  console.log('  status:   ' + Object.entries(profile.status)
    .map(([k, v]) => `${k}=${v}`).join('  '));
  console.log('  lines:    ' + profile.shippingLines.join(', '));
  console.log('  fwd:      ' + profile.forwarders.join(', '));
  console.log('  agents:   ' + profile.agents.join(', '));
  console.log('  consign:  ' + profile.consignees.join(', '));
  console.log('─'.repeat(52));
  console.log('  data-quality flags');
  Object.entries(flags).sort((a, b) => b[1] - a[1])
    .forEach(([k, v]) => line('   ' + k, v));
  console.log('');
}

/* ------------------------------------------------------------- assertions */
let failed = 0;
const check = (name, cond) => {
  if (!cond) { console.error('✗ ' + name); failed++; }
};
check('rows parsed', items.length > 100);
check('every row has a key', items.every((i) => i.key));
check('value is positive', profile.totalValue > 0);
check('weights are positive', items.every((i) => i.weight == null || i.weight > 0));
check('unit prices are sane', items.every((i) => i.unitPrice == null || (i.unitPrice > 0 && i.unitPrice < 5)));
check('statuses are known', items.every((i) => L.STATUS[i.status]));
// NOTE: `instanceof Date` is unreliable across vm realms, so duck-type instead.
const isDate = (d) => d && typeof d.getTime === 'function' && Number.isFinite(d.getTime());
check('dates resolve to Date', items.every((i) => !i.importDate || isDate(i.importDate)));
check('etas resolve to Date', items.every((i) => !i.eta || isDate(i.eta)));
check('csv export works', L.toCSV(items.slice(0, 3), [{ label: 'c', get: (i) => i.container }]).split('\n').length === 5);
check('colour swatch for every product', items.every((i) => !i.product || /^(#|hsl)/.test(i.color)));

if (failed) { console.error(`\n${failed} check(s) failed\n`); process.exit(1); }
console.log('✓ all checks passed\n');
