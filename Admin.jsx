import React, { useState, useEffect } from "react";
import { RefreshCw } from "lucide-react";

export default function Admin() {
  const [data, set] = useState(null),
    [error, warn] = useState(""),
    [reload, refresh] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    async function fetchStats() {
      try {
        const r = await fetch("/api/admin/overview", {
          cache: "no-store",
          signal: controller.signal,
        });
        if (!r.ok) {
          warn(
            [401, 403].includes(r.status)
              ? "Sign in with the verified admin account."
              : "Couldn’t load the report. Try again shortly.",
          );
          return;
        }
        const info = await r.json();
        if (!controller.signal.aborted) set(info);
      } catch {
        if (!controller.signal.aborted)
          warn("Unable to load account statistics.");
      }
    }
    fetchStats();
    return () => controller.abort();
  }, [reload]);
  const retry = (
    <button
      className="outline"
      onClick={() => {
        set(null);
        warn("");
        refresh(reload + 1);
      }}
    >
      <RefreshCw /> Refresh
    </button>
  );
  if (error)
    return (
      <>
        <p role="alert">{error}</p>
        {retry}
      </>
    );
  if (!data) return <p role="status">Counting accounts…</p>;
  return (
    <div className="adminStats">
      <section className="adminHero">
        <small>Registered accounts</small>
        <h1>{data.accounts.toLocaleString("en-IN")}</h1>
        <span>
          {data.emailAccounts} email · {data.legacy} legacy username
        </span>
      </section>
      <div className="figures">
        {[
          ["With saved data", data.withData],
          ["Subscriptions", data.subscriptions],
          ["Loans", data.loans],
          ["Using both features", data.both],
        ].map(([title, value]) => (
          <div key={title}>
            <small>{title}</small>
            <b>{value}</b>
          </div>
        ))}
      </div>
      <h2>Feature adoption</h2>
      {[
        ["Subscriptions", data.subscriptionUsers],
        ["Loan tracking", data.loanUsers],
      ].map(([name, value]) => (
        <div key={name}>
          <header>
            {name}
            <strong>{value} accounts</strong>
          </header>
          <progress max={Math.max(1, data.accounts, value)} value={value} />
        </div>
      ))}
      <h2>Email registrations</h2>
      <header>
        Verified email
        <b>
          {data.verified} of {data.emailAccounts}
        </b>
      </header>
      <header>
        Passwordless<b>{data.passwordless}</b>
      </header>
      <h2>Last 7 days</h2>
      <header>
        Registrations recorded<b>{data.new7}</b>
      </header>
      <header>
        Accounts that saved changes<b>{data.saved7}</b>
      </header>
      <p className="how">
        The total includes test and legacy accounts. Activity tracking starts
        with this release. Older registrations without timestamps are excluded
        from the 7-day count.
      </p>
      <header>
        <small>As of {new Date(data.asOf).toLocaleString("en-IN")}</small>
        {retry}
      </header>
    </div>
  );
}
