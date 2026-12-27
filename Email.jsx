import React, { useState } from "react";
import { Mail } from "lucide-react";
export default function Email({ purpose, back }) {
  const [address, setAddress] = useState(""),
    [busy, setBusy] = useState(false),
    [error, warn] = useState(""),
    [done, finish] = useState(false);
  const [ref, track] = useState("");
  const link = purpose === "link",
    reset = purpose === "reset";
  const title = link
    ? "Verify your email"
    : reset
      ? "Reset password"
      : "Email sign-in";
  async function submit(e) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    const data = { purpose, email: address || form.get("email") };
    if (address) data.code = form.get("code");
    if (form.has("password")) data.password = form.get("password");
    if (reset && address && data.password !== form.get("confirm"))
      return warn("Passwords do not match.");
    setBusy(true);
    warn("");
    try {
      const r = await fetch("/api/mail", {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-SubTrack": "1" },
        body: JSON.stringify(data),
      });
      track(r.headers.get("X-OTP-Reference") || "");
      if (r.ok) {
        if (!address) setAddress(data.email);
        else if (reset) finish(true);
        else location.reload();
      } else
        warn(
          {
            400: address
              ? "Code invalid or expired. Check the code or request another."
              : "Check your email and password.",
            401: "Check your current password or sign in again.",
            409: "Unable to link this address. Check your settings.",
            502: "The mail service could not send your code. Wait one minute and try again.",
            429: "Too many requests. Wait a minute before resending, or try again in 15 minutes.",
          }[r.status] || "Email is unavailable. Please try again later.",
        );
    } catch {
      warn("Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  }
  if (done)
    return (
      <>
        <p role="status">
          Password reset. Sign in with your username and new password.
        </p>
        <button className="primary" onClick={back}>
          Back to sign in
        </button>
      </>
    );
  return (
    <form className="mailForm" onSubmit={submit} key={address}>
      <h2>{title}</h2>
      {address ? (
        <>
          <p role="status">
            {link ? "Check" : "If this address is verified, check"}{" "}
            <b>{address}</b> for your six-digit code. It expires in 10 minutes.
          </p>
          {!link && (
            <p>
              First time using email? Sign in with your username and password,
              then open Settings → Link recovery email.
            </p>
          )}
          <label>
            One-time code
            <input
              name="code"
              required
              inputMode="numeric"
              autoComplete="one-time-code"
              pattern="[0-9]{6}"
              maxLength={6}
              placeholder="000000"
            />
          </label>
        </>
      ) : (
        <>
          <p>
            {link
              ? "Link an email for sign-in and password recovery. Choose an address you’ll keep."
              : "Use the email you verified in Settings."}
          </p>
          <label>
            Email address
            <input
              type="email"
              name="email"
              required
              autoComplete="email"
              maxLength={254}
            />
          </label>
        </>
      )}
      {((link && !address) || (reset && address)) && (
        <label>
          {reset ? "New password" : "Current password"}
          <input
            type="password"
            name="password"
            required
            minLength={12}
            maxLength={128}
            placeholder="At least 12 characters"
            autoComplete={reset ? "new-password" : "current-password"}
          />
        </label>
      )}
      {reset && address && (
        <label>
          Confirm new password
          <input
            name="confirm"
            required
            type="password"
            autoComplete="new-password"
            minLength={12}
            maxLength={128}
          />
        </label>
      )}
      {error && (
        <p role="alert" className="saveError">
          {error}
        </p>
      )}
      {ref && <small>Request reference · {ref}</small>}
      <button className="primary" disabled={busy}>
        <Mail />
        {busy
          ? "Please wait…"
          : !address
            ? reset
              ? "Email reset code"
              : "Send code"
            : link
              ? "Verify email"
              : reset
                ? "Reset password"
                : "Sign in"}
      </button>
      {address && (
        <button
          type="button"
          disabled={busy}
          onClick={() => {
            warn("");
            track("");
            setAddress("");
          }}
        >
          Start over or request a new code
        </button>
      )}
      <button type="button" disabled={busy} onClick={back}>
        {link ? "Cancel" : "Back to password sign-in"}
      </button>
    </form>
  );
}
export function Recovery({ user }) {
  const [open, toggle] = useState(false);
  if (!user.local || !user.mailEnabled) return null;
  if (user.verifiedEmail)
    return <p className="mailForm">Verified email · {user.verifiedEmail}</p>;
  return open ? (
    <Email purpose="link" back={() => toggle(false)} />
  ) : (
    <button className="outline verifyEmail" onClick={() => toggle(true)}>
      <Mail />
      Link recovery email
    </button>
  );
}
