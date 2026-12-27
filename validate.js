const text = (s) =>
  typeof s === "string" &&
  s.trim() === s &&
  s.length > 0 &&
  s.length <= 40 &&
  !/[\x00-\x1f]/.test(s);
function validIcon(icon) {
  return (
    icon === undefined ||
    (typeof icon === "string" &&
      icon.length <= 120000 &&
      (/^data:/i.test(icon)
        ? /^data:image\/(webp|png|jpeg);base64,[a-zA-Z0-9+/]+=*$/.test(icon)
        : text(icon)))
  );
}
export function validItems(items) {
  const ids = new Set();
  if (
    !Array.isArray(items) ||
    items.length > 500 ||
    JSON.stringify(items).length > 2000000
  )
    return false;
  for (const s of items) {
    if (
      !s ||
      typeof s !== "object" ||
      Object.keys(s).some(
        (k) =>
          ![
            "id",
            "name",
            "price",
            "account",
            "cycle",
            "interval",
            "unit",
            "start",
            "lookup",
            "icon",
          ].includes(k),
      )
    )
      return false;
    if (
      typeof s.id !== "string" ||
      !/^[a-zA-Z0-9_-]{1,64}$/.test(s.id) ||
      ids.has(s.id)
    )
      return false;
    ids.add(s.id);
    if (
      !text(s.name) ||
      !text(s.account) ||
      !Number.isFinite(s.price) ||
      s.price < 0.01 ||
      s.price > 999999999
    )
      return false;
    if (
      typeof s.start !== "string" ||
      !/^\d{4}-\d\d-\d\d$/.test(s.start) ||
      s.start < "1900-01-01" ||
      s.start > "2100-12-31" ||
      !Number.isFinite(Date.parse(s.start)) ||
      new Date(s.start).toISOString().slice(0, 10) !== s.start
    )
      return false;
    if (!["Monthly", "Every 28 days", "Yearly", "Custom"].includes(s.cycle))
      return false;
    if (
      s.cycle === "Custom" ||
      s.interval !== undefined ||
      s.unit !== undefined
    ) {
      if (
        !Number.isInteger(s.interval) ||
        s.interval < 1 ||
        s.interval > 999 ||
        !["days", "weeks", "months", "years"].includes(s.unit)
      )
        return false;
    }
    if (s.lookup !== undefined && typeof s.lookup !== "boolean") return false;
    if (!validIcon(s.icon)) return false;
  }
  return true;
}

export function validLoans(loans) {
  const limit = (l) =>
    l.changes?.some((c) => c?.mode === "tenure") ? 600 : l.months;
  const validDate = (d) =>
    typeof d === "string" &&
    /^\d{4}-\d\d-\d\d$/.test(d) &&
    d >= "1900-01-01" &&
    d <= "2100-12-31" &&
    Number.isFinite(Date.parse(d)) &&
    new Date(d).toISOString().startsWith(d);
  return (
    Array.isArray(loans) &&
    loans.length <= 100 &&
    loans.every(
      (l) =>
        l &&
        Object.keys(l)
          .filter(
            (k) =>
              ![
                "end",
                "icon",
                "autoPaid",
                "principal",
                "rate",
                "changes",
                "lender",
                "notes",
              ].includes(k),
          )
          .sort()
          .join(",") === "amount,id,months,name,payments,start,type" &&
        typeof l.id === "string" &&
        /^[a-zA-Z0-9_-]{1,64}$/.test(l.id) &&
        typeof l.name === "string" &&
        l.name.trim() === l.name &&
        l.name.length > 0 &&
        l.name.length <= 40 &&
        !/[\x00-\x1f]/.test(l.name) &&
        [
          "Home",
          "Car",
          "Personal",
          "Mobile",
          "Education",
          "Business",
          "Other",
        ].includes(l.type) &&
        Number.isFinite(l.amount) &&
        l.amount >= 0.01 &&
        l.amount <= 999999999 &&
        Math.round(l.amount * 100) / 100 === l.amount &&
        Number.isInteger(l.months) &&
        l.months >= 1 &&
        l.months <= 600 &&
        (l.lender === undefined ||
          (typeof l.lender === "string" && l.lender.length <= 80)) &&
        (l.notes === undefined ||
          (typeof l.notes === "string" && l.notes.length <= 400)) &&
        ((l.principal === undefined && l.rate === undefined && !l.changes) ||
          (Number.isFinite(l.principal) &&
            l.principal >= 1 &&
            l.principal <= 999999999 &&
            Number.isFinite(l.rate) &&
            l.rate >= 0 &&
            l.rate <= 100 &&
            (l.changes === undefined ||
              (Array.isArray(l.changes) &&
                l.changes.length <= 200 &&
                l.changes.every(
                  (c) =>
                    c &&
                    ["part", "monthly", "once", "rate"].includes(c.kind) &&
                    (c.mode === undefined ||
                      (c.kind === "rate" &&
                        ["emi", "tenure"].includes(c.mode))) &&
                    Number.isFinite(c.value) &&
                    Number.isInteger(c.from) &&
                    c.from >= 0 &&
                    c.from <= limit(l) &&
                    (c.kind !== "part" || validDate(c.date)),
                ))))) &&
        validIcon(l.icon) &&
        validDate(l.start) &&
        (l.end === undefined ||
          (validDate(l.end) &&
            l.end >= l.start &&
            (l.months !== 1 || l.start === l.end) &&
            (+l.end.slice(0, 4) - +l.start.slice(0, 4)) * 12 +
              +l.end.slice(5, 7) -
              +l.start.slice(5, 7) +
              1 ===
              l.months)) &&
        (l.autoPaid === undefined || typeof l.autoPaid === "boolean") &&
        Array.isArray(l.payments) &&
        l.payments.length <= limit(l) &&
        l.payments.every(
          (p) => p === "assumed" || p === "imported" || validDate(p),
        ),
    ) &&
    new Set(loans.map((l) => l.id)).size === loans.length
  );
}
