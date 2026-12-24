import { handler, random, digest, cookie } from "../server/auth.js";
export default handler(async (req, res, db, origin) => {
  if (!process.env.GITHUB_CLIENT_ID || !process.env.GITHUB_CLIENT_SECRET)
    return res.status(404).end();
  if (req.method !== "GET") return res.status(405).end();
  const state = random(),
    verifier = random();
  const params = new URLSearchParams({
    client_id: process.env.GITHUB_CLIENT_ID,
    redirect_uri: origin + "/api/callback",
    state,
    code_challenge: digest(verifier),
    code_challenge_method: "S256",
    scope: "",
  });
  res.setHeader("Set-Cookie", cookie("oauth", state + "." + verifier, 600));
  res.redirect(302, "https://github.com/login/oauth/authorize?" + params);
});
