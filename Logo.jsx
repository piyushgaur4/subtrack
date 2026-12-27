import React from "react";
import { Cloud } from "lucide-react";
function BuiltIn({ name }) {
  const [bg, content] = {
    Netflix: [
      "#100f11",
      <>
        <path fill="#b20710" d="M10 6h5v24l-5 1zm11 0h5v25l-5-1z" />
        <path fill="#ef1022" d="M10 6h5l11 25-5-1z" />
      </>,
    ],
    Spotify: [
      "#141615",
      <>
        <circle cx="18" cy="18" r="14" fill="#1ed760" />
        {[0, 1, 2].map((i) => (
          <path
            key={i}
            d={
              "M" +
              (9 + i) +
              " " +
              (13 + i * 5) +
              "q9 -3 " +
              (18 - i * 2) +
              " 2"
            }
            stroke="#141615"
            strokeWidth={2.6 - i * 0.35}
            strokeLinecap="round"
            fill="none"
          />
        ))}
      </>,
    ],
    "Google One": [
      "white",
      <path
        d="M12 12l7-5v22"
        stroke="url(#g)"
        strokeWidth="6"
        strokeLinecap="round"
        strokeLinejoin="round"
        fill="none"
      />,
    ],
    Figma: [
      "#202022",
      <>
        {["#f24e1e", "#ff7262", "#a259ff", "#1abcfe", "#0acf83"].map((c, i) => (
          <g key={i} fill={c}>
            <circle
              cx={14 + (i % 2) * 8}
              cy={10 + 8 * Math.floor(i / 2)}
              r="4"
            />
            {i !== 3 && (
              <rect
                x={i % 2 ? 18 : 14}
                y={6 + 8 * Math.floor(i / 2)}
                width="4"
                height={i === 4 ? 4 : 8}
              />
            )}
          </g>
        ))}
      </>,
    ],
    "YouTube Premium": [
      "#fff",
      <>
        <rect x="4" y="8" width="28" height="20" rx="6" fill="red" />
        <path d="M15 13l9 5-9 5z" fill="white" />
      </>,
    ],
    Dropbox: [
      "#0866ff",
      <path
        fill="white"
        d="M4 12l7-5 7 5-7 5zm14 0 7-5 7 5-7 5zM4 22l7-5 7 5-7 5zm14 0 7-5 7 5-7 5zm-7 6 7-5 7 5-7 4z"
      />,
    ],
    "iCloud+": [
      "#fff",
      <Cloud x="3" y="3" width="30" height="30" fill="#43acff" stroke="none" />,
    ],
    Notion: [
      "white",
      <>
        <rect
          x="6"
          y="6"
          width="24"
          height="24"
          stroke="black"
          strokeWidth="2"
          fill="none"
          rx="3"
        />
        <text x="8" y="26" fontFamily="Georgia" fontWeight="bold" fontSize="23">
          N
        </text>
      </>,
    ],
    "Microsoft 365": [
      "white",
      ["#f35325", "#81bc06", "#05a6f0", "#ffba08"].map((c, i) => (
        <rect
          key={i}
          x={6 + (i % 2) * 13}
          y={6 + 13 * Math.floor(i / 2)}
          width="11"
          height="11"
          fill={c}
        />
      )),
    ],
  }[name] || [
    "#e2eee9",
    <text
      x="18"
      y="25"
      textAnchor="middle"
      fontSize="20"
      fill="#126048"
      fontWeight="700"
    >
      {name[0]?.toUpperCase()}
    </text>,
  ];
  return (
    <svg
      className="logo"
      viewBox="0 0 36 36"
      style={{ background: bg }}
      aria-label={name}
    >
      {name === "Google One" && (
        <defs>
          <linearGradient id="g" x2="0" y2="1">
            {["#ea4335", "#fabb05", "#34a853", "#4285f4"].map((c, i) => (
              <stop key={i} offset={i / 3} stopColor={c} />
            ))}
          </linearGradient>
        </defs>
      )}
      {content}
    </svg>
  );
}
import catalog from "./catalog.json";
import { Upload, Search } from "lucide-react";
const normalize = (s) => s.toLowerCase().replace(/[^\p{L}\p{N}+]/gu, "");
const built = [
  "Netflix",
  "Spotify",
  "Google One",
  "Figma",
  "YouTube Premium",
  "Dropbox",
  "iCloud+",
  "Notion",
  "Microsoft 365",
  "Vi",
];
const all = [...new Set([...built, ...catalog.map((x) => x[0])])];
const icons = new Map(catalog.map((x) => [x[0], x]));
const exact = new Map([...all].reverse().map((n) => [normalize(n), n]));
for (const n of [
  "vodafone idea",
  "vi india",
  "vi vodafone idea",
  "vi recharge",
  "vodafone idea limited",
])
  exact.set(normalize(n), "Vi");
for (const [key, value] of Object.entries({
  icloud: "iCloud+",
  jio: "Jio",
  reliancejio: "Jio",
  bhartiairtel: "Airtel",
  office365: "Microsoft 365",
  youtubepremium: "YouTube Premium",
}))
  exact.set(key, value);
function resolve(name) {
  return exact.get(normalize(name));
}
export default function Logo({ name, icon }) {
  if (icon?.startsWith("data:image/"))
    return <img className="logo" alt={name} src={icon} />;
  const brand = icon || resolve(name);
  if (brand === "Vi")
    return (
      <svg
        className="logo"
        viewBox="0 0 40 40"
        aria-label="Vi"
        style={{ background: "#ed1b2f" }}
      >
        <path d="M5 10h7l5 15 5-15h7l-8 21h-8zM29 16h6v15h-6z" fill="white" />
        <circle cx="32" cy="11" r="3.3" fill="#ffcb05" />
      </svg>
    );
  if (built.includes(brand)) return <BuiltIn name={brand} />;
  const entry = icons.get(brand);
  if (entry) {
    const [, color, path] = entry;
    const light =
      [0, 2, 4].reduce(
        (v, k, i) =>
          v + parseInt(color.slice(k, k + 2), 16) * [0.299, 0.587, 0.114][i],
        0,
      ) > 160;
    return (
      <svg
        className="logo"
        style={{ background: "#" + color, padding: "4px" }}
        viewBox="-2 -2 28 28"
        aria-label={brand}
      >
        <path fill={light ? "#17211e" : "white"} d={path} />
      </svg>
    );
  }
  return (
    <span className="logo initial">
      {name?.trim()[0]?.toUpperCase() || "?"}
    </span>
  );
}
async function thumbnail(file) {
  if (
    !["image/jpeg", "image/png", "image/webp", "image/gif"].includes(
      file.type,
    ) ||
    file.size > 8 * 1024 * 1024
  )
    throw Error();
  const bitmap = await createImageBitmap(file);
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 128;
  const scale = 128 / Math.max(bitmap.width, bitmap.height),
    w = bitmap.width * scale,
    h = bitmap.height * scale;
  canvas.getContext("2d").drawImage(bitmap, (128 - w) / 2, (128 - h) / 2, w, h);
  bitmap.close();
  return canvas.toDataURL("image/webp", 0.9);
}
export function Picker({ draft, edit, matched, fallback }) {
  const [q, query] = React.useState(null),
    [error, warn] = React.useState(""),
    [busy, loading] = React.useState(false);
  const name = draft.name,
    auto = resolve(name),
    unknown = !draft.icon && !auto && !matched && name.trim();
  const results =
    q === null
      ? []
      : all
          .filter((x) => normalize(x).includes(normalize(q)))
          .sort(
            (a, b) =>
              Number(normalize(b).startsWith(normalize(q))) -
              Number(normalize(a).startsWith(normalize(q))),
          )
          .slice(0, 36);
  return (
    <>
      {!fallback && (
        <label>
          Service
          <input
            required
            maxLength={40}
            pattern=".*\S.*"
            placeholder="e.g. Vi (Vodafone Idea)"
            value={name}
            onChange={(e) => edit({ ...draft, name: e.target.value })}
          />
        </label>
      )}
      <div className="tools">
        {fallback && !draft.icon ? (
          fallback
        ) : (
          <Logo name={name} icon={draft.icon || matched} />
        )}
        <button
          type="button"
          className="outline"
          onClick={() => query(q === null ? "" : null)}
        >
          <Search />
          Icons
        </button>
        <button
          type="button"
          className="outline"
          onClick={() => document.getElementById("upload").click()}
          disabled={busy}
        >
          <Upload />
          {busy ? "Loading" : "Upload"}
        </button>
        <input
          id="upload"
          hidden
          style={{ display: "none" }}
          type="file"
          accept="image/png,image/jpeg,image/webp,image/gif"
          onChange={async (e) => {
            const file = e.target.files[0];
            if (!file) return;
            e.target.value = "";
            loading(true);
            warn("");
            query(null);
            try {
              const icon = await thumbnail(file);
              edit((d) => ({ ...d, icon }));
            } catch {
              warn("Choose a valid PNG, JPG, GIF or WebP up to 8 MB.");
            } finally {
              loading(false);
            }
          }}
        />
        {draft.icon && (
          <button
            type="button"
            aria-label="Reset icon"
            onClick={() => edit({ ...draft, icon: undefined })}
          >
            ×
          </button>
        )}
      </div>
      {error && <small role="alert">{error}</small>}
      {q !== null && (
        <div className="catalog">
          <input
            autoFocus
            aria-label="Search icons"
            placeholder="Search 3,400+ icons"
            value={q}
            onKeyDown={(e) => {
              if (e.key === "Enter") e.preventDefault();
            }}
            onChange={(e) => query(e.target.value)}
          />
          <div>
            {results.map((n) => (
              <button
                type="button"
                key={n}
                title={n}
                onClick={() => {
                  edit({ ...draft, name: name.trim() ? name : n, icon: n });
                  query(null);
                  warn("");
                }}
              >
                <Logo name={n} />
                <small>{n}</small>
              </button>
            ))}
            {!results.length && (
              <small>No match. Try another name or upload an image.</small>
            )}
          </div>
        </div>
      )}
      {!fallback && unknown && import.meta.env.VITE_ICON_LOOKUP === "true" && (
        <label className="lookup">
          <input
            type="checkbox"
            checked={draft.lookup === true}
            onChange={(e) => edit({ ...draft, lookup: e.target.checked })}
          />{" "}
          Nightly AI icon lookup
          <small>
            If configured, the server sends this service name to OpenAI and the
            matched domain to Google. Leave off for personal names.
          </small>
        </label>
      )}
      {busy && (
        <input
          required
          aria-label="Processing upload"
          style={{ position: "absolute", opacity: 0, width: 1, height: 1 }}
        />
      )}
    </>
  );
}
export function useMatches(items) {
  const [matches, set] = React.useState(() => Object.create(null));
  React.useEffect(() => {
    let active = true;
    const names = [
      ...new Set(
        items
          .filter((s) => s.lookup && !s.icon && !resolve(s.name))
          .map((s) => s.name),
      ),
    ];
    if (!names.length) return;
    async function sync() {
      try {
        for (let i = 0; i < names.length; i += 50) {
          const r = await fetch("/api/icons", {
            method: "POST",
            headers: { "Content-Type": "application/json", "X-SubTrack": "1" },
            body: JSON.stringify({ names: names.slice(i, i + 50) }),
          });
          if (!r.ok) return;
          const data = await r.json();
          if (active)
            set((prev) => Object.assign(Object.create(null), prev, data));
        }
      } catch {}
    }
    sync();
    const timer = setInterval(sync, 1800000);
    window.addEventListener("focus", sync);
    return () => {
      active = false;
      clearInterval(timer);
      window.removeEventListener("focus", sync);
    };
  }, [items]);
  return matches;
}
