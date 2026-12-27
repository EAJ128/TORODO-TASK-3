// The front-desk day sheet, check-in and desk payments. Rules: docs/desk-rules.md.
import { ApiError } from './http.js';
import { istMs, istParts, isValidDate, weekdayOf } from './ist.js';
import { getVenue, openHoursOf } from './venues.js';

const slotTime = (hour) => `${String(hour).padStart(2, '0')}:00`;

/** Rule D2: what the desk may see about one booking. Never the full phone number. */
export function bookingView(row) {
  return {
    id: row.id,
    ref: row.ref,
    slotId: row.slot_id,
    start: slotTime(row.hour),
    name: row.customer_name,
    phoneLast4: row.phone.slice(-4),
    source: row.source,
    amountPaise: row.amount_paise,
    paidPaise: row.paid_paise,
    duePaise: row.amount_paise - row.paid_paise,
    checkin: row.checkin ?? null,
  };
}

/** Rules D1 and D3: GET /api/desk/day?venue=VN&date=2026-12-19 */
export function daySheet(db, venueId, date) {
  const venue = getVenue(venueId);
  if (!venue) throw new ApiError(404, 'NO_SUCH_VENUE', 'There is no such venue.');
  if (!isValidDate(date)) throw new ApiError(400, 'INVALID_INPUT', 'Give the date as YYYY-MM-DD.');

  const hours = openHoursOf(venue, date);
  const inVenue = new Set(venue.pitches.map((p) => p.id));
  const open = new Set(hours);
  const shown = db.prepare(`SELECT * FROM bookings WHERE date = ? AND status = 'booked' ORDER BY hour`)
    .all(date)
    .filter((b) => inVenue.has(b.pitch_id) && open.has(b.hour));
  const byCell = new Map(shown.map((b) => [`${b.pitch_id} ${b.hour}`, bookingView(b)]));

  const totals = { bookings: 0, arrived: 0, noShow: 0, amountPaise: 0, paidPaise: 0, duePaise: 0 };
  for (const b of byCell.values()) {
    totals.bookings += 1;
    if (b.checkin === 'arrived') totals.arrived += 1;
    if (b.checkin === 'no_show') totals.noShow += 1;
    totals.amountPaise += b.amountPaise;
    totals.paidPaise += b.paidPaise;
    totals.duePaise += b.duePaise;
  }

  return {
    venue: { id: venue.id, name: venue.name },
    date,
    weekday: weekdayOf(date),
    closed: hours.length === 0,
    pitches: venue.pitches,
    rows: hours.map((h) => ({
      start: slotTime(h),
      end: slotTime(h + 1),
      cells: venue.pitches.map((p) => byCell.get(`${p.id} ${h}`) ?? null),
    })),
    totals,
  };
}

/** The live booking with this id, or the right error. */
function liveBooking(db, id) {
  const row = /^\d{1,15}$/.test(id) ? db.prepare('SELECT * FROM bookings WHERE id = ?').get(Number(id)) : undefined;
  if (!row) throw new ApiError(404, 'NO_SUCH_BOOKING', 'There is no such booking.');
  if (row.status === 'cancelled') throw new ApiError(409, 'CANCELLED', 'This booking was cancelled.');
  return row;
}

const viewById = (db, id) => bookingView(db.prepare('SELECT * FROM bookings WHERE id = ?').get(id));

/** Rule D4: POST /api/desk/bookings/:id/checkin  { "status": "arrived" | "no_show" | null } */
export function setCheckin(db, id, body, now) {
  const status = body?.status;
  if (![null, 'arrived', 'no_show'].includes(status)) {
    throw new ApiError(400, 'INVALID_INPUT', 'Status must be "arrived", "no_show" or null.');
  }
  const row = liveBooking(db, id);
  if (istParts(now).date > row.date) throw new ApiError(422, 'DAY_CLOSED', 'That day is over.');
  const start = istMs(row.date, row.hour);
  if (status === 'arrived' && now < start - 30 * 60_000) {
    throw new ApiError(422, 'TOO_EARLY', 'Arrived can be marked from 30 minutes before the start.');
  }
  if (status === 'no_show' && now < start + 15 * 60_000) {
    throw new ApiError(422, 'TOO_EARLY', 'No-show can be marked from 15 minutes after the start.');
  }
  db.prepare('UPDATE bookings SET checkin = ?, checkin_at = ? WHERE id = ?').run(status, status === null ? null : now, row.id);
  return viewById(db, row.id);
}

/** Rule D5: POST /api/desk/bookings/:id/payments  { "amountPaise": 50000, "method": "cash" | "upi" } */
export function addPayment(db, id, body, now) {
  const amount = body?.amountPaise;
  const method = body?.method;
  if (!Number.isSafeInteger(amount) || amount <= 0 || !['cash', 'upi'].includes(method)) {
    throw new ApiError(400, 'INVALID_INPUT', 'Give a whole amount above 0 and the method cash or upi.');
  }
  db.exec('BEGIN IMMEDIATE');
  try {
    const row = liveBooking(db, id);
    if (row.paid_paise + amount > row.amount_paise) {
      throw new ApiError(422, 'OVERPAY', 'That is more than is due for this booking.');
    }
    db.prepare('INSERT INTO desk_payments (booking_id, amount_paise, method, created_at) VALUES (?, ?, ?, ?)')
      .run(row.id, amount, method, now);
    db.prepare('UPDATE bookings SET paid_paise = paid_paise + ? WHERE id = ?').run(amount, row.id);
    db.exec('COMMIT');
    return viewById(db, row.id);
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}
