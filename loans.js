import { date, iso } from "./model.js";
export function due(loan, index) {
  const d = date(loan.start),
    m = d.getMonth() + index,
    y = d.getFullYear();
  return iso(
    new Date(y, m, Math.min(d.getDate(), new Date(y, m + 1, 0).getDate()), 12),
  );
}
export function summary(loans) {
  let paid = 0,
    left = 0,
    monthly = 0;
  for (const l of loans) {
    const unit = Math.round(l.amount * 100);
    paid += unit * l.payments.length;
    left += unit * (l.months - l.payments.length);
    if (l.months > l.payments.length) monthly += unit;
  }
  return [paid, left, monthly].map((x) => x / 100);
}
export function sampleLoans(now) {
  return [
    ["Home", "Home loan", 28500, 240, 48, 5],
    ["Car", "Car loan", 12450, 60, 22, 12],
    ["Personal", "Personal loan", 6200, 36, 15, 18],
    ["Mobile", "Phone", 2999, 12, 12, 8],
  ].map(([type, name, amount, months, count, day], i) => {
    const start = iso(
      new Date(
        now.getFullYear(),
        now.getMonth() - count + (now.getDate() > day ? 1 : 0),
        day,
        12,
      ),
    );
    const loan = { id: "loan" + i, type, name, amount, months, start };
    return {
      ...loan,
      payments: Array.from({ length: count }, (_, n) => due(loan, n)),
    };
  });
}
