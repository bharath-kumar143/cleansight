(function () {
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

  lines.unshift(failed ? failed + ' FAILED' : 'ALL ' + lines.length + ' PASSED');
  document.getElementById('out').textContent = lines.join('\n');
})();
