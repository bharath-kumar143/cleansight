// Draws the example sheets and sends each landing button to the right part of the tool.
(function () {
  'use strict';
  const $ = id => document.getElementById(id);

  // A leading '!' marks a messy cell (red), '+' marks a fixed or filled cell (green).
  function sheet(caption, file, rows) {
    const letters = 'ABCDEF';
    let html = '<figure><figcaption>' + caption + '</figcaption><div class="win"><div class="bar">' + file + '</div><div class="scroll"><table><tr><th></th>';
    rows[0].forEach((_, i) => { html += '<th>' + letters[i] + '</th>'; });
    html += '</tr>';
    rows.forEach((row, r) => {
      html += '<tr' + (r ? '' : ' class="head"') + '><th>' + (r + 1) + '</th>';
      row.forEach(v => {
        const cls = v[0] === '!' ? 'bad' : v[0] === '+' ? 'good' : '';
        html += '<td class="' + cls + '">' + (cls ? v.slice(1) : v) + '</td>';
      });
      html += '</tr>';
    });
    return html + '</table></div><div class="sheet-tab">Sheet1</div></div></figure>';
  }

  function example(id, title, sub, button, left, right, note) {
    return '<section class="example" id="example-' + id + '"><h2>' + title + '</h2><p class="sub">' + sub + '</p><div class="pair">' +
      left + right + '</div><p class="note">' + note + '</p><button class="cta" data-goal="' + id + '">' + button + '</button></section>';
  }

  $('examples').innerHTML =
    example('clean', 'Clean my data', 'Removes repeated rows, extra spaces and mixed spellings.', 'Clean my data',
      sheet('Before: messy', 'sales.xlsx', [['Name','City','Date','Amount'],['Asha','Hyderabad','05/01/2026','!1,200'],['!Asha','!&nbsp;&nbsp;&nbsp;Hyderabad','!05/01/2026','!1,200'],['Ravi','Pune','06/01/2026','!&#8377;850'],['Meena','!PUNE','!07-01-2026','950']]),
      sheet('After: clean', 'sales_clean.csv', [['Name','City','Date','Amount'],['Asha','Hyderabad','+2026-01-05','+1200'],['Ravi','Pune','+2026-01-06','+850'],['Meena','+Pune','+2026-01-07','950']]),
      'Red cells have a problem. Green cells were fixed. The repeated row was removed.') +
    example('template', 'Fill my template', 'Turn your messy data into ready-to-use templates.', 'Use my template',
      sheet('Your file', 'export.xlsx', [['cust_nm','town','amt'],['Asha','Hyderabad','1200'],['Ravi','Pune','850'],['Meena','Pune','950']]),
      sheet('Your template, filled', 'template_filled.csv', [['Customer Name','Amount','City'],['+Asha','+1200','+Hyderabad'],['+Ravi','+850','+Pune'],['+Meena','+950','+Pune']]),
      'You match each template column to a column in your file.') +
    example('report', 'Create my report', 'Add your data and get your report in seconds.', 'Build my report',
      sheet('Your data', 'sales_clean.csv', [['Name','City','Amount'],['Asha','Hyderabad','1200'],['Ravi','Pune','850'],['Meena','Pune','950']]),
      sheet('Your report', 'analysis_report', [['City','Sales','Share'],['Pune','+1,800','+60%'],['Hyderabad','+1,200','+40%'],['Total','+3,000','+100%']]),
      'The report also shows a monthly trend and data warnings.') +
    example('compare', 'Compare two files', 'Moved data to a new system? Find what is missing or changed.', 'Compare my files',
      sheet('Old and new files', 'old.xlsx + new.xlsx', [['ID','Old amount','New amount'],['C001','500','500'],['C002','750','!800'],['C003','900','!not there']]),
      sheet('What you get', 'differences', [['ID','Result'],['C001','+Same'],['C002','!Changed'],['C003','!Missing']]),
      'You choose the ID column that links the two files.');

  const targets = { clean: 'opt-trim', template: 'template-file', report: 'make-report' };
  let goal = null;

  const scrollTo = node => node.scrollIntoView({ block: 'start' });

  function showGoal() {
    const node = goal && $(targets[goal]);
    if (node) scrollTo(node.closest('.card'));
  }

  function start(chosen) {
    goal = chosen;
    const view = chosen === 'compare' ? 'compare' : 'analyze';
    document.querySelector('.tab[data-view="' + view + '"]').click();
    // With a file already loaded, go straight to the chosen step.
    if (targets[goal] && !$('results').hidden) showGoal();
    else scrollTo($('tool-title'));
  }

  document.addEventListener('click', event => {
    const button = event.target.closest('[data-goal]');
    if (button) start(button.dataset.goal);
  });
  document.addEventListener('cleansight:load', () => setTimeout(showGoal, 0));
})();
