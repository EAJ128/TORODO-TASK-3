# Task 3: Data Import and Front-Desk Day Sheet

Khelbaadi Turfs is fictional, and so is all the data here.

## How to run it, and what came out

1. You need Node.js 22.13 or newer, and there are no packages to install.
2. Run `npm run import -- data/register-export.csv --fresh` to read the register and save the bookings in the SQLite file `khelbaadi-desk.db`.
3. Run `npm run demo`, then open <http://localhost:3000/desk.html?venue=VN&date=2026-12-19> and choose any venue and date.
4. Of the 537 rows in the full register, 494 could be read, 26 could not, and 17 were cancelled.
5. The readable rows gave 541 new bookings; other slots were duplicates, clashes, in the past or at closed hours.
6. In the 42-row sample, 28 rows could be read, 12 could not, and 2 were cancelled, which gave 30 bookings.
7. Running the import a second time adds no rows and writes the same report.

## Day sheet

![Day sheet for Vijay Nagar on 19 December 2026](docs/screenshots/day-sheet.png)

## The old list: how dates and places were written

In `data/register-sample.csv`:

- **Dates, 8 styles:** `19/12/2026`, `19/12/26`, `19-12-2026`, `21-Dec-26`, `2026-12-19`, `19 Dec`, `Dec 20`, and one more number form, `19-12-26`.
- **Places, 7 spellings:** `VN`, `Vijay Nagar`, `RAU`, `Rau`, `PL`, `Palasia`, and `Bhawarkua`, which is not one of the three venues.

## Files

| What | Where |
| --- | --- |
| Unread rows with reasons, full register | [output/unread-rows.csv](output/unread-rows.csv) |
| Unread rows with reasons, sample | [output/register-sample-unread-rows.csv](output/register-sample-unread-rows.csv) |
| What happened to every row | [output/import-report.csv](output/import-report.csv) |
| Counts and money | [output/import-summary.txt](output/import-summary.txt) |
| Notes for the desks | [IMPORT-NOTES.md](IMPORT-NOTES.md) |
| Cell readers and importer | `src/register/` |
| Day sheet | `src/desk.js`, `public/desk.js` |

`npm test` runs the tests. `npm run unread` rebuilds the unread lists after an import.
