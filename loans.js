import { date, iso } from "./model.js";
export function termMonths(start, paid, choice, total, end) {
  if (choice === "total") return +total;
  if (choice !== "date") return paid + choice;
  if (!start || !end) return 0;
  const first = date(start),
    last = date(end);
  return (
    (last.getFullYear() - first.getFullYear()) * 12 +
    last.getMonth() -
    first.getMonth() +
    1
  );
}
export function due(loan, index) {
  if (loan.end && index === loan.months - 1) return loan.end;
  const d = date(loan.start),
    m = d.getMonth() + index,
    y = d.getFullYear();
  return iso(
    new Date(y, m, Math.min(d.getDate(), new Date(y, m + 1, 0).getDate()), 12),
  );
}
// Use actual scheduled dates, including month-end clamping and custom final dates.
export function dueCount(schedule, today) {
  if (!schedule.start || schedule.start > today) return 0;
  let count = Math.min(
    600,
    termMonths(schedule.start, 0, "date", 0, today),
    Math.max(0, Math.floor(schedule.months)),
  );
  if (count && due(schedule, count - 1) > today) count--;
  return count;
}

export function automatic(loan) {
  // Existing payment histories predate the switch. Preserve their manual count.
  return loan.autoPaid ?? loan.payments.length === 0;
}

export function asOf(loan, today) {
  if (!automatic(loan)) return loan;
  const count = loan.changes?.some((c) => c.mode === "tenure")
    ? projection(loan).rows.filter((r) => r.when <= today).length
    : dueCount(loan, today);
  if (count <= loan.payments.length) return loan;
  const payments = [...loan.payments];
  for (const row of projection(loan).rows.slice(payments.length, count)) {
    // Planned extras require explicit confirmation before advancing the ledger.
    if (row.extra) break;
    payments.push("assumed");
  }
  return { ...loan, autoPaid: true, payments };
}

const cents = (x) => Math.round(x * 100);
export function emi(principal, rate, months) {
  const r = rate / 1200;
  return (
    Math.max(
      1,
      Math.round(
        cents(principal) *
          (r ? r / -Math.expm1(-months * Math.log1p(r)) : 1 / months),
      ),
    ) / 100
  );
}
// Count whole instalments with the same paise rounding as the schedule.
// Carry the revised maturity into later EMI resets. Exclude planned add-ons here.
function payoffMonth(balance, rate, payment, start) {
  if (payment <= Math.round((balance * Math.round(rate * 100)) / 120000))
    throw Error(
      "The EMI cannot reduce principal at this rate. Choose Adjust EMI.",
    );
  for (let n = start; n <= 600; n++) {
    balance +=
      Math.round((balance * Math.round(rate * 100)) / 120000) - payment;
    if (balance <= 0) return n;
  }
  throw Error(
    "This rate would extend the loan past 600 months. Choose Adjust EMI.",
  );
}
// Periods are one-based. Part payments follow the recorded instalment count.
export function projection(l, baseline = false) {
  const { principal, months, payments } = l,
    advanced = principal != null;
  const rules = l.changes || [];
  let balance = advanced ? cents(principal) : 0,
    rate = l.rate,
    maturity = months,
    regular = cents(l.amount);
  let paid = 0,
    interestPaid = 0,
    totalInterest = 0,
    outstanding = balance,
    left = 0,
    parts = 0;
  const rows = [];
  for (let i = 0; i <= maturity; i++) {
    if (advanced && !baseline) {
      for (const p of rules)
        if (p.kind === "part" && p.from === i) {
          const value = cents(p.value);
          if (value > balance)
            throw Error("Part-payment exceeds the outstanding principal.");
          balance -= value;
          paid += value;
          parts += value;
        }
    }
    if (i === payments.length) outstanding = balance;
    if (i === maturity || (advanced && !balance)) break;
    const n = i + 1,
      paidOn = payments[i];
    let interest = 0,
      extra = 0,
      payment = regular,
      requested = 0;
    if (advanced) {
      for (const change of rules) {
        if (change.kind === "rate" && change.from === n) {
          if (change.mode === "tenure") {
            maturity = payoffMonth(balance, change.value, regular, n);
          } else {
            const end = maturity !== months ? maturity : change.term || months;
            regular = cents(emi(balance / 100, change.value, end - i));
          }
          rate = change.value;
        }
        if (
          !baseline &&
          ((change.kind === "once" && n === change.from) ||
            (change.kind === "monthly" &&
              n >= change.from &&
              n <= (change.to || maturity)))
        )
          requested += cents(change.value);
      }
      interest = Math.round((balance * Math.round(rate * 100)) / 120000);
      payment =
        n === maturity
          ? balance + interest
          : Math.min(regular, balance + interest);
      if (payment < interest)
        throw Error("EMI is too low to cover monthly interest.");
      extra = Math.min(requested, balance + interest - payment);
      balance -= payment + extra - interest;
    }
    const value = payment + extra;
    totalInterest += interest;
    if (paidOn) {
      paid += value;
      interestPaid += interest;
    } else left += value;
    rows.push({
      n,
      when: due(l, i),
      rate,
      paidOn,
      interest: interest / 100,
      principal: (value - interest) / 100,
      principalPercent:
        advanced && value ? (100 * (value - interest)) / value : null,
      extra: extra / 100,
      amount: value / 100,
      balance: balance / 100,
    });
  }
  if (
    !baseline &&
    (rows.length < payments.length ||
      rules.some((r) => r.from > rows.length && r.kind === "part"))
  )
    throw Error("The revised schedule would remove a recorded payment.");
  return {
    rows,
    savedMonths: Math.max(0, months - rows.length),
    addedMonths: Math.max(0, rows.length - months),
    progress: payments.length + Math.max(0, months - rows.length),
    paid: paid / 100,
    left: left / 100,
    parts: parts / 100,
    interestPaid: interestPaid / 100,
    totalInterest: totalInterest / 100,
    outstanding: outstanding / 100,
    next: rows[payments.length],
    last: rows.at(-1),
  };
}
export function summary(loans) {
  const values = loans.map((l) => projection(l));
  return ["paid", "left", "next"].map(
    (k) =>
      values.reduce(
        (sum, p) => sum + cents(k === "next" ? p.next?.amount || 0 : p[k]),
        0,
      ) / 100,
  );
}
export function loanEvents(loans, from, until) {
  const a = iso(from),
    b = iso(until);
  return loans.flatMap((l) => {
    const plan = projection(l);
    return plan.rows
      .filter((r) => r.when >= a && r.when <= b)
      .map((r) => ({
        ...r,
        id: "emi-" + l.id,
        loanId: l.id,
        lender: l.lender,
        borrowed: l.principal,
        start: l.start,
        term: plan.rows.length,
        final: plan.last.when,
        type: l.type,
        icon: l.icon,
        name: l.name,
        price: r.amount,
        d: date(r.when),
        account:
          "EMI " +
          r.n +
          (r.paidOn === "assumed"
            ? " · Assumed paid"
            : r.paidOn
              ? " · Paid"
              : ""),
      }));
  });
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
    if (i < 2) {
      loan.principal = i === 0 ? 3200000 : 650000;
      loan.rate = i === 0 ? 8.5 : 9.25;
      loan.amount = emi(loan.principal, loan.rate, months);
      loan.lender = i === 0 ? "SBI" : "HDFC Bank";
      loan.changes =
        i === 0
          ? [
              { kind: "part", from: count, value: 50000, date: iso(now) },
              { kind: "monthly", from: count + 1, to: count + 12, value: 2500 },
              { kind: "rate", from: count + 13, value: 8.25, term: months },
            ]
          : [];
    }
    return {
      ...loan,
      payments: Array.from({ length: count }, (_, n) => due(loan, n)),
    };
  });
}

// Correct the original contract without replacing confirmed payments or metadata.
export function correctTerms(loan, terms, today) {
  const { start, months, end, principal, rate, amount } = terms;
  if (!start || !Number.isInteger(months) || months < 1 || months > 600)
    throw Error("Enter a first EMI date and a tenure of 1 to 600 months.");
  const updated = { ...loan, start, months, autoPaid: automatic(loan) };
  if (end) {
    if (
      end < start ||
      termMonths(start, 0, "date", 0, end) !== months ||
      (months === 1 && end !== start)
    )
      throw Error("Check the first and final EMI dates.");
    updated.end = end;
  } else delete updated.end;
  if (principal != null) {
    if (!(principal >= 1 && principal <= 999999999 && rate >= 0 && rate <= 100))
      throw Error("Check the principal and annual interest rate.");
    updated.principal = principal;
    updated.rate = rate;
    if (
      principal !== loan.principal ||
      rate !== loan.rate ||
      months !== loan.months
    )
      updated.amount = emi(principal, rate, months);
    updated.changes = (loan.changes || []).map((c) => {
      if (months !== loan.months && (c.from > months || c.to > months))
        throw Error("Move or remove adjustments beyond the new tenure first.");
      return c.kind === "rate" && months !== loan.months
        ? { ...c, term: months }
        : c;
    });
  } else {
    if (loan.principal != null)
      throw Error("Enter the original principal and rate.");
    updated.amount = amount;
  }
  if (!(updated.amount > 0 && updated.amount <= 999999999))
    throw Error("Check the EMI amount.");
  const payments = loan.payments.slice();
  if (updated.autoPaid) {
    while (payments.at(-1) === "assumed") payments.pop();
  }
  if (
    payments.length > months &&
    !updated.changes?.some((c) => c.mode === "tenure")
  )
    throw Error("The new tenure must include all recorded payments.");
  updated.payments = payments;
  const result = asOf(updated, today);
  if (
    result.changes?.some(
      (c) => c.kind === "part" && c.from > result.payments.length,
    )
  )
    throw Error(
      "The new schedule would move a recorded part-payment beyond the paid EMIs.",
    );
  const plan = projection(result);
  if (plan.rows.some((r) => r.amount <= 0))
    throw Error("Check the principal, rate and tenure.");
  return { loan: result, plan };
}
