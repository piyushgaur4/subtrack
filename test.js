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
  ...loans[2],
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

import { emi, projection, loanEvents } from "./loans.js";
assert.equal(emi(100000, 12, 12), 8884.88);
assert.equal(emi(12000, 0, 12), 1000);
const home = {
  ...loans[0],
  start: "2027-01-31",
  principal: 100000,
  months: 12,
  rate: 12,
  amount: 8884.88,
  payments: ["2027-01-31"],
  changes: [],
};
const base = projection(home);
assert.equal(base.outstanding, 92115.12);
assert.equal(base.interestPaid, 1000);
assert.equal(base.totalInterest, 6618.53);
assert.equal(base.last.balance, 0);
assert.equal(base.rows[1].when, "2027-02-28");
const accelerated = {
  ...home,
  changes: [
    { kind: "part", from: 1, value: 12000, date: "2027-02-01" },
    { kind: "monthly", from: 2, to: 3, value: 1000 },
    { kind: "once", from: 2, value: 500 },
  ],
};
const fast = projection(accelerated);
assert.equal(fast.paid, 20884.88);
assert.equal(fast.outstanding, 80115.12);
assert.equal(fast.next.amount, 10384.88);
assert.equal(fast.rows[2].extra, 1000);
assert.equal(fast.rows[3].extra, 0);
assert(fast.rows.length < 12);
assert(fast.totalInterest < base.totalInterest);
assert.equal(
  Math.round((fast.paid + fast.left - fast.totalInterest) * 100),
  10000000,
);
const floating = projection({
  ...accelerated,
  changes: [
    ...accelerated.changes,
    { kind: "rate", from: 4, value: 8, term: 12 },
  ],
});
assert.equal(floating.rows[2].rate, 12);
assert.equal(floating.rows[3].rate, 8);
assert.equal(floating.rows[3].amount, emi(floating.rows[2].balance, 8, 9));
assert.equal(floating.last.balance, 0);
assert.equal(
  projection({
    ...home,
    changes: [{ kind: "part", from: 1, value: base.outstanding }],
  }).next,
  undefined,
);
assert.throws(() =>
  projection({ ...home, changes: [{ kind: "part", from: 1, value: 100000 }] }),
);
const calendarEntries = loanEvents(
  [accelerated],
  date("2027-01-01"),
  date("2027-02-28"),
);
assert.equal(calendarEntries.length, 2);
assert(calendarEntries[0].paidOn);
assert.equal(calendarEntries[1].price, fast.next.amount);
assert(calendar(calendarEntries, false, 0).includes(" EMI "));
assert(!calendar(calendarEntries, true, 0).includes(home.name));

import { mergeAccount, persistAccount } from "./sync.js";
const screenshotLoan = {
  id: "mortgage",
  name: "Home loan",
  type: "Home",
  start: "2025-05-05",
  principal: 6000000,
  rate: 8.45,
  amount: emi(6000000, 8.45, 180),
  months: 180,
  payments: [],
  changes: [],
};
const scheduleCheck = projection(screenshotLoan);
assert.equal(screenshotLoan.amount, 58908.65);
assert.equal(scheduleCheck.totalInterest, 4603558.45);
assert.equal(scheduleCheck.last.when, "2040-04-05");
assert(validLoans([screenshotLoan]));
const prior = { version: 1, accountKey: "owner", items: null, loans: [] };
const latest = { ...prior, version: 2, items: [item], loans: [home] };
const draft = { items: [], loans: [screenshotLoan] };
const pending = [
  { status: 409 },
  { status: 200, ok: true, json: async () => latest },
  { ok: true, status: 200, json: async () => ({ version: 3 }) },
];
const requests = [];
const saved = await persistAccount(prior, draft, async (url, options) => {
  requests.push(options);
  return pending.shift();
});
assert.deepEqual(saved, {
  ...latest,
  loans: [home, screenshotLoan],
  version: 3,
});
assert.equal(JSON.parse(requests[2].body).version, 2);
assert.throws(
  () => mergeAccount(prior, draft, { ...latest, accountKey: "wrong" }),
  /changed/,
);
assert.throws(
  () =>
    mergeAccount(
      latest,
      { items: [item], loans: [{ ...home, name: "Edited" }] },
      { ...latest, loans: [] },
    ),
  /loan changed/,
);
assert.deepEqual(mergeAccount(latest, { items: [], loans: [home] }, saved), {
  items: [],
  loans: [home, screenshotLoan],
});
assert.deepEqual(
  await persistAccount(prior, draft, async (url, options) =>
    options.method === "PUT"
      ? { status: 409 }
      : { ok: true, json: async () => saved },
  ),
  saved,
);

import { asOf, dueCount } from "./loans.js";
const december = asOf(screenshotLoan, "2026-12-27");
assert.equal(december.payments.length, 20);
assert(december.payments.every((p) => p === "assumed"));
assert.equal(screenshotLoan.payments.length, 0);
assert(validLoans([december]));
assert.equal(projection(december).outstanding, 5643568.63);
assert.equal(projection(december).paid, 1178173);
assert.equal(projection(december).next.when, "2027-01-05");
assert.equal(asOf(december, "2027-01-05").payments.length, 21);
assert.equal(
  loanEvents([december], date("2026-12-01"), date("2026-12-31"))[0].paidOn,
  "assumed",
);
assert.equal(dueCount(screenshotLoan, "2025-05-04"), 0);
assert.equal(dueCount(screenshotLoan, "2050-01-01"), 180);
assert.equal(dueCount({ start: "2024-01-31", months: 3 }, "2024-02-29"), 2);
assert.equal(
  dueCount({ start: "2024-01-02", months: 2, end: "2024-02-29" }, "2024-02-20"),
  1,
);
for (const override of [
  { payments: ["imported"] },
  { payments: [], autoPaid: false },
  { payments: ["assumed"], autoPaid: false },
]) {
  const corrected = { ...screenshotLoan, ...override };
  assert.equal(asOf(corrected, "2026-12-27"), corrected);
}
assert.equal(
  asOf(
    { ...screenshotLoan, changes: [{ kind: "monthly", from: 3, value: 1000 }] },
    "2026-12-27",
  ).payments.length,
  2,
);

const revisedLoan = {
  ...december,
  icon: "Samsung",
  changes: [
    { kind: "rate", from: 5, value: 7.75, term: 180 },
    { kind: "rate", from: 13, value: 8.1, term: 180 },
  ],
};
const changedPlan = projection(revisedLoan);
assert.deepEqual(
  changedPlan.rows.slice(0, 4),
  projection(december).rows.slice(0, 4),
);
assert.equal(changedPlan.rows[4].amount, 56517.07);
assert.equal(changedPlan.rows[12].rate, 8.1);
assert.equal(changedPlan.next.n, 21);
assert.deepEqual(
  changedPlan.rows.slice(0, 20).map((r) => r.paidOn),
  december.payments,
);
assert(validLoans([revisedLoan]));
assert(!validLoans([{ ...revisedLoan, icon: "data:text/html;base64,QQ==" }]));
const [badgeEvent] = loanEvents(
  [revisedLoan],
  date("2026-12-01"),
  date("2026-12-31"),
);
assert.equal(badgeEvent.icon, "Samsung");
assert.equal(badgeEvent.type, "Home");
assert.equal(badgeEvent.paidOn, "assumed");

const shortRate = {
  kind: "rate",
  from: 21,
  value: 8.25,
  term: 180,
  mode: "tenure",
};
const shorterLoan = { ...december, changes: [shortRate] };
const shorter = projection(shorterLoan);
assert(validLoans([shorterLoan]));
assert.equal(shorter.savedMonths, 3);
assert.equal(shorter.progress, 23);
assert.equal(shorter.rows.length, 177);
assert.equal(shorter.next.amount, 58908.65);
assert.equal(shorter.next.n, 21);
assert.equal(shorter.last.when, "2040-01-05");
assert.equal(shorter.last.balance, 0);
assert.equal(shorter.paid, projection(december).paid);
assert.equal(shorter.outstanding, projection(december).outstanding);
assert.equal(
  loanEvents([shorterLoan], date("2040-02-01"), date("2040-04-30")).length,
  0,
);
const smaller = projection({
  ...december,
  changes: [{ ...shortRate, mode: "emi" }],
});
assert.equal(smaller.rows.length, 180);
assert.equal(smaller.progress, 20);
assert(smaller.next.amount < shorter.next.amount);
assert(smaller.totalInterest > shorter.totalInterest);
const later = projection({
  ...december,
  changes: [shortRate, { kind: "rate", from: 30, value: 8, term: 180 }],
});
assert.equal(later.rows.length, 177);
assert(later.rows[29].amount < 58908.65);
assert.throws(
  () => projection({ ...december, changes: [{ ...shortRate, value: 15 }] }),
  /cannot reduce principal/,
);
assert.throws(
  () => projection({ ...shorterLoan, payments: Array(178).fill("assumed") }),
  /recorded payment/,
);

import { correctTerms } from "./loans.js";
const changedTerms = {
  principal: 6100000,
  rate: 8.5,
  start: "2025-06-05",
  months: 192,
};
const correctedHome = correctTerms(
  { ...shorterLoan, icon: "Samsung", lender: "HDFC" },
  changedTerms,
  "2026-12-27",
);
assert.equal(correctedHome.loan.amount, emi(6100000, 8.5, 192));
assert.equal(correctedHome.loan.payments.length, 19);
assert.equal(correctedHome.loan.changes[0].mode, "tenure");
assert.equal(correctedHome.loan.changes[0].term, 192);
assert.equal(correctedHome.loan.icon, "Samsung");
assert.equal(correctedHome.loan.lender, "HDFC");
assert.equal(shorterLoan.payments.length, 20);
assert.equal(correctedHome.plan.next.when, "2027-01-05");
assert(validLoans([correctedHome.loan]));
const recorded = {
  ...december,
  payments: ["2025-05-06", "imported"],
  autoPaid: false,
};
assert.deepEqual(
  correctTerms(recorded, changedTerms, "2026-12-27").loan.payments,
  recorded.payments,
);
assert.throws(
  () => correctTerms(recorded, { ...changedTerms, months: 1 }, "2026-12-27"),
  /recorded payments/,
);
assert.equal(
  correctTerms(december, { ...changedTerms, rate: 0 }, "2026-12-27").loan
    .amount,
  31770.83,
);

const floatingHome = {
  ...december,
  rate: 8.5,
  amount: 59084.37,
  changes: [
    { kind: "rate", from: 2, value: 8.25, mode: "tenure" },
    { kind: "rate", from: 3, value: 7.75, mode: "tenure" },
    { kind: "rate", from: 21, value: 9, mode: "tenure" },
  ],
};
const hike = projection(floatingHome);
assert.equal(hike.rows.length, 185);
assert.equal(hike.addedMonths, 5);
assert.equal(hike.progress, 20);
assert.equal(hike.next.amount, 59084.37);
assert.equal(hike.last.when, "2040-09-05");
assert.equal(hike.last.balance, 0);
assert(hike.last.amount <= 59084.37);
assert.deepEqual(
  hike.rows.slice(0, 3).map((r) => r.principalPercent.toFixed(2)),
  ["28.07", "30.38", "34.79"],
);
const doneHome = asOf(floatingHome, "2040-09-05");
assert.equal(doneHome.payments.length, 185);
assert(validLoans([doneHome]));
const cutAgain = projection({
  ...floatingHome,
  changes: [
    ...floatingHome.changes,
    { kind: "rate", from: 22, value: 8.25, mode: "tenure" },
  ],
});
assert(cutAgain.rows.length < 180);
const resetAgain = projection({
  ...floatingHome,
  changes: [
    ...floatingHome.changes,
    { kind: "rate", from: 182, value: 8.5, term: 185 },
  ],
});
assert.equal(resetAgain.rows.length, 185);
assert(resetAgain.rows[181].amount < 59084.37);

import { exportPeriod, eventDetails, purpose } from "./model.js";
assert.equal(purpose("iCloud"), "Unlabelled");
assert.equal(purpose("work"), "Work");
const anchorDate = date("2028-02-20");
assert.deepEqual(exportPeriod("monthly", anchorDate, anchorDate).map(iso), [
  "2028-02-01",
  "2028-02-29",
]);
assert.deepEqual(exportPeriod("yearly", anchorDate, anchorDate).map(iso), [
  "2028-01-01",
  "2028-12-31",
]);
const [loanReminder] = loanEvents(
  [floatingHome],
  date("2027-01-01"),
  date("2027-01-31"),
);
const details = eventDetails(loanReminder, false);
assert(details.description.includes("Annual interest · 9%"));
assert(details.description.includes("Balance after EMI"));
const fullCalendar = calendar([loanReminder], false, 1);
assert(fullCalendar.split("\r\n").every((s) => Buffer.byteLength(s) <= 75));
const unfolded = fullCalendar.replaceAll("\r\n ", "");
assert(
  unfolded.includes(
    "DESCRIPTION:" +
      details.description.replaceAll(",", "\\,").replaceAll("\n", "\\n"),
  ),
);
assert(
  !/₹|Home loan|Annual interest|Balance/.test(
    calendar([loanReminder], true, 1),
  ),
);
assert(
  eventDetails({ ...rows[0], account: "Family" }, false).description.includes(
    "Purpose · Family",
  ),
);
