import React, { useState } from "react";
import { LockKeyhole, Mail } from "lucide-react";
import Email from "./Email";

export default function Password() {
  const linking = location.hash === "#link-email";
  const [mode, choose] = useState(
    location.hash === "#signup" ? "signup" : "signin",
  );
  const [busy, setBusy] = useState(false),
    [error, warn] = useState("");
  const details = React.useRef({ name: "", email: "" });
  const [method, select] = useState("register");
  function show(next) {
    warn("");
    choose(next);
    if (location.hash === "#signup")
      history.replaceState(null, "", location.pathname + location.search);
  }
  async function submit(e) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    setBusy(true);
    warn("");
    try {
      const res = await fetch("/api/password", {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-SubTrack": "1" },
        body: JSON.stringify({
          handle: form.get("handle").trim().toLowerCase(),
          pass: form.get("password"),
          action: "signin",
        }),
      });
      if (res.ok) {
        location.reload();
        return;
      }
      warn(
        {
          400: "Check your email or username and password.",
          401: "Incorrect sign-in details. If you registered with a code, choose email OTP.",
          429: "Too many attempts. Please wait 15 minutes.",
        }[res.status] || "Sign-in is unavailable. Please try again.",
      );
    } catch {
      warn("Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  }
  if (mode === "signup")
    return (
      <>
        <h1>Create an account</h1>
        <div className="joinMethods" role="group" aria-label="Sign-up method">
          <button
            disabled={busy}
            aria-pressed={method === "register"}
            onClick={() => select("register")}
          >
            <LockKeyhole />
            Password
          </button>
          <button
            disabled={busy}
            aria-pressed={method === "signup"}
            onClick={() => select("signup")}
          >
            <Mail />
            Email OTP
          </button>
        </div>
        <Email
          key={method}
          details={details}
          purpose={method}
          back={() => show("signin")}
          onBusy={setBusy}
        />
      </>
    );
  if (mode !== "signin")
    return (
      <Email
        purpose={mode}
        back={() => show("signin")}
        create={() => show("signup")}
      />
    );
  return (
    <form onSubmit={submit}>
      <h1>{linking ? "Link your email" : "Welcome back"}</h1>
      <p>
        {linking
          ? "Sign in to verify your email on your existing account."
          : "Sign in to track renewals and EMI payments."}
      </p>
      <label>
        Email or username
        <input
          name="handle"
          autoComplete="username"
          required
          maxLength={254}
          autoCapitalize="none"
        />
      </label>
      <label>
        Password
        <input
          type="password"
          name="password"
          required
          minLength={12}
          maxLength={128}
          autoComplete="current-password"
        />
      </label>
      {error && (
        <p role="alert" className="saveError">
          {error}
        </p>
      )}
      <button disabled={busy} className="primary">
        <LockKeyhole />
        {busy ? "Signing in…" : "Sign in"}
      </button>
      {!linking && (
        <button
          type="button"
          disabled={busy}
          className="outline"
          onClick={() => show("login")}
        >
          <Mail />
          Sign in with email OTP
        </button>
      )}
      <button type="button" disabled={busy} onClick={() => show("reset")}>
        Forgot password?
      </button>
      <button
        type="button"
        disabled={busy}
        className="outline"
        onClick={() => {
          if (linking)
            history.replaceState(null, "", location.pathname + location.search);
          show("signup");
        }}
      >
        New to SubTrack? Create an account
      </button>
    </form>
  );
}
