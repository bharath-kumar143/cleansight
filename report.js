// Analysis report and optional output template.
(function (root) {
  'use strict';
  const E = root.Engine;
  const fmt = n => Number(n).toLocaleString('en-IN', { maximumFractionDigits: 2 });
  const MONEY = /amount|revenue|sales|total|value/i;
  const FIXES = { trim: true, casing: true, formats: true, dedupe: true, fill: false };

  // answer: 'yes' (use as is), 'no' (clean first) or 'check' (decide from the data).
  function prepare(table, answer) {
    const found = E.profile(table);
    const dirty = found.duplicates > 0 || found.columns.some(c => c.spacing || c.casing);
    if (answer === 'yes') return { table, note: 'Data used as provided, as you said it is already clean.' };
    if (answer === 'check' && !dirty) return { table, note: 'Checked: no duplicates, spacing or spelling problems, so no cleaning was needed.' };
    const result = E.clean(table, FIXES);
    const c = result.changes;
    return {
      table: result.table,
      note: 'Cleaned before analysis: removed ' + c.duplicates + ' duplicate row(s), fixed ' + c.spacing + ' spacing and ' +
        c.casing + ' spelling issue(s), standardised ' + c.formats + ' value(s). Blank cells were left blank.'
    };
  }

  function build(table, answer) {
    const prepared = prepare(table, answer);
    const data = prepared.table;
    const info = E.profile(data);
    const columns = info.columns.map((c, i) => Object.assign({ i }, c));
    const numbers = columns.filter(c => c.type === 'number' && !c.isId);
    const main = numbers.find(c => MONEY.test(c.name)) || numbers[0];
    const date = columns.find(c => c.type === 'date');
    const groups = columns.filter(c => c.type === 'text' && !c.isId && c.unique > 1 && c.unique <= 50).slice(0, 4);
    const sections = [];
    const overview = [['Rows analysed', fmt(info.rowCount)], ['Columns', columns.length], ['Data quality score', info.score + ' / 100']];
    if (date) overview.push(['Period', date.min + ' to ' + date.max]);
    sections.push({ title: 'Overview', headers: ['Item', 'Value'], rows: overview });

    if (numbers.length) {
      sections.push({
        title: 'Key figures',
        headers: ['Column', 'Total', 'Average', 'Lowest', 'Highest'],
        rows: numbers.slice(0, 6).map(c => {
          const values = data.rows.map(r => E.toNumber(r[c.i])).filter(n => n !== null);
          return [c.name, fmt(values.reduce((a, b) => a + b, 0)), fmt(c.mean), fmt(c.min), fmt(c.max)];
        })
      });
    }

    const measure = main ? main.name : 'Rows';
    const fn = main ? 'sum' : 'count';
    const share = (value, all) => all ? (value / all * 100).toFixed(1) + '%' : '';
    groups.forEach(g => {
      const list = E.aggregate(data, info, g.i, main ? main.i : 0, fn);
      if (!list.length) return;
      const all = list.reduce((a, d) => a + d.value, 0);
      const top = list[0];
      sections.push({
        title: measure + ' by ' + g.name,
        note: 'Highest: ' + top.label + ' with ' + fmt(top.value) + ' (' + share(top.value, all) + ' of the total).',
        headers: [g.name, measure, 'Share'],
        rows: list.map(d => [d.label, fmt(d.value), share(d.value, all)])
      });
    });

    if (date) {
      const months = E.aggregate(data, info, date.i, main ? main.i : 0, fn);
      sections.push({
        title: 'Monthly trend of ' + measure,
        headers: ['Month', measure, 'Change from previous'],
        rows: months.map((m, i) => {
          const before = i ? months[i - 1].value : 0;
          return [m.label, fmt(m.value), before ? ((m.value - before) / Math.abs(before) * 100).toFixed(1) + '%' : ''];
        })
      });
    }

    sections.push({ title: 'Data notes to check', headers: ['Note'], rows: E.insights(info).map(t => [t]) });
    return { note: prepared.note, sections, table: data };
  }

  // Rearranges the data into the template's columns. mapping[i] is a data column or -1.
  function applyTemplate(table, templateHeaders, mapping) {
    return {
      headers: templateHeaders,
      rows: table.rows.map(row => templateHeaders.map((_, i) => mapping[i] >= 0 ? row[mapping[i]] : ''))
    };
  }

  root.Report = { build, applyTemplate };
  if (!document.getElementById('report-card')) return;

  const $ = id => document.getElementById(id);
  const el = (tag, text, cls) => {
    const node = document.createElement(tag);
    if (text !== undefined) node.textContent = text;
    if (cls) node.className = cls;
    return node;
  };
  let current = null, template = null;

  function render(report) {
    const box = $('report-out');
    box.replaceChildren(el('h2', 'Analysis report: ' + $('filename').textContent), el('p', report.note, 'muted'));
    report.sections.forEach(s => {
      const table = el('table');
      const head = el('tr');
      s.headers.forEach(h => head.appendChild(el('th', String(h))));
      table.appendChild(head);
      s.rows.forEach(r => {
        const tr = el('tr');
        r.forEach(v => tr.appendChild(el('td', String(v))));
        table.appendChild(tr);
      });
      const wrap = el('div', undefined, 'report-table');
      wrap.appendChild(table);
      box.appendChild(el('h3', s.title));
      if (s.note) box.appendChild(el('p', s.note));
      box.appendChild(wrap);
    });
  }

  function save(name, content, type) {
    const a = el('a');
    a.href = URL.createObjectURL(new Blob(['\uFEFF' + content], { type }));
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }

  $('make-report').addEventListener('click', () => {
    const data = root.CleanSight.current();
    if (!data) return;
    current = build(data, document.querySelector('input[name=clean-state]:checked').value);
    render(current);
    $('report-actions').hidden = false;
  });
  $('save-report').addEventListener('click', () => {
    const style = 'body{font-family:Segoe UI,Arial,sans-serif;margin:32px;color:#111}table{border-collapse:collapse;margin-bottom:16px}th,td{border:1px solid #ccc;padding:4px 10px;text-align:left}';
    save('analysis-report.html', '<!DOCTYPE html><meta charset="utf-8"><title>Analysis report</title><style>' + style + '</style>' + $('report-out').innerHTML, 'text/html');
  });
  $('save-data').addEventListener('click', () => save('analysed-data.csv', E.toCSV(current.table.headers, current.table.rows), 'text/csv'));
  $('print-report').addEventListener('click', () => root.print());

  function showTemplate() {
    const data = root.CleanSight.current();
    if (!template || !data) return;
    const auto = E.autoMap(template.headers, data.headers);
    $('template-pairs').replaceChildren(...template.headers.map((h, i) => {
      const label = el('label', h + ' \u2190 ');
      const select = el('select');
      [[-1, '(leave blank)']].concat(data.headers.map((t, j) => [j, t])).forEach(([value, text]) => {
        const option = el('option', text);
        option.value = value;
        select.appendChild(option);
      });
      select.value = auto[i];
      label.appendChild(select);
      return label;
    }));
    $('template-download').hidden = false;
  }

  $('template-file').addEventListener('change', async event => {
    const file = event.target.files[0];
    event.target.value = '';
    if (!file) return;
    try {
      if (file.size > 10 * 1024 * 1024) throw new Error('Please use a file under 10 MB.');
      template = await root.Excel.readTable(file);
      $('template-name').textContent = file.name + ' (' + template.headers.length + ' columns)';
      showTemplate();
    } catch (err) {
      $('template-name').textContent = err.message;
    }
  });
  $('template-download').addEventListener('click', () => {
    const mapping = [...$('template-pairs').querySelectorAll('select')].map(s => +s.value);
    const out = applyTemplate(root.CleanSight.current(), template.headers, mapping);
    save('output-in-template.csv', E.toCSV(out.headers, out.rows), 'text/csv');
  });
  document.addEventListener('cleansight:load', () => {
    current = null;
    $('report-out').replaceChildren();
    $('report-actions').hidden = true;
    showTemplate();
  });
})(window);
