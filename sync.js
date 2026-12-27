// Compare JSON records without depending on the field order returned by FastAPI.
function canonical(value) {
  if (Array.isArray(value)) return value.map(canonical);
  if (value && typeof value === "object")
    return Object.fromEntries(
      Object.keys(value)
        .sort()
        .filter((k) => value[k] !== undefined)
        .map((k) => [k, canonical(value[k])]),
    );
  return value;
}
const same = (a, b) =>
  a === b || JSON.stringify(canonical(a)) === JSON.stringify(canonical(b));
const byId = (rows) => new Map((rows ?? []).map((r) => [r.id, r]));

function reconcile(base, proposed, current, label) {
  const before = byId(base),
    local = byId(proposed),
    merged = byId(current);
  for (const id of new Set([...before.keys(), ...local.keys()])) {
    const old = before.get(id),
      draft = local.get(id),
      saved = merged.get(id);
    if (same(old, draft) || same(saved, draft)) continue;
    if (!same(old, saved))
      throw Error(
        "This " +
          label +
          " changed since you opened it. Your draft is still here. Review the saved version in a new tab before editing again.",
      );
    if (draft) merged.set(id, draft);
    else merged.delete(id);
  }
  return Array.from(merged.values());
}

export function mergeAccount(base, proposed, current) {
  if (!base.accountKey || base.accountKey !== current.accountKey)
    throw Error(
      "The signed-in account changed. Return to the original account before saving.",
    );
  return {
    items: reconcile(base.items, proposed.items, current.items, "subscription"),
    loans: reconcile(base.loans, proposed.loans, current.loans, "loan"),
  };
}

export async function persistAccount(base, proposed, request = fetch) {
  let latest = base,
    data = proposed;
  function reference(res) {
    const ref = res.headers?.get("X-Save-Reference");
    return ref ? " Reference " + ref + "." : "";
  }
  for (let attempt = 0; attempt < 3; attempt++) {
    const sentVersion = latest.version;
    const res = await request("/api/account", {
      method: "PUT",
      headers: { "Content-Type": "application/json", "X-SubTrack": "1" },
      body: JSON.stringify({
        ...data,
        accountKey: base.accountKey,
        version: latest.version,
      }),
    });
    if (res.status === 401 || res.status === 403)
      throw Error(
        "Your sign-in changed. Sign in to the original account in another tab, then retry here.",
      );
    if (res.status === 409) {
      if (attempt === 2) {
        const reason = await res.json().catch(() => ({}));
        throw Error(
          (reason.detail === "Account version changed"
            ? "Your account version kept changing."
            : "Storage could not confirm the update.") +
            " Your draft is still open." +
            reference(res),
        );
      }
      const refresh = await request("/api/account", { cache: "no-store" });
      if (!refresh.ok)
        throw Error(
          "Could not fetch the latest saved data. Your draft is still open." +
            reference(refresh),
        );
      latest = await refresh.json();
      if (latest.version === sentVersion)
        await new Promise((resolve) =>
          setTimeout(resolve, 250 * (attempt + 1)),
        );
      data = mergeAccount(base, proposed, latest);
      if (same(data.loans, latest.loans) && same(data.items, latest.items))
        return latest;
      continue;
    }
    if (res.status === 413)
      throw Error(
        "Your account exceeds the storage limit. Reduce uploaded image sizes and try again.",
      );
    if (!res.ok)
      throw Error(
        "Could not save your changes. Your draft is still open. Please retry.",
      );
    const { version } = await res.json();
    if (!version)
      throw Error(
        "Could not confirm save. Check the saved version in a new tab.",
      );
    return { ...latest, ...data, version };
  }
  throw Error(
    "Could not sync your account. Your draft is still here. Wait a moment and try saving again.",
  );
}
