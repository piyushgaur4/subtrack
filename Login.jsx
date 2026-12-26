import { ThemeControls } from "./Appearance";
import Password from "./Password";
import React, { useEffect, useState } from "react";
import { Layers, LockKeyhole } from "lucide-react";
import { validItems, validLoans } from "./validate.js";
const oldKey = "subtrack-v1";
const login = "/api/login";
export function SignOut() {
  const [error, warn] = useState(false);
  return (
    <>
      <button
        className="outline logout"
        onClick={async () => {
          try {
            const r = await fetch("/api/logout", {
              method: "POST",
              headers: { "X-SubTrack": "1" },
            });
            if (!r.ok) throw Error();
            location.replace("/");
          } catch {
            warn(true);
          }
        }}
      >
        Sign out
      </button>
      {error && <p role="alert">Unable to sign out. Retry when connected.</p>}
    </>
  );
}
export function Login({ App }) {
  const [user, assign] = useState(null),
    [status, change] = useState("loading"),
    [legacy, found] = useState(null);
  useEffect(() => {
    let live = true;
    async function load() {
      try {
        const res = await fetch("/api/account", { cache: "no-store" });
        if (!live) return;
        if (res.status === 401) {
          assign(null);
          change("login");
          return;
        }
        if (!res.ok) throw Error();
        const data = await res.json();
        if (
          !data.email ||
          !data.version ||
          !validLoans(data.loans ?? []) ||
          !(data.items === null || validItems(data.items))
        )
          throw Error();
        if (!live) return;
        assign(data);
        if (data.items === null) {
          try {
            const old = JSON.parse(localStorage.getItem(oldKey));
            if (validItems(old) && old.length) {
              found(old);
              change("import");
              return;
            }
          } catch {}
        }
        change("ready");
      } catch {
        if (live) change("error");
      }
    }
    load();
    const restore = (e) => {
      if (e.persisted) location.reload();
    };
    window.addEventListener("pageshow", restore);
    return () => {
      live = false;
      window.removeEventListener("pageshow", restore);
    };
  }, []);
  async function save(items, loans = user.loans ?? []) {
    if (!validLoans(loans))
      throw Error("Check the loan amount, dates and term.");
    if (!validItems(items))
      throw Error(
        "Check amounts, dates and image sizes. Limit is 500 entries or 2 MB.",
      );
    const res = await fetch("/api/account", {
      method: "PUT",
      headers: { "Content-Type": "application/json", "X-SubTrack": "1" },
      body: JSON.stringify({ items, loans, version: user.version }),
    });
    if (res.status === 401) {
      assign(null);
      change("login");
      throw Error("Please sign in again.");
    }
    if (res.status === 409)
      throw Error(
        "Another tab or device saved changes. Reload before editing again.",
      );
    if (!res.ok) throw Error("Could not save your changes. Please retry.");
    const { version } = await res.json();
    if (!version) throw Error("Could not confirm save. Reload to check.");
    assign({ ...user, version, items, loans });
  }
  if (user && status === "ready") return <App user={user} persist={save} />;
  return (
    <main className="gate">
      <section>
        <div className="gateTheme">
          <ThemeControls />
        </div>
        <div className="brand">
          <i>
            <Layers />
          </i>
          SubTrack
        </div>
        {status === "login" ? (
          <>
            <Password />
            {import.meta.env.VITE_GITHUB_LOGIN === "true" && (
              <a className="primary" href={login} target="_top">
                <LockKeyhole />
                Sign in with GitHub
              </a>
            )}
          </>
        ) : status === "import" ? (
          <>
            <h2>Bring your subscriptions with you?</h2>
            <p>
              This browser has {legacy.length} saved entries. Import them into{" "}
              {user.email} only if they belong to you. The browser copy will be
              removed after import.
            </p>
            <button
              className="primary"
              onClick={async () => {
                change("saving");
                try {
                  await save(legacy);
                  try {
                    localStorage.removeItem(oldKey);
                  } catch {}
                  change("ready");
                } catch {
                  change("error");
                }
              }}
            >
              Import subscriptions
            </button>
            <button onClick={() => change("ready")}>Skip for now</button>
          </>
        ) : status === "error" ? (
          <>
            <p>
              Unable to load your account. Your saved data hasn’t been replaced.
            </p>
            <button className="primary" onClick={() => location.reload()}>
              Try again
            </button>
          </>
        ) : (
          <p>{status === "saving" ? "Saving…" : "Checking your account…"}</p>
        )}
        <a className="tryDemo" href="/?demo=1">
          Explore the demo
        </a>
      </section>
    </main>
  );
}
