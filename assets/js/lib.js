/* ============================================================================
 * lib.js — data layer for the IDEAS Import Deck
 * Pure, dependency-free helpers shared by every view. Runs in the browser and
 * in Node (used by scripts/verify.mjs).
 * ==========================================================================*/
(function (root) {
  'use strict';

  const L = {};

  /* ---------------------------------------------------------------- config */
  L.SHEET_ID = '1hcy1mE0dx0gb30vjL_nespyJFDi4-GGMF16_LencKg8';
  L.GID = '0';
  L.SHEET_URL = `https://docs.google.com/spreadsheets/d/${L.SHEET_ID}/edit#gid=${L.GID}`;

  L.STATUS = {
    RECEIVED:  { key: 'RECEIVED',  label: 'Received',        color: '#3ddc97', order: 3 },
    AT_PORT:   { key: 'AT_PORT',   label: 'At port',         color: '#ff6b6b', order: 2 },
    NEAR_PORT: { key: 'NEAR_PORT', label: 'Near port',       color: '#ffce4f', order: 1 },
    TRANSIT:   { key: 'TRANSIT',   label: 'In transit',      color: '#5b9dff', order: 0 },
    UNKNOWN:   { key: 'UNKNOWN',   label: 'No dates',        color: '#8b93a7', order: -1 },
  };
  L.STATUS_ORDER = ['TRANSIT', 'NEAR_PORT', 'AT_PORT', 'RECEIVED', 'UNKNOWN'];

  /* --------------------------------------------------------------- numbers */
  L.num = function (v) {
    if (v == null) return null;
    const s = String(v).replace(/[$,\s]/g, '').replace(/[()]/g, '');
    if (s === '' || s === '-') return null;
    const n = Number(s);
    return Number.isFinite(n) ? n : null;
  };

  L.fmtMoney = function (n, dp) {
    if (n == null || !Number.isFinite(n)) return '—';
    return '$' + n.toLocaleString('en-US', {
      minimumFractionDigits: dp == null ? 0 : dp,
      maximumFractionDigits: dp == null ? 0 : dp,
    });
  };
  L.fmtMoneyShort = function (n) {
    if (n == null || !Number.isFinite(n)) return '—';
    const a = Math.abs(n);
    if (a >= 1e6) return '$' + (n / 1e6).toFixed(2) + 'M';
    if (a >= 1e3) return '$' + (n / 1e3).toFixed(1) + 'k';
    return '$' + n.toFixed(0);
  };
  L.fmtNum = function (n, dp) {
    if (n == null || !Number.isFinite(n)) return '—';
    return n.toLocaleString('en-US', {
      minimumFractionDigits: dp == null ? 0 : dp,
      maximumFractionDigits: dp == null ? 0 : dp,
    });
  };
  L.fmtWeightShort = function (n) {
    if (n == null || !Number.isFinite(n)) return '—';
    if (Math.abs(n) >= 1e6) return (n / 1e6).toFixed(2) + 'M lb';
    if (Math.abs(n) >= 1e3) return (n / 1e3).toFixed(0) + 'k lb';
    return n.toFixed(0) + ' lb';
  };

  /* ----------------------------------------------------------------- dates */
  const MONTHS = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
  L.MONTHS = MONTHS;

  function mkDate(y, m, d) {
    const dt = new Date(Date.UTC(y, m - 1, d));
    if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) return null;
    return dt;
  }

  /**
   * The sheet mixes DD-MM-YYYY (typed as text) with MM-DD-YYYY (real dates
   * rendered by Sheets) — e.g. "30-12-2025" and "07-13-2026" both appear.
   * We return every plausible reading plus an `ambiguous` flag; the ordering
   * pass below picks the reading that keeps the (roughly sorted) column
   * monotonic.
   */
  L.dateCandidates = function (raw) {
    if (!raw) return null;
    const s = String(raw).trim();
    if (!s) return null;
    const m = s.match(/^(\d{1,4})[-/.](\d{1,2})[-/.](\d{2,4})$/);
    if (!m) return null;
    let [, a, b, c] = m;
    a = +a; b = +b; c = +c;
    if (c < 100) c += 2000;
    const out = [];
    const dmy = mkDate(c, b, a); // a = day,   b = month
    const mdy = mkDate(c, a, b); // a = month, b = day
    if (dmy) out.push({ date: dmy, order: 'DMY' });
    if (mdy && (!dmy || mdy.getTime() !== dmy.getTime())) out.push({ date: mdy, order: 'MDY' });
    if (!out.length) return null;
    return { raw: s, candidates: out, ambiguous: out.length > 1 };
  };

  /**
   * Resolve a whole column of candidate dates. The sheet is kept in ascending
   * order by the team, so for ambiguous values we choose the candidate closest
   * to the previous *confident* value (and prefer one that does not go
   * backwards). Returns an array of {date, ambiguous, raw, order}.
   */
  L.resolveDateColumn = function (cands) {
    const res = new Array(cands.length).fill(null);
    // pass 1 — lock in unambiguous values
    for (let i = 0; i < cands.length; i++) {
      const c = cands[i];
      if (c && !c.ambiguous) {
        res[i] = { date: c.candidates[0].date, order: c.candidates[0].order, ambiguous: false, raw: c.raw };
      }
    }
    // pass 2 — resolve ambiguous ones against nearest confident neighbours
    for (let i = 0; i < cands.length; i++) {
      const c = cands[i];
      if (!c || !c.ambiguous) continue;
      let prev = null, next = null;
      for (let j = i - 1; j >= 0; j--) if (res[j]) { prev = res[j].date; break; }
      for (let j = i + 1; j < cands.length; j++) if (res[j]) { next = res[j].date; break; }
      let best = c.candidates[0], bestScore = Infinity;
      for (const cand of c.candidates) {
        const t = cand.date.getTime();
        let score = 0;
        if (prev) score += t < prev.getTime() ? (prev.getTime() - t) * 3 : (t - prev.getTime());
        if (next) score += t > next.getTime() ? (t - next.getTime()) * 3 : (next.getTime() - t);
        if (!prev && !next) score = cand.order === 'DMY' ? 0 : 1;
        if (score < bestScore) { bestScore = score; best = cand; }
      }
      res[i] = { date: best.date, order: best.order, ambiguous: true, raw: c.raw };
    }
    return res;
  };

  L.fmtDate = function (d) {
    if (!d) return '—';
    return `${String(d.getUTCDate()).padStart(2, '0')} ${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
  };
  L.fmtDateShort = function (d) {
    if (!d) return '—';
    return `${String(d.getUTCDate()).padStart(2, '0')} ${MONTHS[d.getUTCMonth()]}`;
  };
  L.monthKey = function (d) {
    return d ? `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}` : null;
  };
  L.monthLabel = function (key) {
    if (!key) return '—';
    const [y, m] = key.split('-');
    return `${MONTHS[+m - 1]} ${String(y).slice(2)}`;
  };
  L.dayKey = function (d) {
    return d ? d.toISOString().slice(0, 10) : null;
  };
  L.DAY = 86400000;
  L.daysBetween = function (a, b) {
    if (!a || !b) return null;
    return Math.round((b.getTime() - a.getTime()) / L.DAY);
  };
  L.today = function () {
    const n = new Date();
    return new Date(Date.UTC(n.getFullYear(), n.getMonth(), n.getDate()));
  };

  /* -------------------------------------------------- product colour magic */
  /* Almost every "product" in this sheet is a colour name, so the app can show
     the real thing. Longest match wins. */
  const SWATCHES = [
    ['sparking green', '#2ce88f'], ['sparkling green', '#2ce88f'],
    ['bright green', '#4cd137'], ['parrot green', '#43c93a'],
    ['mid night pink', '#a83a6b'], ['midnight pink', '#a83a6b'],
    ['water pink', '#f6b8cf'], ['coral peach', '#ff8a65'],
    ['phantom black', '#1c1c22'], ['pearl white', '#f3efe4'],
    ['gliter blue', '#3aa0ff'], ['glitter blue', '#3aa0ff'],
    ['royal blue', '#2b46c8'], ['light purple', '#c1a9e8'],
    ['dark purple', '#5d2f92'], ['light orange', '#ffab5e'],
    ['warm orange', '#ff8c42'], ['dark yellow', '#dda403'],
    ['light cyan', '#9fe6f2'], ['sky blue', '#79c6ef'],
    ['dark grey', '#4d4f57'], ['dark gray', '#4d4f57'],
    ['ash blue', '#8fa6bd'], ['dark red', '#8e1b22'],
    ['grey', '#9aa1ad'], ['gray', '#9aa1ad'],
    ['green', '#2f9e51'], ['yellow', '#f2ce3c'],
    ['orange', '#ff9f43'], ['purple', '#7d4ec2'],
    ['black', '#1c1c22'], ['white', '#f2efe6'],
    ['pink', '#f48fb1'], ['blue', '#3f7fe0'], ['red', '#d63a45'],
    ['cyan', '#7fdbe8'], ['marcos', '#b98a5e'],
  ];

  function hashHue(s) {
    let h = 0;
    for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0;
    return h % 360;
  }

  /** Clean a raw product string: "SKY BLUE (B) (GRADE B BALES)" -> "Sky Blue (B)". */
  L.cleanProduct = function (raw) {
    if (!raw) return '';
    return String(raw)
      .replace(/\s+/g, ' ')
      .replace(/\bIMR\b/gi, '')
      .replace(/\(\s*grade\s+b\s+bales\s*\)/gi, '')
      .replace(/\s+/g, ' ')
      .trim()
      .replace(/\s*\((\w)\)\s*$/, ' ($1)')
      .toLowerCase()
      .replace(/\b([a-z])/g, (m) => m.toUpperCase())
      .replace(/\(([a-z])\)/gi, (m, g) => '(' + g.toUpperCase() + ')');
  };

  /** Family = product without the (A)/(B)/(S) grade suffix, e.g. "Grey". */
  L.productFamily = function (clean) {
    return (clean || '')
      .replace(/\([^)]*\)/g, '')
      .replace(/\bpre\b/gi, '')
      .replace(/\s+/g, ' ')
      .trim();
  };

  L.swatch = function (name) {
    const s = (name || '').toLowerCase();
    if (!s) return '#6b7280';
    for (const [k, hex] of SWATCHES) if (s.includes(k)) return hex;
    return `hsl(${hashHue(s)} 45% 55%)`;
  };

  /** Readable text colour for a given background. */
  L.readable = function (hex) {
    let r = 128, g = 128, b = 128;
    const m = /^#?([0-9a-f]{6})$/i.exec(hex || '');
    if (m) {
      const n = parseInt(m[1], 16);
      r = (n >> 16) & 255; g = (n >> 8) & 255; b = n & 255;
    } else {
      const h = /hsl\((\d+)/.exec(hex || '');
      if (h) return '#0b0f1a';
    }
    return (0.299 * r + 0.587 * g + 0.114 * b) > 150 ? '#0b0f1a' : '#ffffff';
  };

  /* ------------------------------------------------------------ title case */
  L.title = function (s) {
    if (!s) return '';
    return String(s).trim().toLowerCase().replace(/\b[a-z]/g, (c) => c.toUpperCase());
  };

  /** Canonicalise partner names: "AWN" / "AWN SHIPPING" -> "AWN Shipping". */
  const PARTNER_ALIASES = [
    [/^awn( shipping)?$/i, 'AWN Shipping'],
    [/^worldwide$/i, 'Worldwide'],
    [/^value$/i, 'Value'],
    [/^ual$/i, 'UAL'],
    [/^one( ocean| line)?$/i, 'ONE'],
    [/^cosco$/i, 'COSCO'],
    [/^msc$/i, 'MSC'],
    [/^cma$/i, 'CMA CGM'],
    [/^hapag$/i, 'Hapag-Lloyd'],
    [/^ever?green$/i, 'Evergreen'],
    [/^evegreen$/i, 'Evergreen'],
    [/^oocl$/i, 'OOCL'],
    [/^j habib$/i, 'J Habib'],
    [/^progressive$/i, 'Progressive'],
    [/^fiber$/i, 'Fiber'],
    [/^ghazi$/i, 'Ghazi'],
    [/^ideas$/i, 'IDEAS'],
    [/^div from ral$/i, 'DIV from RAL'],
  ];
  L.canon = function (s) {
    const t = String(s || '').trim();
    if (!t) return '';
    for (const [re, name] of PARTNER_ALIASES) if (re.test(t)) return name;
    return L.title(t);
  };

  /* ------------------------------------------------------------ normaliser */
  /**
   * Turn the raw sheet grid into rich shipment objects.
   * @param {{fields:string[], rows:string[][]}} snap
   * @param {Date} [now] reference date for status inference
   */
  L.normalise = function (snap, now) {
    const today = now || L.today();
    const F = snap.fields;
    const ix = {};
    F.forEach((f, i) => { ix[f] = i; });

    const raw = snap.rows.filter((r) => r.some((c) => String(c).trim() !== ''));

    const impC = raw.map((r) => L.dateCandidates(r[ix.importDate]));
    const etaC = raw.map((r) => L.dateCandidates(r[ix.eta]));
    const imp = L.resolveDateColumn(impC);
    const eta = L.resolveDateColumn(etaC);

    const items = raw.map((r, i) => {
      const get = (k) => String(r[ix[k]] ?? '').trim();
      const productRaw = get('product');
      const product = L.cleanProduct(productRaw);
      const weight = L.num(get('weight'));
      const unitPrice = L.num(get('unitPrice'));
      let amount = L.num(get('amount'));
      let amountDerived = false;
      if (amount == null && weight != null && unitPrice != null) {
        amount = +(weight * unitPrice).toFixed(2);
        amountDerived = true;
      }
      const importDate = imp[i] ? imp[i].date : null;
      const etaDate = eta[i] ? eta[i].date : null;

      const o = {
        idx: i,
        sno: get('sno'),
        bl: get('bl'),
        container: get('container'),
        importDate,
        importRaw: get('importDate'),
        importAmbiguous: imp[i] ? imp[i].ambiguous : false,
        eta: etaDate,
        etaRaw: get('eta'),
        etaAmbiguous: eta[i] ? eta[i].ambiguous : false,
        agent: L.canon(get('agent')),
        forwarder: L.canon(get('forwarder')),
        line: L.canon(get('line')),
        productRaw,
        product,
        family: L.productFamily(product),
        color: L.swatch(productRaw),
        consignee: L.canon(get('consignee')),
        invoice: get('invoice'),
        weight,
        qty: L.num(get('qty')),
        unitPrice,
        amount,
        amountDerived,
        blStatus: get('blStatus'),
        remarks: [get('remarks'), get('note2'), get('note3'), get('note4'), get('note5')]
          .filter(Boolean).join(' • '),
      };

      o.dwell = L.daysBetween(o.eta, o.importDate);       // port dwell (days)
      o.pricePerLb = o.unitPrice;
      o.status = L.inferStatus(o, today);
      o.daysToEta = o.eta ? L.daysBetween(today, o.eta) : null;
      o.key = o.container || `${o.bl}-${i}`;
      o.search = [o.container, o.bl, o.invoice, o.product, o.agent, o.forwarder,
        o.line, o.consignee, o.remarks, o.sno].join(' ').toLowerCase();
      return o;
    });

    items.forEach((o) => { o.flags = L.flagsFor(o, items); });
    return items;
  };

  /** Status inference — the sheet's colour legend is not exposed by the CSV
   *  API, so we rebuild it from the dates (same intent as the legend). */
  L.inferStatus = function (o, today) {
    const S = L.STATUS;
    if (o.importDate && o.importDate <= today) return S.RECEIVED.key;
    if (o.eta) {
      const d = L.daysBetween(today, o.eta);
      if (d < 0) return S.AT_PORT.key;
      if (d <= 7) return S.NEAR_PORT.key;
      return S.TRANSIT.key;
    }
    if (o.importDate && o.importDate > today) return S.TRANSIT.key;
    return S.UNKNOWN.key;
  };

  /* --------------------------------------------------------- data quality */
  L.FLAG_DEFS = {
    NO_INVOICE:   { label: 'No invoice number', sev: 'warn' },
    NO_BL:        { label: 'BL not received',   sev: 'warn' },
    NO_ETA:       { label: 'No ETA',            sev: 'info' },
    NO_VALUE:     { label: 'No invoice amount', sev: 'high' },
    NO_WEIGHT:    { label: 'No weight',         sev: 'warn' },
    ETA_AFTER_IMP:{ label: 'ETA after import date', sev: 'high' },
    LONG_DWELL:   { label: 'Long port dwell (>30d)', sev: 'warn' },
    AMBIG_DATE:   { label: 'Ambiguous date format', sev: 'info' },
    DUP_CONTAINER:{ label: 'Duplicate container no.', sev: 'high' },
    DUP_INVOICE:  { label: 'Duplicate invoice no.',   sev: 'high' },
    AMOUNT_MISMATCH:{ label: 'Amount ≠ weight × price', sev: 'warn' },
    STALE:        { label: 'ETA passed, not received', sev: 'high' },
  };

  L.flagsFor = function (o, all) {
    const f = [];
    const txt = (o.remarks || '').toUpperCase();
    if (!o.invoice) f.push('NO_INVOICE');
    if (!o.blStatus || txt.includes('BL NOT REC')) f.push('NO_BL');
    if (!o.eta) f.push('NO_ETA');
    if (o.amount == null) f.push('NO_VALUE');
    if (o.weight == null) f.push('NO_WEIGHT');
    if (o.eta && o.importDate && o.eta > o.importDate) f.push('ETA_AFTER_IMP');
    if (o.dwell != null && o.dwell > 30) f.push('LONG_DWELL');
    if (o.importAmbiguous || o.etaAmbiguous) f.push('AMBIG_DATE');
    if (o.status === 'AT_PORT' && o.daysToEta != null && o.daysToEta < -14) f.push('STALE');
    if (o.container && all.filter((x) => x.container && x.container === o.container).length > 1) f.push('DUP_CONTAINER');
    if (o.invoice && all.filter((x) => x.invoice && x.invoice === o.invoice).length > 1) f.push('DUP_INVOICE');
    if (o.amount != null && o.weight != null && o.unitPrice != null && !o.amountDerived) {
      const calc = o.weight * o.unitPrice;
      if (calc > 0 && Math.abs(calc - o.amount) / Math.max(calc, o.amount) > 0.02) f.push('AMOUNT_MISMATCH');
    }
    return f;
  };

  /* ------------------------------------------------------------ aggregate */
  L.groupBy = function (items, keyFn) {
    const m = new Map();
    for (const it of items) {
      const k = keyFn(it);
      if (k == null || k === '') continue;
      if (!m.has(k)) m.set(k, []);
      m.get(k).push(it);
    }
    return m;
  };

  L.sum = function (items, f) {
    let t = 0;
    for (const it of items) { const v = f(it); if (Number.isFinite(v)) t += v; }
    return t;
  };
  L.avg = function (items, f) {
    const vals = items.map(f).filter(Number.isFinite);
    if (!vals.length) return null;
    return vals.reduce((a, b) => a + b, 0) / vals.length;
  };
  L.median = function (arr) {
    const v = arr.filter(Number.isFinite).slice().sort((a, b) => a - b);
    if (!v.length) return null;
    const m = Math.floor(v.length / 2);
    return v.length % 2 ? v[m] : (v[m - 1] + v[m]) / 2;
  };

  /** Rollup used by the Partners + Colour views. */
  L.rollup = function (items, keyFn) {
    const g = L.groupBy(items, keyFn);
    const out = [];
    for (const [key, rows] of g) {
      out.push({
        key,
        rows,
        count: rows.length,
        value: L.sum(rows, (r) => r.amount),
        weight: L.sum(rows, (r) => r.weight),
        avgPrice: L.avg(rows, (r) => r.unitPrice),
        medPrice: L.median(rows.map((r) => r.unitPrice)),
        avgDwell: L.avg(rows, (r) => r.dwell),
        received: rows.filter((r) => r.status === 'RECEIVED').length,
        open: rows.filter((r) => r.status !== 'RECEIVED').length,
      });
    }
    out.sort((a, b) => b.value - a.value || b.count - a.count);
    return out;
  };

  /* ------------------------------------------------------- live sheet load */
  /** JSONP against the gviz endpoint — works for any link-shared sheet. */
  L.fetchLive = function (sheetId, gid, timeoutMs) {
    return new Promise((resolve, reject) => {
      if (typeof document === 'undefined') return reject(new Error('no DOM'));
      const cb = '__gviz_' + Math.random().toString(36).slice(2);
      const script = document.createElement('script');
      const timer = setTimeout(() => { cleanup(); reject(new Error('timeout')); }, timeoutMs || 12000);
      function cleanup() {
        clearTimeout(timer);
        try { delete root[cb]; } catch (e) { root[cb] = undefined; }
        script.remove();
      }
      root[cb] = (res) => {
        cleanup();
        try { resolve(L.parseGviz(res)); } catch (e) { reject(e); }
      };
      script.onerror = () => { cleanup(); reject(new Error('network')); };
      script.src = `https://docs.google.com/spreadsheets/d/${sheetId}/gviz/tq` +
        `?tqx=out:json;responseHandler:${cb}&gid=${gid}&headers=0&_=${Date.now()}`;
      document.head.appendChild(script);
    });
  };

  /** gviz JSON -> the same {fields, rows} shape as the offline snapshot. */
  L.parseGviz = function (res) {
    const table = res && res.table;
    if (!table || !table.rows) throw new Error('bad gviz payload');
    const fields = (root.IDEAS_SNAPSHOT && root.IDEAS_SNAPSHOT.fields) || [];
    const width = fields.length || table.cols.length;
    const rows = [];
    for (const r of table.rows) {
      if (!r || !r.c) continue;
      const cells = [];
      for (let i = 0; i < width; i++) {
        const c = r.c[i];
        let v = '';
        if (c) v = c.f != null ? c.f : (c.v != null ? c.v : '');
        cells.push(String(v).replace(/\s+/g, ' ').trim());
      }
      if (!cells.some(Boolean)) continue;
      if (/^sno$/i.test(cells[0]) || /BL Number/i.test(cells[1] || '')) continue; // header
      rows.push(cells);
    }
    return { fields, rows, live: true };
  };

  /* ------------------------------------------------------------- CSV out */
  L.toCSV = function (items, cols) {
    const esc = (v) => {
      const s = v == null ? '' : String(v);
      return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
    };
    const head = cols.map((c) => esc(c.label)).join(',');
    const body = items.map((it) => cols.map((c) => esc(c.get(it))).join(',')).join('\n');
    return head + '\n' + body + '\n';
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = L;
  root.IdeasLib = L;
})(typeof globalThis !== 'undefined' ? globalThis : this);
