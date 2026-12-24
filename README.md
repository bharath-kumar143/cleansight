# CleanSight

Check, clean, chart and compare CSV data in the browser. No server and no dependencies; files are never uploaded.

## Problem
Analysts and implementation teams lose time finding blanks, duplicates and spelling variants, and proving that migrated data matches the source.

## Features
- Quality score from completeness, validity, uniqueness and consistency
- Column profiling: type detection, ranges, outliers (1.5 x IQR)
- One-click cleaning with a change summary and CSV download
- Bar and monthly trend charts with a table view
- Old vs new reconciliation by unique ID, with column mapping and a downloadable report

## Run
Open index.html. Open tests.html to run the tests.

## Deploy
Netlify: import this repository. There is no build command.

## Limits
- Files up to 10 MB
- Ambiguous dates such as 03/04/2026 are read as day/month
- All sample data is invented
