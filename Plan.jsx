import React, { useState } from "react";
import { projection, due } from "./loans";
import { money, date, iso } from "./model";
const when = (d) =>
  date(d).toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
const titles = {
  part: "Part-payment made",
  once: "One-time add-on",
  monthly: "Recurring add-on",
  rate: "Interest rate change",
};
function Share({ row, interest = false }) {
  const share = +(100 - row.principalPercent).toFixed(2);
  const tone = !interest
    ? "principal"
    : share >= 60
      ? "high"
      : share >= 40
        ? "medium"
        : "low";
  return (
    <span>
      {interest ? "Interest" : "Principal"}{" "}
      <b className={"share " + tone}>
        {(interest ? share : 100 - share).toFixed(2)}%
      </b>
    </span>
  );
}
export function Breakdown({ loan, highlight, open }) {
  const plan = projection(loan);
  let saved;
  try {
    saved = Math.max(
      0,
      projection(loan, true).totalInterest - plan.totalInterest,
    );
  } catch {
    // Without prepayments a fixed EMI may no longer cover a later rate hike.
    saved = null;
  }
  const [filter, select] = useState("all");
  const rows = plan.rows.filter(
    (r) => filter === "all" || (filter === "paid" ? r.paidOn : !r.paidOn),
  );
  return (
    <>
      {loan.lender && <strong>{loan.lender}</strong>}
      {loan.notes && <p>{loan.notes}</p>}
      {loan.principal ? (
        <>
          <div className="figures">
            {[
              ["Outstanding principal", plan.outstanding],
              ["Principal repaid", loan.principal - plan.outstanding],
              ["Interest paid", plan.interestPaid],
              ["Projected interest", plan.totalInterest],
              ["Total repayment", plan.paid + plan.left],
              ...(saved == null ? [] : [["Est. interest saved", saved]]),
            ].map(([title, value]) => (
              <div key={title}>
                <small>{title}</small>
                <b>{money(value)}</b>
              </div>
            ))}
          </div>
          <p className="how">
            Original {money(loan.principal)} · {loan.rate}% p.a. · {loan.months}{" "}
            months
            <br />
            Monthly reducing balance. Savings compare the same rate changes
            without extra payments. Fees and daily interest excluded.
          </p>
          {plan.addedMonths > 0 && (
            <b>
              {plan.addedMonths} months added · {plan.rows.length} months total
            </b>
          )}
          {plan.rows.length < loan.months && (
            <b>
              {loan.months - plan.rows.length} months earlier than the original
              term
            </b>
          )}
        </>
      ) : (
        <p>
          Fixed EMI. Add the original principal and annual rate to estimate the
          interest breakdown.
        </p>
      )}
      <div className="planActions">
        {loan.principal && (
          <button
            className="primary"
            onClick={() => open("Payments & rates", loan)}
          >
            Payments & rates
          </button>
        )}
        <button className="outline" onClick={() => open("Edit loan", loan)}>
          Edit loan
        </button>
        {plan.next && (
          <button
            className="outline"
            onClick={() => open("Record payment", loan)}
          >
            Record EMI #{plan.next.n} · {money(plan.next.amount)}
          </button>
        )}
      </div>
      <header>
        <h2>Repayment schedule</h2>
        <select
          aria-label="Show instalments"
          value={filter}
          onChange={(e) => select(e.target.value)}
        >
          {["all", "unpaid", "paid"].map((v) => (
            <option key={v} value={v}>
              {v[0].toUpperCase() + v.slice(1)}
            </option>
          ))}
        </select>
      </header>
      {loan.principal && (
        <div className="shareKey">
          <small>Interest share</small>
          <b className="share low">Below 40%</b>
          <b className="share medium">40–59.99%</b>
          <b className="share high">60%+</b>
        </div>
      )}
      <div className="instalments">
        {rows.map((r) => (
          <div
            key={r.n}
            className={highlight === r.n ? "focusRow" : ""}
            ref={(el) => {
              if (el && highlight === r.n)
                el.parentElement.scrollTop = el.offsetTop;
            }}
          >
            <header>
              <b>
                #{r.n} · {when(r.when)}
              </b>
              <b>{money(r.amount)}</b>
            </header>
            <small>
              {r.paidOn
                ? r.paidOn === "assumed"
                  ? "Assumed paid"
                  : "Paid" +
                    (r.paidOn === "imported" ? "" : " " + when(r.paidOn))
                : r.when < iso(new Date())
                  ? "Overdue"
                  : "Scheduled"}
              {loan.principal && " · " + r.rate + "% p.a."}
            </small>
            {loan.principal && (
              <>
                <header>
                  <Share row={r} />
                  {money(r.principal)}
                </header>
                <header>
                  <Share row={r} interest />
                  {money(r.interest)}
                </header>
                {r.extra > 0 && (
                  <header>
                    <span>Included add-on</span>
                    {money(r.extra)}
                  </header>
                )}
                <header>
                  <span>Balance after EMI</span>
                  {money(r.balance)}
                </header>
              </>
            )}
          </div>
        ))}
        {!rows.length && <p>No instalments here.</p>}
      </div>
      {plan.parts > 0 && (
        <p className="how">
          Separate part-payments of {money(plan.parts)} are applied between
          instalments.
        </p>
      )}
    </>
  );
}
export function Adjust({ loan, save, saving, close }) {
  const paid = loan.payments.length,
    original = projection(loan);
  const [list, setList] = useState(loan.changes || []),
    [edit, select] = useState(-1),
    [kind, pick] = useState(original.next ? "part" : "rate"),
    [error, warn] = useState("");
  const form = React.useRef(null);
  const item = list[edit];
  const plan = projection({ ...loan, changes: list });
  const today = iso(new Date());
  function apply(next) {
    try {
      const p = projection({ ...loan, changes: next });
      if (
        next.some(
          (c) =>
            c.kind !== "part" && c.from > p.rows.length && !list.includes(c),
        )
      )
        throw Error(
          "An adjustment starts after payoff. Remove or move it first.",
        );
      if (!p.next) pick("rate");
      setList(next);
      warn("");
      select(-1);
      return true;
    } catch (e) {
      warn(e.message);
      return false;
    }
  }
  function add(e) {
    e.preventDefault();
    const f = Object.fromEntries(new FormData(e.target)),
      value = +f.value;
    const row = { kind, from: kind === "part" ? paid : +f.from, value };
    if (kind === "part") row.date = f.date;
    if (kind === "monthly" && f.to) row.to = +f.to;
    if (kind === "rate" && f.mode === "tenure") row.mode = "tenure";
    if (kind === "rate")
      row.term =
        item?.from === row.from
          ? (item.term ?? Math.max(loan.months, row.from))
          : Math.max(loan.months, row.from);
    if (row.to && row.to < row.from)
      return warn("End month must follow the start month.");
    if (
      ["rate", "once"].includes(kind) &&
      list.some((x, i) => i !== edit && x.kind === kind && x.from === row.from)
    )
      return warn("Edit the existing entry for this month.");
    const next = list.slice();
    next[edit < 0 ? list.length : edit] = row;
    if (apply(next)) e.target.reset();
  }
  const first = kind === "rate" ? 1 : paid + 1;
  const dates = Array.from(
    {
      length:
        Math.max(loan.months, plan.rows.length, item?.from || 0) - first + 1,
    },
    (_, i) => first + i,
  ).map((n) => (
    <option key={n} value={n}>
      #{n} · {when(due(loan, n - 1))}
      {n <= paid ? " · Paid" : ""}
    </option>
  ));
  const revised = plan.rows
    .slice(0, paid)
    .find(
      (r, i) =>
        r.rate !== original.rows[i].rate ||
        r.amount !== original.rows[i].amount,
    );
  return (
    <>
      <div className="termPreview" aria-live="polite">
        {revised && (
          <>
            <b>
              Revised from EMI #{revised.n} · {when(revised.when)}
            </b>
            <span>Payment that month · {money(revised.amount)}</span>
            <span>Estimated paid to date · {money(plan.paid)}</span>
            <span>Interest paid · {money(plan.interestPaid)}</span>
          </>
        )}
        {plan.next && <span>Next payment · {money(plan.next.amount)}</span>}
        <span>
          {plan.rows.length} months ·{" "}
          {plan.addedMonths
            ? plan.addedMonths + " added"
            : plan.savedMonths + " saved"}{" "}
          vs original {loan.months}
        </span>
        {plan.rows.length !== original.rows.length && (
          <span>
            Tenure change · {original.rows.length} → {plan.rows.length} months
          </span>
        )}
        <span>{plan.rows.length - paid} EMIs remaining</span>
        <b>Principal left · {money(plan.outstanding)}</b>
        <span>
          {plan.next
            ? "Projected final EMI · " + when(plan.last.when)
            : "Paid in full"}
        </span>
        <span>Projected interest · {money(plan.totalInterest)}</span>
        {list !== loan.changes && (
          <span>
            Interest change ·{" "}
            {money(plan.totalInterest - original.totalInterest)}
          </span>
        )}
      </div>
      {(plan.next || paid > 0) && (
        <form
          ref={form}
          key={kind + ":" + edit + ":" + list.length}
          onSubmit={add}
        >
          <label>
            Adjustment
            <select
              value={kind}
              onChange={(e) => {
                pick(e.target.value);
                select(-1);
                warn("");
              }}
            >
              {Object.keys(titles)
                .filter((k) => plan.next || k === "rate")
                .map((k) => (
                  <option key={k} value={k}>
                    {titles[k]}
                  </option>
                ))}
            </select>
          </label>
          <label>
            {kind === "rate" ? "New annual rate (%)" : "Amount (₹)"}
            <input
              name="value"
              type="number"
              min={kind === "rate" ? 0 : 0.01}
              max={kind === "rate" ? 100 : 999999999}
              required
              step=".01"
              defaultValue={item?.value}
            />
          </label>
          {kind === "rate" && (
            <label>
              Rate change effect
              <select name="mode" defaultValue={item?.mode ?? "emi"}>
                <option value="emi">Adjust EMI · Keep tenure</option>
                <option value="tenure">Keep EMI · Adjust tenure</option>
              </select>
            </label>
          )}
          {kind === "part" ? (
            <label>
              Payment date
              <input
                type="date"
                name="date"
                required
                min={
                  paid &&
                  !["assumed", "imported"].includes(loan.payments.at(-1))
                    ? loan.payments.at(-1)
                    : "1900-01-01"
                }
                max={today}
                defaultValue={item?.date || today}
              />
            </label>
          ) : (
            <label>
              {kind === "rate" ? "Effective from" : "Apply from"}
              <select
                name="from"
                required
                defaultValue={item?.from ?? (plan.next?.n || 1)}
              >
                {dates}
              </select>
            </label>
          )}
          {kind === "monthly" && (
            <label>
              Through
              <select name="to" defaultValue={item?.to || ""}>
                <option value="">Until payoff</option>
                {dates}
              </select>
            </label>
          )}
          <p className="how">
            {kind === "part"
              ? "Reduces principal now, after the last recorded EMI and before the next interest calculation."
              : kind === "rate"
                ? "Choose the first affected EMI, including past EMIs. Keeping the EMI can extend tenure after a rate increase or shorten it after a cut. The final payment may be smaller."
                : "Added to the EMI on its due date. Counted as paid when you mark that EMI paid. The final payment is capped at payoff."}
          </p>
          <button
            className="outline"
            disabled={
              saving ||
              (!plan.next && kind !== "rate") ||
              (list.length >= 200 && edit < 0)
            }
          >
            {edit >= 0 ? "Update preview" : "Add to preview"}
          </button>
        </form>
      )}
      {error && <p role="alert">{error}</p>}
      {revised && (
        <p className="how">
          Saving revises paid EMIs from {when(revised.when)}. Check the amounts
          above against your lender’s statement.
        </p>
      )}
      {list.some((c) => c.kind !== "part" && c.from > plan.rows.length) && (
        <p>Changes after the projected payoff date have no effect.</p>
      )}
      {!!list.length && <h3>Loan changes · {list.length}</h3>}
      {list.map((c, i) => {
        const locked =
          c.kind === "part"
            ? c.from < paid
            : c.kind !== "rate" && c.from <= paid;
        return (
          <div className={"adjustRow " + c.kind} key={i}>
            <b>
              {titles[c.kind]} ·{" "}
              {c.kind === "rate" ? c.value + "%" : money(c.value)}
            </b>
            <small>
              {c.kind === "part"
                ? when(c.date)
                : "EMI #" +
                  c.from +
                  (c.kind === "rate"
                    ? " · " + when(due(loan, c.from - 1))
                    : "") +
                  (c.kind === "monthly" ? " – " + (c.to || "payoff") : "")}
            </small>
            {c.kind === "rate" && (
              <small>
                {c.mode === "tenure"
                  ? "Keep EMI · Adjust tenure"
                  : "Adjust EMI · Keep tenure"}
              </small>
            )}
            {!locked ? (
              <header>
                <button
                  disabled={saving}
                  onClick={() => {
                    requestAnimationFrame(() =>
                      form.current?.scrollIntoView({ block: "start" }),
                    );
                    pick(c.kind);
                    select(i);
                    warn("");
                  }}
                >
                  Edit
                </button>
                <button
                  disabled={saving}
                  className="danger"
                  onClick={() => apply(list.filter((_, j) => j !== i))}
                >
                  Remove
                </button>
              </header>
            ) : c.kind === "monthly" && (!c.to || c.to > paid) ? (
              <button
                onClick={() =>
                  apply(list.map((v, j) => (j === i ? { ...v, to: paid } : v)))
                }
              >
                Stop after last paid EMI
              </button>
            ) : (
              <small>Recorded in history</small>
            )}
          </div>
        );
      })}
      <header className="savePlan">
        <button onClick={close}>Cancel</button>
        <button
          className="primary"
          disabled={
            saving ||
            edit >= 0 ||
            JSON.stringify(list) === JSON.stringify(loan.changes || [])
          }
          onClick={() => save({ ...loan, changes: list })}
        >
          Save changes
        </button>
      </header>
    </>
  );
}
