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
      "Google",
      "iCloud",
      "Google",
      "Work",
      "Google",
      "Microsoft",
      "iCloud",
      "Work",
      "Microsoft",
    ][i],
    cycle: "Monthly",
    start: iso(new Date(now.getFullYear() - 1, 0, day)),
  }));
}
export function calendar(rows, privacy, alarm) {
  const stamp =
    new Date().toISOString().replace(/[-:]/g, "").split(".")[0] + "Z";
  const compact = (d) => iso(d).replaceAll("-", "");
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//SubTrack//Renewals//EN",
    "CALSCALE:GREGORIAN",
  ];
  for (const r of rows) {
    const title = privacy
      ? "Personal renewal"
      : r.name.replace(/[\\,;]/g, "\\$&") +
        (r.loanId ? " EMI · ₹" : " renewal · ₹") +
        r.price;
    lines.push(
      "BEGIN:VEVENT",
      "UID:" + r.id + "-" + compact(r.d) + "@subtrack",
      "DTSTAMP:" + stamp,
      "DTSTART;VALUE=DATE:" + compact(r.d),
      "DTEND;VALUE=DATE:" + compact(offset(r.d, 1)),
      "SUMMARY:" + title,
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
          const n = new TextEncoder().encode(c).length;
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
