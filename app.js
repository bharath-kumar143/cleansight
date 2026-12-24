(function () {
  'use strict';
  const E = window.Engine;
  const MAX_BYTES = 10 * 1024 * 1024;
  const $ = id => document.getElementById(id);
  const fmt = n => Number(n).toLocaleString('en-IN', { maximumFractionDigits: 2 });

  let table = null, info = null, cleaned = null;
  let fileA = null, fileB = null, report = null;
  window.CleanSight = { current: () => table };

  // All user data is inserted with textContent, never as HTML.
  function el(tag, text, cls) {
    const node = document.createElement(tag);
    if (text !== undefined) node.textContent = text;
    if (cls) node.className = cls;
    return node;
  }

  function fillTable(node, headers, rows) {
    const head = el('tr');
    headers.forEach(h => head.appendChild(el('th', h)));
    node.replaceChildren(head, ...rows.map(r => {
      const tr = el('tr');
      r.forEach(v => tr.appendChild(el('td', String(v ?? ''))));
      return tr;
    }));
  }

  function tiles(node, items) {
    node.replaceChildren(...items.map(([label, value, note]) => {
      const tile = el('div', undefined, 'tile');
      tile.append(el('span', label, 'muted'), el('strong', String(value)));
      if (note) tile.appendChild(el('span', note, 'muted'));
      return tile;
    }));
  }

  function options(select, list, selected) {
    select.replaceChildren(...list.map(([value, text]) => {
      const o = el('option', text);
      o.value = value;
      return o;
    }));
    if (selected !== undefined) select.value = selected;
  }

  function showError(message) {
    $('error').textContent = message || '';
    $('error').hidden = !message;
  }

  async function readFile(input) {
    const file = input.files[0];
    input.value = '';
    if (!file) return null;
    if (file.size > MAX_BYTES) throw new Error('Please use a file under 10 MB.');
    return { name: file.name, table: await window.Excel.readTable(file) };
  }

  const guard = fn => async (...args) => {
    try { showError(); await fn(...args); } catch (err) { showError(err.message); }
  };

  function download(name, text) {
    const a = el('a');
    a.href = URL.createObjectURL(new Blob(['\uFEFF' + text], { type: 'text/csv' }));
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }

  // ---- Analyze ----
  function load(name, data) {
    if (!data.rows.length) throw new Error('The file has a header but no data rows.');
    table = data;
    cleaned = null;
    $('filename').textContent = name;
    $('changes').textContent = '';
    $('download').hidden = true;
    $('results').hidden = false;
    render(true);
    document.dispatchEvent(new CustomEvent('cleansight:load'));
  }

  function render(resetChart) {
    info = E.profile(table);
    const sum = k => info.columns.reduce((a, c) => a + c[k], 0);
    tiles($('tiles'), [
      ['Quality score', info.score + ' / 100', Object.entries(info.dimensions).map(([k, v]) => k + ' ' + v + '%').join(' · ')],
      ['Rows', fmt(info.rowCount), info.columns.length + ' columns'],
      ['Missing cells', fmt(sum('missing'))],
      ['Duplicate rows', fmt(info.duplicates)]
    ]);
    $('insights').replaceChildren(...E.insights(info).map(t => el('li', t)));
    fillTable($('columns'),
      ['Column', 'Type', 'Missing', 'Unique', 'Invalid', 'Unusual', 'Min', 'Median', 'Max'],
      info.columns.map(c => [
        c.name, c.type, c.missing, c.unique, c.invalid, c.outliers,
        c.type === 'number' ? fmt(c.min) : (c.min ?? ''),
        c.type === 'number' ? fmt(c.median) : '',
        c.type === 'number' ? fmt(c.max) : (c.max ?? '')
      ]));
    fillTable($('preview'), table.headers, table.rows.slice(0, 20));
    if (resetChart) setupChart();
    drawChart();
  }

  function setupChart() {
    const cols = info.columns.map((c, i) => ({ ...c, i }));
    const groups = cols.filter(c => c.type === 'date' || (c.type === 'text' && !c.isId && c.unique < info.rowCount));
    const numbers = cols.filter(c => c.type === 'number' && !c.isId);
    const groupList = groups.length ? groups : cols;
    const firstText = groupList.find(c => c.type === 'text') || groupList[0];
    options($('group'), groupList.map(c => [c.i, c.name]), firstText.i);
    const best = numbers.find(c => /amount|revenue|sales|total|value|price/i.test(c.name)) || numbers[0];
    options($('value'), numbers.map(c => [c.i, c.name]), best?.i);
    $('fn').value = numbers.length ? 'sum' : 'count';
    [...$('fn').options].forEach(o => { o.disabled = !numbers.length && o.value !== 'count'; });
  }

  const SVG = 'http://www.w3.org/2000/svg';
  function svg(tag, attrs, text) {
    const node = document.createElementNS(SVG, tag);
    for (const k in attrs) node.setAttribute(k, attrs[k]);
    if (text !== undefined) node.textContent = text;
    return node;
  }

  function hover(node, text) {
    const tip = $('tooltip');
    const show = (x, y) => {
      tip.textContent = text;
      tip.hidden = false;
      tip.style.left = Math.min(x + 12, window.innerWidth - tip.offsetWidth - 8) + 'px';
      tip.style.top = (y + 12) + 'px';
    };
    node.setAttribute('tabindex', '0');
    node.setAttribute('aria-label', text);
    node.addEventListener('mousemove', e => show(e.clientX, e.clientY));
    node.addEventListener('focus', () => {
      const r = node.getBoundingClientRect();
      show(r.left, r.bottom);
    });
    node.addEventListener('mouseleave', () => { tip.hidden = true; });
    node.addEventListener('blur', () => { tip.hidden = true; });
  }

  const short = n => new Intl.NumberFormat('en-IN', { notation: 'compact', maximumFractionDigits: 1 }).format(n);

  function drawChart() {
    const g = +$('group').value, v = +$('value').value, fn = $('fn').value;
    $('value-label').hidden = fn === 'count';
    const data = E.aggregate(table, info, g, v, fn);
    const measure = fn === 'count' ? 'Rows' : (fn === 'sum' ? 'Sum' : 'Average') + ' of ' + info.columns[v].name;
    const title = measure + ' by ' + info.columns[g].name;
    fillTable($('chart-table'), [info.columns[g].name, measure], data.map(d => [d.label, fmt(d.value)]));
    $('tooltip').hidden = true;
    if (!data.length) { $('chart').replaceChildren(el('p', 'Nothing to chart for this choice.', 'muted')); return; }
    const width = Math.max(300, $('chart').clientWidth || 800);
    const chart = info.columns[g].type === 'date' && data.length > 1 ? lineChart(data, width) : barChart(data, width);
    chart.setAttribute('role', 'img');
    chart.setAttribute('aria-label', title);
    $('chart').replaceChildren(el('p', title, 'muted'), chart);
  }

  function barChart(data, width) {
    const row = 30, left = Math.min(160, width * 0.32), right = 60;
    const height = data.length * row;
    const root = svg('svg', { width, height, viewBox: [0, 0, width, height].join(' ') });
    const min = Math.min(0, ...data.map(d => d.value));
    const max = Math.max(0, ...data.map(d => d.value));
    const start = left + (min < 0 ? 50 : 0);
    const plot = width - start - right;
    const x = n => start + ((n - min) / (max - min || 1)) * plot;
    data.forEach((d, i) => {
      const y = i * row + 6, h = 18;
      const r = Math.min(4, Math.abs(x(d.value) - x(0)));
      // Square at the zero baseline, rounded at the data end.
      const dir = d.value >= 0 ? 1 : -1;
      const end = x(d.value);
      const path = ['M', x(0), y, 'H', end - dir * r, 'Q', end, y, end, y + r, 'V', y + h - r,
        'Q', end, y + h, end - dir * r, y + h, 'H', x(0), 'Z'].join(' ');
      const name = d.label.length > 20 ? d.label.slice(0, 19) + '…' : d.label;
      root.append(
        svg('text', { x: left - 8, y: y + 13, 'text-anchor': 'end' }, name),
        svg('path', { d: path, class: 'mark' }),
        svg('text', { x: end + 6 * dir, y: y + 13, 'text-anchor': dir > 0 ? 'start' : 'end' }, short(d.value))
      );
      const hit = svg('rect', { x: 0, y: i * row, width, height: row, class: 'hit' });
      hover(hit, d.label + ': ' + fmt(d.value) + ' (' + d.n + ' rows)');
      root.appendChild(hit);
    });
    root.appendChild(svg('line', { x1: x(0), x2: x(0), y1: 0, y2: height, class: 'axis' }));
    return root;
  }

  function lineChart(data, width) {
    const height = 260, left = 56, right = 16, top = 12, bottom = 28;
    const root = svg('svg', { width, height, viewBox: [0, 0, width, height].join(' ') });
    const min = Math.min(0, ...data.map(d => d.value));
    const max = Math.max(0, ...data.map(d => d.value)) || 1;
    const x = i => left + (i / (data.length - 1)) * (width - left - right);
    const y = n => top + (1 - (n - min) / (max - min || 1)) * (height - top - bottom);
    for (let t = 0; t <= 4; t++) {
      const value = min + ((max - min) * t) / 4;
      root.append(
        svg('line', { x1: left, x2: width - right, y1: y(value), y2: y(value), class: 'grid' }),
        svg('text', { x: left - 8, y: y(value) + 4, 'text-anchor': 'end' }, short(value))
      );
    }
    const every = Math.ceil(data.length / Math.max(2, Math.floor(width / 80)));
    data.forEach((d, i) => {
      if (i % every) return;
      const anchor = i === 0 ? 'start' : i === data.length - 1 ? 'end' : 'middle';
      root.appendChild(svg('text', { x: x(i), y: height - 8, 'text-anchor': anchor }, d.label));
    });
    root.appendChild(svg('polyline', { points: data.map((d, i) => x(i) + ',' + y(d.value)).join(' '), class: 'line' }));
    const step = (width - left - right) / (data.length - 1);
    data.forEach((d, i) => {
      root.appendChild(svg('circle', { cx: x(i), cy: y(d.value), r: 4, class: 'dot' }));
      const hit = svg('rect', { x: x(i) - step / 2, y: 0, width: step, height: height - bottom, class: 'hit' });
      hover(hit, d.label + ': ' + fmt(d.value) + ' (' + d.n + ' rows)');
      root.appendChild(hit);
    });
    return root;
  }

  $('file').addEventListener('change', guard(async e => {
    const f = await readFile(e.target);
    if (f) load(f.name, f.table);
  }));
  $('sample').addEventListener('click', guard(() => load('sample-orders.csv', E.parseCSV(window.Samples.orders))));
  $('clean').addEventListener('click', guard(() => {
    const opts = {};
    ['trim', 'casing', 'formats', 'dedupe', 'fill'].forEach(k => { opts[k] = $('opt-' + k).checked; });
    const before = info.score;
    const result = E.clean(table, opts);
    table = cleaned = result.table;
    render(false);
    const c = result.changes;
    $('changes').textContent = 'Quality score ' + before + ' → ' + info.score + '. Fixed ' + c.spacing + ' spacing, ' +
      c.casing + ' spelling, ' + c.formats + ' format issue(s); filled ' + c.filled + ' blank(s); removed ' + c.duplicates + ' duplicate(s).';
    $('download').hidden = false;
  }));
  $('download').addEventListener('click', () => download('cleaned.csv', E.toCSV(cleaned.headers, cleaned.rows)));
  ['group', 'value', 'fn'].forEach(id => $(id).addEventListener('change', guard(drawChart)));
  window.addEventListener('resize', () => { if (table && !$('analyze').hidden) drawChart(); });

  // ---- Compare ----
  function setFile(side, f) {
    if (side === 'a') fileA = f; else fileB = f;
    $('name-' + side).textContent = f.name + ' (' + f.table.rows.length + ' rows)';
    $('report').hidden = true;
    if (fileA && fileB) setupMapping();
  }

  function setupMapping() {
    const a = fileA.table.headers, b = fileB.table.headers;
    const auto = E.autoMap(a, b);
    options($('key'), a.map((h, i) => [i, h]), 0);
    $('pairs').replaceChildren(...a.map((h, i) => {
      const label = el('label', h + ' → ');
      const select = el('select');
      options(select, [[-1, '(ignore)'], ...b.map((t, j) => [j, t])], auto[i]);
      label.appendChild(select);
      return label;
    }));
    $('mapping').hidden = false;
  }

  const COLUMNS = ['Problem', 'ID', 'Column', 'Old value', 'New value'];

  function runCompare() {
    const mapping = [...$('pairs').querySelectorAll('select')].map(s => +s.value);
    report = E.compare(fileA.table, fileB.table, +$('key').value, mapping);
    const s = report.summary;
    tiles($('compare-tiles'), [
      ['Fully matching', s.clean + ' of ' + fileA.table.rows.length, s.matched + ' IDs found in both'],
      ['Missing', s.missing, 'not in the new file'],
      ['Extra', s.extra, 'only in the new file'],
      ['Changed values', s.mismatched],
      ['Duplicate IDs', s.duplicates, s.blankKeys ? s.blankKeys + ' rows have no ID' : '']
    ]);
    fillTable($('issues'), COLUMNS, report.issues.slice(0, 200));
    $('report-note').textContent = !report.issues.length ? 'The files match.'
      : report.issues.length > 200 ? 'Showing 200 of ' + report.issues.length + '. Download for the full list.' : '';
    $('report').hidden = false;
  }

  ['a', 'b'].forEach(side => $('file-' + side).addEventListener('change', guard(async e => {
    const f = await readFile(e.target);
    if (f) setFile(side, f);
  })));
  $('sample-compare').addEventListener('click', guard(() => {
    setFile('a', { name: 'old-system.csv', table: E.parseCSV(window.Samples.before) });
    setFile('b', { name: 'new-system.csv', table: E.parseCSV(window.Samples.after) });
    runCompare();
  }));
  $('run').addEventListener('click', guard(runCompare));
  $('download-report').addEventListener('click', () =>
    download('reconciliation-report.csv', E.toCSV(COLUMNS, report.issues)));

  document.querySelectorAll('.tab').forEach(tab => tab.addEventListener('click', () => {
    showError();
    document.querySelectorAll('.tab').forEach(t => t.classList.toggle('active', t === tab));
    ['analyze', 'compare'].forEach(id => { $(id).hidden = id !== tab.dataset.view; });
    if (table && tab.dataset.view === 'analyze') drawChart();
  }));
})();
