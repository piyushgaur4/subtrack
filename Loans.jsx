import Logo, { Picker } from "./Logo";
import { Breakdown, Adjust } from "./Plan";
import React, { useState } from "react";
import {
  Pencil,
  Trash2,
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
import {
  correctTerms,
  automatic,
  asOf,
  dueCount,
  due,
  summary,
  termMonths,
  emi,
  projection,
} from "./loans";
const types = {
  Home: House,
  Car,
  Personal: UserRound,
  Mobile: Smartphone,
  Education: GraduationCap,
  Business: Landmark,
  Other: Landmark,
};
export function LoanIcon({ row }) {
  const Icon = types[row.type] || Landmark;
  return (
    <i
      className={"logo emiIcon" + (row.icon ? " customLoan" : "")}
      title={row.name + " · " + row.account}
    >
      {row.icon ? <Logo name={row.name} icon={row.icon} /> : <Icon />}
      {row.paidOn && (
        <Check
          className="paidBadge"
          strokeWidth={3.5}
          aria-label={row.paidOn === "assumed" ? "Assumed paid" : "Paid"}
        />
      )}
    </i>
  );
}
const pretty = (s) =>
  date(s).toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
function TermFields({
  loan,
  advanced,
  calculate,
  principal,
  setPrincipal,
  rate,
  setRate,
  amount,
  setAmount,
  start,
  setStart,
}) {
  return (
    <>
      {!loan?.principal && (
        <div className="joinMethods">
          <button
            type="button"
            aria-pressed={!advanced}
            onClick={() => calculate(false)}
          >
            I know my EMI
          </button>
          <button
            type="button"
            aria-pressed={advanced}
            onClick={() => calculate(true)}
          >
            Calculate EMI
          </button>
        </div>
      )}
      {advanced ? (
        <>
          <label>
            Original principal (₹)
            <input
              required
              name="principal"
              type="number"
              min="1"
              max="999999999"
              step=".01"
              value={principal}
              onChange={(e) => setPrincipal(e.target.value)}
            />
          </label>
          <label>
            Annual interest (%)
            <input
              required
              name="rate"
              type="number"
              min="0"
              max="100"
              step=".01"
              value={rate}
              onChange={(e) => setRate(e.target.value)}
            />
          </label>
        </>
      ) : (
        <label>
          Monthly EMI (₹)
          <input
            required
            name="amount"
            type="number"
            min=".01"
            max="999999999"
            step=".01"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
          />
        </label>
      )}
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
    </>
  );
}
function EditTerms({ loan, today, close, saving, commit }) {
  const [start, setStart] = useState(loan.start);
  const [months, setMonths] = useState(String(loan.months));
  const [end, setEnd] = useState(loan.end || "");
  const [byDate, setByDate] = useState(!!loan.end);
  const [principal, setPrincipal] = useState(String(loan.principal ?? ""));
  const [rate, setRate] = useState(String(loan.rate ?? ""));
  const [amount, setAmount] = useState(String(loan.amount));
  const [advanced, calculate] = useState(!!loan.principal);
  const count = byDate ? termMonths(start, 0, "date", 0, end) : +months;
  let revised, issue;
  try {
    if (start && (!byDate || end) && (advanced ? principal && rate : amount))
      revised = correctTerms(
        loan,
        {
          start,
          months: count,
          end: byDate ? end : undefined,
          ...(advanced
            ? { principal: +principal, rate: +rate }
            : { amount: +amount }),
        },
        today,
      );
  } catch (error) {
    issue = error.message;
  }
  const plan = revised?.plan;
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (revised && !saving) commit(revised.loan);
      }}
    >
      <TermFields
        loan={loan}
        advanced={advanced}
        calculate={calculate}
        principal={principal}
        setPrincipal={setPrincipal}
        rate={rate}
        setRate={setRate}
        amount={amount}
        setAmount={setAmount}
        start={start}
        setStart={setStart}
      />
      {byDate ? (
        <label>
          Final EMI date
          <input
            required
            name="end"
            type="date"
            min={start}
            max="2100-12-31"
            value={end}
            onChange={(e) => setEnd(e.target.value)}
          />
        </label>
      ) : (
        <label>
          Tenure (months)
          <input
            required
            name="months"
            type="number"
            min="1"
            max="600"
            value={months}
            onChange={(e) => setMonths(e.target.value)}
          />
        </label>
      )}
      {byDate && (
        <button
          type="button"
          onClick={() => {
            setMonths(String(count));
            setByDate(false);
          }}
        >
          Enter tenure in months
        </button>
      )}
      <p className="how">
        These corrections recalculate the schedule from the first EMI. Recorded
        payments keep their dates. Automatic payments follow the revised
        schedule.
      </p>
      {!!loan.changes?.length && (
        <p className="how">
          Rate changes and adjustments stay at their existing EMI numbers.
        </p>
      )}
      {issue && <p role="alert">{issue}</p>}
      {plan && (
        <div className="termPreview" aria-live="polite">
          <b>
            {plan.next
              ? "Next EMI · " + money(plan.next.amount)
              : "Paid in full"}
          </b>
          {advanced && (
            <>
              <span>Principal left · {money(plan.outstanding)}</span>
              <span>Total interest · {money(plan.totalInterest)}</span>
            </>
          )}
          <span>Total repayment · {money(plan.paid + plan.left)}</span>
          {plan.last && <b>Final EMI · {pretty(plan.last.when)}</b>}
          <span>
            {revised.loan.payments.length} paid ·{" "}
            {plan.rows.length - revised.loan.payments.length} remaining
          </span>
        </div>
      )}
      <header>
        <button type="button" onClick={close}>
          Cancel
        </button>
        <button className="primary" disabled={!revised || saving}>
          Save changes
        </button>
      </header>
    </form>
  );
}

function LoanForm({ loan, today, close, saving, commit }) {
  const [amount, setAmount] = useState("");
  const [art, setArt] = useState({ name: "", icon: loan?.icon });
  const [category, setCategory] = useState(loan?.type || "Home");
  const CategoryIcon = types[category];
  const [draftId] = useState(() => loan?.id ?? crypto.randomUUID());
  const [start, setStart] = useState(loan?.start || due({ start: today }, 1)),
    [manual, setPaid] = useState(loan ? String(loan.payments.length) : null),
    [choice, choose] = useState(loan?.end ? "date" : "total"),
    [total, setTotal] = useState(loan?.months ?? ""),
    [end, setEnd] = useState(loan?.end || "");
  const [advanced, toggle] = useState(!!loan?.principal),
    [principal, borrow] = useState(loan?.principal || ""),
    [rate, interest] = useState(loan?.rate ?? "");
  const paid =
    manual ??
    String(
      dueCount(
        {
          start,
          months:
            typeof choice === "number"
              ? 600
              : termMonths(start, 0, choice, total || 600, end),
          end: choice === "date" ? end : undefined,
        },
        today,
      ),
    );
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
  const locked =
    !!loan?.payments.length || !!loan?.changes?.some((c) => c.kind === "part");
  const calculated =
    advanced &&
    valid &&
    +principal >= 1 &&
    rate !== "" &&
    +rate >= 0 &&
    +rate <= 100
      ? emi(+principal, +rate, months)
      : 0;
  const initial = locked ? loan.amount : calculated;
  const finance = advanced
    ? { principal: +principal, rate: +rate, amount: initial }
    : {};
  let preview, exception;
  if (advanced && calculated) {
    try {
      if (loan?.changes?.some((c) => c.from > months || c.to > months))
        throw Error("Move or remove adjustments beyond the new term first.");
      const changes = [...(loan?.changes || [])];
      if (
        locked &&
        loan.months !== months &&
        !changes.some((c) => c.kind === "rate" && c.from === +paid + 1)
      ) {
        const prior = changes
          .filter((c) => c.kind === "rate" && c.from <= +paid)
          .sort((a, b) => b.from - a.from)[0];
        changes.push({
          kind: "rate",
          from: +paid + 1,
          value: prior?.value ?? +rate,
          term: months,
        });
      }
      finance.changes = changes.map((c) =>
        c.kind === "rate" && c.from > +paid ? { ...c, term: months } : c,
      );
      preview = projection({
        ...schedule,
        ...finance,
        payments: loan?.payments || Array(+paid).fill("imported"),
      });
      if (
        preview.rows.length < +paid ||
        preview.rows.some((r) => r.amount <= 0)
      )
        throw Error("Check principal, rate and term.");
      if (
        locked &&
        !loan.principal &&
        preview.rows.slice(0, +paid).some((r) => r.amount !== loan.amount)
      )
        throw Error("These values would change an existing payment.");
    } catch (e) {
      exception = e.message;
    }
  }
  const issue =
    exception ||
    (advanced && calculated > 999999999
      ? "Calculated EMI exceeds the supported limit."
      : "") ||
    (choice === "date" && end && end < start
      ? "The end date cannot be before the first EMI."
      : choice === "date" && end && months === 1 && end !== start
        ? "A single EMI must end on its first payment date."
        : months > 600
          ? "The maximum term is 600 months."
          : months > 0 &&
              (months < +paid ||
                (loan && months === +paid && loan.months !== months))
            ? "Choose a term that keeps your recorded payments and leaves an unpaid EMI."
            : !loan && valid && +paid && due(schedule, +paid - 1) > today
              ? "Only include past instalments here. Record advance payments separately."
              : "");
  function submit(e) {
    e.preventDefault();
    if (!valid || issue) return;
    const form = new FormData(e.currentTarget);
    const updated = {
      ...(loan || {
        id: draftId,
        autoPaid: manual === null,
        payments: Array(+paid).fill(manual === null ? "assumed" : "imported"),
      }),
      ...schedule,
      ...finance,
      ...(!loan && {
        name: form.get("name").trim(),
        type: form.get("type"),
        lender: form.get("lender").trim(),
        notes: form.get("notes").trim(),
      }),
      amount: advanced ? initial : (loan?.amount ?? +form.get("amount")),
    };
    if (choice !== "date") delete updated.end;
    if (art.icon) updated.icon = art.icon;
    else delete updated.icon;
    commit(updated);
  }
  return (
    <form onSubmit={submit}>
      {!loan && (
        <>
          <label>
            Loan type
            <select
              name="type"
              value={category}
              onChange={(e) => setCategory(e.target.value)}
            >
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
              defaultValue={loan?.name}
              maxLength={40}
              pattern=".*\S.*"
              placeholder="e.g. SBI home loan"
            />
          </label>
          <small>Loan icon (optional)</small>
          <Picker
            draft={art}
            edit={setArt}
            fallback={
              <i className="logo emiIcon">
                <CategoryIcon />
              </i>
            }
          />
          <label>
            Lender (optional)
            <input
              name="lender"
              defaultValue={loan?.lender}
              maxLength={80}
              placeholder="Bank or lender"
            />
          </label>
          <label>
            Notes (optional)
            <input name="notes" maxLength={400} defaultValue={loan?.notes} />
          </label>
          <TermFields
            advanced={advanced}
            calculate={toggle}
            principal={principal}
            setPrincipal={borrow}
            rate={rate}
            setRate={interest}
            amount={amount}
            setAmount={setAmount}
            start={start}
            setStart={setStart}
          />
        </>
      )}
      {!loan ? (
        <>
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
            {manual === null
              ? "EMIs due through today are assumed paid. Change the count to track payments manually."
              : "Manual tracking. Payment dates will be marked unknown."}
            {manual !== null && (
              <button type="button" onClick={() => setPaid(null)}>
                Use automatic count
              </button>
            )}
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
              {preview && (
                <>
                  <b>EMI · {money(preview.next?.amount ?? initial)}</b>
                  <span>Total interest · {money(preview.totalInterest)}</span>
                  <span>
                    Total repayment · {money(preview.paid + preview.left)}
                  </span>
                </>
              )}
              <b>Final EMI · {pretty(preview?.last?.when || last)}</b>
              <span>
                {(preview?.rows.length ?? months) - paid} remaining ·{" "}
                {preview?.rows.length ?? months} total
              </span>
            </div>
          )
        )}
      </div>
      <header>
        <button type="button" onClick={close}>
          Cancel
        </button>
        <button
          className="primary"
          disabled={saving || !valid || !!issue || (advanced && !preview)}
        >
          {loan ? "Save changes" : "Save loan"}
        </button>
      </header>
    </form>
  );
}

export default function Loans({
  loans,
  save,
  Modal,
  saving,
  error,
  focus,
  clearFocus,
}) {
  const [mode, set] = useState(focus ? "Loan details" : ""),
    [id, select] = useState(focus?.loanId || "");
  const today = iso(new Date());
  const loan = loans.find((l) => l.id === id);
  function open(mode, l) {
    select(l?.id);

    set(mode);
  }
  const plan = loan && projection(loan);
  const replace = (row) => commit(loans.map((l) => (l === loan ? row : l)));
  const close = () => {
    if (!saving) {
      clearFocus?.();
      set("");
    }
  };
  async function commit(next) {
    if (await save(next)) {
      filterStatus("All");
      clearFocus?.();
      set("");
    }
  }
  function update(payments) {
    return commit(
      loans.map((l) =>
        l === loan
          ? {
              ...l,
              payments,
              autoPaid: payments.length >= l.payments.length && automatic(l),
            }
          : l,
      ),
    );
  }
  const [status, filterStatus] = useState("All");
  const plans = React.useMemo(
    () => new Map(loans.map((l) => [l, projection(l)])),
    [loans],
  );
  const next = (l) => plans.get(l).next?.when || "";
  const visible = loans.filter(
    (l) => status === "All" || !!next(l) === (status === "Active"),
  );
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
                "Next payments incl. add-ons",
              ][i]
            }
            <strong>{money(n)}</strong>
          </div>
        ))}
      </section>
      <p className="loanNote">
        Scheduled amounts include interest and planned add-ons. Open a loan for
        its principal balance and repayment schedule.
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
      {!!loans.length && (
        <div className="paymentScope loanFilter">
          {["All", "Active", "Closed"].map((v) => (
            <button
              key={v}
              aria-pressed={status === v}
              onClick={() => filterStatus(v)}
            >
              {v}
            </button>
          ))}
        </div>
      )}
      {!!loans.length && !visible.length && (
        <p>No {status.toLowerCase()} loans.</p>
      )}
      <div className="loanGrid">
        {[...visible]
          .sort((a, b) => (next(a) || "z").localeCompare(next(b) || "z"))
          .map((l) => {
            const p = plans.get(l),
              count = l.months + p.addedMonths,
              Icon = types[l.type],
              n = l.payments.length,
              d = p.next?.when;
            return (
              <section key={l.id}>
                <header>
                  <div>
                    {l.icon ? (
                      <Logo name={l.name} icon={l.icon} />
                    ) : (
                      <i>
                        <Icon />
                      </i>
                    )}
                    <div>
                      <small>
                        {l.type}
                        {l.lender ? " · " + l.lender : ""}
                      </small>
                      <h2>{l.name}</h2>
                    </div>
                  </div>
                  <b>{d ? money(p.next.amount) + " / mo" : "Closed"}</b>
                </header>
                <header>
                  <span>
                    {p.progress} of {count}{" "}
                    {p.savedMonths ? "complete" : "paid"}
                  </span>
                  <b>{d ? Math.round((p.progress / count) * 100) : 100}%</b>
                </header>
                <progress
                  max={count}
                  value={p.progress}
                  aria-label="Loan progress"
                />
                {p.addedMonths > 0 && (
                  <small className="tenureCredit">
                    Original {l.months} months · {p.addedMonths} added ·{" "}
                    {p.rows.length - n} remaining
                  </small>
                )}
                {p.savedMonths > 0 && (
                  <small className="tenureCredit">
                    {n} paid · {p.savedMonths} months saved ·{" "}
                    {p.rows.length - n} remaining
                  </small>
                )}
                <header>
                  <small>{money(p.paid)} paid</small>
                  <small>{money(p.left)} left</small>
                </header>
                {l.payments.includes("assumed") && (
                  <small>
                    {l.payments.filter((p) => p === "assumed").length} assumed
                    paid · Review in History
                  </small>
                )}
                {l.principal && (
                  <div className="principalLine">
                    <span>Principal left</span>
                    <b>{money(p.outstanding)}</b>
                  </div>
                )}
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
                    Ends {pretty(p.last.when)}
                    <span>Edit end date</span>
                  </button>
                )}
                <div className="planActions">
                  <button onClick={() => open("Loan details", l)}>
                    Loan details & schedule
                  </button>
                  {l.principal && (
                    <button onClick={() => open("Payments & rates", l)}>
                      Payments & rates
                    </button>
                  )}
                  <button onClick={() => open("Edit loan", l)}>
                    <Pencil /> Edit loan
                  </button>
                  <button
                    className="danger"
                    onClick={() => open("Delete loan", l)}
                  >
                    <Trash2 /> Delete loan
                  </button>
                </div>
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
        <Modal key={mode} title={mode} close={close}>
          {loan && (
            <p>
              {loan.name} · {loan.lender || loan.type}
            </p>
          )}
          {mode === "Loan details" && (
            <Breakdown loan={loan} open={open} highlight={focus?.n} />
          )}
          {mode === "Payments & rates" && (
            <Adjust loan={loan} close={close} save={replace} saving={saving} />
          )}
          {mode === "Edit loan" && (
            <EditTerms
              loan={loan}
              today={today}
              close={close}
              saving={saving}
              commit={replace}
            />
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
                update([
                  ...loan.payments,
                  new FormData(e.currentTarget).get("paidOn"),
                ]);
              }}
            >
              EMI {loan.payments.length + 1} of {plan.rows.length} · Due{" "}
              {pretty(next(loan))}
              <h2>{money(plan.next.amount)}</h2>
              {plan.next.extra > 0 && (
                <p>
                  Includes {money(plan.next.extra)} extra principal. Confirm the
                  full amount only.
                </p>
              )}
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
              <h2>{money(plan.paid)} paid</h2>
              <p>{plan.rows.length - loan.payments.length} EMIs remaining</p>
              {loan.changes
                ?.filter((c) => c.kind === "part")
                .map((c, i) => (
                  <header key={i}>
                    Part-payment · {pretty(c.date)}
                    <b>{money(c.value)}</b>
                  </header>
                ))}
              <p>
                {automatic(loan)
                  ? "EMIs due through today are assumed paid until an add-on needs confirmation. Undoing a payment switches to manual tracking."
                  : "Manual tracking is on. Automatic tracking fills in EMIs due through today."}
              </p>
              <button
                disabled={saving}
                onClick={() =>
                  replace(
                    asOf(
                      {
                        ...loan,
                        autoPaid: !automatic(loan),
                      },
                      today,
                    ),
                  )
                }
              >
                {automatic(loan)
                  ? "Switch to manual tracking"
                  : "Assume paid through today"}
              </button>
              <div className="ledger">
                {loan.payments
                  .map((p, i) => (
                    <header key={i}>
                      <div>
                        #{i + 1} · Due {pretty(due(loan, i))}
                        <small>
                          {p === "assumed"
                            ? "Assumed paid"
                            : p === "imported"
                              ? "Paid · date unknown"
                              : "Paid " + pretty(p)}
                        </small>
                      </div>
                      <b>{money(plan.rows[i].amount)}</b>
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
                {loan.changes?.some(
                  (c) => c.kind === "part" && c.from === loan.payments.length,
                ) ? (
                  <button onClick={() => open("Payments & rates", loan)}>
                    Manage part-payments
                  </button>
                ) : (
                  !!loan.payments.length && (
                    <button onClick={() => open("Undo last payment", loan)}>
                      Undo last payment
                    </button>
                  )
                )}
              </header>
            </>
          )}
          {["Undo last payment", "Delete loan"].includes(mode) && (
            <>
              <p>
                {mode === "Delete loan"
                  ? "Delete this loan, its payment history and all adjustments? This cannot be undone."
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
