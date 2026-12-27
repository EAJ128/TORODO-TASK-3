// Reading the messy cells of the desk register. Rules: docs/register-import-rules.md, section 3.
// Every function returns null (or false) when the text cannot be read. None of them throw.
// The examples in test/parse.test.js show exactly what each function must return.
import { isValidDate } from '../ist.js';
export { normalisePhone } from '../phone.js';

const VENUE_NAMES = new Map([['vn', 'VN'], ['vijaynagar', 'VN'], ['rau', 'RAU'], ['pl', 'PL'], ['palasia', 'PL']]);
const courts = (groups) => new Map(Object.entries(groups).flatMap(([pitch, names]) => names.map((n) => [n, pitch])));
const COURT_NAMES = {
  VN: courts({
    'VN-C1': ['box1', 'b1', 'c1', 'cricket1', 'cricketbox1'],
    'VN-C2': ['box2', 'b2', 'c2', 'cricket2', 'cricketbox2'],
  }),
  RAU: courts({
    'RAU-C1': ['cricket', 'box', 'c1', 'cricketbox', 'boxcricket'],
    'RAU-F1': ['football', 'fb', 'futsal', '5s', '5aside', 'f1'],
  }),
  PL: courts({ 'PL-F1': ['', 'rooftop', 'terrace', 'football', 'f1', 'fb'] }),
};

const MONTHS = {
  jan: 1, january: 1, feb: 2, february: 2, mar: 3, march: 3, apr: 4, april: 4, may: 5, jun: 6, june: 6,
  jul: 7, july: 7, aug: 8, august: 8, sep: 9, sept: 9, september: 9, oct: 10, october: 10,
  nov: 11, november: 11, dec: 12, december: 12,
};
const WEEKDAYS = [
  ['Mon', 'monday'], ['Tue', 'tuesday'], ['Wed', 'wednesday'], ['Thu', 'thursday'],
  ['Fri', 'friday'], ['Sat', 'saturday'], ['Sun', 'sunday'],
];

const clean = (text) => String(text ?? '').trim().toLowerCase();

/** 'YYYY-MM-DD' if this day exists, else null. */
function makeDate(year, month, day) {
  const text = `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
  return isValidDate(text) ? text : null;
}

/** A date written with a month name. No year: December is 2026, January is 2027, others are unknown. */
function namedDate(dayText, monthText, yearText) {
  const month = MONTHS[monthText];
  if (!month) return null;
  let year;
  if (yearText) year = yearText.length === 2 ? 2000 + Number(yearText) : Number(yearText);
  else if (month === 12) year = 2026;
  else if (month === 1) year = 2027;
  else return null;
  return makeDate(year, month, Number(dayText));
}

/**
 * Rule 3.1. Returns 'YYYY-MM-DD' or null.
 * '19/12/2026', '19/12/26', '19-12-2026', '2026-12-19', '19 Dec', 'Dec 19', '19-Dec-26' -> '2026-12-19'
 * The day always comes first in number dates. No year: December is 2026, January is 2027.
 */
export function parseDate(text) {
  const s = clean(text);
  let m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  if (m) return makeDate(Number(m[1]), Number(m[2]), Number(m[3]));
  m = /^(\d{1,2})([/-])(\d{1,2})\2(\d{4}|\d{2})$/.exec(s);
  if (m) return makeDate(m[4].length === 2 ? 2000 + Number(m[4]) : Number(m[4]), Number(m[3]), Number(m[1]));
  m = /^(\d{1,2})(?:\s+|-)([a-z]+)(?:(?:\s+|-)(\d{4}|\d{2}))?$/.exec(s);
  if (m) return namedDate(m[1], m[2], m[3]);
  m = /^([a-z]+)(?:\s+|-)(\d{1,2})(?:(?:\s+|-)(\d{4}|\d{2}))?$/.exec(s);
  if (m) return namedDate(m[2], m[1], m[3]);
  return null;
}

/** One side of a time range: { hour, half: 'am' | 'pm' | null }, or null. */
function readSide(text) {
  const m = /^(\d{1,2})(?::00)?\s*(am|pm)?$/.exec(text);
  return m ? { hour: Number(m[1]), half: m[2] ?? null } : null;
}

/** The 24-hour value of a side. 12am is 00:00 as a start and 24:00 as an end. */
function to24(hour, half, isEnd) {
  if (half === null) return hour;
  if (hour < 1 || hour > 12) return NaN;
  if (hour === 12) return half === 'pm' ? 12 : (isEnd ? 24 : 0);
  return half === 'pm' ? hour + 12 : hour;
}

/**
 * Rule 3.2. Returns the start hours of the one-hour slots, or null.
 * '6-7 pm' -> [18], '7 to 9 PM' -> [19, 20], '11pm-12am' -> [23], '18:00-20:00' -> [18, 19],
 * '7-8' -> [7] (no am/pm means the 24-hour clock), '6 pm' -> [18] (one hour).
 */
export function parseTimeRange(text) {
  const s = clean(text).replace(/\bnoon\b/g, 'pm').replace(/\s*(?:\bto\b|[-–—])\s*/g, '-');
  const parts = s.split('-');
  if (parts.length > 2) return null;
  const a = readSide(parts[0]);
  const b = parts.length === 2 ? readSide(parts[1]) : null;
  if (!a || (parts.length === 2 && !b)) return null;

  let start;
  let end;
  if (!b) {
    start = to24(a.hour, a.half, false);
    end = start + 1;
  } else if (!a.half && b.half) {
    end = to24(b.hour, b.half, true);
    start = to24(a.hour, b.half, false);
    if (start >= end) start = to24(a.hour, b.half === 'pm' ? 'am' : 'pm', false);
  } else {
    start = to24(a.hour, a.half, false);
    end = to24(b.hour, b.half ?? a.half, true);
  }
  if (!(start >= 0 && start < end && end <= 24 && end - start <= 3)) return null;
  return Array.from({ length: end - start }, (_, i) => start + i);
}

/** Rule 3.3. ('Vijay Nagar', 'box-1') -> 'VN-C1'. Null for an unknown venue or court. */
export function parsePitch(venueText, courtText) {
  const squash = (t) => clean(t).replace(/[\s._-]/g, '');
  const venue = VENUE_NAMES.get(squash(venueText));
  if (!venue) return null;
  return COURT_NAMES[venue].get(squash(courtText)) ?? null;
}

/** Rule 3.5. True for 'cancelled', 'CXL', 'shifted to 24 Dec'. False for 'shifted from 19th'. */
export function isCancelled(notes) {
  return /\bcancel\w*|\bcxl\b|\bshifted\s+to\b/.test(clean(notes));
}

/**
 * Rule 3.6. 'every Tue & Thu till 28 Jan' -> { days: ['Tue', 'Thu'], until: '2027-01-28' }.
 * null when the note has no every/weekly phrase; the text 'BAD' when it has one that cannot be read.
 */
export function parseRecurrence(notes) {
  const s = clean(notes);
  const start = /\b(?:every|weekly)\b/.exec(s);
  if (!start) return null;
  const m = /^(.*?)\btill\b(.*)$/s.exec(s.slice(start.index + start[0].length));
  if (!m) return 'BAD';
  const words = m[1].split(/[\s,&/]+/).filter((w) => w && w !== 'and');
  const days = new Set();
  for (const word of words) {
    const found = word.length >= 3 && WEEKDAYS.find(([, full]) => full.startsWith(word) || `${full}s` === word);
    if (!found) return 'BAD';
    days.add(found[0]);
  }
  const until = parseDate(m[2]);
  if (days.size === 0 || !until) return 'BAD';
  return { days: [...days], until };
}

/**
 * Rule 3.7. Returns { kind: 'full' | 'advance' | 'none', paise }.
 * 'Y', 'paid', 'PAID (UPI)' -> full; 'adv 500', '₹300 adv' -> advance (50000 / 30000 paise); anything else -> none.
 */
export function parsePaid(text) {
  const s = clean(text);
  const money = String.raw`(?:₹|rs\.?|inr)?\s*(\d[\d,]*)`;
  const advance = new RegExp(String.raw`\badv(?:ance)?(?![a-z])[\s:.-]*${money}`).exec(s)
    ?? new RegExp(String.raw`${money}\s*(?:/-)?\s*\badv(?:ance)?(?![a-z])`).exec(s);
  if (advance) return { kind: 'advance', paise: Number(advance[1].replace(/,/g, '')) * 100 };
  if (/^(?:y|yes|paid|full|done)(?![a-z])/.test(s)) return { kind: 'full', paise: 0 };
  return { kind: 'none', paise: 0 };
}
