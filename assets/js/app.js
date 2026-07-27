/* ============================================================================
   app.js — IDEAS Import Deck
   Seven ways to read one shipping sheet. No build step, no dependencies.
   ==========================================================================*/
(function () {
  'use strict';

  const L = window.IdeasLib;
  const C = window.IdeasCharts;
  const $ = (s, r) => (r || document).querySelector(s);
  const $$ = (s, r) => Array.from((r || document).querySelectorAll(s));
  const esc = C.esc;

  /* ------------------------------------------------------------------ state */
  const state = {
    view: 'deck',
    all: [],
    q: '',
    status: new Set(),      // empty = all
    line: '',
    forwarder: '',
    agent: '',
    product: '',
    consignee: '',
    sort: { key: 'eta', dir: -1 },
    live: false,
    source: 'snapshot',
    capturedAt: '',
    tableMetric: 'value',
    flowMode: 'eta',
    moneyMode: 'value',
  };

  const VIEWS = [
    { id: 'deck',    label: 'Command Deck', ico: '◈', key: '1' },
    { id: 'flow',    label: 'Voyage Flow',  ico: '⇢', key: '2' },
    { id: 'palette', label: 'Colour Wall',  ico: '◐', key: '3' },
    { id: 'partners',label: 'Partners',     ico: '⚓', key: '4' },
    { id: 'money',   label: 'Money Map',    ico: '$', key: '5' },
    { id: 'audit',   label: 'Audit Radar',  ico: '⚠', key: '6' },
    { id: 'grid',    label: 'Data Grid',    ico: '▦', key: '7' },
  ];

  const SUBTITLES = {
    deck: 'Everything at a glance — volume, value and what lands next',
    flow: 'Each container as a voyage bar, from ETA to the day it cleared',
    palette: 'The catalogue rendered as the colours you actually import',
    partners: 'Carriers, forwarders and clearing agents, side by side',
    money: 'Where the money sits: price per pound, value by month and mix',
    audit: 'Rows that need a human — gaps, clashes and impossible dates',
    grid: 'The whole sheet, searchable, sortable and exportable',
  };

  /* --------------------------------------------------------------- helpers */
  function filtered() {
    const q = state.q.trim().toLowerCase();
    return state.all.filter((it) => {
      if (state.status.size && !state.status.has(it.status)) return false;
      if (state.line && it.line !== state.line) return false;
      if (state.forwarder && it.forwarder !== state.forwarder) return false;
      if (state.agent && it.agent !== state.agent) return false;
      if (state.consignee && it.consignee !== state.consignee) return false;
      if (state.product && it.family !== state.product) return false;
      if (q && !it.search.includes(q)) return false;
      return true;
    });
  }

  const statusBadge = (k) => {
    const s = L.STATUS[k] || L.STATUS.UNKNOWN;
    return `<span class="badge" style="background:${s.color}1f;color:${s.color};border-color:${s.color}44">
      <span class="sw" style="background:${s.color}"></span>${s.label}</span>`;
  };

  const swatchBox = (c) => `<span class="sw-box" style="background:${c}"></span>`;

  function monthSeries(items, getDate) {
    const m = new Map();
    items.forEach((it) => {
      const d = getDate(it);
      if (!d) return;
      const k = L.monthKey(d);
      if (!m.has(k)) m.set(k, []);
      m.get(k).push(it);
    });
    return [...m.entries()].sort((a, b) => a[0].localeCompare(b[0]));
  }

  function toast(msg) {
    let t = $('#toast');
    if (!t) {
      t = document.createElement('div');
      t.id = 'toast'; t.className = 'toast';
      document.body.appendChild(t);
    }
    t.textContent = msg;
    t.classList.add('on');
    clearTimeout(t._t);
    t._t = setTimeout(() => t.classList.remove('on'), 2600);
  }

  function download(name, text, mime) {
    const blob = new Blob([text], { type: mime || 'text/csv;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = name;
    document.body.appendChild(a); a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 400);
  }

  /* =========================================================== VIEW: DECK */
  function viewDeck(items) {
    const total = L.sum(items, (i) => i.amount);
    const weight = L.sum(items, (i) => i.weight);
    const open = items.filter((i) => i.status !== 'RECEIVED');
    const openVal = L.sum(open, (i) => i.amount);
    const avgP = L.avg(items, (i) => i.unitPrice);
    const today = L.today();

    // monthly series by import date
    const byMonth = monthSeries(items, (i) => i.importDate);
    const statusCounts = L.STATUS_ORDER
      .map((k) => ({ key: k, label: L.STATUS[k].label, color: L.STATUS[k].color, value: items.filter((i) => i.status === k).length }))
      .filter((d) => d.value);

    // arrivals stacked by status per month
    const stack = byMonth.map(([k, rows]) => ({
      label: L.monthLabel(k),
      total: rows.length,
      parts: L.STATUS_ORDER.map((s) => ({
        key: L.STATUS[s].label,
        value: rows.filter((r) => r.status === s).length,
        color: L.STATUS[s].color,
      })).filter((p) => p.value),
    }));

    const valSeries = byMonth.map(([k, rows]) => ({
      label: L.monthLabel(k),
      value: L.sum(rows, (r) => r.amount),
      extra: [['Containers', rows.length], ['Weight', L.fmtWeightShort(L.sum(rows, (r) => r.weight))]],
    }));

    const upcoming = items
      .filter((i) => i.eta && i.status !== 'RECEIVED')
      .sort((a, b) => a.eta - b.eta)
      .slice(0, 9);

    const topLines = L.rollup(items, (i) => i.line).slice(0, 6);
    const topProducts = L.rollup(items, (i) => i.family).slice(0, 7);

    const alerts = items.filter((i) => i.flags.some((f) => L.FLAG_DEFS[f].sev === 'high')).length;
    const sparkCounts = byMonth.map(([, r]) => r.length);
    const sparkVals = byMonth.map(([, r]) => L.sum(r, (x) => x.amount));

    const last = valSeries.length >= 2 ? valSeries[valSeries.length - 1].value : 0;
    const prev = valSeries.length >= 2 ? valSeries[valSeries.length - 2].value : 0;
    const delta = prev ? ((last - prev) / prev) * 100 : 0;
    const trendCls = Math.abs(delta) < 1 ? 'flat' : delta > 0 ? 'up' : 'dn';

    return `
    <div class="grid g-4">
      ${kpi('Containers tracked', L.fmtNum(items.length), `${open.length} still open`, '#5b9dff', C.spark(sparkCounts, '#5b9dff'))}
      ${kpi('Declared value', L.fmtMoneyShort(total), `${L.fmtMoneyShort(openVal)} in flight`, '#3ddc97', C.spark(sparkVals, '#3ddc97'))}
      ${kpi('Total weight', L.fmtWeightShort(weight), `avg ${L.fmtNum(weight / Math.max(1, items.filter((i) => i.weight).length))} lb / box`, '#7c5cff', '')}
      ${kpi('Avg price / lb', avgP ? '$' + avgP.toFixed(3) : '—',
        `<span class="trend ${trendCls}">${delta >= 0 ? '▲' : '▼'} ${Math.abs(delta).toFixed(0)}%</span> value vs prev month`, '#ffce4f', '')}
    </div>

    <div class="grid g-2-1" style="margin-top:16px">
      <div class="card">
        <div class="card-head">
          <div><div class="card-title">Arrivals by month</div>
          <div class="card-sub">Containers stacked by pipeline status · based on import date</div></div>
        </div>
        ${C.stackedBars({ data: stack, height: 258, fmt: (v) => Math.round(v) })}
        <div class="legend">${statusCounts.map((s) => `<div class="li"><span class="sw" style="background:${s.color}"></span>${s.label} <b style="color:var(--txt)">${s.value}</b></div>`).join('')}</div>
      </div>
      <div class="card">
        <div class="card-head"><div><div class="card-title">Pipeline</div>
        <div class="card-sub">Where every box stands today</div></div></div>
        <div style="display:grid;place-items:center">
          ${C.donut({ data: statusCounts, size: 208, centerTop: String(items.length), centerSub: 'CONTAINERS', metric: 'Containers' })}
        </div>
        <div class="legend" style="margin-top:14px">
          ${statusCounts.map((s) => `<div class="li"><span class="sw" style="background:${s.color}"></span>${s.label} <b style="color:var(--txt)">${((s.value / items.length) * 100).toFixed(0)}%</b></div>`).join('')}
        </div>
      </div>
    </div>

    <div class="grid g-2-1" style="margin-top:16px">
      <div class="card">
        <div class="card-head"><div><div class="card-title">Declared value over time</div>
        <div class="card-sub">Sum of invoice amounts per arrival month</div></div></div>
        ${C.area({ data: valSeries, height: 232, color: '#3ddc97', id: 'deckval', fmt: L.fmtMoneyShort, seriesName: 'Value' })}
      </div>
      <div class="card">
        <div class="card-head"><div><div class="card-title">Landing next</div>
        <div class="card-sub">Nearest ETAs still open</div></div></div>
        ${upcoming.length ? upcoming.map((u) => {
          const d = u.daysToEta;
          const tone = d == null ? 'var(--txt-3)' : d < 0 ? 'var(--red)' : d <= 7 ? 'var(--amber)' : 'var(--txt-2)';
          const txt = d == null ? '—' : d < 0 ? `${Math.abs(d)}d overdue` : d === 0 ? 'today' : `in ${d}d`;
          return `<div class="bar-row" data-open="${esc(u.key)}" style="cursor:pointer;border-bottom:1px solid rgba(255,255,255,.05)">
            <span class="sw-box" style="background:${u.color};margin:0"></span>
            <div style="flex:1;min-width:0">
              <div class="mono" style="font-size:11.5px">${esc(u.container || u.bl || '—')}</div>
              <div style="font-size:10.5px;color:var(--txt-3);overflow:hidden;text-overflow:ellipsis">${esc(u.product || '—')}</div>
            </div>
            <div style="text-align:right">
              <div style="font-size:11px;color:${tone};font-weight:600">${txt}</div>
              <div style="font-size:10px;color:var(--txt-3)" class="mono">${L.fmtDateShort(u.eta)}</div>
            </div>
          </div>`;
        }).join('') : '<div class="empty">Nothing open in this filter</div>'}
      </div>
    </div>

    <div class="grid g-2" style="margin-top:16px">
      <div class="card">
        <div class="card-head"><div><div class="card-title">Shipping lines by value</div>
        <div class="card-sub">Click a bar to filter the whole deck</div></div></div>
        ${barList(topLines, (r) => r.value, L.fmtMoneyShort, '#5b9dff', 'line')}
      </div>
      <div class="card">
        <div class="card-head"><div><div class="card-title">Top products</div>
        <div class="card-sub">By declared value · colour = the actual shade</div></div></div>
        ${barList(topProducts, (r) => r.value, L.fmtMoneyShort, null, 'product')}
      </div>
    </div>

    ${alerts ? `<div class="card" style="margin-top:16px;border-color:rgba(255,107,107,.3)">
      <div class="card-head"><div><div class="card-title" style="color:var(--red)">⚠ ${alerts} row${alerts > 1 ? 's' : ''} need attention</div>
      <div class="card-sub">Missing values, duplicate references or impossible dates</div></div>
      <div class="card-tools"><button class="btn sm" data-goto="audit">Open Audit Radar →</button></div></div>
    </div>` : ''}
    `;
  }

  function kpi(lab, val, sub, color, spark) {
    return `<div class="card kpi" style="--glow:${color}26">
      <div class="kpi-lab">${lab}</div>
      <div class="kpi-val">${val}</div>
      <div class="kpi-sub">${sub}</div>
      ${spark ? `<div class="kpi-spark">${spark}</div>` : ''}
    </div>`;
  }

  function barList(rows, getVal, fmt, color, filterKey) {
    if (!rows.length) return C.empty(160);
    const max = Math.max(...rows.map(getVal), 1);
    return rows.map((r) => {
      const v = getVal(r);
      const col = color || L.swatch(r.key);
      return `<div class="bar-row" ${filterKey ? `data-filter="${filterKey}" data-val="${esc(r.key)}" style="cursor:pointer"` : ''}>
        <div class="nm" title="${esc(r.key)}">${esc(r.key)}</div>
        <div class="tr"><div class="fl" style="width:${((v / max) * 100).toFixed(1)}%;background:${col}"></div></div>
        <div class="vl">${fmt(v)}</div>
        <div style="width:34px;text-align:right;font-size:10.5px;color:var(--txt-3)" class="mono">${r.count}</div>
      </div>`;
    }).join('');
  }

  /* =========================================================== VIEW: FLOW */
  function viewFlow(items) {
    const withDates = items.filter((i) => i.eta || i.importDate);
    if (!withDates.length) return C.empty(300);

    const mode = state.flowMode;
    const rows = withDates
      .map((i) => {
        const a = i.eta || i.importDate;
        const b = i.importDate || i.eta;
        const start = a < b ? a : b;
        const end = a < b ? b : a;
        return { it: i, start, end };
      })
      .sort((x, y) => (mode === 'eta' ? x.start - y.start : (y.it.amount || 0) - (x.it.amount || 0)))
      .slice(0, 60);

    const min = new Date(Math.min(...rows.map((r) => r.start.getTime())));
    const max = new Date(Math.max(...rows.map((r) => r.end.getTime())));
    const pad = 5 * L.DAY;
    const lo = new Date(min.getTime() - pad), hi = new Date(max.getTime() + pad);

    // month ticks
    const ticks = [];
    const cur = new Date(Date.UTC(lo.getUTCFullYear(), lo.getUTCMonth(), 1));
    while (cur <= hi) {
      ticks.push({ date: new Date(cur), label: L.monthLabel(L.monthKey(cur)) });
      cur.setUTCMonth(cur.getUTCMonth() + 1);
    }

    const gantt = C.gantt({
      rows: rows.map((r) => ({
        label: `${r.it.container || r.it.bl || '—'}`,
        start: r.start, end: r.end,
        color: r.it.color,
        tip: [
          ['Product', r.it.product || '—'],
          ['ETA', L.fmtDate(r.it.eta)],
          ['Import', L.fmtDate(r.it.importDate)],
          ['Dwell', r.it.dwell != null ? r.it.dwell + ' days' : '—'],
          ['Value', L.fmtMoney(r.it.amount)],
          ['Line', r.it.line || '—'],
        ],
      })),
      min: lo, max: hi, ticks, todayLine: L.today(),
    });

    // dwell distribution
    const dwells = withDates.map((i) => i.dwell).filter((d) => d != null && d >= 0 && d < 200);
    const buckets = [[0, 3], [4, 7], [8, 14], [15, 21], [22, 30], [31, 60], [61, 200]];
    const dwellData = buckets.map(([a, b]) => ({
      label: b >= 200 ? '60d+' : `${a}-${b}d`,
      total: dwells.filter((d) => d >= a && d <= b).length,
      parts: [{ key: 'Containers', value: dwells.filter((d) => d >= a && d <= b).length, color: '#7c5cff' }],
    }));
    const medDwell = L.median(dwells);

    // weekly arrival cadence
    const weekMap = new Map();
    items.forEach((i) => {
      if (!i.importDate) return;
      const d = new Date(i.importDate);
      const dow = d.getUTCDay();
      weekMap.set(dow, (weekMap.get(dow) || 0) + 1);
    });
    const DOW = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
    const dowData = DOW.map((n, i) => ({
      label: n,
      total: weekMap.get(i) || 0,
      parts: [{ key: 'Arrivals', value: weekMap.get(i) || 0, color: '#4fd8e8' }],
    }));

    return `
    <div class="card">
      <div class="card-head">
        <div><div class="card-title">Voyage bars — ETA → cleared</div>
        <div class="card-sub">Each bar spans the ETA and the recorded import date. Bar colour is the product shade; the dashed line is today. Showing ${rows.length} of ${withDates.length}.</div></div>
        <div class="card-tools">
          <div class="pill-tabs">
            <button class="${mode === 'eta' ? 'on' : ''}" data-flow="eta">By date</button>
            <button class="${mode === 'value' ? 'on' : ''}" data-flow="value">By value</button>
          </div>
        </div>
      </div>
      <div style="overflow-x:auto;max-height:60vh;overflow-y:auto">${gantt}</div>
    </div>

    <div class="grid g-2" style="margin-top:16px">
      <div class="card">
        <div class="card-head"><div><div class="card-title">Port dwell distribution</div>
        <div class="card-sub">Days between ETA and import date · median <b style="color:var(--txt)">${medDwell != null ? medDwell.toFixed(0) + ' days' : '—'}</b></div></div></div>
        ${C.stackedBars({ data: dwellData, height: 220, fmt: (v) => Math.round(v) })}
      </div>
      <div class="card">
        <div class="card-head"><div><div class="card-title">Which weekday do boxes land?</div>
        <div class="card-sub">Arrival cadence across the whole dataset</div></div></div>
        ${C.stackedBars({ data: dowData, height: 220, fmt: (v) => Math.round(v) })}
      </div>
    </div>`;
  }

  /* ======================================================== VIEW: PALETTE */
  function viewPalette(items) {
    const roll = L.rollup(items.filter((i) => i.product), (i) => i.product);
    if (!roll.length) return C.empty(300);
    const totalVal = L.sum(items, (i) => i.amount) || 1;
    const maxCount = Math.max(...roll.map((r) => r.count));

    const cards = roll.map((r) => {
      const col = r.rows[0].color;
      const txt = L.readable(col);
      const share = (r.value / totalVal) * 100;
      return `<div class="pal-card" data-filter="product" data-val="${esc(L.productFamily(r.key))}">
        <div class="pal-swatch" style="background:${col};color:${txt}">
          <span class="pct">${share.toFixed(1)}% of value</span>
        </div>
        <div class="pal-meta">
          <div class="pal-name">${esc(r.key)}</div>
          <div class="pal-stats"><span>${r.count} box${r.count > 1 ? 'es' : ''}</span><span>${L.fmtMoneyShort(r.value)}</span></div>
          <div class="pal-stats" style="margin-top:3px"><span>${r.avgPrice ? '$' + r.avgPrice.toFixed(3) + '/lb' : '—'}</span><span>${L.fmtWeightShort(r.weight)}</span></div>
        </div>
      </div>`;
    }).join('');

    // family mix donut
    const fam = L.rollup(items.filter((i) => i.family), (i) => i.family).slice(0, 10);
    const donutData = fam.map((f) => ({ label: f.key, value: f.value, color: L.swatch(f.key) }));

    // price band per family (scatter: avg price vs volume)
    const scatter = fam.map((f) => ({
      x: f.count,
      y: f.avgPrice || 0,
      r: f.value,
      color: L.swatch(f.key),
      label: f.key,
      tip: [['Containers', f.count], ['Avg $/lb', f.avgPrice ? '$' + f.avgPrice.toFixed(3) : '—'],
        ['Value', L.fmtMoney(f.value)], ['Weight', L.fmtWeightShort(f.weight)]],
    }));

    // month × family heat
    const months = [...new Set(items.filter((i) => i.importDate).map((i) => L.monthKey(i.importDate)))].sort();
    const topFam = fam.slice(0, 8).map((f) => f.key);
    const cells = [];
    topFam.forEach((fk) => months.forEach((mk) => {
      const rows = items.filter((i) => i.family === fk && i.importDate && L.monthKey(i.importDate) === mk);
      if (rows.length) cells.push({
        x: L.monthLabel(mk), y: fk, value: rows.length,
        tip: [['Containers', rows.length], ['Value', L.fmtMoney(L.sum(rows, (r) => r.amount))]],
      });
    }));

    return `
    <div class="note" style="margin-bottom:16px">
      <b>Why this view?</b> Nearly every product in the sheet is a colour name — Ash Blue, Coral Peach, Phantom Black.
      So the catalogue is rendered as the actual palette: swatch size is fixed, but the numbers underneath show how much of your money sits in each shade.
      Click any tile to filter every other view to that colour family.
    </div>

    <div class="card">
      <div class="card-head"><div><div class="card-title">The colour wall · ${roll.length} products</div>
      <div class="card-sub">Sorted by declared value</div></div></div>
      <div class="palette">${cards}</div>
    </div>

    <div class="grid g-1-2" style="margin-top:16px">
      <div class="card">
        <div class="card-head"><div><div class="card-title">Value by colour family</div>
        <div class="card-sub">Grades merged (A/B/S)</div></div></div>
        <div style="display:grid;place-items:center">
          ${C.donut({ data: donutData, size: 218, centerTop: String(fam.length), centerSub: 'FAMILIES', metric: 'Value', fmt: L.fmtMoneyShort })}
        </div>
        <div class="legend">${fam.slice(0, 8).map((f) => `<div class="li"><span class="sw" style="background:${L.swatch(f.key)}"></span>${esc(f.key)}</div>`).join('')}</div>
      </div>
      <div class="card">
        <div class="card-head"><div><div class="card-title">Volume vs price positioning</div>
        <div class="card-sub">X = containers imported · Y = average price per lb · bubble = total value</div></div></div>
        ${C.scatter({ data: scatter, height: 300, xLabel: 'Containers', yLabel: 'Avg $ / lb',
          fmtX: (v) => Math.round(v), fmtY: (v) => '$' + v.toFixed(2) })}
      </div>
    </div>

    <div class="card" style="margin-top:16px">
      <div class="card-head"><div><div class="card-title">Colour × month cadence</div>
      <div class="card-sub">How many containers of each family landed each month</div></div></div>
      <div style="overflow-x:auto">${C.heat({ xs: months.map(L.monthLabel), ys: topFam, cells, color: '124,92,255' })}</div>
    </div>`;
  }

  /* ======================================================= VIEW: PARTNERS */
  function viewPartners(items) {
    const groups = [
      { key: 'line', title: 'Shipping lines', sub: 'Ocean carrier on the bill of lading', color: '#5b9dff' },
      { key: 'forwarder', title: 'Freight forwarders', sub: 'Who booked the box', color: '#3ddc97' },
      { key: 'agent', title: 'Clearing agents', sub: 'Who cleared it at destination', color: '#ffce4f' },
    ];

    const blocks = groups.map((g) => {
      const roll = L.rollup(items, (i) => i[g.key]);
      if (!roll.length) return '';
      return `<div class="card">
        <div class="card-head"><div><div class="card-title">${g.title}</div>
        <div class="card-sub">${g.sub} · ${roll.length} partners</div></div></div>
        ${barList(roll, (r) => r.value, L.fmtMoneyShort, g.color, g.key)}
      </div>`;
    }).join('');

    // performance table: dwell + price
    const lineRoll = L.rollup(items, (i) => i.line);
    const perfRows = lineRoll.map((r) => {
      const dwells = r.rows.map((x) => x.dwell).filter((d) => d != null && d >= 0);
      const onTime = r.rows.filter((x) => x.dwell != null && x.dwell <= 7).length;
      return {
        name: r.key, count: r.count, value: r.value, weight: r.weight,
        avgPrice: r.avgPrice, medDwell: L.median(dwells),
        onTimePct: dwells.length ? (onTime / dwells.length) * 100 : null,
        open: r.open,
      };
    }).sort((a, b) => b.value - a.value);

    const scatter = lineRoll.filter((r) => r.avgPrice).map((r) => ({
      x: L.median(r.rows.map((x) => x.dwell).filter((d) => d != null && d >= 0)) || 0,
      y: r.avgPrice,
      r: r.value,
      color: '#5b9dff',
      label: r.key,
      tip: [['Containers', r.count], ['Median dwell', (L.median(r.rows.map((x) => x.dwell).filter((d) => d != null && d >= 0)) || 0).toFixed(0) + 'd'],
        ['Avg $/lb', '$' + r.avgPrice.toFixed(3)], ['Value', L.fmtMoney(r.value)]],
    }));

    // forwarder × line matrix
    const fwds = [...new Set(items.map((i) => i.forwarder).filter(Boolean))];
    const lines = [...new Set(items.map((i) => i.line).filter(Boolean))];
    const cells = [];
    fwds.forEach((f) => lines.forEach((l) => {
      const rows = items.filter((i) => i.forwarder === f && i.line === l);
      if (rows.length) cells.push({
        x: l, y: f, value: rows.length,
        tip: [['Containers', rows.length], ['Value', L.fmtMoney(L.sum(rows, (r) => r.amount))]],
      });
    }));

    return `
    <div class="grid g-3">${blocks}</div>

    <div class="card" style="margin-top:16px">
      <div class="card-head"><div><div class="card-title">Carrier scorecard</div>
      <div class="card-sub">Median dwell = typical days from ETA to clearance. "Quick" = cleared within 7 days.</div></div></div>
      <div class="tbl-wrap" style="max-height:none">
        <table class="tbl">
          <thead><tr>
            <th>Shipping line</th><th class="num">Boxes</th><th class="num">Open</th>
            <th class="num">Value</th><th class="num">Weight</th><th class="num">Avg $/lb</th>
            <th class="num">Median dwell</th><th style="min-width:130px">Quick clearance</th>
          </tr></thead>
          <tbody>${perfRows.map((r) => `<tr data-filter="line" data-val="${esc(r.name)}">
            <td><b>${esc(r.name)}</b></td>
            <td class="num">${r.count}</td>
            <td class="num" style="color:${r.open ? 'var(--amber)' : 'var(--txt-3)'}">${r.open || '—'}</td>
            <td class="num">${L.fmtMoney(r.value)}</td>
            <td class="num">${L.fmtWeightShort(r.weight)}</td>
            <td class="num">${r.avgPrice ? '$' + r.avgPrice.toFixed(3) : '—'}</td>
            <td class="num">${r.medDwell != null ? r.medDwell.toFixed(0) + 'd' : '—'}</td>
            <td>${r.onTimePct == null ? '<span class="muted">—</span>' : `
              <div style="display:flex;align-items:center;gap:8px">
                <div style="flex:1;height:6px;background:rgba(255,255,255,.07);border-radius:3px;overflow:hidden">
                  <div style="width:${r.onTimePct.toFixed(0)}%;height:100%;background:${r.onTimePct > 66 ? 'var(--green)' : r.onTimePct > 33 ? 'var(--amber)' : 'var(--red)'}"></div>
                </div>
                <span class="mono" style="font-size:10.5px">${r.onTimePct.toFixed(0)}%</span>
              </div>`}</td>
          </tr>`).join('')}</tbody>
        </table>
      </div>
    </div>

    <div class="grid g-2" style="margin-top:16px">
      <div class="card">
        <div class="card-head"><div><div class="card-title">Speed vs price</div>
        <div class="card-sub">X = median dwell days · Y = average $/lb · bubble = total value</div></div></div>
        ${C.scatter({ data: scatter, height: 300, xLabel: 'Median dwell (days)', yLabel: 'Avg $ / lb',
          fmtX: (v) => v.toFixed(0) + 'd', fmtY: (v) => '$' + v.toFixed(2) })}
      </div>
      <div class="card">
        <div class="card-head"><div><div class="card-title">Forwarder × carrier matrix</div>
        <div class="card-sub">Who books with whom, by container count</div></div></div>
        <div style="overflow-x:auto">${C.heat({ xs: lines, ys: fwds, cells, color: '61,220,151', padL: 120 })}</div>
      </div>
    </div>`;
  }

  /* ========================================================== VIEW: MONEY */
  function viewMoney(items) {
    const priced = items.filter((i) => i.unitPrice != null);
    const total = L.sum(items, (i) => i.amount);
    const weight = L.sum(items, (i) => i.weight);
    const blended = weight ? total / weight : null;

    // price histogram
    const prices = priced.map((i) => i.unitPrice);
    const pmin = Math.min(...prices), pmax = Math.max(...prices);
    const nB = 12, w = (pmax - pmin) / nB || 1;
    const hist = Array.from({ length: nB }, (_, k) => {
      const a = pmin + k * w, b = a + w;
      const rows = priced.filter((i) => i.unitPrice >= a && (k === nB - 1 ? i.unitPrice <= b : i.unitPrice < b));
      return {
        label: '$' + a.toFixed(2),
        total: rows.length,
        parts: [{ key: `$${a.toFixed(3)}–$${b.toFixed(3)}`, value: rows.length, color: '#3ddc97' }],
      };
    });

    // value by month (dual: value + weight)
    const byMonth = monthSeries(items, (i) => i.importDate);
    const monthStack = byMonth.map(([k, rows]) => {
      const parts = L.rollup(rows, (r) => r.family).slice(0, 6)
        .map((f) => ({ key: f.key, value: f.value, color: L.swatch(f.key) }));
      return { label: L.monthLabel(k), total: L.sum(rows, (r) => r.amount), parts };
    });

    // cheapest / priciest
    const sorted = priced.slice().sort((a, b) => a.unitPrice - b.unitPrice);
    const cheap = sorted.slice(0, 6), rich = sorted.slice(-6).reverse();

    // per-family price spread
    const fam = L.rollup(priced, (i) => i.family).filter((f) => f.count >= 2).slice(0, 12);
    const spread = fam.map((f) => {
      const ps = f.rows.map((r) => r.unitPrice).filter(Number.isFinite).sort((a, b) => a - b);
      return { key: f.key, min: ps[0], max: ps[ps.length - 1], med: L.median(ps), count: f.count, color: L.swatch(f.key) };
    }).sort((a, b) => b.med - a.med);
    const spreadMax = Math.max(...spread.map((s) => s.max), 0.01);

    const monthCells = [];
    const months = [...new Set(items.filter((i) => i.importDate).map((i) => L.monthKey(i.importDate)))].sort();
    const consignees = [...new Set(items.map((i) => i.consignee).filter(Boolean))];
    consignees.forEach((c) => months.forEach((mk) => {
      const rows = items.filter((i) => i.consignee === c && i.importDate && L.monthKey(i.importDate) === mk);
      if (rows.length) monthCells.push({
        x: L.monthLabel(mk), y: c, value: Math.round(L.sum(rows, (r) => r.amount) / 1000),
        tip: [['Value', L.fmtMoney(L.sum(rows, (r) => r.amount))], ['Containers', rows.length]],
      });
    }));

    return `
    <div class="grid g-4">
      ${kpi('Declared total', L.fmtMoney(total), `${items.filter((i) => i.amount != null).length} of ${items.length} rows priced`, '#3ddc97', '')}
      ${kpi('Blended cost', blended ? '$' + blended.toFixed(3) + '/lb' : '—', 'total value ÷ total weight', '#5b9dff', '')}
      ${kpi('Price range', priced.length ? `$${pmin.toFixed(2)}–$${pmax.toFixed(2)}` : '—', `spread of ${priced.length} priced rows`, '#ffce4f', '')}
      ${kpi('Median box', L.fmtMoney(L.median(items.map((i) => i.amount))), 'typical invoice amount', '#7c5cff', '')}
    </div>

    <div class="card" style="margin-top:16px">
      <div class="card-head"><div><div class="card-title">Monthly spend, split by colour family</div>
      <div class="card-sub">Each segment is a product family; height is declared invoice value</div></div></div>
      ${C.stackedBars({ data: monthStack, height: 280, fmt: L.fmtMoneyShort })}
    </div>

    <div class="grid g-2" style="margin-top:16px">
      <div class="card">
        <div class="card-head"><div><div class="card-title">Price-per-pound distribution</div>
        <div class="card-sub">Where your unit economics cluster</div></div></div>
        ${C.stackedBars({ data: hist, height: 240, fmt: (v) => Math.round(v) })}
      </div>
      <div class="card">
        <div class="card-head"><div><div class="card-title">Price spread by family</div>
        <div class="card-sub">Bar spans cheapest → dearest; tick marks the median</div></div></div>
        ${spread.length ? spread.map((s) => {
          const a = (s.min / spreadMax) * 100, b = (s.max / spreadMax) * 100;
          const m = (s.med / spreadMax) * 100;
          return `<div class="bar-row">
            <div class="nm" title="${esc(s.key)}">${esc(s.key)}</div>
            <div class="tr" style="position:relative">
              <div style="position:absolute;left:${a.toFixed(1)}%;width:${Math.max(1.2, b - a).toFixed(1)}%;top:5px;height:10px;background:${s.color};border-radius:5px;opacity:.7"></div>
              <div style="position:absolute;left:${m.toFixed(1)}%;top:2px;width:2px;height:16px;background:#fff;opacity:.85"></div>
            </div>
            <div class="vl">$${s.med.toFixed(3)}</div>
          </div>`;
        }).join('') : C.empty(200)}
      </div>
    </div>

    <div class="grid g-2" style="margin-top:16px">
      <div class="card">
        <div class="card-head"><div><div class="card-title">Best unit prices</div>
        <div class="card-sub">Lowest $/lb landed</div></div></div>
        ${miniList(cheap, 'var(--green)')}
      </div>
      <div class="card">
        <div class="card-head"><div><div class="card-title">Most expensive</div>
        <div class="card-sub">Highest $/lb landed</div></div></div>
        ${miniList(rich, 'var(--red)')}
      </div>
    </div>

    ${consignees.length > 1 ? `<div class="card" style="margin-top:16px">
      <div class="card-head"><div><div class="card-title">Spend by consignee per month</div>
      <div class="card-sub">Values in $ thousands</div></div></div>
      <div style="overflow-x:auto">${C.heat({ xs: months.map(L.monthLabel), ys: consignees, cells: monthCells, color: '61,220,151', padL: 130, cellFmt: (v) => v + 'k' })}</div>
    </div>` : ''}`;
  }

  function miniList(rows, color) {
    if (!rows.length) return C.empty(150);
    return rows.map((r) => `<div class="bar-row" data-open="${esc(r.key)}" style="cursor:pointer;border-bottom:1px solid rgba(255,255,255,.05)">
      <span class="sw-box" style="background:${r.color};margin:0"></span>
      <div style="flex:1;min-width:0">
        <div style="font-size:12px">${esc(r.product || '—')}</div>
        <div class="mono" style="font-size:10.5px;color:var(--txt-3)">${esc(r.container || r.bl || '—')} · ${esc(r.line || '—')}</div>
      </div>
      <div style="text-align:right">
        <div class="mono" style="font-size:12px;color:${color};font-weight:700">$${r.unitPrice.toFixed(3)}</div>
        <div class="mono" style="font-size:10px;color:var(--txt-3)">${L.fmtMoney(r.amount)}</div>
      </div>
    </div>`).join('');
  }

  /* ========================================================== VIEW: AUDIT */
  function viewAudit(items) {
    const counts = {};
    items.forEach((i) => i.flags.forEach((f) => { counts[f] = (counts[f] || 0) + 1; }));
    const flagged = items.filter((i) => i.flags.length);
    const clean = items.length - flagged.length;
    const highRows = items.filter((i) => i.flags.some((f) => L.FLAG_DEFS[f].sev === 'high'));

    const order = Object.keys(L.FLAG_DEFS)
      .filter((k) => counts[k])
      .sort((a, b) => {
        const sev = { high: 0, warn: 1, info: 2 };
        return sev[L.FLAG_DEFS[a].sev] - sev[L.FLAG_DEFS[b].sev] || counts[b] - counts[a];
      });

    const missingVal = items.filter((i) => i.amount == null);
    const missingValWeight = L.sum(missingVal, (i) => i.weight);
    const avgP = L.avg(items, (i) => i.unitPrice) || 0;
    const blindSpot = missingValWeight * avgP;

    const score = Math.round((clean / Math.max(1, items.length)) * 100);
    const scoreColor = score > 75 ? 'var(--green)' : score > 45 ? 'var(--amber)' : 'var(--red)';

    return `
    <div class="grid g-4">
      ${kpi('Completeness', score + '%', `${clean} of ${items.length} rows fully clean`, score > 60 ? '#3ddc97' : '#ffce4f', '')}
      ${kpi('Critical rows', String(highRows.length), 'duplicates, no value, impossible dates', '#ff6b6b', '')}
      ${kpi('Unpriced weight', L.fmtWeightShort(missingValWeight), `≈ ${L.fmtMoneyShort(blindSpot)} not in your totals`, '#ffce4f', '')}
      ${kpi('Ambiguous dates', String(counts.AMBIG_DATE || 0), 'DD-MM vs MM-DD in the same column', '#7c5cff', '')}
    </div>

    <div class="note" style="margin-top:16px">
      <b>How this works.</b> The sheet mixes real dates with text dates, so <code style="font-family:var(--mono)">07-03-2026</code> could be 7 March or 3 July.
      The app reads the whole column and picks the reading that keeps your chronological order intact, then flags every row where it had to make that judgement call.
      Fix them at source and the flag disappears on the next refresh.
    </div>

    <div class="grid g-1-2" style="margin-top:16px">
      <div class="card">
        <div class="card-head"><div><div class="card-title">Issue breakdown</div>
        <div class="card-sub">Click to isolate those rows below</div></div></div>
        ${order.map((k) => {
          const d = L.FLAG_DEFS[k];
          const pct = (counts[k] / items.length) * 100;
          const col = d.sev === 'high' ? 'var(--red)' : d.sev === 'warn' ? 'var(--amber)' : 'var(--accent)';
          return `<div class="bar-row" data-flag="${k}" style="cursor:pointer">
            <div class="nm" title="${esc(d.label)}" style="width:150px;flex:0 0 150px">${esc(d.label)}</div>
            <div class="tr"><div class="fl" style="width:${pct.toFixed(1)}%;background:${col}"></div></div>
            <div class="vl">${counts[k]}</div>
          </div>`;
        }).join('') || '<div class="empty">No issues found 🎉</div>'}
        <div style="margin-top:16px;padding-top:14px;border-top:1px solid var(--line);display:flex;align-items:center;gap:14px">
          <div style="width:58px;height:58px;border-radius:50%;display:grid;place-items:center;background:conic-gradient(${scoreColor} ${score * 3.6}deg, rgba(255,255,255,.07) 0);flex:0 0 58px">
            <div style="width:44px;height:44px;border-radius:50%;background:var(--panel-solid);display:grid;place-items:center;font-weight:800;font-size:13px">${score}%</div>
          </div>
          <div style="font-size:11.5px;color:var(--txt-2);line-height:1.5">
            <b style="color:var(--txt)">Sheet health</b><br>${clean} clean · ${flagged.length} flagged
          </div>
        </div>
      </div>

      <div class="card">
        <div class="card-head">
          <div><div class="card-title">Rows needing attention <span id="auditCount" class="muted" style="font-weight:400"></span></div>
          <div class="card-sub">Sorted worst-first · click a row for the full record</div></div>
          <div class="card-tools">
            <button class="btn sm" id="auditAll">Show all</button>
            <button class="btn sm" id="auditExport">Export CSV</button>
          </div>
        </div>
        <div class="tbl-wrap" id="auditTbl"></div>
      </div>
    </div>`;
  }

  function renderAuditRows(items, only) {
    const sev = { high: 0, warn: 1, info: 2 };
    let rows = items.filter((i) => i.flags.length);
    if (only) rows = rows.filter((i) => i.flags.includes(only));
    rows = rows.slice().sort((a, b) => {
      const sa = Math.min(...a.flags.map((f) => sev[L.FLAG_DEFS[f].sev]));
      const sb = Math.min(...b.flags.map((f) => sev[L.FLAG_DEFS[f].sev]));
      return sa - sb || b.flags.length - a.flags.length;
    });
    const el = $('#auditTbl');
    const cnt = $('#auditCount');
    if (cnt) cnt.textContent = `(${rows.length}${only ? ' · ' + L.FLAG_DEFS[only].label : ''})`;
    if (!el) return;
    if (!rows.length) { el.innerHTML = '<div class="empty"><div class="big">✓</div>Nothing flagged here</div>'; return; }
    el.innerHTML = `<table class="tbl"><thead><tr>
      <th>Container</th><th>Product</th><th>ETA</th><th class="num">Value</th><th>Issues</th>
    </tr></thead><tbody>${rows.map((r) => `<tr data-open="${esc(r.key)}">
      <td class="mono">${esc(r.container || r.bl || '—')}</td>
      <td>${r.product ? swatchBox(r.color) + esc(r.product) : '<span class="muted">—</span>'}</td>
      <td class="mono">${L.fmtDateShort(r.eta)}</td>
      <td class="num">${r.amount == null ? '<span class="muted">—</span>' : L.fmtMoney(r.amount)}</td>
      <td>${r.flags.map((f) => `<span class="flagchip ${L.FLAG_DEFS[f].sev}">${esc(L.FLAG_DEFS[f].label)}</span>`).join('')}</td>
    </tr>`).join('')}</tbody></table>`;
  }

  /* =========================================================== VIEW: GRID */
  const COLS = [
    { k: 'container', l: 'Container', get: (r) => r.container, cls: 'mono' },
    { k: 'product', l: 'Product', get: (r) => r.product, html: (r) => (r.product ? swatchBox(r.color) + esc(r.product) : '<span class="muted">—</span>') },
    { k: 'status', l: 'Status', get: (r) => r.status, html: (r) => statusBadge(r.status) },
    { k: 'eta', l: 'ETA', get: (r) => (r.eta ? r.eta.getTime() : -1), html: (r) => `<span class="mono">${L.fmtDateShort(r.eta)}</span>` },
    { k: 'importDate', l: 'Imported', get: (r) => (r.importDate ? r.importDate.getTime() : -1), html: (r) => `<span class="mono">${L.fmtDateShort(r.importDate)}</span>` },
    { k: 'line', l: 'Line', get: (r) => r.line },
    { k: 'forwarder', l: 'Forwarder', get: (r) => r.forwarder },
    { k: 'agent', l: 'Agent', get: (r) => r.agent },
    { k: 'weight', l: 'Weight lb', get: (r) => r.weight, cls: 'num', html: (r) => L.fmtNum(r.weight) },
    { k: 'unitPrice', l: '$/lb', get: (r) => r.unitPrice, cls: 'num', html: (r) => (r.unitPrice ? '$' + r.unitPrice.toFixed(3) : '—') },
    { k: 'amount', l: 'Amount', get: (r) => r.amount, cls: 'num', html: (r) => (r.amount == null ? '<span class="muted">—</span>' : L.fmtMoney(r.amount)) },
    { k: 'invoice', l: 'Invoice', get: (r) => r.invoice, cls: 'mono' },
    { k: 'bl', l: 'BL / Booking', get: (r) => r.bl, cls: 'mono' },
  ];

  function viewGrid(items) {
    const s = state.sort;
    const sorted = items.slice().sort((a, b) => {
      const col = COLS.find((c) => c.k === s.key) || COLS[0];
      let x = col.get(a), y = col.get(b);
      if (x == null) x = typeof y === 'number' ? -Infinity : '';
      if (y == null) y = typeof x === 'number' ? -Infinity : '';
      if (typeof x === 'number' && typeof y === 'number') return (x - y) * s.dir;
      return String(x).localeCompare(String(y)) * s.dir;
    });

    const totV = L.sum(sorted, (i) => i.amount);
    const totW = L.sum(sorted, (i) => i.weight);

    return `<div class="card">
      <div class="card-head">
        <div><div class="card-title">${sorted.length} container${sorted.length === 1 ? '' : 's'}</div>
        <div class="card-sub">${L.fmtMoney(totV)} declared · ${L.fmtNum(totW)} lb · click any row to open the full record</div></div>
        <div class="card-tools">
          <button class="btn sm" id="expCsv">⤓ CSV</button>
          <button class="btn sm" id="expJson">⤓ JSON</button>
          <button class="btn sm" id="printBtn">⎙ Print</button>
        </div>
      </div>
      <div class="tbl-wrap">
        <table class="tbl">
          <thead><tr>${COLS.map((c) => `<th data-sort="${c.k}" class="${c.cls === 'num' ? 'num' : ''}">${c.l}${s.key === c.k ? `<span class="arrow">${s.dir > 0 ? '▲' : '▼'}</span>` : ''}</th>`).join('')}</tr></thead>
          <tbody>${sorted.map((r) => `<tr data-open="${esc(r.key)}">
            ${COLS.map((c) => `<td class="${c.cls || ''}">${c.html ? c.html(r) : esc(c.get(r) || '—')}</td>`).join('')}
          </tr>`).join('')}</tbody>
        </table>
      </div>
    </div>`;
  }

  /* --------------------------------------------------------------- drawer */
  function openDrawer(key) {
    const it = state.all.find((x) => x.key === key);
    if (!it) return;
    const rel = state.all.filter((x) => x.key !== it.key && (
      (it.bl && x.bl === it.bl) || (it.family && x.family === it.family)
    )).slice(0, 6);

    $('#drawerHead').innerHTML = `
      <div style="display:flex;align-items:flex-start;gap:12px">
        <div style="width:42px;height:42px;border-radius:11px;background:${it.color};flex:0 0 42px;border:1px solid rgba(255,255,255,.2)"></div>
        <div style="flex:1;min-width:0">
          <div style="font-size:16px;font-weight:800;letter-spacing:-.3px" class="mono">${esc(it.container || '—')}</div>
          <div style="font-size:12px;color:var(--txt-2);margin-top:2px">${esc(it.product || 'Unspecified product')}</div>
          <div style="margin-top:8px">${statusBadge(it.status)}</div>
        </div>
        <button class="x-btn" id="drawerX">×</button>
      </div>`;

    const row = (k, v) => `<dt>${k}</dt><dd>${v}</dd>`;
    $('#drawerBody').innerHTML = `
      <div class="sec-t">Shipment</div>
      <dl class="dl">
        ${row('BL / Booking', `<span class="mono">${esc(it.bl || '—')}</span>`)}
        ${row('Invoice', `<span class="mono">${esc(it.invoice || '—')}</span>`)}
        ${row('Sheet row', it.sno ? '#' + esc(it.sno) : '<span class="muted">unnumbered</span>')}
        ${row('Consignee', esc(it.consignee || '—'))}
        ${row('BL status', esc(it.blStatus || '—'))}
      </dl>

      <div class="sec-t">Route</div>
      <dl class="dl">
        ${row('Shipping line', esc(it.line || '—'))}
        ${row('Forwarder', esc(it.forwarder || '—'))}
        ${row('Clearing agent', esc(it.agent || '—'))}
        ${row('ETA', L.fmtDate(it.eta) + (it.etaAmbiguous ? ' <span class="flagchip info">read as ' + esc(it.etaRaw) + '</span>' : ''))}
        ${row('Import date', L.fmtDate(it.importDate) + (it.importAmbiguous ? ' <span class="flagchip info">read as ' + esc(it.importRaw) + '</span>' : ''))}
        ${row('Port dwell', it.dwell != null ? `<b>${it.dwell}</b> days` : '—')}
      </dl>

      <div class="sec-t">Commercials</div>
      <dl class="dl">
        ${row('Weight', it.weight != null ? L.fmtNum(it.weight) + ' lb' : '—')}
        ${row('Quantity', it.qty != null ? L.fmtNum(it.qty) : '—')}
        ${row('Price / lb', it.unitPrice != null ? '$' + it.unitPrice.toFixed(3) : '—')}
        ${row('Invoice amount', it.amount != null ? `<b>${L.fmtMoney(it.amount, 2)}</b>${it.amountDerived ? ' <span class="flagchip info">computed</span>' : ''}` : '—')}
      </dl>

      ${it.remarks ? `<div class="sec-t">Remarks</div><div style="font-size:12.5px;color:var(--txt-2);line-height:1.6">${esc(it.remarks)}</div>` : ''}

      ${it.flags.length ? `<div class="sec-t">Flags</div><div>${it.flags.map((f) => `<span class="flagchip ${L.FLAG_DEFS[f].sev}">${esc(L.FLAG_DEFS[f].label)}</span>`).join('')}</div>` : ''}

      ${rel.length ? `<div class="sec-t">Related containers</div>
        ${rel.map((r) => `<div class="bar-row" data-open="${esc(r.key)}" style="cursor:pointer;border-bottom:1px solid rgba(255,255,255,.05)">
          <span class="sw-box" style="background:${r.color};margin:0"></span>
          <div style="flex:1;min-width:0">
            <div class="mono" style="font-size:11.5px">${esc(r.container || '—')}</div>
            <div style="font-size:10.5px;color:var(--txt-3)">${esc(r.product || '—')} · ${L.fmtDateShort(r.eta)}</div>
          </div>
          <div class="mono" style="font-size:11px;color:var(--txt-2)">${L.fmtMoneyShort(r.amount)}</div>
        </div>`).join('')}` : ''}
    `;

    $('#drawer').classList.add('on');
    $('#scrim').classList.add('on');
  }

  function closeDrawer() {
    $('#drawer').classList.remove('on');
    $('#scrim').classList.remove('on');
  }

  /* ------------------------------------------------------------- renderers */
  function renderFilters() {
    const items = state.all;
    const counts = {};
    L.STATUS_ORDER.forEach((k) => { counts[k] = items.filter((i) => i.status === k).length; });

    // `field` lets a filter key read a different property than its own name —
    // the "Colour" filter matches on `family` (grades merged) while the state
    // key stays `product`, which is what the palette tiles and bar lists set.
    const opts = (key, label, field) => {
      const f = field || key;
      const vals = [...new Set(items.map((i) => i[f]).filter(Boolean))].sort();
      if (!vals.length) return '';
      return `<select class="sel" data-sel="${key}">
        <option value="">${label} — all</option>
        ${vals.map((v) => `<option value="${esc(v)}" ${state[key] === v ? 'selected' : ''}>${esc(v)}</option>`).join('')}
      </select>`;
    };

    const active = state.status.size || state.line || state.forwarder || state.agent || state.product || state.consignee || state.q;

    $('#filterbar').innerHTML = `
      <span class="filter-lab">Status</span>
      ${L.STATUS_ORDER.filter((k) => counts[k]).map((k) => {
        const s = L.STATUS[k];
        return `<span class="chip ${state.status.has(k) ? 'on' : ''}" data-status="${k}">
          <span class="sw" style="background:${s.color}"></span>${s.label}<span class="ct">${counts[k]}</span></span>`;
      }).join('')}
      <span class="filter-sep"></span>
      ${opts('line', 'Line')}
      ${opts('forwarder', 'Forwarder')}
      ${opts('agent', 'Agent')}
      ${opts('product', 'Colour', 'family')}
      ${opts('consignee', 'Consignee')}
      ${active ? '<button class="btn sm" id="clearF" style="margin-left:auto">✕ Clear filters</button>' : ''}
    `;
  }

  function render() {
    const items = filtered();
    const v = VIEWS.find((x) => x.id === state.view);
    $('#pageTitle').textContent = v.label;
    $('#pageSub').textContent = SUBTITLES[state.view];
    $$('.nav-item').forEach((n) => n.classList.toggle('active', n.dataset.view === state.view));

    const host = $('#view');
    if (!items.length) {
      host.innerHTML = `<div class="empty"><div class="big">◌</div>
        <div>No containers match these filters.</div>
        <button class="btn sm" id="clearF2" style="margin-top:14px">Clear filters</button></div>`;
    } else {
      switch (state.view) {
        case 'deck': host.innerHTML = viewDeck(items); break;
        case 'flow': host.innerHTML = viewFlow(items); break;
        case 'palette': host.innerHTML = viewPalette(items); break;
        case 'partners': host.innerHTML = viewPartners(items); break;
        case 'money': host.innerHTML = viewMoney(items); break;
        case 'audit': host.innerHTML = viewAudit(items); renderAuditRows(items, null); break;
        case 'grid': host.innerHTML = viewGrid(items); break;
      }
    }
    renderFilters();
    $('#count').textContent = `${items.length} / ${state.all.length}`;
  }

  /* ----------------------------------------------------------------- tips */
  function initTips() {
    const tip = document.createElement('div');
    tip.id = 'tip';
    document.body.appendChild(tip);
    let raf = null;
    document.addEventListener('mousemove', (e) => {
      const t = e.target.closest ? e.target.closest('[data-tip]') : null;
      if (!t) { tip.style.opacity = 0; return; }
      if (raf) cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        let d;
        try { d = JSON.parse(t.getAttribute('data-tip')); } catch (err) { return; }
        tip.innerHTML = `<div class="t-h">${esc(d.h)}</div>` +
          (d.r || []).map((r) => `<div class="t-r"><span>${esc(r[0])}</span><span>${esc(r[1])}</span></div>`).join('');
        const pad = 14;
        const w = tip.offsetWidth, h = tip.offsetHeight;
        let x = e.clientX + pad, y = e.clientY + pad;
        if (x + w > innerWidth - 8) x = e.clientX - w - pad;
        if (y + h > innerHeight - 8) y = e.clientY - h - pad;
        tip.style.left = x + 'px';
        tip.style.top = y + 'px';
        tip.style.opacity = 1;
      });
    });
    document.addEventListener('mouseleave', () => { tip.style.opacity = 0; });
    document.addEventListener('scroll', () => { tip.style.opacity = 0; }, true);
  }

  /* ---------------------------------------------------------------- events */
  function initEvents() {
    document.addEventListener('click', (e) => {
      const el = (s) => e.target.closest(s);

      const nav = el('[data-view]');
      if (nav) { state.view = nav.dataset.view; render(); $('.sidebar').classList.remove('open'); window.scrollTo({ top: 0 }); return; }

      const goto = el('[data-goto]');
      if (goto) { state.view = goto.dataset.goto; render(); window.scrollTo({ top: 0 }); return; }

      const st = el('[data-status]');
      if (st) {
        const k = st.dataset.status;
        state.status.has(k) ? state.status.delete(k) : state.status.add(k);
        render(); return;
      }

      const f = el('[data-filter]');
      if (f) {
        const k = f.dataset.filter, v = f.dataset.val;
        state[k] = state[k] === v ? '' : v;
        render();
        toast(state[k] ? `Filtered to ${v}` : 'Filter cleared');
        return;
      }

      const flag = el('[data-flag]');
      if (flag) { renderAuditRows(filtered(), flag.dataset.flag); return; }

      const open = el('[data-open]');
      if (open) { openDrawer(open.dataset.open); return; }

      const th = el('th[data-sort]');
      if (th) {
        const k = th.dataset.sort;
        if (state.sort.key === k) state.sort.dir *= -1;
        else state.sort = { key: k, dir: k === 'container' || k === 'product' ? 1 : -1 };
        render(); return;
      }

      const flow = el('[data-flow]');
      if (flow) { state.flowMode = flow.dataset.flow; render(); return; }

      if (el('#clearF') || el('#clearF2')) {
        state.status.clear();
        state.line = state.forwarder = state.agent = state.product = state.consignee = '';
        state.q = ''; $('#search').value = '';
        render(); return;
      }
      if (el('#auditAll')) { renderAuditRows(filtered(), null); return; }
      if (el('#auditExport')) { exportCsv(filtered().filter((i) => i.flags.length), 'ideas-audit'); return; }
      if (el('#expCsv')) { exportCsv(filtered(), 'ideas-containers'); return; }
      if (el('#expJson')) {
        download('ideas-containers.json', JSON.stringify(filtered().map(serialise), null, 2), 'application/json');
        toast('JSON exported'); return;
      }
      if (el('#printBtn')) { window.print(); return; }
      if (el('#drawerX') || el('#scrim')) { closeDrawer(); return; }
      if (el('#refreshBtn')) { loadLive(true); return; }
      if (el('#menuBtn')) { $('.sidebar').classList.toggle('open'); return; }
    });

    document.addEventListener('change', (e) => {
      const s = e.target.closest('[data-sel]');
      if (s) { state[s.dataset.sel] = s.value; render(); }
    });

    let t;
    $('#search').addEventListener('input', (e) => {
      clearTimeout(t);
      t = setTimeout(() => { state.q = e.target.value; render(); }, 160);
    });

    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') { closeDrawer(); return; }
      if (e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT') return;
      if (e.key === '/') { e.preventDefault(); $('#search').focus(); return; }
      const v = VIEWS.find((x) => x.key === e.key);
      if (v) { state.view = v.id; render(); window.scrollTo({ top: 0 }); }
    });
  }

  function serialise(i) {
    return {
      container: i.container, bl: i.bl, invoice: i.invoice, product: i.product,
      family: i.family, status: i.status, eta: i.eta ? i.eta.toISOString().slice(0, 10) : null,
      importDate: i.importDate ? i.importDate.toISOString().slice(0, 10) : null,
      dwellDays: i.dwell, line: i.line, forwarder: i.forwarder, agent: i.agent,
      consignee: i.consignee, weightLb: i.weight, qty: i.qty, pricePerLb: i.unitPrice,
      amount: i.amount, remarks: i.remarks, flags: i.flags,
    };
  }

  function exportCsv(items, name) {
    const cols = [
      { label: 'Container', get: (i) => i.container },
      { label: 'BL', get: (i) => i.bl },
      { label: 'Invoice', get: (i) => i.invoice },
      { label: 'Product', get: (i) => i.product },
      { label: 'Family', get: (i) => i.family },
      { label: 'Status', get: (i) => (L.STATUS[i.status] || {}).label },
      { label: 'ETA', get: (i) => (i.eta ? i.eta.toISOString().slice(0, 10) : '') },
      { label: 'Import date', get: (i) => (i.importDate ? i.importDate.toISOString().slice(0, 10) : '') },
      { label: 'Dwell days', get: (i) => (i.dwell == null ? '' : i.dwell) },
      { label: 'Line', get: (i) => i.line },
      { label: 'Forwarder', get: (i) => i.forwarder },
      { label: 'Agent', get: (i) => i.agent },
      { label: 'Consignee', get: (i) => i.consignee },
      { label: 'Weight lb', get: (i) => (i.weight == null ? '' : i.weight) },
      { label: 'Qty', get: (i) => (i.qty == null ? '' : i.qty) },
      { label: 'Price per lb', get: (i) => (i.unitPrice == null ? '' : i.unitPrice) },
      { label: 'Amount', get: (i) => (i.amount == null ? '' : i.amount) },
      { label: 'Remarks', get: (i) => i.remarks },
      { label: 'Flags', get: (i) => i.flags.map((f) => L.FLAG_DEFS[f].label).join('; ') },
    ];
    download(`${name}-${new Date().toISOString().slice(0, 10)}.csv`, L.toCSV(items, cols));
    toast(`${items.length} rows exported`);
  }

  /* ------------------------------------------------------------- data load */
  function setSource(kind, note) {
    state.source = kind;
    const cls = kind === 'live' ? '' : kind === 'error' ? 'err' : 'snap';
    $('#srcDot').className = 'dot ' + cls;
    $('#srcTxt').innerHTML = note;
  }

  function apply(snap, live) {
    state.all = L.normalise(snap, L.today());
    state.live = !!live;
    render();
  }

  function loadLive(manual) {
    const btn = $('#refreshBtn');
    if (btn) { btn.disabled = true; btn.textContent = '⟳ Syncing…'; }
    L.fetchLive(L.SHEET_ID, L.GID, 12000)
      .then((snap) => {
        if (!snap.rows.length) throw new Error('empty');
        apply(snap, true);
        setSource('live', `Live · synced ${new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`);
        if (manual) toast(`Synced ${snap.rows.length} rows from Google Sheets`);
      })
      .catch(() => {
        if (manual) toast('Live sync unavailable — showing bundled snapshot');
        if (state.source !== 'live') {
          setSource('snapshot', `Snapshot · ${state.capturedAt}`);
        }
      })
      .finally(() => {
        if (btn) { btn.disabled = false; btn.textContent = '⟳ Sync'; }
      });
  }

  /* ------------------------------------------------------------------ boot */
  let booted = false;
  function boot() {
    // Guard against a double DOMContentLoaded (script included twice, or a
    // host page that replays the event) — binding the delegated click handler
    // twice would toggle every filter on and straight back off again.
    if (booted) return;
    booted = true;

    const snap = window.IDEAS_SNAPSHOT;
    state.capturedAt = snap.capturedAt;

    $('#nav').innerHTML = VIEWS.map((v) => `<div class="nav-item" data-view="${v.id}">
      <span class="ico">${v.ico}</span>${v.label}<span class="kbd">${v.key}</span></div>`).join('');
    $('#sheetLink').href = L.SHEET_URL;

    apply(snap, false);
    setSource('snapshot', `Snapshot · ${snap.capturedAt}`);
    initTips();
    initEvents();
    loadLive(false); // opportunistic: upgrades to live data if the sheet is reachable
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
