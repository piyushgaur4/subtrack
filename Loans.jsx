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
import { due, summary, termMonths } from "./loans";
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
function LoanForm({ loan, today, close, saving, commit }) {
  const [start, setStart] = useState(loan?.start || due({ start: today }, 1)),
    [paid, setPaid] = useState(String(loan?.payments.length ?? 0)),
    [choice, choose] = useState(loan?.end ? "date" : "total"),
    [total, setTotal] = useState(loan?.months ?? ""),
    [end, setEnd] = useState(loan?.end || "");
  const months = termMonths(start, +paid, choice, total, end);
  const schedule = { start, months, ...(choice === "date" ? { end } : {}) };
  const valid =
    !!start &&
    start >= "1900-01-01" &&
    start <= "2100-12-31" &&
    Number.isInteger(months) &&
    months >= 1 &&
    months <= 600 &&
    paid !== "" &&
    Number.isInteger(+paid) &&
    +paid >= 0 &&
    +paid <= months;
  const last = valid ? due(schedule, months - 1) : "";
  const issue =
    choice === "date" && end && end < start
      ? "The end date cannot be before the first EMI."
      : choice === "date" && end && months === 1 && end !== start
        ? "A single EMI must end on its first payment date."
        : months > 600
          ? "The maximum term is 600 months."
          : months > 0 && (months < +paid || (loan && months === +paid))
            ? "Choose a term that keeps your recorded payments and leaves an unpaid EMI."
            : !loan && valid && +paid && due(schedule, +paid - 1) > today
              ? "Only include past instalments here. Record advance payments separately."
              : "";
  function submit(e) {
    e.preventDefault();
    if (!valid || issue) return;
    if (loan) {
      const updated = { ...loan, ...schedule };
      if (choice !== "date") delete updated.end;
      return commit(updated);
    }
    const form = new FormData(e.currentTarget);
    commit({
      ...schedule,
      id: crypto.randomUUID(),
      name: form.get("name").trim(),
      type: form.get("type"),
      amount: +form.get("amount"),
      payments: Array(+paid).fill("imported"),
    });
  }
  return (
    <form onSubmit={submit}>
      {!loan ? (
        <>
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
              pattern=".*\S.*"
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
              value={start}
              onChange={(e) => setStart(e.target.value)}
            />
          </label>
          <label>
            EMIs already paid
            <input
              required
              name="paid"
              type="number"
              min="0"
              max="600"
              value={paid}
              onChange={(e) => setPaid(e.target.value)}
            />
          </label>
          <small>
            Count from the first EMI. Payment dates will be marked unknown.
          </small>
        </>
      ) : (
        <small>
          First EMI · {pretty(start)} · {paid} paid
        </small>
      )}
      <fieldset className="termOptions">
        <legend>Loan ends</legend>
        {[
          [3, "3 months"],
          [6, "6 months"],
          [9, "9 months"],
          ["date", "Pick a date"],
          ["total", "Total instalments"],
        ].map(([k, label]) => (
          <button
            key={k}
            type="button"
            aria-pressed={choice === k}
            onClick={() => {
              if (k === "date" && !end && last) setEnd(last);
              choose(k);
            }}
          >
            {label}
          </button>
        ))}
      </fieldset>
      {choice === "date" ? (
        <>
          <label>
            Final EMI date
            <input
              name="end"
              type="date"
              required
              min={start}
              max="2100-12-31"
              value={end}
              onChange={(e) => setEnd(e.target.value)}
            />
          </label>
          <small>This replaces the regular due date in the final month.</small>
        </>
      ) : choice === "total" ? (
        <label>
          Total instalments (months)
          <input
            required
            name="months"
            type="number"
            min="1"
            max="600"
            value={total}
            onChange={(e) => setTotal(e.target.value)}
          />
        </label>
      ) : (
        <small>
          Counts monthly payments starting with the next unpaid EMI.
        </small>
      )}
      <div aria-live="polite">
        {issue ? (
          <p role="alert">{issue}</p>
        ) : (
          valid && (
            <div className="termPreview">
              <b>Final EMI · {pretty(last)}</b>
              <span>
                {months - paid} remaining · {months} total
              </span>
            </div>
          )
        )}
      </div>
      <header>
        <button type="button" onClick={close}>
          Cancel
        </button>
        <button className="primary" disabled={saving || !valid || !!issue}>
          {loan ? "Save end date" : "Save loan"}
        </button>
      </header>
    </form>
  );
}

export default function Loans({ loans, save, Modal, saving, error }) {
  const [mode, set] = useState(""),
    [id, select] = useState("");
  const today = iso(new Date());
  const loan = loans.find((l) => l.id === id);
  function open(mode, l) {
    select(l?.id);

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
                {d && (
                  <button
                    className="endDate"
                    onClick={() => open("Edit end date", l)}
                  >
                    Ends {pretty(due(l, l.months - 1))}
                    <span>Edit end date</span>
                  </button>
                )}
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
          {(mode === "Add loan" || mode === "Edit end date") && (
            <LoanForm
              loan={loan}
              today={today}
              saving={saving}
              close={close}
              commit={(row) =>
                commit(
                  loan
                    ? loans.map((l) => (l === loan ? row : l))
                    : [...loans, row],
                )
              }
            />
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
          {error && <p role="alert">{error}</p>}
        </Modal>
      )}
    </>
  );
}
