import React, { useState } from "react";
import {
  House,
  Car,
  UserRound,
  Smartphone,
  GraduationCap,
  Landmark,
  Plus,
  Check,
  History,
} from "lucide-react";
import { money, iso, date } from "./model";
import { due, summary } from "./loans";
const types = {
  Home: House,
  Car,
  Personal: UserRound,
  Mobile: Smartphone,
  Education: GraduationCap,
  Other: Landmark,
};
const pretty = (s) =>
  date(s).toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
export default function Loans({ loans, save, Modal, saving, error }) {
  const [mode, set] = useState(""),
    [id, select] = useState(""),
    [message, warn] = useState("");
  const today = iso(new Date());
  const loan = loans.find((l) => l.id === id);
  function open(mode, l) {
    select(l?.id);
    warn("");
    set(mode);
  }
  const close = () => {
    if (!saving) set("");
  };
  async function commit(next) {
    if (await save(next)) set("");
  }
  function update(payments) {
    return commit(loans.map((l) => (l === loan ? { ...l, payments } : l)));
  }
  function create(e) {
    e.preventDefault();
    const { type, name, amount, start, months, paid } = Object.fromEntries(
      new FormData(e.target),
    );
    if (!name.trim()) return warn("Enter a loan name.");
    if (+paid > +months) return warn("Already paid cannot exceed the term.");
    const l = {
      id: crypto.randomUUID(),
      name: name.trim(),
      type,
      amount: +amount,
      start,
      months: +months,
      payments: Array(+paid).fill("imported"),
    };
    if (+paid && due(l, +paid - 1) > today)
      return warn(
        "Only include past instalments here. Record advance payments separately.",
      );
    commit([...loans, l]);
  }
  const next = (l) =>
    l.payments.length === l.months ? "" : due(l, l.payments.length);
  return (
    <>
      <header className="top">
        <h1>EMI tracker</h1>
        <div>
          <button
            className="primary"
            disabled={saving || loans.length >= 100}
            onClick={() => open("Add loan")}
          >
            <Plus />
            Add loan
          </button>
        </div>
      </header>
      <section className="loanTotals">
        {summary(loans).map((n, i) => (
          <div key={i}>
            {
              [
                "Total paid",
                "Scheduled amount left",
                "Monthly EMI · active loans",
              ][i]
            }
            <strong>{money(n)}</strong>
          </div>
        ))}
      </section>
      <p className="loanNote">
        Fixed monthly instalments including interest. The remaining amount is
        the sum of unpaid EMIs, not the lender’s principal balance.
      </p>
      {!loans.length && (
        <section className="emptyLoan">
          <Landmark />
          <h2>Track your first loan</h2>
          <p>
            Add the first EMI date, term and number already paid to see your
            progress.
          </p>
          <button className="outline" onClick={() => open("Add loan")}>
            Add your first loan
          </button>
        </section>
      )}
      <div className="loanGrid">
        {[...loans]
          .sort((a, b) => (next(a) || "z").localeCompare(next(b) || "z"))
          .map((l) => {
            const Icon = types[l.type],
              n = l.payments.length,
              d = next(l);
            return (
              <section key={l.id}>
                <header>
                  <div>
                    <i>
                      <Icon />
                    </i>
                    <div>
                      <small>{l.type}</small>
                      <h2>{l.name}</h2>
                    </div>
                  </div>
                  <b>{money(l.amount)} / mo</b>
                </header>
                <header>
                  <span>
                    {n} of {l.months} paid
                  </span>
                  <b>{Math.round((n / l.months) * 100)}%</b>
                </header>
                <progress max={l.months} value={n} />
                <header>
                  <small>{money(l.amount * n)} paid</small>
                  <small>{money((l.months - n) * l.amount)} left</small>
                </header>
                <p className={d && d < today ? "late" : ""}>
                  {!d
                    ? "All EMIs paid"
                    : d === today
                      ? "Due today"
                      : (d < today ? "Overdue since " : "Next EMI · ") +
                        pretty(d)}
                </p>
                <header>
                  <button
                    className="outline"
                    onClick={() => open("Payment history", l)}
                  >
                    <History />
                    History
                  </button>
                  {d && (
                    <button
                      className="primary"
                      onClick={() => open("Record payment", l)}
                    >
                      <Check />
                      Mark paid
                    </button>
                  )}
                </header>
              </section>
            );
          })}
      </div>
      {mode && (
        <Modal title={mode} close={close}>
          {loan && (
            <p>
              {loan.name} · {money(loan.amount)} per EMI
            </p>
          )}
          {mode === "Add loan" && (
            <form onSubmit={create}>
              <label>
                Loan type
                <select name="type">
                  {Object.keys(types).map((k) => (
                    <option key={k}>{k}</option>
                  ))}
                </select>
              </label>
              <label>
                Loan name
                <input
                  required
                  name="name"
                  maxLength={40}
                  placeholder="e.g. SBI home loan"
                />
              </label>
              <label>
                Monthly EMI (₹)
                <input
                  required
                  name="amount"
                  type="number"
                  min=".01"
                  step=".01"
                  max="999999999"
                />
              </label>
              <label>
                First EMI date
                <input
                  required
                  name="start"
                  type="date"
                  min="1900-01-01"
                  max="2100-12-31"
                  defaultValue={today}
                />
              </label>
              <label>
                Total instalments (months)
                <input required name="months" type="number" min="1" max="600" />
              </label>
              <label>
                EMIs already paid
                <input
                  required
                  name="paid"
                  type="number"
                  min="0"
                  max="600"
                  defaultValue="0"
                />
              </label>
              <small>
                These count from the first EMI. Their payment dates will be
                shown as unknown.
              </small>
              <header>
                <button type="button" onClick={close}>
                  Cancel
                </button>
                <button disabled={saving} className="primary">
                  Save loan
                </button>
              </header>
            </form>
          )}
          {mode === "Record payment" && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                update([...loan.payments, e.target.paidOn.value]);
              }}
            >
              EMI {loan.payments.length + 1} of {loan.months} · Due{" "}
              {pretty(next(loan))}
              <label>
                Payment date
                <input
                  name="paidOn"
                  type="date"
                  required
                  min="1900-01-01"
                  max={today}
                  defaultValue={today}
                />
              </label>
              <p>
                This records a payment you made. No money will be transferred.
              </p>
              <header>
                <button type="button" onClick={close}>
                  Cancel
                </button>
                <button className="primary" disabled={saving}>
                  Confirm payment
                </button>
              </header>
            </form>
          )}
          {mode === "Payment history" && (
            <>
              <h2>{money(loan.payments.length * loan.amount)} paid</h2>
              <p>{loan.months - loan.payments.length} EMIs remaining</p>
              <div className="ledger">
                {loan.payments
                  .map((p, i) => (
                    <header key={i}>
                      <div>
                        #{i + 1} · Due {pretty(due(loan, i))}
                        <small>
                          {p === "imported"
                            ? "Paid · date unknown"
                            : "Paid " + pretty(p)}
                        </small>
                      </div>
                      <b>{money(loan.amount)}</b>
                    </header>
                  ))
                  .reverse()}
              </div>
              <header>
                <button
                  className="danger"
                  onClick={() => open("Delete loan", loan)}
                >
                  Delete loan
                </button>
                {!!loan.payments.length && (
                  <button onClick={() => open("Undo last payment", loan)}>
                    Undo last payment
                  </button>
                )}
              </header>
            </>
          )}
          {["Undo last payment", "Delete loan"].includes(mode) && (
            <>
              <p>
                {mode === "Delete loan"
                  ? "Remove this loan and its entire payment history?"
                  : "Mark EMI #" + loan.payments.length + " as unpaid?"}
              </p>
              <header>
                <button onClick={close}>Cancel</button>
                <button
                  className="danger outline"
                  disabled={saving}
                  onClick={() =>
                    mode === "Delete loan"
                      ? commit(loans.filter((l) => l !== loan))
                      : update(loan.payments.slice(0, -1))
                  }
                >
                  {mode}
                </button>
              </header>
            </>
          )}
          {(message || error) && <p role="alert">{message || error}</p>}
        </Modal>
      )}
    </>
  );
}
