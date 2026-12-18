// Эти тесты не обращаются к аккаунтам или внешним API.
const { test } = require("node:test"),
  a = require("node:assert/strict");
const { clean, defaults, matches, track } = require("../lib/core"),
  { oauth } = require("../lib/oauth"),
  { serve } = require("../lib/server");
test("Раздельные стили", () => {
  let c = defaults();
  c.obs.font = "Arial";
  a.notEqual(c.chat.font, c.obs.font);
  a.notEqual(c.events.font, c.obs.font);
});
test("Входные сообщения", () => {
  let m = clean({
    type: "chat",
    source: "VK Play",
    color: "url(a)",
    text: "X".repeat(1600),
  });
  a.equal(m.text.length, 1500);
  a.equal(m.color, "");
  a.throws(() => clean({ type: "run", source: "Twitch" }));
});
test("Фильтры звука", () => {
  let m = clean({ type: "chat", source: "Twitch", text: "Hi", roles: ["vip"] });
  a.ok(
    matches({ trigger: "message", filter: "role", role: "VIP", word: "hi" }, m),
  );
  a.ok(!matches({ trigger: "message", filter: "highlight" }, m));
  a.ok(matches({ trigger: "event", event: "gift" }, { type: "gift" }));
  a.ok(!matches({ trigger: "key" }, m));
});
test("Источники музыки", () => {
  a.equal(track("https://youtu.be/123456789ab").kind, "YouTube");
  a.equal(track("https://music.yandex.ru/album/42/track/32").id, "32");
  a.throws(() => track("file:///test"));
  a.throws(() => track("https://youtube.com.example.org/watch?v=123456789ab"));
});
test("Минимальные разрешения", async () => {
  let c = { ...defaults(), tw: "client", yt: "client" };
  let o = oauth({ cfg: () => c });
  let start = (s) => new URL(o.start(s, "")).searchParams;
  a.equal(start("tw").get("scope"), "user:read:chat");
  c.manage = true;
  a.match(start("tw").get("scope"), /manage:redemptions/);
  a.equal(start("yt").get("code_challenge_method"), "S256");
  await a.rejects(o.auth(new URLSearchParams("state=invalid")));
});
test("Локальный сервер, OBS, ключи и живая доставка SSE", async (t) => {
  let server = await serve(
    {
      snapshot: () => ({ type: "init" }),
      key: "read",
      write: "change",
      push: (e) => server.broadcast({ type: "item", e: clean(e) }),
    },
    28743,
  );
  t.after(() => server.close());
  let base = server.url,
    origin = new URL(base).origin;
  for (let f of [
    "chat",
    "obs",
    "events",
    "music",
    "player",
    "render.js",
    "player.js",
  ])
    a.equal((await fetch(base + f)).status, 200);
  a.equal((await fetch(origin + "/view/bad/obs")).status, 404);
  let feed = await fetch(base + "feed"),
    reader = feed.body.getReader(),
    read = async () => new TextDecoder().decode((await reader.read()).value);
  a.match(await read(), /init/);
  const write = (key, extra = {}) =>
    fetch(origin + "/bridge", {
      method: "POST",
      headers: { Authorization: "Bearer " + key, ...extra },
      body: JSON.stringify({ type: "chat", source: "VK Play", text: "hello" }),
    });
  a.equal((await write("read")).status, 403);
  a.equal(
    (await write("change", { Origin: "https://example.net" })).status,
    403,
  );
  a.equal((await write("change")).status, 200);
  a.match(await read(), /hello/);
  await reader.cancel();
});
