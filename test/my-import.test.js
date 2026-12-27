// My own tests for rules the provided tests do not cover. Each is named after its rule.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { freshDb } from './helpers.js';
import { importRegister } from '../src/register/importer.js';
import { parseDate, parsePaid, parseTimeRange, normalisePhone } from '../src/register/parse.js';

const HEADER = 'row_no,entered_at,entered_by,venue,date,time,court,customer,phone,amount,paid,notes';
const row = (o = {}) => {
  const r = {
    row_no: 1, entered_at: '2026-12-09 10:00:00', entered_by: 'vn.desk1', venue: 'VN', date: '19/12/2026',
    time: '6-7 pm', court: 'Box 1', customer: 'Test', phone: '9826099999', amount: '', paid: 'N', notes: '', ...o,
  };
  return HEADER.split(',').map((k) => `"${r[k]}"`).join(',');
};
const run = (...rows) => {
  const { db } = freshDb();
  return { db, report: importRegister(db, [HEADER, ...rows].join('\n')) };
};

test('example: 3.1 a two-digit year means 20xx', () => {
  assert.equal(parseDate('01/01/27'), '2027-01-01');
});

test('3.1 mixed separators are not guessed', () => {
  assert.equal(parseDate('19/12-2026'), null);
});

test('3.2 12-1 pm starts at noon', () => {
  assert.deepEqual(parseTimeRange('12-1 pm'), [12]);
});

test('3.4 a phone written with 91 and spaces is read', () => {
  assert.equal(normalisePhone('91 98260 11001'), '9826011001');
});

test('3.7 a word that only starts with the letter y is not "paid"', () => {
  assert.deepEqual(parsePaid('yet to pay'), { kind: 'none', paise: 0 });
});

test('3.6 a repeat crosses into January and need not start on a listed weekday', () => {
  const { report } = run(row({ date: '30/12/2026', notes: 'every Fri till 8 Jan' }));
  assert.deepEqual(report.map((l) => l.slotId), ['VN-C1-2027-01-01-18', 'VN-C1-2027-01-08-18']);
});

test('4.2 a cancelled row is CANCELLED even when its date is impossible', () => {
  const { report } = run(row({ date: '31/11/2026', notes: 'cancelled' }));
  assert.equal(report[0].outcome, 'CANCELLED');
});

test('4.3 PAST beats CLOSED', () => {
  const { report } = run(row({ venue: 'PL', court: '', date: '14/12/2026' }));
  assert.equal(report[0].outcome, 'PAST');
});

test('4.1 with the same entered_at, the smaller row number keeps the slot', () => {
  const { report } = run(row({ row_no: 2, phone: '9826000002' }), row({ row_no: 1, phone: '9826000001' }));
  assert.deepEqual(report.map((l) => l.outcome), ['IMPORTED', 'CONFLICT_REGISTER']);
});

test('5 a booking cancelled in the desk app is not booked again, and the import does not crash', () => {
  const { db } = run(row());
  db.prepare(`UPDATE bookings SET status = 'cancelled' WHERE register_row = 1`).run();
  const report = importRegister(db, [HEADER, row()].join('\n'));
  assert.match(report[0].note, /cancelled/);
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM bookings WHERE register_row = 1').get().n, 1);
});
