export function validItems(items) {
  const text = (s) =>
    typeof s === "string" &&
    s.trim() === s &&
    s.length > 0 &&
    s.length <= 40 &&
    !/[\x00-\x1f]/.test(s);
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
    if (
      s.icon !== undefined &&
      (typeof s.icon !== "string" ||
        s.icon.length > 120000 ||
        (!text(s.icon) &&
          !/^data:image\/(webp|png|jpeg);base64,[a-zA-Z0-9+/]+=*$/.test(
            s.icon,
          )) ||
        (/^data:/i.test(s.icon) &&
          !/^data:image\/(webp|png|jpeg);base64,[a-zA-Z0-9+/]+=*$/.test(
            s.icon,
          )))
    )
      return false;
  }
  return true;
}
