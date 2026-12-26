import React, { useState } from "react";
import { LockKeyhole } from "lucide-react";
export default function Password() {
  const [signup, toggle] = useState(false),
    [busy, set] = useState(false),
    [error, warn] = useState("");
  async function submit(e) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    const pass = form.get("password");
    if (signup && pass !== form.get("repeat"))
      return warn("Passwords do not match.");
    set(true);
    warn("");
    try {
      const response = await fetch("/api/password", {
        method: "POST",
        headers: { "content-type": "application/json", "x-subtrack": "1" },
        body: JSON.stringify({
          handle: form.get("handle").toLowerCase(),
          pass,
          action: signup ? "signup" : "signin",
        }),
      });
      if (response.ok) {
        location.reload();
        return;
      }
      warn(
        {
          400: "Check the username and password requirements.",
          401: "Incorrect username or password.",
          409: "Choose a different username.",
          429: "Too many attempts. Try again in 15 minutes.",
        }[response.status] || "Sign-in is unavailable. Try again later.",
      );
    } catch {
      warn("Check your connection and try again.");
    }
    set(false);
  }
  return (
    <form onSubmit={submit} key={String(signup)}>
      <h1>{signup ? "Create an account" : "Welcome back"}</h1>
      <p>
        {signup
          ? "Track subscriptions, recharges and EMIs across your devices."
          : "Sign in to track renewals and EMI payments."}
      </p>
      <label>
        Username
        <input
          name="handle"
          required
          pattern="[A-Za-z0-9_\-]{3,32}"
          autoComplete="username"
          maxLength={32}
          placeholder="Your username"
        />
      </label>
      {signup && (
        <small>Use 3–32 letters, numbers, underscores or hyphens.</small>
      )}
      <label>
        Password
        <input
          type="password"
          name="password"
          autoComplete={signup ? "new-password" : "current-password"}
          placeholder="At least 12 characters"
          required
          minLength={12}
          maxLength={128}
        />
      </label>
      {signup && (
        <>
          <label>
            Confirm password
            <input
              type="password"
              name="repeat"
              required
              autoComplete="new-password"
              minLength={12}
              maxLength={128}
            />
          </label>
          <small>
            Keep your password safe. Email recovery isn’t available.
          </small>
        </>
      )}
      {error && (
        <p role="alert" className="saveError">
          {error}
        </p>
      )}
      <button disabled={busy} className="primary">
        <LockKeyhole />
        {busy ? "Please wait…" : signup ? "Create account" : "Sign in"}
      </button>
      <button
        type="button"
        disabled={busy}
        onClick={() => {
          warn("");
          toggle(!signup);
        }}
      >
        {signup
          ? "Already registered? Sign in"
          : "New to SubTrack? Create an account"}
      </button>
    </form>
  );
}
