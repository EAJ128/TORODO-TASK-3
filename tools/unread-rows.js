// Writes the second list: register rows the import could not read, each with its reason.
// Run the import first, then:  npm run unread
// Reads output/import-report.csv and the register export. Phone numbers and names are left out.
import { readFileSync, writeFileSync } from 'node:fs';
import { csvCell, parseCsv } from '../src/csv.js';

const UNREAD = new Set(['BAD_DATE', 'BAD_TIME', 'UNKNOWN_PITCH', 'NEEDS_PHONE']);
const read = (file) => parseCsv(readFileSync(file, 'utf8'));

for (const [source, report, out] of [
  ['data/register-export.csv', 'output/import-report.csv', 'output/unread-rows.csv'],
  ['data/register-sample.csv', 'output/register-sample-report.csv', 'output/register-sample-unread-rows.csv'],
]) {
  const rows = new Map(read(source).map((r) => [r.row_no, r]));
  const unread = read(report).filter((l) => UNREAD.has(l.outcome));
  const lines = unread.map((l) => {
    const r = rows.get(l.row_no);
    return [l.row_no, r.venue, r.court, r.date, r.time, l.outcome, l.note].map(csvCell).join(',');
  });
  writeFileSync(out, ['row_no,venue,court,date,time,outcome,reason', ...lines].join('\n') + '\n');
  console.log(`${out}: ${unread.length} rows`);
}
