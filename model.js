export const pad = (n) => String(n).padStart(2, "0");
export const iso = (d) =>
  [d.getFullYear(), pad(d.getMonth() + 1), pad(d.getDate())].join("-");
export const date = (s) => new Date(s + "T12:00:00");
export const offset = (d, n) =>
  new Date(d.getFullYear(), d.getMonth(), d.getDate() + n, 12);
export const month = (d, n = 0) =>
  new Date(d.getFullYear(), d.getMonth() + n, 1, 12);
export const fmt = (d, opt = { month: "short", day: "numeric" }) =>
  d.toLocaleDateString("en-US", opt);
export const money = (n) =>
  "₹" + n.toLocaleString("en-IN", { maximumFractionDigits: 2 });
export function frequency(s) {
  if (s.cycle !== "Custom") return s.cycle;
  return (
    "Every " +
    (s.interval === 1 ? s.unit.slice(0, -1) : s.interval + " " + s.unit)
  );
}
export function events(items, start, end, firstOnly = false) {
  const rows = [];
  for (const s of items) {
    const a = date(s.start);
    const [step, unit] =
      s.cycle === "Custom"
        ? [s.interval, s.unit]
        : s.cycle === "Every 28 days"
          ? [28, "days"]
          : [1, s.cycle === "Yearly" ? "years" : "months"];
    if (!Number.isInteger(step) || step < 1) continue;
    const days = unit === "weeks" ? step * 7 : unit === "days" ? step : 0;
    const months = unit === "years" ? step * 12 : step;
    let i = Math.max(
      0,
      Math.floor(
        days
          ? (start - a) / 86400000 / days
          : ((start.getFullYear() - a.getFullYear()) * 12 +
              start.getMonth() -
              a.getMonth()) /
              months,
      ) - 1,
    );
    for (; ; i++) {
      const d = days ? offset(a, i * days) : month(a, i * months);
      if (!days)
        d.setDate(Math.min(a.getDate(), offset(month(d, 1), -1).getDate()));
      if (!(d <= end)) break;
      if (d >= start) {
        rows.push({ ...s, d });
        if (firstOnly) break;
      }
    }
  }
  return rows.sort((a, b) => a.d - b.d);
}
export function samples(now) {
  return [
    ["Netflix", 649, 2],
    ["Spotify", 119, 5],
    ["Google One", 130, 9],
    ["Figma", 1200, 12],
    ["YouTube Premium", 149, 16],
    ["Dropbox", 999, 20],
    ["iCloud+", 75, 24],
    ["Notion", 800, 27],
    ["Microsoft 365", 689, 29],
  ].map(([name, price, day], i) => ({
    id: "demo" + i,
    name,
    price,
    account: [
      "Family",
      "Personal",
      "Personal",
      "Work",
      "Family",
      "Work",
      "Personal",
      "Work",
      "Family",
    ][i],
    cycle: "Monthly",
    start: iso(new Date(now.getFullYear() - 1, 0, day)),
  }));
}
export const purposes = ["Personal", "Work", "Family"];
export function purpose(label) {
  return (
    purposes.find((x) => x.toLowerCase() === label?.trim().toLowerCase()) ||
    "Unlabelled"
  );
}
export const longDate = (d) =>
  fmt(d, { day: "numeric", month: "short", year: "numeric" });
export function exportPeriod(mode, anchor, today) {
  if (mode === "monthly") return [month(anchor), offset(month(anchor, 1), -1)];
  if (mode === "yearly")
    return [
      new Date(anchor.getFullYear(), 0, 1, 12),
      new Date(anchor.getFullYear(), 11, 31, 12),
    ];
  const anniversary = month(today, 12);
  anniversary.setDate(today.getDate());
  return [today, offset(anniversary, -1)];
}
export function eventDetails(r, privacy) {
  if (privacy)
    return { title: "Personal renewal", description: "Payment reminder" };
  const title =
    r.name + (r.loanId ? " EMI · " : " renewal · ") + money(r.price);
  const details = ["Due · " + longDate(r.d), "Amount · " + money(r.price)];
  if (r.loanId) {
    details.push(
      [r.type + " loan", r.lender].filter(Boolean).join(" · "),
      "EMI " +
        r.n +
        " of " +
        r.term +
        " · " +
        (r.paidOn ? "Paid" : "Scheduled"),
      "First EMI · " + longDate(date(r.start)),
    );
    if (r.principalPercent != null) {
      details.push(
        "Original principal · " + money(r.borrowed),
        "Annual interest · " + r.rate + "%",
        "Principal · " +
          money(r.principal) +
          " (" +
          r.principalPercent.toFixed(2) +
          "%)",
        "Interest · " +
          money(r.interest) +
          " (" +
          (100 - r.principalPercent).toFixed(2) +
          "%)",
        "Balance after EMI · " + money(r.balance),
      );
      if (r.extra) details.push("Included add-on · " + money(r.extra));
    }
    details.push("Projected final EMI · " + longDate(date(r.final)));
  } else {
    details.push(
      "Billing cycle · " + frequency(r),
      "First renewal · " + longDate(date(r.start)),
    );
    if (purpose(r.account) !== "Unlabelled")
      details.push("Purpose · " + purpose(r.account));
  }
  return { title, description: details.join("\n") };
}
const icsText = (value) =>
  value.replace(/[\\,;]/g, "\\$&").replace(/\r\n?|\n/g, "\\n");
export function calendar(rows, privacy, alarm) {
  const stamp =
    new Date().toISOString().replace(/[-:]/g, "").split(".")[0] + "Z";
  const compact = (d) => iso(d).replaceAll("-", "");
  const encoder = new TextEncoder();
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//SubTrack//Renewals//EN",
    "CALSCALE:GREGORIAN",
  ];
  for (const r of rows) {
    const { title, description } = eventDetails(r, privacy);
    lines.push(
      "BEGIN:VEVENT",
      "UID:" + r.id + "-" + compact(r.d) + "@subtrack",
      "DTSTAMP:" + stamp,
      "DTSTART;VALUE=DATE:" + compact(r.d),
      "DTEND;VALUE=DATE:" + compact(offset(r.d, 1)),
      "SUMMARY:" + icsText(title),
      "DESCRIPTION:" + icsText(description),
      "CLASS:PRIVATE",
      "TRANSP:TRANSPARENT",
    );
    if (alarm)
      lines.push(
        "BEGIN:VALARM",
        "ACTION:DISPLAY",
        "DESCRIPTION:Renewal reminder",
        "TRIGGER:-P" + alarm + "D",
        "END:VALARM",
      );
    lines.push("END:VEVENT");
  }
  lines.push("END:VCALENDAR");
  return (
    lines
      .map((l) => {
        let out = "",
          size = 0;
        for (const c of l) {
          const n = encoder.encode(c).length;
          if (size + n > 75) {
            out += "\r\n ";
            size = 1;
          }
          out += c;
          size += n;
        }
        return out;
      })
      .join("\r\n") + "\r\n"
  );
}
