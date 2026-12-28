# SubTrack

[Open SubTrack](https://subtrack-seven-hazel.vercel.app)

Manage recurring subscriptions and mobile recharges in one calendar. The calendar supports monthly, annual, 28-day and custom intervals, an INR forecast, image uploads, 3,400+ brand icons and optional Three.js motion. Export a calendar snapshot with optional reminders and a privacy mode for work calendars.

## EMI tracker

[Try the sample loans](https://subtrack-seven-hazel.vercel.app/?demo=1&tab=emi) or open the payment calendar. Purple bank icons show EMIs and checks indicate paid instalments. Only unpaid EMIs count toward upcoming totals. Subscriptions can be labelled Personal, Work or Family without splitting the calendar. Old provider labels appear as unlabelled. Export one calendar month, one calendar year or the next 12 months. Unpaid EMIs are optional. Preview the event details before importing the .ics file, or use privacy mode to hide names and financial details. The export is a snapshot and does not sync.

New loans and existing loans with empty histories assume scheduled EMIs through today are paid. These estimates have no bank confirmation or actual payment date. Planned add-ons pause automatic counting until confirmed. Existing manual counts are preserved. Open **History** to change tracking or undo the latest payment. Undo switches to manual tracking so the correction sticks.

Choose **Calculate EMI** to enter the original principal and annual nominal rate. The monthly reducing-balance calculation rounds to paise and adjusts the last payment for rounding. The first EMI is one interest period after disbursement. Payment dates and custom final dates do not change accrual. Fees, daily accrual and penalties are excluded. The schedule is an estimate. Fixed EMI records keep their history. To add the breakdown, open Loan details & schedule → Edit loan and enter the original terms.

Under **Payments & rates**, preview a change, then save it. A part-payment reduces principal after the latest recorded EMI, before the next interest accrual. A one-time or recurring add-on increases the planned payment and reduces term. Mark an EMI paid only after paying the entire scheduled amount including its add-ons. The final instalment is capped at payoff. Rate changes default to adjusting the EMI. Choose **Keep EMI · Adjust tenure** to use the existing monthly payment through a rate increase or cut. Enter your lender’s new annual rate and first affected EMI. Rate changes are manual. The preview shows the revised payoff and the difference from the original term. If the new term exceeds the original, progress uses the extended term and actual or assumed payment count. The fixed EMI must reduce principal and allow payoff within 600 months. The schedule shows principal and interest as percentages of each payment, including any add-on. Interest chips use green below 40%, amber from 40% to under 60%, and red from 60%. These display thresholds describe payment composition only. The progress bar counts paid instalments plus projected months saved against the original term. Only actual or assumed instalments and recorded part-payments contribute to the paid amount. Interest savings compare with the same rate timeline without extras. For a historical rate change, choose the first affected EMI under **Effective from**, then preview and save. This revises estimated payments and balances from that month while preserving payment dates and counts. Other recorded adjustments remain locked once later EMIs have been paid.

Choose an optional loan icon or upload an image when adding or editing a loan. The calendar keeps that icon or the loan type symbol and adds a check badge below it for paid and assumed-paid EMIs.

Loans are private to each account. No external financial account is connected, no historical data is imported from another project and no money is transferred.

## Architecture

React and Vite serve the interface. Python FastAPI handles registration, sessions, subscription data and optional AI icon discovery. Vercel Blob holds private per-user records with conditional writes. The earlier Node and PostgreSQL implementation remains in Git history at 0444066.

## Development

Use Python 3.12 and Node.js 22 or newer. From the repository root, run

```sh
python -m venv .venv
source .venv/bin/activate
python -m pip install -r requirements.txt pytest uvicorn
npm ci
npm test
python -m pytest -q
npm run build
```

On Windows, activate the environment with `.venv\\Scripts\\Activate.ps1`. Run FastAPI with `python -m uvicorn api.index:app --reload`. Check `/api/health`. Use a separate private test store and HTTPS origin for interactive sign-in. Vite alone only serves the frontend. Unit tests use in-memory storage and synthetic logins.

## Deploy from GitHub

1. Import the repository in Vercel as a Vite project. The build uses npm run build and emits dist. API requests route to api/index.py.
2. Connect a **private** Vercel Blob store to production. The integration provides BLOB_READ_WRITE_TOKEN. Set SUBTRACK_BLOB_ID to the store identifier with or without the store_ prefix.
3. Set APP_ORIGIN to the canonical HTTPS production origin without a trailing slash. Use this hostname to sign in. Keep server credentials in Vercel, outside the repository. Never share production storage with untrusted preview branches.
4. Deploy and verify /api/health. An unsigned request to /api/account returns 401. Configure the sender below before accepting registrations.
5. Optional GitHub OAuth requires a GitHub OAuth App with the production origin as homepage and /api/callback on the same origin as callback. Set GITHUB_CLIENT_ID, GITHUB_CLIENT_SECRET and VITE_GITHUB_LOGIN=true, then redeploy. This is independent of GitHub deployment access.

## Account registration

Open [Create an account](https://subtrack-seven-hazel.vercel.app/#signup). Enter your name and email, then select Password (12 or more characters) or Email OTP. Password registration creates an account immediately. OTP registration waits for the correct six-digit code. Both sign the user in and send one welcome message after account creation. If the SMTP server rejects the welcome message, the account remains available.

New users sign in with email. Passwordless users can set a password via Forgot password. Existing username accounts continue to work and can link an address in Settings. Use the original account to keep existing subscriptions and loan records.

## Email delivery and password reset

For a dedicated Zoho sender, enable MFA and generate an app-specific password. Verify the account supports authenticated SMTP for transactional email. Use the outgoing SSL server shown for the account in Zoho Mail. The server depends on the Zoho region and plan. For higher volumes use an authorized transactional SMTP provider with implicit TLS on port 465.

In Vercel project settings add these production variables and redeploy. Keep secrets out of Git, chat and frontend variables.

| Variable | Value |
| --- | --- |
| SMTP_HOST | Outgoing SSL hostname without port or protocol |
| SMTP_USER | Full sender mailbox address |
| SMTP_PASSWORD | App-specific SMTP password |
| OTP_SECRET | Independent random secret generated with python -c "import secrets; print(secrets.token_urlsafe(48))" |

Check /api/mail for enabled=true. This confirms configuration presence only. For legacy username accounts, open Settings → Link recovery email to verify an address. Test sign-in and reset from another browser. Each email links to one local account and cannot be changed through the UI. GitHub users recover access through GitHub. Existing users without a verified address cannot reset by email.

Codes are single-use, scoped to the action, expire after ten minutes and allow five guesses. A reset invalidates prior sessions. The service returns a generic response for unregistered addresses. Check server logs for delivery errors. Configure SPF and DKIM for a custom domain.

## Security and storage

Salted scrypt verifiers, IP and username attempt limits, Secure HttpOnly SameSite cookies and seven-day server sessions protect sign-in. Sign-out deletes the session. The API derives identity from the session and rejects cross-origin writes and stale versions. Account records are capped at 500 subscriptions and 2 MB. No inbox access is required. Calendar exports are snapshots. Data stored on different origins is separate.

## Optional AI icons

The built-in catalog and manual uploads work without AI. To opt in to paid processing, configure OPENAI_API_KEY, a random CRON_SECRET and VITE_ICON_LOOKUP=true. Users must enable lookup for individual services. The Python job in backend/icons.py processes up to five names per run. It sends the service name to OpenAI and the matched domain to Google's favicon service. It skips unmatched names after three attempts. The daily cron targets 18:00 UTC. Provider fees and hosting limits may apply.

## License

MIT for project code. Third-party libraries, Inter fonts and Simple Icons retain their respective licenses. Brand names and trademarks belong to their owners.

## Appearance and demo

Open [the interactive demo](https://subtrack-seven-hazel.vercel.app/?demo=1) for a sample calendar without account access. Demo entries reset on reload. Choose Light, Dark or Match device in Settings. The falling square background has an independent switch and honors reduced motion.

## Diagnose a missing OTP

Open the SubTrack project in Vercel → Logs and search for the request reference displayed on the email form. Alternatively, run `vercel logs --environment production --since 30m --query "subtrack.otp"` from a linked checkout. Never ask for the code or password.

| Event | Meaning |
| --- | --- |
| skipped_unverified | No verified local account matched. Sign in with a password and use Settings → Link recovery email. |
| queued | Login or reset delivery scheduled. Check for smtp_started and a final outcome. |
| smtp_started | The application started the SMTP attempt. A missing outcome can indicate an interrupted function. |
| smtp_failed | Inspect reason and smtp_status. For 535 check the SMTP host, app password and provider restrictions. |
| smtp_accepted | The SMTP server accepted the message. Check spam and provider delivery reports if it did not reach the inbox. |
| response | HTTP result. A 202 alone does not establish delivery. A 429 means wait before trying again. |

The public login and reset endpoints give neutral responses to avoid exposing account membership. Request references are random and contain no address. The application logs neither code values nor raw provider replies.

### Resend and storage

Use Resend OTP after 60 seconds. Each accepted request replaces the active challenge for that address and purpose. Up to five send requests per address are allowed in a 15-minute window, including premature retries. Login and reset require a previously verified address. Linking requires a signed-in account and current password. A temporary resend token allows a retry without retaining the password in the form.

Private Vercel Blob stores JSON objects under accounts (subscriptions and loans), credentials (legacy password records), emails (new email accounts with a salted verifier if a password is set, or a reference to a legacy account), sessions, otp and limits. The six-digit code travels through SMTP. The stored challenge contains an HMAC-SHA256 verifier, nonce, account revision, handle, timestamp and attempt counter. Verification enforces the ten-minute expiry and five-guess limit. Expiry is logical. Old objects can remain until replaced or removed.

## Admin overview

Set the server-only ADMIN_EMAIL to one verified local address and redeploy. With no value, admin access is disabled. Open Settings → Admin overview or /#admin. The API checks the authenticated account on each request and returns only aggregate counts.

Registration totals count local email accounts and legacy usernames including test users. Legacy email links are not separate accounts. Activity counts include accounts with saved subscriptions or loans. Seven-day counts use registration and save timestamps recorded since the dashboard release. The report reads private records on demand and is designed for small deployments.
