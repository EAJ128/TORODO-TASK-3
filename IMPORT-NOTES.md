# Import notes

## What I did

1. The desks had typed bookings by hand, so one date or venue was written in many different ways.
2. My job was to turn these rows into clean bookings without selling any slot twice.
3. I used Node.js to read the register, with dates saved like 2026-12-19 and one code for each pitch.
4. If a date, time, court or phone could not be read, the row went to a separate list with the reason, not a guess.
5. Rows are handled in the order they were entered, so the person who booked first keeps the slot.
6. The bookings are saved in SQLite, and running the import again adds nothing new.
7. From 537 rows, 494 could be read, 26 could not and 17 were cancelled, giving 541 bookings.
8. I built a day sheet where the desk picks a venue and date and sees that day hour by hour.
9. It shows only the last four digits of a phone number, and handles arrivals, no-shows and payments.
10. All 35 tests pass, and the sections below list what the desks still need to fix.

## 1. Result

```
Khelbaadi register import
register rows 537
report lines 717
IMPORTED 541
DUPLICATE 17
CONFLICT_ONLINE 12
CONFLICT_REGISTER 20
PAST 73
CLOSED 11
CANCELLED 17
BAD_DATE 6
BAD_TIME 7
UNKNOWN_PITCH 5
NEEDS_PHONE 8
imported value ₹6,80,300
paid before import ₹2,32,200
```

## 2. Rows the desks must fix in the sheet

List the row numbers for each row-level problem, so each desk can correct its rows and export again.

| Outcome | Rows |
| --- | --- |
| BAD_DATE | 381, 386, 399, 501, 517, 522 |
| BAD_TIME | 367, 424, 456, 470, 476, 489, 519 |
| UNKNOWN_PITCH | 383, 403, 425, 433, 478 |
| NEEDS_PHONE | 391, 429, 435, 449, 452, 454, 509, 518 |

## 3. Customers to call

For every `CONFLICT_ONLINE` and `CONFLICT_REGISTER` line: row number, slot, and the booking that keeps
the slot. (Copy them from the report; do not paste full phone numbers here.)

| Row | Slot | Outcome | Booking that keeps the slot |
| --- | --- | --- | --- |
| 20 | VN-C2-2026-12-25-13 | CONFLICT_REGISTER | RG-0038-20261225-13 |
| 22 | VN-C1-2026-12-24-19 | CONFLICT_REGISTER | RG-0036-20261224-19 |
| 118 | PL-F1-2026-12-29-07 | CONFLICT_REGISTER | RG-0093-20261229-07 |
| 134 | VN-C2-2026-12-29-22 | CONFLICT_REGISTER | RG-0115-20261229-22 |
| 172 | VN-C1-2027-01-01-21 | CONFLICT_REGISTER | RG-0165-20270101-21 |
| 175 | PL-F1-2026-12-30-18 | CONFLICT_REGISTER | RG-0130-20261230-18 |
| 180 | VN-C2-2026-12-15-07 | CONFLICT_ONLINE | KB-8WCUUQ |
| 216 | RAU-F1-2027-01-13-07 | CONFLICT_REGISTER | RG-0057-20270113-07 |
| 236 | VN-C1-2026-12-17-17 | CONFLICT_ONLINE | KB-NTTCSJ |
| 242 | VN-C1-2027-01-10-07 | CONFLICT_REGISTER | RG-0234-20270110-07 |
| 245 | VN-C1-2027-01-01-19 | CONFLICT_REGISTER | RG-0250-20270101-19 |
| 288 | VN-C2-2026-12-27-17 | CONFLICT_ONLINE | KB-4QDDDW |
| 292 | VN-C2-2027-01-13-17 | CONFLICT_REGISTER | RG-0277-20270113-17 |
| 295 | RAU-F1-2026-12-15-17 | CONFLICT_ONLINE | KB-38RM4G |
| 301 | VN-C2-2026-12-15-06 | CONFLICT_REGISTER | RG-0180-20261215-06 |
| 304 | RAU-F1-2026-12-26-17 | CONFLICT_ONLINE | KB-QMTL4J |
| 330 | VN-C2-2027-01-05-17 | CONFLICT_REGISTER | RG-0323-20270105-17 |
| 334 | RAU-C1-2026-12-17-06 | CONFLICT_ONLINE | KB-7ESE66 |
| 334 | RAU-C1-2026-12-24-06 | CONFLICT_ONLINE | KB-FC79DP |
| 339 | VN-C2-2026-12-15-06 | CONFLICT_REGISTER | RG-0180-20261215-06 |
| 349 | RAU-C1-2026-12-27-21 | CONFLICT_ONLINE | KB-97E7XX |
| 378 | RAU-C1-2026-12-28-21 | CONFLICT_ONLINE | KB-F4JA79 |
| 384 | RAU-F1-2026-12-23-06 | CONFLICT_REGISTER | RG-0216-20261223-06 |
| 389 | RAU-C1-2026-12-26-20 | CONFLICT_ONLINE | KB-CTNFL6 |
| 408 | RAU-F1-2026-12-18-07 | CONFLICT_REGISTER | RG-0216-20261218-07 |
| 415 | VN-C2-2026-12-22-21 | CONFLICT_ONLINE | KB-DM9AHM |
| 418 | RAU-F1-2027-01-08-06 | CONFLICT_REGISTER | RG-0216-20270108-06 |
| 427 | RAU-C1-2026-12-17-17 | CONFLICT_ONLINE | KB-YF79LG |
| 477 | RAU-F1-2027-01-01-21 | CONFLICT_REGISTER | RG-0373-20270101-21 |
| 485 | RAU-F1-2027-01-06-06 | CONFLICT_REGISTER | RG-0216-20270106-06 |
| 500 | VN-C1-2026-12-28-15 | CONFLICT_REGISTER | RG-0044-20261228-15 |
| 506 | RAU-C1-2026-12-30-21 | CONFLICT_REGISTER | RG-0512-20261230-21 |

## 4. Three decisions

1. **Who booked first.** The file order is not the booking order. The rules say to use `entered_at`, then the row number, so the importer sorts the rows before it gives out any slot.
2. **`11-12 pm` and `11-12 am`.** With am/pm only at the end, the start takes the same one unless that puts it after the end. So `11-12 pm` is 11:00 to 12:00, while `11-12 am` would be 13 hours and is `BAD_TIME`.
3. **A booking cancelled in the desk app, then imported again.** Its reference already exists, so adding it again would stop the whole import. The importer adds nothing, reports the line as `IMPORTED` and writes a note that it was cancelled.

## 5. One question for the owner

A row is imported, then the desk marks it cancelled or moves it in the sheet and exports again. The rules say what the report shows, but not what happens to the booking already saved, and the code leaves it in place. **Question:** should a later import cancel that booking, or should the desk cancel it by hand?
