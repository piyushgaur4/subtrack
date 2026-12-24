import { handler, random, digest, cookie, readCookie } from "../server/auth.js";
export async function callback(req, res, db, origin) {
  if (req.method !== "GET") return res.status(405).end();
  const [state, verifier] = (readCookie(req, "oauth") || "").split(".");
  const { code } = req.query;
  res.setHeader("Set-Cookie", cookie("oauth", "", 0));
  if (
    !state ||
    !verifier ||
    state !== req.query.state ||
    typeof code !== "string" ||
    !code
  )
    return res
      .status(400)
      .send("Login expired. Return to SubTrack and try again.");
  const token = await fetch("https://github.com/login/oauth/access_token", {
    method: "POST",
    headers: { Accept: "application/json" },
    body: new URLSearchParams({
      client_id: process.env.GITHUB_CLIENT_ID,
      client_secret: process.env.GITHUB_CLIENT_SECRET,
      redirect_uri: origin + "/api/callback",
      code,
      code_verifier: verifier,
    }),
    signal: AbortSignal.timeout(8000),
  });
  const grant = await token.json();
  if (!token.ok || !grant.access_token)
    return res.status(401).send("GitHub login unsuccessful.");
  const profile = await fetch("https://api.github.com/user", {
    headers: {
      Authorization: "Bearer " + grant.access_token,
      "User-Agent": "SubTrack",
    },
    signal: AbortSignal.timeout(8000),
  });
  const user = await profile.json();
  if (!profile.ok || !Number.isSafeInteger(user.id) || !user.login)
    return res.status(401).end();
  const secret = random();
  await db.begin(digest(secret), String(user.id), user.login);
  res.setHeader("Set-Cookie", [
    cookie("oauth", "", 0),
    cookie("subtrack", secret, 604800),
  ]);
  res.redirect(303, "/");
}
export default handler(callback);
