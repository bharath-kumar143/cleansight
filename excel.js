// Reads the first sheet of an .xlsx file in the browser, with no libraries.
// An .xlsx file is a ZIP archive of XML files.
(function (root) {
  'use strict';
  const MAX_PART = 40 * 1024 * 1024;

  async function unzip(buffer) {
    const view = new DataView(buffer);
    let end = buffer.byteLength - 22;
    while (end >= 0 && view.getUint32(end, true) !== 0x06054b50) end--;
    if (end < 0) throw new Error('This is not a valid .xlsx file.');
    const count = view.getUint16(end + 10, true);
    let pos = view.getUint32(end + 16, true);
    const files = new Map();
    const decoder = new TextDecoder();
    for (let i = 0; i < count; i++) {
      const method = view.getUint16(pos + 10, true);
      const packed = view.getUint32(pos + 20, true);
      const size = view.getUint32(pos + 24, true);
      const nameLength = view.getUint16(pos + 28, true);
      const skip = view.getUint16(pos + 30, true) + view.getUint16(pos + 32, true);
      const local = view.getUint32(pos + 42, true);
      const name = decoder.decode(new Uint8Array(buffer, pos + 46, nameLength));
      const start = local + 30 + view.getUint16(local + 26, true) + view.getUint16(local + 28, true);
      files.set(name, { method, size, bytes: new Uint8Array(buffer, start, packed) });
      pos += 46 + nameLength + skip;
    }
    return files;
  }

  async function text(files, name) {
    const file = files.get(name);
    if (!file) return null;
    if (file.size > MAX_PART) throw new Error('This workbook is too large. Save the sheet as CSV.');
    if (file.method === 0) return new TextDecoder().decode(file.bytes);
    const stream = new Blob([file.bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
    return new Response(stream).text();
  }

  const xml = source => new DOMParser().parseFromString(source, 'application/xml');
  const all = (node, tag) => [...node.getElementsByTagNameNS('*', tag)];
  const joined = node => all(node, 't').filter(t => t.parentNode.localName !== 'rPh').map(t => t.textContent).join('');

  function dateStyles(source) {
    if (!source) return new Set();
    const doc = xml(source);
    const custom = new Map(all(doc, 'numFmt').map(f => [+f.getAttribute('numFmtId'), f.getAttribute('formatCode')]));
    const list = all(doc, 'cellXfs')[0];
    const result = new Set();
    if (!list) return result;
    all(list, 'xf').forEach((xf, index) => {
      const id = +xf.getAttribute('numFmtId');
      const code = (custom.get(id) || '').replace(/"[^"]*"|\[[^\]]*\]/g, '');
      if ((id >= 14 && id <= 17) || id === 22 || /[yd]/i.test(code)) result.add(index);
    });
    return result;
  }

  const columnIndex = ref => [...ref.replace(/[0-9]/g, '')].reduce((n, c) => n * 26 + c.charCodeAt(0) - 64, 0) - 1;

  async function read(buffer) {
    const files = await unzip(buffer);
    const workbook = await text(files, 'xl/workbook.xml');
    if (!workbook) throw new Error('This is not a valid .xlsx file.');
    const book = xml(workbook);
    const first = all(book, 'sheet')[0];
    const relationId = first.getAttribute('r:id');
    const relation = all(xml(await text(files, 'xl/_rels/workbook.xml.rels')), 'Relationship')
      .find(r => r.getAttribute('Id') === relationId);
    let path = relation.getAttribute('Target').replace(/^\//, '');
    if (path.indexOf('xl/') !== 0) path = 'xl/' + path;

    const sharedSource = await text(files, 'xl/sharedStrings.xml');
    const shared = sharedSource ? all(xml(sharedSource), 'si').map(joined) : [];
    const dates = dateStyles(await text(files, 'xl/styles.xml'));
    const properties = all(book, 'workbookPr')[0];
    const offset = properties && /^(1|true)$/.test(properties.getAttribute('date1904') || '') ? 1462 : 0;

    const rows = all(xml(await text(files, path)), 'row').map(row => {
      const cells = [];
      all(row, 'c').forEach(cell => {
        const at = cell.getAttribute('r') ? columnIndex(cell.getAttribute('r')) : cells.length;
        const type = cell.getAttribute('t');
        const v = all(cell, 'v')[0];
        let value = v ? v.textContent : '';
        if (type === 's') value = shared[+value] || '';
        else if (type === 'inlineStr') value = joined(cell);
        else if (type === 'b') value = value === '1' ? 'TRUE' : 'FALSE';
        else if (!type && value !== '' && dates.has(+cell.getAttribute('s'))) {
          value = new Date(Date.UTC(1899, 11, 30) + Math.floor(+value + offset) * 86400000).toISOString().slice(0, 10);
        }
        cells[at] = value;
      });
      return Array.from(cells, c => c ?? '');
    });
    return rows.filter(r => r.some(v => String(v).trim() !== ''));
  }

  const quote = v => '"' + String(v).replace(/"/g, '""') + '"';

  // Returns the same { headers, rows } shape for CSV and Excel files.
  async function readTable(file) {
    if (/\.xls$/i.test(file.name)) throw new Error('Old .xls files are not supported. Save it as .xlsx or CSV.');
    if (!/\.xlsx$/i.test(file.name)) return root.Engine.parseCSV(await file.text());
    const rows = await read(await file.arrayBuffer());
    if (!rows.length) throw new Error('The first sheet is empty.');
    const width = rows.reduce((n, r) => Math.max(n, r.length), 0);
    const csv = rows.map(r => Array.from({ length: width }, (_, i) => quote(r[i] ?? '')).join(',')).join('\n');
    return root.Engine.parseCSV(csv);
  }

  root.Excel = { read, readTable };
})(window);
