// OAuth в системном браузере. Секреты остаются в главном процессе Electron.
const crypto = require("node:crypto");
const rand = () => crypto.randomBytes(32).toString("base64url");
async function json(url, o = {}) {
  const r = await fetch(url, { signal: AbortSignal.timeout(12000), ...o });
  if (!r.ok) {
    const e = Error("HTTP " + r.status + " · " + new URL(url).hostname);
    e.status = r.status;
    throw e;
  }
  return r.json();
}
const form = (url, p) =>
  json(url, { method: "POST", body: new URLSearchParams(p) });
const google = "https://oauth2.googleapis.com/token",
  da = "https://www.donationalerts.com/oauth/token";
function oauth(ctx) {
  let pending = new Map();
  const redirect = () => `http://127.0.0.1:${ctx.cfg().port}/auth`;
  function start(service, secret) {
    let c = ctx.cfg(),
      state = rand(),
      verify = rand(),
      client_id = c[service].trim();
    if (!client_id) throw Error("Client ID");
    let url,
      params = {
        client_id,
        state,
        redirect_uri: redirect(),
        response_type: "code",
      };
    if (service === "tw") {
      url = "https://id.twitch.tv/oauth2/authorize";
      params.response_type = "token";
      params.force_verify = "true";
      params.scope = [
        "user:read:chat",
        c.follows && "moderator:read:followers",
        c.subs && "channel:read:subscriptions",
        c.bits && "bits:read",
        c.manage
          ? "channel:manage:redemptions"
          : c.rewards && "channel:read:redemptions",
      ]
        .filter(Boolean)
        .join(" ");
    } else if (service === "yt") {
      url = "https://accounts.google.com/o/oauth2/v2/auth";
      Object.assign(params, {
        scope: "https://www.googleapis.com/auth/youtube.readonly",
        access_type: "offline",
        prompt: "consent",
        code_challenge_method: "S256",
        code_challenge: crypto
          .createHash("sha256")
          .update(verify)
          .digest("base64url"),
      });
    } else if (service === "da") {
      url = "https://www.donationalerts.com/oauth/authorize";
      params.scope = "oauth-donation-index";
    } else throw Error("Service");
    pending.set(service, {
      state,
      client_id,
      secret,
      verify,
      uri: redirect(),
      until: Date.now() + 600000,
    });
    return url + "?" + new URLSearchParams(params);
  }
  async function auth(q) {
    let item = [...pending].find(([, x]) => x.state === q.get("state"));
    if (!item) throw Error("OAuth state");
    const [s, x] = item;
    pending.delete(s);
    if (
      Date.now() > x.until ||
      x.client_id !== ctx.cfg()[s] ||
      x.uri !== redirect()
    )
      throw Error("Expired");
    if (q.has("error")) throw Error("OAuth denied");
    let t;
    if (s === "tw") {
      const token = q.get("access_token");
      let v = await json("https://id.twitch.tv/oauth2/validate", {
        headers: { Authorization: "OAuth " + token },
      });
      if (v.client_id !== x.client_id) throw Error("Client ID");
      t = { access_token: token };
    } else {
      if (!q.get("code")) throw Error("No code");
      t = await form(s === "yt" ? google : da, {
        grant_type: "authorization_code",
        client_id: x.client_id,
        client_secret: x.secret,
        code: q.get("code"),
        redirect_uri: x.uri,
        ...(s === "yt" ? { code_verifier: x.verify } : {}),
      });
    }
    if (!t.access_token) throw Error("Token");
    ctx.save(s, {
      ...t,
      client: x.client_id,
      secret: x.secret,
      expires: Date.now() + Number(t.expires_in || 3600) * 1000,
    });
    ctx.connect(s);
    return "Готово. Вернитесь в StreamDesk. / Return to StreamDesk.";
  }
  async function token(s) {
    let t = ctx.get(s);
    if (!t || t.client !== ctx.cfg()[s]) throw Error("OAuth required");
    if (s !== "tw" && t.refresh_token && Date.now() + 60000 > t.expires) {
      let n = await form(s === "yt" ? google : da, {
        grant_type: "refresh_token",
        client_id: t.client,
        client_secret: t.secret,
        refresh_token: t.refresh_token,
      });
      if (t !== ctx.get(s)) throw Error("Cancelled");
      t = { ...t, ...n, expires: Date.now() + n.expires_in * 1000 };
      ctx.save(s, t);
    }
    return t.access_token;
  }
  return { start, auth, token, cancel: (s) => pending.delete(s) };
}
module.exports = { oauth, json, rand };
