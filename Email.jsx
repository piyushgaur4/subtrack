import React, { useState } from "react";
import { Mail } from "lucide-react";
export default function Email({
  purpose,
  back,
  create,
  onBusy,
  details,
  initialEmail,
}) {
  const registering = purpose === "register",
    signup = purpose === "signup",
    joining = registering || signup;
  const [name, setName] = useState(details?.current.name || ""),
    [draft, setDraft] = useState(initialEmail || details?.current.email || "");
  const [address, setAddress] = useState(""),
    [busy, setBusy] = useState(false),
    [error, warn] = useState(""),
    [done, finish] = useState(false);
  const [ref, track] = useState("");
  const [until, setUntil] = useState(0),
    [seconds, count] = useState(0),
    [resent, notify] = useState(false);
  const resendToken = React.useRef("");
  React.useEffect(() => {
    if (!until) return;
    function tick() {
      const left = Math.max(0, Math.ceil((until - Date.now()) / 1000));
      count(left);
      if (!left) setUntil(0);
    }
    tick();
    const timer = setInterval(tick, 1000);
    return () => clearInterval(timer);
  }, [until]);
  function cooldown(n) {
    count(n);
    setUntil(Date.now() + n * 1000);
  }
  const link = purpose === "link",
    reset = purpose === "reset";
  const title = link
    ? "Verify your email"
    : reset
      ? "Reset password"
      : "Email sign-in";
  async function submit(e, resend = false) {
    e.preventDefault();
    const element = resend ? e.currentTarget.form : e.currentTarget;
    const form = new FormData(element);
    const data = { purpose, email: address || form.get("email") };
    if (joining) data.name = name.trim();
    if (resend && link) data.resend_token = resendToken.current;
    if (address && !resend) data.code = form.get("code");
    if (!resend && form.has("password")) data.password = form.get("password");
    if (!resend && reset && address && data.password !== form.get("confirm"))
      return warn("Passwords do not match.");
    notify(false);
    setBusy(true);
    onBusy?.(true);
    warn("");
    try {
      const r = await fetch("/api/mail", {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-SubTrack": "1" },
        body: JSON.stringify(data),
      });
      track(r.headers.get("X-OTP-Reference") || "");
      if (r.status === 429 && r.headers.has("Retry-After"))
        cooldown(Number(r.headers.get("Retry-After")));
      if (r.ok) {
        if (joining && r.status === 201) {
          if (r.headers.get("X-Welcome-Status") === "failed") {
            finish(true);
            return;
          }
          history.replaceState(null, "", location.pathname + location.search);
          location.reload();
          return;
        }
        if (!address || resend) {
          setAddress(data.email);
          cooldown(60);
          notify(resend);
          if (resend) element.elements.namedItem("code").value = "";
          resendToken.current = r.headers.get("X-Resend-Token") || "";
        } else if (reset) finish(true);
        else location.reload();
      } else
        warn(
          {
            400:
              joining && !address
                ? "Check your name, email and sign-up details."
                : address
                  ? "Code invalid or expired. Check the code or request another."
                  : "Check your email and password.",
            401: "Check your current password or sign in again.",
            403: link
              ? "Start over and confirm your password again."
              : "Open the main SubTrack site and try again. This request was blocked.",
            503: "The sign-in service is temporarily unavailable. Please try again shortly.",
            409: joining
              ? "This email already has an account. Sign in or reset your password."
              : "Unable to link this address. Check your settings.",
            502: "The mail service could not send your code. Wait one minute and try again.",
            429: "Too many requests. Wait a minute before resending, or try again in 15 minutes.",
          }[r.status] ||
            "Request failed (HTTP " + r.status + "). Please try again later.",
        );
    } catch {
      warn("Check your connection and try again.");
    } finally {
      setBusy(false);
      onBusy?.(false);
    }
  }
  if (done && joining)
    return (
      <>
        <p role="status">
          Account created. We couldn’t send your welcome email. You can still
          use SubTrack.
        </p>
        <button className="primary" onClick={() => location.replace("/")}>
          Open SubTrack
        </button>
      </>
    );
  if (done)
    return (
      <>
        <p role="status">
          Password reset. Sign in with your email and new password.
        </p>
        <button className="primary" onClick={back}>
          Back to sign in
        </button>
      </>
    );
  return (
    <form className="mailForm" onSubmit={submit} key={address}>
      {!joining && <h2>{title}</h2>}
      {joining && !address && (
        <label>
          Name
          <input
            name="name"
            autoComplete="name"
            required
            maxLength={80}
            value={name}
            onChange={(e) => {
              setName(e.target.value);
              details.current.name = e.target.value;
            }}
          />
        </label>
      )}
      {address ? (
        <>
          <p role="status">
            {link || signup ? "Check" : "If this address is verified, check"}{" "}
            <b>{address}</b> for your six-digit code. It expires in 10 minutes.
          </p>
          {resent && (
            <p role="status">New code requested. Use only the latest email.</p>
          )}
          {!link && !signup && <p>Use your registered email address.</p>}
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
          {!joining && (
            <p>
              {link
                ? "Link an email for sign-in and password recovery. Choose an address you’ll keep."
                : "Enter the email you used to register or linked in Settings."}
            </p>
          )}
          <label>
            Email address
            <input
              type="email"
              name="email"
              value={draft}
              onChange={(e) => {
                setDraft(e.target.value);
                if (details) details.current.email = e.target.value;
              }}
              required
              autoComplete="email"
              maxLength={254}
            />
          </label>
        </>
      )}
      {(registering || (link && !address) || (reset && address)) && (
        <label>
          {registering
            ? "Password"
            : reset
              ? "New password"
              : "Current password"}
          <input
            type="password"
            name="password"
            required
            minLength={12}
            maxLength={128}
            placeholder="At least 12 characters"
            autoComplete={
              reset || registering ? "new-password" : "current-password"
            }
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
      {signup && !address && (
        <p>
          We’ll email you a six-digit code to verify your address. No password
          needed.
        </p>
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
          : registering
            ? "Create account"
            : signup && address
              ? "Verify and create account"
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
          className="outline"
          type="button"
          disabled={busy || seconds > 0}
          onClick={(e) => submit(e, true)}
        >
          {seconds > 0 ? "Resend OTP in " + seconds + "s" : "Resend OTP"}
        </button>
      )}
      {address && (
        <button
          type="button"
          disabled={busy}
          onClick={() => {
            warn("");
            notify(false);
            resendToken.current = "";
            track("");
            setAddress("");
          }}
        >
          Start over
        </button>
      )}
      {!link && !joining && (
        <button
          className="outline"
          type="button"
          disabled={busy}
          onClick={() => {
            history.replaceState(null, "", "#link-email");
            location.reload();
          }}
        >
          Link email with username and password
        </button>
      )}
      <button type="button" disabled={busy} onClick={back}>
        {link
          ? "Cancel"
          : joining
            ? "Already registered? Sign in"
            : "Back to password sign-in"}
      </button>
      {create && (
        <button type="button" disabled={busy} onClick={create}>
          Create an account
        </button>
      )}
    </form>
  );
}
export function Recovery({ user, autoOpen }) {
  const [open, toggle] = useState(autoOpen);
  if (!user.local || !user.mailEnabled) return null;
  if (user.verifiedEmail)
    return <p className="mailForm">Verified email · {user.verifiedEmail}</p>;
  return open ? (
    <Email
      initialEmail={user.emailAddress}
      purpose="link"
      back={() => toggle(false)}
    />
  ) : (
    <button className="outline verifyEmail" onClick={() => toggle(true)}>
      <Mail />
      Link recovery email
    </button>
  );
}
