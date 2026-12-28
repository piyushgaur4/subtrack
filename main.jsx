import Admin from "./Admin";
import { Recovery } from "./Email";
import Loans, { LoanIcon } from "./Loans";
import { sampleLoans, loanEvents, asOf } from "./loans";
import { Landmark } from "lucide-react";
import { Appearance, ThemeControls } from "./Appearance";
import { Login, SignOut } from "./Login";
import Coins from "./Coins";
import React, { useEffect, useState as state } from "react";
import { createRoot } from "react-dom/client";
import {
  CalendarDays,
  Layers,
  ChartNoAxesColumn,
  Plus,
  ChevronLeft,
  ChevronRight,
  Download,
  Settings2,
  X,
  ArrowDownWideNarrow,
  Trash2,
  Check,
} from "lucide-react";
import "./style.css";
import Logo, { Picker, useMatches } from "./Logo";
import { frequency } from "./model";
import {
  date,
  month,
  events,
  offset,
  fmt,
  iso,
  money,
  samples,
  calendar,
  purpose,
  purposes,
  eventDetails,
  exportPeriod,
  longDate,
} from "./model";
const today = date(iso(new Date())),
  key = "subtrack-v1";
const total = (rows) => rows.reduce((sum, r) => sum + r.price, 0);
const empty = [];
const tabs = ["Calendar", "Subscriptions", "Insights", "EMIs"];
function Modal({ title, close, children }) {
  return (
    <dialog
      ref={(el) => {
        if (el && !el.open) el.showModal();
      }}
      onCancel={close}
      onClick={(e) => {
        if (e.target === e.currentTarget) close();
      }}
    >
      <article>
        <header>
          <h2>{title}</h2>
          <button aria-label="Close" onClick={close}>
            <X />
          </button>
        </header>
        {children}
      </article>
    </dialog>
  );
}
function App({ user, persist }) {
  const [motion, toggleMotion] = state(() => {
    try {
      return localStorage.getItem("subtrack-motion") !== "off";
    } catch {
      return true;
    }
  });
  useEffect(() => {
    try {
      localStorage.setItem("subtrack-motion", motion ? "on" : "off");
    } catch {}
  }, [motion]);
  const items = user.items ?? [];
  const [error, warn] = state(""),
    [saving, busy] = state(false);
  async function commit(next, loans = user.loans ?? []) {
    if (saving) return false;
    busy(true);
    warn("");
    try {
      await persist(next, loans);
      return true;
    } catch (e) {
      warn(
        e instanceof TypeError
          ? "Network error. Check your connection and try again."
          : e.message,
      );
      return false;
    } finally {
      busy(false);
    }
  }
  const [linkEmail, setLinkEmail] = state(
    () => !user.demo && user.local && location.hash === "#link-email",
  );
  useEffect(() => {
    if (linkEmail) {
      history.replaceState(null, "", location.pathname + location.search);
    }
  }, [linkEmail]);
  const [tab, go] = state(
      new URLSearchParams(location.search).get("tab") === "emi" ? 3 : 0,
    ),
    [m, view] = state(month(today)),
    [period, setPeriod] = state("rolling"),
    [anchor, setAnchor] = state(month(today)),
    [previewIndex, chooseEvent] = state(
      user.demo && location.hash === "#export" ? -1 : 0,
    ),
    [modal, show] = state(
      user.demo && location.hash === "#export"
        ? "export"
        : user.isAdmin && location.hash === "#admin"
          ? "admin"
          : linkEmail
            ? "settings"
            : "",
    ),
    [draft, edit] = state({}),
    [day, pick] = state(today),
    [sort, order] = state(false),
    [privacy, hide] = state(false),
    [alarm, remind] = state(1);
  useEffect(() => {
    if (modal !== "settings") setLinkEmail(false);
  }, [modal]);
  const matches = useMatches(user.demo ? empty : items);
  const [focus, setFocus] = state(null),
    [scope, setScope] = state("All"),
    [exportEMI, setExportEMI] = state(user.demo && location.hash === "#export");
  const include = scope !== "Subscriptions";
  const displayLoans = React.useMemo(
    () => (user.loans ?? []).map((loan) => asOf(loan, iso(today))),
    [user.loans],
  );
  const schedule = React.useMemo(
    () =>
      loanEvents(
        displayLoans,
        m < today ? m : today,
        month(m, 1) > month(today, 13) ? month(m, 1) : month(today, 13),
      ),
    [displayLoans, m],
  );
  function combined(start, end) {
    const charges = scope === "EMIs" ? [] : events(items, start, end);
    return [
      ...(include ? schedule.filter((r) => r.d >= start && r.d <= end) : []),
      ...charges,
    ].sort((a, b) => a.d - b.d);
  }
  const current = combined(m, offset(month(m, 1), -1)),
    next = combined(today, offset(today, 29)).filter((r) => !r.paidOn);
  const unpaid = current.filter((r) => !r.paidOn);
  const future = events(items, ...exportPeriod("rolling", m, today));
  const [from, until] = exportPeriod(period, anchor, today);
  const exportRows = React.useMemo(
    () =>
      modal === "export"
        ? [
            ...events(items, from, until),
            ...(exportEMI
              ? loanEvents(displayLoans, from, until).filter((r) => !r.paidOn)
              : []),
          ].sort((a, b) => a.d - b.d)
        : [],
    [modal, items, displayLoans, period, anchor, exportEMI],
  );
  const selectedIndex =
    previewIndex < 0
      ? Math.max(
          0,
          exportRows.findIndex((r) => r.loanId && r.borrowed),
        )
      : previewIndex < exportRows.length
        ? previewIndex
        : 0;
  const previewRef = React.useRef(null);
  useEffect(() => {
    if (modal === "export" && previewIndex === -1)
      previewRef.current?.scrollIntoView({ block: "center" });
  }, [modal, previewIndex]);
  const selected = exportRows[selectedIndex];
  const snapshot = selected && eventDetails(selected, privacy);
  const renewals = items
    .map(
      (s) =>
        events([s], today, month(today, 12001), true)[0] || {
          ...s,
          d: date(s.start),
        },
    )
    .sort((a, b) => a.d - b.d);
  function open(s, when = today) {
    if (s?.loanId) {
      show("");
      setFocus(s);
      if (location.protocol !== "file:") {
        const u = new URL(location.href);
        u.searchParams.set("tab", "emi");
        history.replaceState(null, "", u);
      }
      go(3);
      return;
    }
    edit(
      s || {
        name: "",
        price: "",
        cycle: "Monthly",
        start: iso(when),
        account: "Unlabelled",
      },
    );
    show("edit");
  }
  function close() {
    if (saving) return;
    warn("");
    show("");
  }
  async function save(e) {
    e.preventDefault();
    const { id, name, price, account: a, cycle, start } = draft;
    if (!name.trim() || !a.trim() || Number(price) <= 0) return;
    const row = {
      id: id || crypto.randomUUID(),
      name: name.trim(),
      price: Number(price),
      account: purpose(a),
      cycle,
      interval: Number(draft.interval ?? 28),
      unit: draft.unit || "days",
      icon: draft.icon,
      lookup: draft.lookup === true,
      start,
    };
    if (
      !(await commit(
        id ? items.map((i) => (i.id === id ? row : i)) : [...items, row],
      ))
    )
      return;

    if (!id || items.find((i) => i.id === id)?.start !== start)
      view(month(date(start)));
    close();
  }
  function exportFile() {
    const url = URL.createObjectURL(
      new Blob([calendar(exportRows, privacy, alarm)], {
        type: "text/calendar;charset=utf-8",
      }),
    );
    const a = document.createElement("a");
    a.href = url;
    a.download = "SubTrack.ics";
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
    close();
  }
  function iconFor(r) {
    return r.loanId ? (
      <LoanIcon row={r} />
    ) : (
      <Logo name={r.name} icon={r.icon || matches[r.name]} />
    );
  }
  function list(rows, detail = false) {
    return rows.length ? (
      rows.map((r) => (
        <button className="row" key={r.id + iso(r.d)} onClick={() => open(r)}>
          {iconFor(r)}
          <span>
            <strong>{r.name}</strong>
            <small>
              {fmt(r.d, {
                month: "short",
                day: "numeric",
                ...(detail ? { year: "numeric" } : { weekday: "short" }),
              })}{" "}
              {r.loanId
                ? " · " + r.account
                : purpose(r.account) !== "Unlabelled"
                  ? " · " + purpose(r.account)
                  : ""}
            </small>
          </span>
          <strong>
            {money(r.price)}
            {detail && <small>{frequency(r)}</small>}
          </strong>
        </button>
      ))
    ) : (
      <p>No payments here.</p>
    );
  }
  const first = offset(m, -((m.getDay() + 6) % 7)),
    count =
      Math.ceil(
        (((m.getDay() + 6) % 7) + offset(month(m, 1), -1).getDate()) / 7,
      ) * 7;
  return (
    <>
      <div className="bar">
        <nav>
          <b className="brand">
            <i>
              <Layers size={23} />
            </i>
            {user.demo ? (
              "SubTrack"
            ) : (
              <span className="profileBrand" title={user.email}>
                <span
                  className="signedName"
                  aria-label={"Signed in as " + user.email}
                >
                  {user.email}
                </span>
                <small>SubTrack</small>
              </span>
            )}
          </b>
          <div className="tabs">
            {tabs.map((t, i) => {
              let Icon = [CalendarDays, Layers, ChartNoAxesColumn, Landmark][i];
              return (
                <button
                  key={t}
                  className={tab === i ? "active" : ""}
                  onClick={() => {
                    setFocus(null);
                    go(i);
                    const u = new URL(location.href);
                    if (i === 3) u.searchParams.set("tab", "emi");
                    else u.searchParams.delete("tab");
                    if (location.protocol !== "file:")
                      history.replaceState(null, "", u);
                  }}
                >
                  <Icon />
                  {t}
                </button>
              );
            })}
          </div>
          <div style={{ marginLeft: "auto" }} />
          {!user.demo && (
            <div className="navTheme">
              <ThemeControls />
            </div>
          )}
          <button aria-label="Settings" onClick={() => show("settings")}>
            <Settings2 />
          </button>
        </nav>
      </div>
      <main className={motion ? "motion" : ""}>
        {error && <p>{error}</p>}
        {user.demo && (
          <aside className="demoBar">
            <strong>Demo</strong>
            <span>Sample data</span>
            <ThemeControls />
            {location.protocol !== "file:" && (
              <a href={tab === 3 ? "/?tab=emi" : "/"}>Sign in</a>
            )}
          </aside>
        )}
        {tab === 3 ? (
          <Loans
            focus={focus}
            clearFocus={() => setFocus(null)}
            loans={displayLoans}
            saving={saving}
            error={error}
            Modal={Modal}
            save={(next) => {
              // Only persist the edited loan. Leave other derived histories untouched.
              const original = new Map(
                displayLoans.map((l, i) => [l, user.loans[i]]),
              );
              return commit(
                items,
                next.map((l) => original.get(l) ?? l),
              );
            }}
          />
        ) : (
          <>
            {" "}
            <header className="top">
              <h1>
                {
                  ["Payment calendar", "Subscriptions", "Spending insights"][
                    tab
                  ]
                }
              </h1>
              <div>
                <button
                  className="outline"
                  onClick={() => {
                    setAnchor(m);
                    chooseEvent(0);
                    show("export");
                  }}
                >
                  <Download />
                  Export calendar
                </button>
                <button className="primary" onClick={() => open()}>
                  <Plus />
                  Add subscription
                </button>
              </div>
            </header>
            {tab === 0 ? (
              <div className="layout">
                <section className="book">
                  <div className="hero">
                    <svg
                      className="wave"
                      viewBox="0 0 500 135"
                      preserveAspectRatio="none"
                      aria-hidden="true"
                    >
                      {Array.from({ length: 34 }, (_, i) => (
                        <path
                          key={i}
                          d={
                            "M0 " +
                            (148 - i * 1.6) +
                            " C155 " +
                            (158 - i * 5) +
                            " 192 " +
                            (-100 + i * 6) +
                            " 330 " +
                            (55 + i * 2.6) +
                            " S496 " +
                            (12 - i * 5) +
                            " 555 " +
                            (12 + i * 4)
                          }
                          fill="none"
                          stroke="#53ac88"
                          opacity=".48"
                          strokeWidth=".85"
                        />
                      ))}
                    </svg>
                    <Coins period={iso(m)} enabled={motion} />
                    <div>
                      Due in {fmt(m, { month: "long" })}
                      <h1>{money(total(unpaid))}</h1>
                    </div>
                    <span>
                      {unpaid.length} payment{unpaid.length === 1 ? "" : "s"} ·{" "}
                      {unpaid.filter((r) => r.loanId).length} EMIs
                    </span>
                  </div>
                  <header className="month">
                    <h2>{fmt(m, { month: "long", year: "numeric" })}</h2>
                    <div>
                      <button
                        className="outline"
                        onClick={() => view(month(today))}
                      >
                        Today
                      </button>
                      <button
                        aria-label="Previous month"
                        onClick={() => view(month(m, -1))}
                      >
                        <ChevronLeft />
                      </button>
                      <button
                        aria-label="Next month"
                        onClick={() => view(month(m, 1))}
                      >
                        <ChevronRight />
                      </button>
                    </div>
                  </header>
                  <div className="paymentScope">
                    {["All", "Subscriptions", "EMIs"].map((t) => (
                      <button
                        key={t}
                        aria-pressed={scope === t}
                        onClick={() => setScope(t)}
                      >
                        {t === "EMIs" && <Landmark />}
                        {t}
                      </button>
                    ))}
                    {include && (
                      <small>
                        EMIs · {money(total(unpaid.filter((r) => r.loanId)))}
                      </small>
                    )}
                  </div>
                  <div className="grid" key={iso(m)}>
                    {"Mon Tue Wed Thu Fri Sat Sun".split(" ").map((d) => (
                      <small key={d}>{d}</small>
                    ))}
                    {Array.from({ length: count }, (_, i) => {
                      const d = offset(first, i),
                        rows = current.filter((r) => iso(r.d) === iso(d)),
                        off = d.getMonth() !== m.getMonth();
                      return (
                        <button
                          key={i}
                          className={
                            off ? "off" : iso(d) === iso(today) ? "today" : ""
                          }
                          aria-label={
                            iso(d) +
                            " " +
                            rows
                              .map(
                                (r) =>
                                  r.name + (r.loanId ? " " + r.account : ""),
                              )
                              .join(", ")
                          }
                          onClick={() => {
                            if (off) view(month(d));
                            else if (!rows.length && scope === "EMIs") {
                              go(3);
                              setFocus(null);
                            } else if (!rows.length) open(null, d);
                            else if (rows.length === 1) open(rows[0]);
                            else {
                              pick(d);
                              show("day");
                            }
                          }}
                        >
                          <span>{d.getDate()}</span>
                          <div>
                            {rows.slice(0, 2).map((r) => (
                              <React.Fragment key={r.id}>
                                {iconFor(r)}
                              </React.Fragment>
                            ))}
                            {rows.length > 2 && (
                              <small>+{rows.length - 2}</small>
                            )}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </section>
                <section className="agenda">
                  <header>
                    <div>
                      <h2>Upcoming</h2>
                      <small>Next 30 days</small>
                    </div>
                    <button className="outline" onClick={() => order(!sort)}>
                      <ArrowDownWideNarrow />
                      {sort ? "By amount" : "By date"}
                    </button>
                  </header>
                  {list(
                    sort ? [...next].sort((a, b) => b.price - a.price) : next,
                  )}
                  <header className="sum">
                    <strong>Total due</strong>
                    <b>{money(total(next))}</b>
                  </header>
                </section>
              </div>
            ) : tab === 1 ? (
              <section className="panel">
                <h2>All subscriptions ({items.length})</h2>
                {list(renewals, true)}
              </section>
            ) : (
              <section className="panel">
                <h2>Next 12 months</h2>
                <h1>{money(total(future))}</h1>
                <p>Projected renewals by purpose</p>
                {[...purposes, "Unlabelled"].map((a) => {
                  const cost = total(
                    future.filter((r) => purpose(r.account) === a),
                  );
                  return (
                    cost > 0 && (
                      <div key={a}>
                        <header>
                          <strong>{a}</strong>
                          {money(cost)}
                        </header>
                        <progress value={cost} max={total(future)} />
                      </div>
                    )
                  );
                })}
                {!future.length && <p>No payments due.</p>}
              </section>
            )}
          </>
        )}
        <footer>
          {tab !== 3 && items.some((i) => i.id.startsWith("demo")) && (
            <button onClick={() => show("clear")}>Remove sample data</button>
          )}
          <span>
            {user.demo
              ? "Demo · Changes reset on reload"
              : saving
                ? "Saving…"
                : user.items === null
                  ? "Signed in"
                  : "Saved to your account"}
          </span>
        </footer>
      </main>
      {modal && (
        <Modal
          title={
            {
              edit: draft.id ? "Edit subscription" : "Add subscription",
              day: fmt(day),
              settings: "Settings",
              admin: "Admin overview",
              clear: "Remove sample data?",
              remove: "Remove subscription?",
              export: "Export calendar",
            }[modal]
          }
          close={close}
        >
          {error && (
            <p role="alert" className="saveError">
              {error}
            </p>
          )}
          {modal === "edit" && (
            <form onSubmit={save}>
              <Picker draft={draft} edit={edit} matched={matches[draft.name]} />
              {[
                ["price", "Amount (₹)", "number"],
                ["cycle", "Billing cycle"],
                ["start", "First renewal", "date"],
              ].map(([k, label, type]) => {
                const props = {
                  required: true,
                  value: draft[k],
                  onChange: (e) => edit({ ...draft, [k]: e.target.value }),
                };
                return (
                  <React.Fragment key={k}>
                    <label>
                      {label}
                      {type ? (
                        <input
                          {...props}
                          type={type}
                          maxLength={40}
                          min={
                            type === "number"
                              ? 0.01
                              : type === "date"
                                ? "1900-01-01"
                                : undefined
                          }
                          max={
                            type === "number"
                              ? 999999999
                              : type === "date"
                                ? "2100-12-31"
                                : undefined
                          }
                          step={type === "number" ? 0.01 : undefined}
                          pattern={type === "text" ? ".*\\S.*" : undefined}
                        />
                      ) : (
                        <select {...props}>
                          <option>Monthly</option>
                          <option>Every 28 days</option>
                          <option>Yearly</option>
                          <option>Custom</option>
                        </select>
                      )}
                    </label>
                    {k === "cycle" && draft.cycle === "Custom" && (
                      <div className="repeat">
                        <span>Every</span>
                        <input
                          aria-label="Repeat interval"
                          type="number"
                          required
                          min="1"
                          max="999"
                          value={draft.interval ?? 28}
                          onChange={(e) =>
                            edit({ ...draft, interval: e.target.value })
                          }
                        />
                        <select
                          aria-label="Repeat unit"
                          value={draft.unit || "days"}
                          onChange={(e) =>
                            edit({ ...draft, unit: e.target.value })
                          }
                        >
                          {["days", "weeks", "months", "years"].map((u) => (
                            <option key={u}>{u}</option>
                          ))}
                        </select>
                      </div>
                    )}
                  </React.Fragment>
                );
              })}
              <label>
                Purpose (optional)
                <select
                  value={purpose(draft.account)}
                  onChange={(e) => edit({ ...draft, account: e.target.value })}
                >
                  <option value="Unlabelled">No label</option>
                  {purposes.map((a) => (
                    <option key={a} value={a}>
                      {a === "Work" ? "Work (office)" : a}
                    </option>
                  ))}
                </select>
              </label>
              <small>All subscriptions stay together.</small>
              <header>
                {draft.id && (
                  <button
                    type="button"
                    className="danger"
                    onClick={() => show("remove")}
                  >
                    <Trash2 />
                    Remove
                  </button>
                )}
                <button disabled={saving} className="primary">
                  <Check />
                  Save subscription
                </button>
              </header>
            </form>
          )}
          {modal === "day" && (
            <>
              {list(current.filter((r) => iso(r.d) === iso(day)))}
              <button className="primary" onClick={() => open(null, day)}>
                Add subscription
              </button>
            </>
          )}
          {modal === "admin" && user.isAdmin && <Admin />}
          {modal === "settings" && (
            <>
              <strong className="session">{user.email}</strong>
              {user.isAdmin && (
                <button
                  className="outline verifyEmail"
                  onClick={() => show("admin")}
                >
                  <ChartNoAxesColumn />
                  Admin overview
                </button>
              )}
              {!user.demo && <SignOut />}
              <Recovery user={user} autoOpen={linkEmail} />
              <h2>Appearance</h2>
              <ThemeControls full />
              <label className="motionOption">
                <input
                  type="checkbox"
                  checked={motion}
                  onChange={(e) => toggleMotion(e.target.checked)}
                />{" "}
                Animate coins and calendar
              </label>
              <small>Follows your device’s reduced motion setting.</small>
              <p>
                {user.demo
                  ? "Demo changes disappear when you reload."
                  : "Subscriptions, loans, payments and uploaded icons are saved to your account."}
                Optional purpose labels help you compare spending in Insights.
              </p>
              {items.some((i) => i.id.startsWith("demo")) && (
                <button className="outline" onClick={() => show("clear")}>
                  Remove sample data
                </button>
              )}
            </>
          )}
          {["clear", "remove"].includes(modal) && (
            <>
              <p>
                {modal === "clear"
                  ? "This removes the original examples, including edited samples. Your newly added subscriptions will stay."
                  : "This removes " +
                    draft.name +
                    " from SubTrack. Billing with the provider continues."}
              </p>
              <header>
                <button onClick={close}>Cancel</button>
                <button
                  className="danger outline"
                  disabled={saving}
                  onClick={async () => {
                    if (
                      !(await commit(
                        items.filter((i) =>
                          modal === "clear"
                            ? !i.id.startsWith("demo")
                            : i.id !== draft.id,
                        ),
                      ))
                    )
                      return;

                    close();
                  }}
                >
                  Remove
                </button>
              </header>
            </>
          )}
          {modal === "export" && (
            <>
              <label>
                Export period
                <select
                  value={period}
                  onChange={(e) => {
                    setPeriod(e.target.value);
                    chooseEvent(0);
                  }}
                >
                  <option value="monthly">Monthly · Select a month</option>
                  <option value="yearly">Yearly · Select a year</option>
                  <option value="rolling">Next 12 months</option>
                </select>
              </label>
              {period !== "rolling" && (
                <header className="exportNav">
                  <button
                    aria-label="Previous period"
                    onClick={() => {
                      setAnchor(month(anchor, period === "monthly" ? -1 : -12));
                      chooseEvent(0);
                    }}
                  >
                    <ChevronLeft />
                  </button>
                  <b>
                    {period === "monthly"
                      ? fmt(anchor, { month: "long", year: "numeric" })
                      : anchor.getFullYear()}
                  </b>
                  <button
                    aria-label="Next period"
                    onClick={() => {
                      setAnchor(month(anchor, period === "monthly" ? 1 : 12));
                      chooseEvent(0);
                    }}
                  >
                    <ChevronRight />
                  </button>
                </header>
              )}
              <p>
                {longDate(from)} – {longDate(until)} · {exportRows.length}{" "}
                payments
              </p>
              <label>
                <input
                  type="checkbox"
                  checked={exportEMI}
                  onChange={(e) => setExportEMI(e.target.checked)}
                />{" "}
                Include unpaid EMIs from all loans
              </label>
              {items.some((i) => i.id.startsWith("demo")) && (
                <p>
                  Includes sample data. Remove it in Settings before importing
                  real renewals.
                </p>
              )}
              <label>
                Reminder
                <select value={alarm} onChange={(e) => remind(+e.target.value)}>
                  <option value="0">None</option>
                  {[1, 3, 7].map((n) => (
                    <option key={n} value={n}>
                      {n} day{n > 1 ? "s" : ""} before
                    </option>
                  ))}
                </select>
              </label>
              <small>Some calendars ignore imported alerts.</small>
              <label>
                <input
                  type="checkbox"
                  checked={privacy}
                  onChange={(e) => hide(e.target.checked)}
                />{" "}
                Hide names, amounts and payment details
              </label>
              {snapshot ? (
                <section ref={previewRef} className="eventPreview">
                  <header>
                    <b>Calendar preview</b>
                    <div className="eventArrows">
                      <button
                        aria-label="Previous event"
                        disabled={!selectedIndex}
                        onClick={() => chooseEvent(selectedIndex - 1)}
                      >
                        <ChevronLeft />
                      </button>
                      <small>
                        {selectedIndex + 1} / {exportRows.length}
                      </small>
                      <button
                        aria-label="Next event"
                        disabled={selectedIndex === exportRows.length - 1}
                        onClick={() => chooseEvent(selectedIndex + 1)}
                      >
                        <ChevronRight />
                      </button>
                    </div>
                  </header>
                  <div className="eventTitle">
                    <CalendarDays />
                    <div>
                      <strong>{snapshot.title}</strong>
                      <small>{longDate(selected.d)} · All day</small>
                    </div>
                  </div>
                  <p>{snapshot.description}</p>
                  {!!alarm && (
                    <small>
                      Reminder · {alarm} day{alarm > 1 ? "s" : ""} before
                    </small>
                  )}
                </section>
              ) : (
                <p>No payments in this period.</p>
              )}
              <p className="how">
                Import the file once in Apple Calendar, Google Calendar or
                Outlook. Changes won’t sync automatically. Anyone with access to
                the file can read the details.
              </p>
              <button
                className="primary"
                disabled={!exportRows.length}
                onClick={exportFile}
              >
                <Download />
                Download .ics
              </button>
            </>
          )}
        </Modal>
      )}
    </>
  );
}
function Demo() {
  const [loans, setLoans] = state(() => sampleLoans(today));
  const [rows, saveRows] = state(() => samples(today));
  return (
    <App
      user={{ demo: true, email: "Demo workspace", items: rows, loans }}
      persist={async (next, ls) => {
        saveRows(next);
        setLoans(ls);
      }}
    />
  );
}
const demo =
  new URLSearchParams(location.search).get("demo") === "1" ||
  location.protocol === "file:";
createRoot(document.getElementById("root")).render(
  <Appearance>{demo ? <Demo /> : <Login App={App} />}</Appearance>,
);
