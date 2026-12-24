(async function () {
  const E = window.Engine, lines = [];
  let failed = 0;
  function check(name, actual, expected) {
    const ok = JSON.stringify(actual) === JSON.stringify(expected);
    if (!ok) failed++;
    lines.push((ok ? 'PASS ' : 'FAIL ') + name + (ok ? '' : ' got ' + JSON.stringify(actual) + ' expected ' + JSON.stringify(expected)));
  }

  check('quoted CSV', E.parseCSV('a,b\n"x,y","say ""hi"""\n').rows, [['x,y', 'say "hi"']]);
  check('semicolon and duplicate headers', E.parseCSV('a;a\r\n1;2').headers, ['a', 'a_2']);
  check('Indian number format', E.toNumber('₹1,20,000'), 120000);
  check('not a number', [E.toNumber('1,2'), E.toNumber('12abc')], [null, null]);
  check('impossible date', E.toDate('31/02/2026'), null);
  check('formula guard', E.toCSV(['a'], [['=1+1'], ['-5']]), "a\r\n'=1+1\r\n-5");

  const orders = E.parseCSV(window.Samples.orders);
  const info = E.profile(orders);
  check('duplicates found', info.duplicates, 3);
  check('amount is numeric with one invalid', [info.columns[5].type, info.columns[5].invalid], ['number', 1]);
  const cleaned = E.clean(orders, { trim: true, casing: true, formats: true, dedupe: true, fill: true });
  const after = E.profile(cleaned.table);
  check('duplicates removed', after.duplicates, 0);
  check('blanks filled', after.columns.reduce((a, c) => a + c.missing, 0), 0);
  check('spelling unified', after.columns[2].casing, 0);
  check('score improves', after.score > info.score, true);

  const a = E.parseCSV(window.Samples.before), b = E.parseCSV(window.Samples.after);
  const s = E.compare(a, b, 0, E.autoMap(a.headers, b.headers)).summary;
  check('reconciliation', [s.missing, s.extra, s.mismatched, s.duplicates], [2, 1, 4, 1]);

  const small = E.parseCSV('city,amt\nPune,10\nPune,30\nGoa,5');
  check('average by group', E.aggregate(small, E.profile(small), 0, 1, 'avg').map(d => [d.label, d.value]), [['Pune', 20], ['Goa', 5]]);

  const R = window.Report;
  const report = R.build(orders, 'check');
  check('report cleans dirty data', report.table.rows.length, 120);
  check('report keeps data when told it is clean', R.build(orders, 'yes').table.rows.length, 123);
  check('report has a city breakdown', report.sections.some(x => x.title === 'amount by city'), true);
  check('template layout', R.applyTemplate(small, ['Total', 'Town', 'Extra'], [1, 0, -1]).rows[0], ['10', 'Pune', '']);

  // Builds a tiny uncompressed .xlsx (a ZIP file) to exercise the Excel reader.
  function zip(files) {
    const enc = new TextEncoder(), parts = [], dir = [];
    let offset = 0;
    const header = (size, fields) => {
      const view = new DataView(new ArrayBuffer(size));
      fields.forEach(f => view[f[2] === 4 ? 'setUint32' : 'setUint16'](f[0], f[1], true));
      return new Uint8Array(view.buffer);
    };
    Object.keys(files).forEach(path => {
      const name = enc.encode(path), body = enc.encode(files[path]);
      const local = header(30, [[0, 0x04034b50, 4], [18, body.length, 4], [22, body.length, 4], [26, name.length, 2]]);
      const central = header(46, [[0, 0x02014b50, 4], [20, body.length, 4], [24, body.length, 4], [28, name.length, 2], [42, offset, 4]]);
      parts.push(local, name, body);
      dir.push(central, name);
      offset += 30 + name.length + body.length;
    });
    const dirSize = dir.reduce((n, p) => n + p.length, 0);
    const count = dir.length / 2;
    const end = header(22, [[0, 0x06054b50, 4], [8, count, 2], [10, count, 2], [12, dirSize, 4], [16, offset, 4]]);
    return new Blob(parts.concat(dir, [end])).arrayBuffer();
  }

  const book = await zip({
    'xl/workbook.xml': '<workbook xmlns:r="r"><sheets><sheet name="a" r:id="rId1"/></sheets></workbook>',
    'xl/_rels/workbook.xml.rels': '<Relationships><Relationship Id="rId1" Target="worksheets/sheet1.xml"/></Relationships>',
    'xl/sharedStrings.xml': '<sst><si><t>city</t></si><si><t>Pune</t></si></sst>',
    'xl/styles.xml': '<styleSheet><cellXfs><xf numFmtId="0"/><xf numFmtId="14"/></cellXfs></styleSheet>',
    'xl/worksheets/sheet1.xml': '<worksheet><sheetData><row><c r="A1" t="s"><v>0</v></c><c r="B1" t="inlineStr"><is><t>day</t></is></c></row><row><c r="A2" t="s"><v>1</v></c><c r="B2" s="1"><v>46023</v></c></row></sheetData></worksheet>'
  });
  check('excel sheet with dates', await window.Excel.read(book), [['city', 'day'], ['Pune', '2026-01-01']]);

  lines.unshift(failed ? failed + ' FAILED' : 'ALL ' + lines.length + ' PASSED');
  document.getElementById('out').textContent = lines.join('\n');
})();
