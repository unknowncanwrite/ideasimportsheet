/* ============================================================================
   charts.js — tiny dependency-free SVG chart kit
   Every chart returns an SVG string; hover behaviour is wired through
   data-tip attributes handled centrally in app.js.
   ==========================================================================*/
(function (root) {
  'use strict';

  const C = {};
  const NS = 'http://www.w3.org/2000/svg';
  const esc = (s) => String(s == null ? '' : s)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  C.esc = esc;

  /** data-tip payload: rows of [label, value] plus a heading. */
  function tipAttr(head, rows) {
    return `data-tip="${esc(JSON.stringify({ h: head, r: rows }))}"`;
  }
  C.tipAttr = tipAttr;

  function niceMax(v) {
    if (!Number.isFinite(v) || v <= 0) return 1;
    const mag = Math.pow(10, Math.floor(Math.log10(v)));
    const n = v / mag;
    const step = n <= 1 ? 1 : n <= 2 ? 2 : n <= 2.5 ? 2.5 : n <= 5 ? 5 : 10;
    return step * mag;
  }
  C.niceMax = niceMax;

  /* --------------------------------------------------------- stacked bars */
  /**
   * @param {Object} o
   *  data:    [{label, parts:[{key,value,color}], total}]
   *  height:  px
   *  fmt:     value formatter
   */
  C.stackedBars = function (o) {
    const data = o.data || [];
    const W = 1000, H = o.height || 260;
    const padL = 52, padR = 12, padT = 12, padB = 30;
    const iw = W - padL - padR, ih = H - padT - padB;
    if (!data.length) return C.empty(H);

    const max = niceMax(Math.max(...data.map((d) => d.total || 0), 0.0001));
    const bw = Math.max(4, Math.min(46, (iw / data.length) * 0.66));
    const step = iw / data.length;
    const fmt = o.fmt || ((v) => v);
    let s = `<svg class="chart" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" role="img">`;

    // gridlines + y labels
    for (let i = 0; i <= 4; i++) {
      const y = padT + (ih * i) / 4;
      s += `<line class="gridline" x1="${padL}" y1="${y.toFixed(1)}" x2="${W - padR}" y2="${y.toFixed(1)}"/>`;
      s += `<text class="axis-lab" x="${padL - 8}" y="${(y + 3.5).toFixed(1)}" text-anchor="end">${esc(fmt(max - (max * i) / 4))}</text>`;
    }

    data.forEach((d, i) => {
      const cx = padL + step * i + step / 2;
      let acc = 0;
      (d.parts || []).forEach((p) => {
        if (!p.value) return;
        const h = (p.value / max) * ih;
        const y = padT + ih - acc - h;
        acc += h;
        s += `<rect class="bar" x="${(cx - bw / 2).toFixed(1)}" y="${y.toFixed(1)}" width="${bw.toFixed(1)}" height="${Math.max(0, h).toFixed(1)}" fill="${p.color}" rx="2" ` +
          tipAttr(d.label, [[p.key, fmt(p.value)], ['Total', fmt(d.total)]]) + `/>`;
      });
      if (data.length <= 26 || i % Math.ceil(data.length / 18) === 0) {
        s += `<text class="axis-lab" x="${cx.toFixed(1)}" y="${H - 10}" text-anchor="middle">${esc(d.label)}</text>`;
      }
    });
    return s + '</svg>';
  };

  /* ------------------------------------------------------------ line/area */
  C.area = function (o) {
    const pts = o.data || [];
    const W = 1000, H = o.height || 240;
    const padL = 54, padR = 14, padT = 14, padB = 28;
    const iw = W - padL - padR, ih = H - padT - padB;
    if (pts.length < 2) return C.empty(H);
    const max = niceMax(Math.max(...pts.map((p) => p.value), 0.0001));
    const fmt = o.fmt || ((v) => v);
    const col = o.color || '#5b9dff';
    const x = (i) => padL + (iw * i) / (pts.length - 1);
    const y = (v) => padT + ih - (v / max) * ih;

    let s = `<svg class="chart" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" role="img">`;
    s += `<defs><linearGradient id="${o.id || 'ag'}" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="${col}" stop-opacity=".38"/>
      <stop offset="100%" stop-color="${col}" stop-opacity="0"/></linearGradient></defs>`;
    for (let i = 0; i <= 4; i++) {
      const yy = padT + (ih * i) / 4;
      s += `<line class="gridline" x1="${padL}" y1="${yy.toFixed(1)}" x2="${W - padR}" y2="${yy.toFixed(1)}"/>`;
      s += `<text class="axis-lab" x="${padL - 8}" y="${(yy + 3.5).toFixed(1)}" text-anchor="end">${esc(fmt(max - (max * i) / 4))}</text>`;
    }
    const line = pts.map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(p.value).toFixed(1)}`).join(' ');
    s += `<path d="${line} L${x(pts.length - 1).toFixed(1)},${(padT + ih).toFixed(1)} L${padL},${(padT + ih).toFixed(1)} Z" fill="url(#${o.id || 'ag'})"/>`;
    s += `<path d="${line}" fill="none" stroke="${col}" stroke-width="2.4" stroke-linejoin="round" stroke-linecap="round"/>`;
    pts.forEach((p, i) => {
      s += `<circle class="bar" cx="${x(i).toFixed(1)}" cy="${y(p.value).toFixed(1)}" r="8" fill="transparent" ` +
        tipAttr(p.label, [[o.seriesName || 'Value', fmt(p.value)]].concat(p.extra || [])) + `/>`;
      s += `<circle cx="${x(i).toFixed(1)}" cy="${y(p.value).toFixed(1)}" r="2.8" fill="${col}" pointer-events="none"/>`;
      if (pts.length <= 20 || i % Math.ceil(pts.length / 14) === 0) {
        s += `<text class="axis-lab" x="${x(i).toFixed(1)}" y="${H - 9}" text-anchor="middle">${esc(p.label)}</text>`;
      }
    });
    return s + '</svg>';
  };

  /* ---------------------------------------------------------------- donut */
  C.donut = function (o) {
    const data = (o.data || []).filter((d) => d.value > 0);
    const S = o.size || 210, r = S / 2 - 6, ir = r * (o.inner || 0.62);
    const total = data.reduce((a, b) => a + b.value, 0);
    if (!total) return C.empty(S);
    const fmt = o.fmt || ((v) => v);
    let a0 = -Math.PI / 2;
    let s = `<svg class="chart" viewBox="0 0 ${S} ${S}" style="max-height:${S}px" role="img">`;
    data.forEach((d) => {
      const frac = d.value / total;
      const a1 = a0 + frac * Math.PI * 2;
      const big = frac > 0.5 ? 1 : 0;
      const c = S / 2;
      const p = (ang, rad) => `${(c + Math.cos(ang) * rad).toFixed(2)},${(c + Math.sin(ang) * rad).toFixed(2)}`;
      // full-circle guard
      const a1b = frac >= 0.9999 ? a1 - 0.0001 : a1;
      s += `<path class="bar" d="M${p(a0, r)} A${r},${r} 0 ${big},1 ${p(a1b, r)} L${p(a1b, ir)} A${ir},${ir} 0 ${big},0 ${p(a0, ir)} Z" fill="${d.color}" ` +
        tipAttr(d.label, [[o.metric || 'Value', fmt(d.value)], ['Share', (frac * 100).toFixed(1) + '%']]) + `/>`;
      a0 = a1;
    });
    if (o.centerTop || o.centerSub) {
      s += `<text x="${S / 2}" y="${S / 2 - 2}" text-anchor="middle" style="font-size:22px;font-weight:800;fill:#e8ecf6">${esc(o.centerTop || '')}</text>`;
      s += `<text x="${S / 2}" y="${S / 2 + 16}" text-anchor="middle" style="font-size:10.5px;fill:#626d85;letter-spacing:.6px">${esc(o.centerSub || '')}</text>`;
    }
    return s + '</svg>';
  };

  /* -------------------------------------------------------------- sparkline */
  C.spark = function (vals, color, h) {
    const v = (vals || []).filter(Number.isFinite);
    const W = 200, H = h || 32;
    if (v.length < 2) return `<svg class="chart" viewBox="0 0 ${W} ${H}"></svg>`;
    const mn = Math.min(...v), mx = Math.max(...v), rg = mx - mn || 1;
    const x = (i) => (W * i) / (v.length - 1);
    const y = (n) => H - 3 - ((n - mn) / rg) * (H - 7);
    const d = v.map((n, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(n).toFixed(1)}`).join(' ');
    const gid = 'sp' + Math.random().toString(36).slice(2, 8);
    return `<svg class="chart" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none">
      <defs><linearGradient id="${gid}" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stop-color="${color}" stop-opacity=".35"/>
        <stop offset="100%" stop-color="${color}" stop-opacity="0"/></linearGradient></defs>
      <path d="${d} L${W},${H} L0,${H} Z" fill="url(#${gid})"/>
      <path d="${d}" fill="none" stroke="${color}" stroke-width="1.8" stroke-linejoin="round"/>
      <circle cx="${x(v.length - 1).toFixed(1)}" cy="${y(v[v.length - 1]).toFixed(1)}" r="2.4" fill="${color}"/>
    </svg>`;
  };

  /* ------------------------------------------------------------- heat grid */
  /** cells: [{x, y, value, tip:[[k,v]]}], xs / ys are the axis label arrays. */
  C.heat = function (o) {
    const xs = o.xs || [], ys = o.ys || [], cells = o.cells || [];
    if (!xs.length || !ys.length) return C.empty(180);
    const cw = 46, ch = 26, padL = o.padL || 150, padT = 26;
    const W = padL + xs.length * cw + 12, H = padT + ys.length * ch + 12;
    const max = Math.max(...cells.map((c) => c.value), 0.0001);
    const base = o.color || '91,157,255';
    let s = `<svg class="chart" viewBox="0 0 ${W} ${H}" style="min-width:${Math.min(W, 1100)}px" role="img">`;
    xs.forEach((x, i) => {
      s += `<text class="axis-lab" x="${padL + i * cw + cw / 2}" y="${padT - 9}" text-anchor="middle">${esc(x)}</text>`;
    });
    ys.forEach((y, j) => {
      s += `<text class="axis-lab" x="${padL - 10}" y="${padT + j * ch + ch / 2 + 3.5}" text-anchor="end">${esc(y)}</text>`;
    });
    const map = new Map(cells.map((c) => [c.x + '|' + c.y, c]));
    ys.forEach((y, j) => xs.forEach((x, i) => {
      const c = map.get(x + '|' + y);
      const v = c ? c.value : 0;
      const alpha = v ? 0.1 + 0.85 * Math.pow(v / max, 0.6) : 0.03;
      const px = padL + i * cw + 1.5, py = padT + j * ch + 1.5;
      s += `<rect class="bar" x="${px}" y="${py}" width="${cw - 3}" height="${ch - 3}" rx="4" fill="rgba(${base},${alpha.toFixed(3)})" ` +
        (v ? tipAttr(`${y} · ${x}`, (c && c.tip) || [['Value', v]]) : '') + `/>`;
      if (v) {
        s += `<text x="${px + (cw - 3) / 2}" y="${py + (ch - 3) / 2 + 3.5}" text-anchor="middle" style="font-size:10px;font-family:var(--mono);fill:${alpha > 0.55 ? '#fff' : '#8b93a7'}" pointer-events="none">${esc(o.cellFmt ? o.cellFmt(v) : v)}</text>`;
      }
    }));
    return s + '</svg>';
  };

  /* --------------------------------------------------------------- scatter */
  C.scatter = function (o) {
    const pts = o.data || [];
    const W = 1000, H = o.height || 320;
    const padL = 62, padR = 18, padT = 16, padB = 40;
    const iw = W - padL - padR, ih = H - padT - padB;
    if (!pts.length) return C.empty(H);
    const xmax = niceMax(Math.max(...pts.map((p) => p.x)));
    const xminRaw = Math.min(...pts.map((p) => p.x));
    const xmin = Math.max(0, Math.floor(xminRaw / (xmax / 5)) * (xmax / 5));
    const ymax = niceMax(Math.max(...pts.map((p) => p.y)));
    const rmax = Math.max(...pts.map((p) => p.r || 1));
    const X = (v) => padL + ((v - xmin) / (xmax - xmin || 1)) * iw;
    const Y = (v) => padT + ih - (v / ymax) * ih;
    const fx = o.fmtX || ((v) => v), fy = o.fmtY || ((v) => v);
    let s = `<svg class="chart" viewBox="0 0 ${W} ${H}" role="img">`;
    for (let i = 0; i <= 4; i++) {
      const y = padT + (ih * i) / 4;
      s += `<line class="gridline" x1="${padL}" y1="${y.toFixed(1)}" x2="${W - padR}" y2="${y.toFixed(1)}"/>`;
      s += `<text class="axis-lab" x="${padL - 8}" y="${(y + 3.5).toFixed(1)}" text-anchor="end">${esc(fy(ymax - (ymax * i) / 4))}</text>`;
    }
    for (let i = 0; i <= 5; i++) {
      const v = xmin + ((xmax - xmin) * i) / 5;
      s += `<text class="axis-lab" x="${X(v).toFixed(1)}" y="${H - 20}" text-anchor="middle">${esc(fx(v))}</text>`;
    }
    if (o.xLabel) s += `<text class="axis-lab" x="${padL + iw / 2}" y="${H - 4}" text-anchor="middle" style="font-size:10.5px">${esc(o.xLabel)}</text>`;
    if (o.yLabel) s += `<text class="axis-lab" transform="translate(13,${padT + ih / 2}) rotate(-90)" text-anchor="middle" style="font-size:10.5px">${esc(o.yLabel)}</text>`;
    pts.forEach((p) => {
      const r = 4 + 9 * Math.sqrt((p.r || 1) / (rmax || 1));
      s += `<circle class="bar" cx="${X(p.x).toFixed(1)}" cy="${Y(p.y).toFixed(1)}" r="${r.toFixed(1)}" fill="${p.color || '#5b9dff'}" fill-opacity=".72" stroke="${p.color || '#5b9dff'}" stroke-width="1.2" ` +
        tipAttr(p.label, p.tip || []) + `/>`;
    });
    return s + '</svg>';
  };

  /* -------------------------------------------------------------- gantt */
  /**
   * rows: [{label, start:Date, end:Date, color, tip}]
   * Rendered as HTML (not SVG) so it can scroll naturally with sticky labels.
   */
  C.gantt = function (o) {
    const rows = o.rows || [];
    if (!rows.length) return C.empty(140);
    const t0 = o.min.getTime(), t1 = o.max.getTime();
    const span = Math.max(1, t1 - t0);
    const pct = (t) => ((t - t0) / span) * 100;
    let s = '<div style="min-width:640px">';
    // month ruler
    s += '<div class="timeline-row" style="height:22px"><div class="tl-lab"></div><div style="flex:1;position:relative;height:100%">';
    (o.ticks || []).forEach((tk) => {
      const p = pct(tk.date.getTime());
      if (p < -1 || p > 101) return;
      s += `<div style="position:absolute;left:${p.toFixed(2)}%;top:0;bottom:0;border-left:1px solid rgba(255,255,255,.07)">
        <span style="position:absolute;top:2px;left:4px;font-size:9.5px;color:var(--txt-3);white-space:nowrap">${esc(tk.label)}</span></div>`;
    });
    if (o.todayLine) {
      const p = pct(o.todayLine.getTime());
      if (p >= 0 && p <= 100) s += `<div style="position:absolute;left:${p.toFixed(2)}%;top:0;bottom:0;border-left:1.5px dashed rgba(255,206,79,.65)"></div>`;
    }
    s += '</div></div>';

    rows.forEach((r) => {
      const a = Math.max(0, pct(r.start.getTime()));
      const b = Math.min(100, pct(r.end.getTime()));
      const w = Math.max(0.7, b - a);
      s += `<div class="timeline-row"><div class="tl-lab" title="${esc(r.label)}">${esc(r.label)}</div>
        <div style="flex:1;position:relative;height:100%">`;
      (o.ticks || []).forEach((tk) => {
        const p = pct(tk.date.getTime());
        if (p < 0 || p > 100) return;
        s += `<div style="position:absolute;left:${p.toFixed(2)}%;top:0;bottom:0;border-left:1px solid rgba(255,255,255,.045)"></div>`;
      });
      if (o.todayLine) {
        const p = pct(o.todayLine.getTime());
        if (p >= 0 && p <= 100) s += `<div style="position:absolute;left:${p.toFixed(2)}%;top:0;bottom:0;border-left:1.5px dashed rgba(255,206,79,.4)"></div>`;
      }
      s += `<div class="bar" style="position:absolute;left:${a.toFixed(2)}%;width:${w.toFixed(2)}%;top:5px;height:15px;background:${r.color};border-radius:4px;box-shadow:0 2px 8px rgba(0,0,0,.35)" ${tipAttr(r.label, r.tip || [])}></div>`;
      s += '</div></div>';
    });
    return s + '</div>';
  };

  C.empty = function (h) {
    return `<div class="empty" style="height:${h}px;display:grid;place-content:center">
      <div class="big">◌</div><div>No data for this selection</div></div>`;
  };

  root.IdeasCharts = C;
})(typeof globalThis !== 'undefined' ? globalThis : this);
