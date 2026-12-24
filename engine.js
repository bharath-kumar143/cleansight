// Pure data logic: no DOM access, so tests.html can exercise it directly.
(function (root) {
  'use strict';

  const MISSING = new Set(['', 'na', 'n/a', 'null', 'none', 'nan', '-']);
  const isMissing = v => MISSING.has(String(v ?? '').trim().toLowerCase());
  const norm = v => String(v ?? '').trim().replace(/\s+/g, ' ').toLowerCase();
  const tidy = v => v.trim().replace(/\s+/g, ' ');

  function parseCSV(text) {
    text = String(text).replace(/^\uFEFF/, '');
    const firstLine = text.split(/\r?\n/, 1)[0];
    const delim = [',', ';', '\t', '|']
      .map(d => [d, firstLine.split(d).length])
      .sort((a, b) => b[1] - a[1])[0][0];
    const rows = [];
    let row = [], field = '', quoted = false;
    for (let i = 0; i < text.length; i++) {
      const c = text[i];
      if (quoted) {
        if (c === '"' && text[i + 1] === '"') { field += '"'; i++; }
        else if (c === '"') quoted = false;
        else field += c;
      } else if (c === '"' && field === '') quoted = true;
      else if (c === delim) { row.push(field); field = ''; }
      else if (c === '\n' || c === '\r') {
        if (c === '\r' && text[i + 1] === '\n') i++;
        row.push(field); field = '';
        rows.push(row); row = [];
      } else field += c;
    }
    if (field !== '' || row.length) { row.push(field); rows.push(row); }
    const data = rows.filter(r => r.some(v => v.trim() !== ''));
    if (!data.length) throw new Error('The file is empty.');
    const seen = {};
    const headers = data[0].map((h, i) => {
      const name = h.trim() || 'column_' + (i + 1);
      seen[name] = (seen[name] || 0) + 1;
      return seen[name] > 1 ? name + '_' + seen[name] : name;
    });
    return { headers, rows: data.slice(1).map(r => headers.map((_, i) => r[i] ?? '')) };
  }

  function toCSV(headers, rows) {
    const cell = v => {
      let s = String(v ?? '');
      // Stop spreadsheet apps from running a cell as a formula.
      if (/^[=+\-@\t\r]/.test(s) && toNumber(s) === null) s = "'" + s;
      return /[",\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
    };
    return [headers, ...rows].map(r => r.map(cell).join(',')).join('\r\n');
  }

  function toNumber(v) {
    let s = String(v ?? '').trim().replace(/^([+-]?)\s*[₹$€£]\s*/, '$1');
    // Commas are accepted only as thousands separators (western or Indian grouping).
    if (/^[+-]?\d{1,3}(,\d{2,3})*,\d{3}(\.\d+)?$/.test(s)) s = s.replace(/,/g, '');
    if (!/^[+-]?(\d+(\.\d+)?|\.\d+)$/.test(s)) return null;
    return Number(s);
  }

  // order: 'dmy' (default) or 'mdy' for dates that start with day or month.
  function toDate(v, order) {
    const s = String(v ?? '').trim();
    let y, m, d, p;
    if ((p = s.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})$/))) [, y, m, d] = p;
    else if ((p = s.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})$/))) {
      y = p[3];
      [d, m] = order === 'mdy' ? [p[2], p[1]] : [p[1], p[2]];
    } else return null;
    const t = Date.UTC(+y, +m - 1, +d);
    const check = new Date(t);
    return check.getUTCMonth() === +m - 1 && check.getUTCDate() === +d ? t : null;
  }
  const isoDate = t => new Date(t).toISOString().slice(0, 10);

  function dateOrder(values) {
    for (const v of values) {
      const p = String(v).trim().match(/^(\d{1,2})[-/](\d{1,2})[-/]\d{4}$/);
      if (p && +p[1] > 12) return 'dmy';
      if (p && +p[2] > 12) return 'mdy';
    }
    return 'dmy';
  }

  function quantile(sorted, q) {
    const pos = (sorted.length - 1) * q;
    const lo = Math.floor(pos);
    return sorted[lo] + (sorted[Math.min(lo + 1, sorted.length - 1)] - sorted[lo]) * (pos - lo);
  }

  function profileColumn(name, values) {
    const present = values.filter(v => !isMissing(v));
    const order = dateOrder(present);
    const share = fn => present.length ? present.filter(fn).length / present.length : 0;
    let type = 'text';
    if (share(v => toNumber(v) !== null) >= 0.8) type = 'number';
    else if (share(v => toDate(v, order) !== null) >= 0.8) type = 'date';
    const isId = /(^|[_\s])(id|code|phone|mobile|zip|pincode)($|[_\s])/i.test(name);

    const col = {
      name, type, order, isId,
      missing: values.length - present.length,
      unique: new Set(present.map(norm)).size,
      invalid: 0, spacing: 0, casing: 0, outliers: 0
    };
    col.spacing = present.filter(v => v !== tidy(v)).length;

    if (type === 'number') {
      const nums = present.map(toNumber).filter(n => n !== null).sort((a, b) => a - b);
      col.invalid = present.length - nums.length;
      col.min = nums[0];
      col.max = nums[nums.length - 1];
      col.mean = nums.reduce((a, b) => a + b, 0) / nums.length;
      col.median = quantile(nums, 0.5);
      const q1 = quantile(nums, 0.25), q3 = quantile(nums, 0.75), iqr = q3 - q1;
      if (!isId && iqr > 0) col.outliers = nums.filter(n => n < q1 - 1.5 * iqr || n > q3 + 1.5 * iqr).length;
    } else if (type === 'date') {
      const times = present.map(v => toDate(v, order)).filter(t => t !== null);
      col.invalid = present.length - times.length;
      col.min = isoDate(times.reduce((a, b) => Math.min(a, b)));
      col.max = isoDate(times.reduce((a, b) => Math.max(a, b)));
    } else {
      // Same word written with different capitals, e.g. "Pune" / "PUNE".
      const variants = new Map();
      for (const v of present) {
        const forms = variants.get(norm(v)) || new Map();
        forms.set(tidy(v), (forms.get(tidy(v)) || 0) + 1);
        variants.set(norm(v), forms);
      }
      col.canonical = new Map();
      for (const [key, forms] of variants) {
        const sorted = [...forms].sort((a, b) => b[1] - a[1]);
        col.canonical.set(key, sorted[0][0]);
        col.casing += sorted.slice(1).reduce((sum, f) => sum + f[1], 0);
      }
    }
    return col;
  }

  const rowKey = row => JSON.stringify(row.map(norm));

  function profile(table) {
    const { headers, rows } = table;
    const columns = headers.map((h, i) => profileColumn(h, rows.map(r => r[i])));
    const duplicates = rows.length - new Set(rows.map(rowKey)).size;
    const cells = rows.length * headers.length || 1;
    const sum = key => columns.reduce((a, c) => a + c[key], 0);
    const pct = bad => Math.max(0, Math.round((1 - bad) * 1000) / 10);
    const dimensions = {
      Completeness: pct(sum('missing') / cells),
      Validity: pct(sum('invalid') / cells),
      Uniqueness: pct(rows.length ? duplicates / rows.length : 0),
      Consistency: pct((sum('spacing') + sum('casing')) / cells)
    };
    const score = Math.floor(Object.values(dimensions).reduce((a, b) => a + b, 0) / 4);
    return { rowCount: rows.length, columns, duplicates, dimensions, score };
  }

  function clean(table, options) {
    const info = profile(table);
    const changes = { spacing: 0, casing: 0, formats: 0, filled: 0, duplicates: 0 };
    let rows = table.rows.map(row => row.map((value, i) => {
      const col = info.columns[i];
      let v = value;
      if (options.trim && tidy(v) !== v) { v = tidy(v); changes.spacing++; }
      if (isMissing(v)) {
        if (options.fill && col.type === 'number' && !col.isId) { changes.filled++; return String(col.median); }
        if (options.fill && col.type === 'text') { changes.filled++; return 'Unknown'; }
        return v;
      }
      if (options.casing && col.type === 'text') {
        const c = col.canonical.get(norm(v));
        if (c && c !== tidy(v)) { v = c; changes.casing++; }
      }
      if (options.formats) {
        let next = v;
        if (col.type === 'date') {
          const t = toDate(v, col.order);
          if (t !== null) next = isoDate(t);
        } else if (col.type === 'number' && !col.isId) {
          const n = toNumber(v);
          if (n !== null) next = String(n);
        }
        if (next !== v) { v = next; changes.formats++; }
      }
      return v;
    }));
    if (options.dedupe) {
      const seen = new Set();
      const before = rows.length;
      rows = rows.filter(r => !seen.has(rowKey(r)) && seen.add(rowKey(r)));
      changes.duplicates = before - rows.length;
    }
    return { table: { headers: table.headers, rows }, changes };
  }

  function sameValue(a, b) {
    if (isMissing(a) || isMissing(b)) return isMissing(a) && isMissing(b);
    const na = toNumber(a), nb = toNumber(b);
    if (na !== null && nb !== null) return Math.abs(na - nb) < 1e-9;
    const da = toDate(a), db = toDate(b);
    if (da !== null && db !== null) return da === db;
    return norm(a) === norm(b);
  }

  const squash = h => h.toLowerCase().replace(/[^a-z0-9]/g, '');
  function autoMap(sourceHeaders, targetHeaders) {
    return sourceHeaders.map(h => targetHeaders.findIndex(t => squash(t) === squash(h)));
  }

  // mapping[i] is the target column index for source column i, or -1 to ignore it.
  function compare(source, target, keyIndex, mapping) {
    const targetKey = mapping[keyIndex];
    if (targetKey < 0) throw new Error('Map the ID column to a column in the second file.');
    const index = (table, k) => {
      const map = new Map(), dupes = [];
      let blank = 0;
      for (const row of table.rows) {
        const key = norm(row[k]);
        if (!key) blank++;
        else if (map.has(key)) dupes.push(row[k].trim());
        else map.set(key, row);
      }
      return { map, dupes, blank };
    };
    const a = index(source, keyIndex), b = index(target, targetKey);
    const issues = [];
    let matched = 0, clean = 0;
    for (const [key, row] of a.map) {
      const other = b.map.get(key);
      if (!other) { issues.push(['Missing in new file', row[keyIndex], '', '', '']); continue; }
      matched++;
      let ok = true;
      mapping.forEach((j, i) => {
        if (j < 0 || i === keyIndex || sameValue(row[i], other[j])) return;
        ok = false;
        issues.push(['Value mismatch', row[keyIndex], source.headers[i], row[i], other[j]]);
      });
      if (ok) clean++;
    }
    for (const [key, row] of b.map) {
      if (!a.map.has(key)) issues.push(['Extra in new file', row[targetKey], '', '', '']);
    }
    a.dupes.forEach(k => issues.push(['Duplicate ID in old file', k, '', '', '']));
    b.dupes.forEach(k => issues.push(['Duplicate ID in new file', k, '', '', '']));
    const count = type => issues.filter(x => x[0] === type).length;
    return {
      issues,
      summary: {
        matched, clean,
        missing: count('Missing in new file'),
        extra: count('Extra in new file'),
        mismatched: count('Value mismatch'),
        duplicates: a.dupes.length + b.dupes.length,
        blankKeys: a.blank + b.blank
      }
    };
  }

  // groupIdx: column to group by. valueIdx: numeric column, ignored for 'count'.
  function aggregate(table, info, groupIdx, valueIdx, fn) {
    const group = info.columns[groupIdx];
    const groups = new Map();
    for (const row of table.rows) {
      const raw = row[groupIdx];
      let label;
      if (group.type === 'date') {
        const t = toDate(raw, group.order);
        if (t === null) continue;
        label = isoDate(t).slice(0, 7);
      } else {
        label = isMissing(raw) ? '(blank)' : (group.canonical?.get(norm(raw)) ?? raw.trim());
      }
      const n = fn === 'count' ? 1 : toNumber(row[valueIdx]);
      if (n === null) continue;
      if (!groups.has(label)) groups.set(label, []);
      groups.get(label).push(n);
    }
    let out = [...groups].map(([label, list]) => {
      const total = list.reduce((x, y) => x + y, 0);
      return { label, value: fn === 'avg' ? total / list.length : total, total, n: list.length };
    });
    if (group.type === 'date') return out.sort((x, y) => x.label.localeCompare(y.label));
    out.sort((x, y) => y.value - x.value);
    if (out.length > 12) {
      const rest = out.slice(11);
      const total = rest.reduce((a, r) => a + r.total, 0);
      const n = rest.reduce((a, r) => a + r.n, 0);
      out = out.slice(0, 11);
      out.push({ label: 'Other (' + rest.length + ' groups)', value: fn === 'avg' ? total / n : total, total, n });
    }
    return out;
  }

  function insights(info) {
    const out = [];
    const rows = info.rowCount || 1;
    if (info.duplicates) out.push(info.duplicates + ' duplicate row(s) would inflate totals. Remove them before reporting.');
    for (const c of info.columns) {
      const name = '"' + c.name + '"';
      const gap = c.missing / rows;
      if (gap >= 0.05) out.push(name + ' is ' + Math.round(gap * 100) + '% empty. Check the source before relying on it.');
      if (c.invalid) out.push(name + ' has ' + c.invalid + ' value(s) that are not a valid ' + c.type + '.');
      if (c.casing) out.push(name + ' spells the same value in different ways (' + c.casing + ' row(s)), which splits groups in reports.');
      if (c.outliers) out.push(name + ' has ' + c.outliers + ' unusual value(s) outside the typical range. Confirm they are real.');
    }
    if (!out.length) out.push('No major quality problems found.');
    return out;
  }

  root.Engine = { parseCSV, toCSV, toNumber, toDate, profile, clean, compare, autoMap, aggregate, insights, isMissing };
})(typeof window !== 'undefined' ? window : globalThis);
