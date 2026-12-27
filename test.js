import assert from "node:assert/strict";
import { date, events, calendar, iso } from "./model.js";
const item = {
  id: "test",
  name: "Test, example",
  price: 20,
  start: "2028-01-31",
  cycle: "Monthly",
};
const rows = events([item], date("2027-12-01"), date("2028-03-31"));
assert.deepEqual(
  rows.map((r) => iso(r.d)),
  ["2028-01-31", "2028-02-29", "2028-03-31"],
);
assert.equal(
  events(
    [{ ...item, start: "2028-02-29", cycle: "Yearly" }],
    date("2029-01-01"),
    date("2029-12-31"),
  )[0].d.getDate(),
  28,
);
const feed = calendar(rows, true, 3);
assert(!feed.includes("Test") && !feed.includes("₹"));
assert.equal(feed.match(/BEGIN:VEVENT/g).length, 3);
assert(feed.includes("TRIGGER:-P3D"));
const vi = { ...item, cycle: "Every 28 days", start: "2026-01-01" };
const january = events([vi], date("2026-01-01"), date("2026-01-31"));
assert.deepEqual(
  january.map((r) => iso(r.d)),
  ["2026-01-01", "2026-01-29"],
);
assert.equal(calendar(january, false, 1).match(/BEGIN:VEVENT/g).length, 2);
for (const [unit, interval, expected] of [
  ["days", 84, "2026-03-26"],
  ["weeks", 2, "2026-01-15"],
  ["months", 3, "2026-04-01"],
  ["years", 2, "2028-01-01"],
]) {
  assert.equal(
    iso(
      events(
        [{ ...vi, cycle: "Custom", unit, interval }],
        date("2026-01-02"),
        date("2029-01-01"),
        true,
      )[0].d,
    ),
    expected,
  );
}

import { due, summary, sampleLoans } from "./loans.js";
import { validLoans } from "./validate.js";
const loans = sampleLoans(date("2026-12-26"));
assert(validLoans(loans));
assert(!validLoans([...loans, loans[0]]));
assert(!validLoans([{ ...loans[0], payments: ["2026-02-31"] }]));
assert(!validLoans([{ ...loans[0], months: 1 }]));
assert.equal(due({ start: "2028-01-31" }, 1), "2028-02-29");
assert.equal(due({ start: "2028-01-31" }, 2), "2028-03-31");
assert.deepEqual(
  summary([{ amount: 99.99, payments: ["imported"], months: 3 }]),
  [99.99, 199.98, 99.99],
);
assert.deepEqual(summary([loans[3]]), [35988, 0, 0]);

import { termMonths } from "./loans.js";
for (const n of [3, 6, 9])
  assert.equal(termMonths("2026-12-31", 12, n), 12 + n);
const dated = {
  ...loans[0],
  payments: ["imported"],
  start: "2027-12-31",
  end: "2028-03-15",
  months: 4,
};
assert.equal(termMonths(dated.start, 1, "date", 0, dated.end), 4);
assert(validLoans([dated]));
assert.equal(due(dated, 2), "2028-02-29");
assert.equal(due(dated, 3), "2028-03-15");
assert(!validLoans([{ ...dated, end: "2028-04-01" }]));
assert(!validLoans([{ ...dated, end: "2028-03-32" }]));
assert(!validLoans([{ ...dated, months: 1, end: "2027-12-12" }]));
