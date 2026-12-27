// Imports the desk register into the bookings table. Rules: docs/register-import-rules.md.
import { clock } from '../clock.js';
import { parseCsv } from '../csv.js';
import { weekdayOf } from '../ist.js';
import { priceFor } from '../tariff.js';
import { getPitch, makeSlotId, openHoursOf } from '../venues.js';
import { isCancelled, normalisePhone, parseDate, parsePaid, parsePitch, parseRecurrence, parseTimeRange } from './parse.js';

export const GO_LIVE = '2026-12-15';
export const OUTCOMES = ['IMPORTED', 'DUPLICATE', 'CONFLICT_ONLINE', 'CONFLICT_REGISTER', 'PAST', 'CLOSED',
  'CANCELLED', 'BAD_DATE', 'BAD_TIME', 'UNKNOWN_PITCH', 'NEEDS_PHONE'];

/** Booking reference for a slot imported from a register row: RG-0412-20261219-18 (rule 4.5). */
export function refFor(rowNo, slotId) {
  const m = /^(.+)-(\d{4})-(\d{2})-(\d{2})-(\d{2})$/.exec(slotId);
  return `RG-${String(rowNo).padStart(4, '0')}-${m[2]}${m[3]}${m[4]}-${m[5]}`;
}

/** '2026-12-31' plus 1 day -> '2027-01-01'. */
export function addDays(date, n) {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

/**
 * Imports the register CSV text and returns the report, sorted by row number (rule 6):
 *   { rowNo: 901, slotId: 'VN-C1-2026-12-19-18', outcome: 'IMPORTED', bookingRef: 'RG-0901-20261219-18', note: '' }
 * A row-level outcome (CANCELLED, BAD_DATE, ...) has slotId '' and bookingRef ''.
 * Everything runs in one transaction, and running the same file again adds nothing.
 */
export function importRegister(db, csvText) {
  const rows = parseCsv(csvText)
    .map((r) => ({ ...r, rowNo: Number(r.row_no) }))
    // Rule 4.1: the form time decides who booked first, not the place in the file.
    .sort((a, b) => a.entered_at.trim().localeCompare(b.entered_at.trim()) || a.rowNo - b.rowNo);

  const findLive = db.prepare(`SELECT ref, phone, source FROM bookings WHERE slot_id = ? AND status = 'booked'`);
  const findRef = db.prepare('SELECT status FROM bookings WHERE ref = ?');
  const insert = db.prepare(
    `INSERT INTO bookings
       (ref, slot_id, pitch_id, date, hour, customer_name, phone, amount_paise, paid_paise, source, register_row, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'register', ?, ?)`,
  );

  const report = [];
  db.exec('BEGIN IMMEDIATE');
  try {
    for (const row of rows) importRow(row);
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
  // Array sort is stable, so the lines of one row stay in date and hour order (rule 6).
  return report.sort((a, b) => a.rowNo - b.rowNo);

  function add(rowNo, slotId, outcome, bookingRef = '', note = '') {
    report.push({ rowNo, slotId, outcome, bookingRef, note });
  }

  /** Rules 4.2 to 4.4 for one register row. */
  function importRow(row) {
    const { rowNo } = row;
    const reject = (outcome, note) => add(rowNo, '', outcome, '', note);

    if (isCancelled(row.notes)) return reject('CANCELLED', 'notes say cancelled or moved away');
    const date = parseDate(row.date);
    if (!date) return reject('BAD_DATE', `cannot read the date "${row.date.trim()}"`);
    const repeat = parseRecurrence(row.notes);
    if (repeat === 'BAD') return reject('BAD_DATE', `cannot read the repeat "${row.notes.trim()}"`);
    const dates = repeat ? repeatDates(date, repeat) : [date];
    if (dates.length === 0) return reject('BAD_DATE', `the repeat "${row.notes.trim()}" gives no dates`);
    const hours = parseTimeRange(row.time);
    if (!hours) return reject('BAD_TIME', `cannot read the time "${row.time.trim()}"`);
    const pitchId = parsePitch(row.venue, row.court);
    if (!pitchId) return reject('UNKNOWN_PITCH', `unknown venue or court "${row.venue.trim()}" / "${row.court.trim()}"`);
    const phone = normalisePhone(row.phone);
    if (!phone) return reject('NEEDS_PHONE', row.phone.trim() ? 'the phone number is not a valid mobile number' : 'the phone number is blank');

    const paid = parsePaid(row.paid);
    let advanceLeft = !repeat && paid.kind === 'advance' ? paid.paise : 0;
    const { venue } = getPitch(pitchId);
    const name = row.customer.trim() || '(no name)';

    for (const day of dates) {
      const open = openHoursOf(venue, day);
      for (const hour of hours) {
        const slotId = makeSlotId(pitchId, day, hour);
        const ref = refFor(rowNo, slotId);
        if (day < GO_LIVE) { add(rowNo, slotId, 'PAST', '', 'before go-live'); continue; }
        if (!open.includes(hour)) { add(rowNo, slotId, 'CLOSED', '', 'the venue is closed at this time'); continue; }

        const own = findRef.get(ref);
        if (own) {
          add(rowNo, slotId, 'IMPORTED', ref, own.status === 'cancelled' ? 'cancelled in the desk app; not booked again' : '');
          continue;
        }
        const holder = findLive.get(slotId);
        if (holder) {
          if (holder.phone === phone) add(rowNo, slotId, 'DUPLICATE', holder.ref, 'same phone already has this slot');
          else if (holder.source === 'online') add(rowNo, slotId, 'CONFLICT_ONLINE', holder.ref, 'call the customer: sold on the website');
          else add(rowNo, slotId, 'CONFLICT_REGISTER', holder.ref, 'call the customer: an earlier booking has the slot');
          continue;
        }

        const price = priceFor(pitchId, day, hour);
        let paidPaise = 0;
        if (!repeat && paid.kind === 'full') paidPaise = price;
        else if (advanceLeft > 0) {
          paidPaise = Math.min(price, advanceLeft);
          advanceLeft -= paidPaise;
        }
        insert.run(ref, slotId, pitchId, day, hour, name, phone, price, paidPaise, rowNo, clock.now());
        add(rowNo, slotId, 'IMPORTED', ref);
      }
    }
  }
}

/** Every listed weekday from the first date to the till date, both included (rule 3.6). */
function repeatDates(from, { days, until }) {
  const dates = [];
  for (let d = from; d <= until; d = addDays(d, 1)) {
    if (days.includes(weekdayOf(d))) dates.push(d);
  }
  return dates;
}
