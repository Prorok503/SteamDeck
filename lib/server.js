// HTTP доступен только на этом компьютере. Виджеты доступны по секретному URL.
// Для записи (мосты) используется ДРУГОЙ ключ. В HTTP нет команд управления ПК.
const http = require("node:http"),
  fs = require("node:fs"),
  path = require("node:path");
const read = (f) => fs.readFileSync(path.join(__dirname, "../public", f));
function serve(ctx, port) {
  if (!Number.isInteger(port) || port < 1024 || port > 65535)
    return Promise.reject(Error("Port: 1024–65535"));
  const origin = `http://127.0.0.1:${port}`,
    clients = new Set(),
    base = "/view/" + ctx.key + "/";
  const send = (res, msg) => {
    if (res.writableLength > 1024 * 1024) return res.destroy();
    res.write("data: " + JSON.stringify(msg) + "\n\n");
  };
  const broadcast = (msg) => {
    for (const r of clients) send(r, msg);
  };
  let last = 0,
    count = 0;
  const srv = http.createServer(async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("Referrer-Policy", "no-referrer");
    res.setHeader("X-Content-Type-Options", "nosniff");
    const end = (code, s, mime = "text/plain; charset=utf-8") => {
      res.writeHead(code, { "Content-Type": mime });
      res.end(s);
    };
    try {
      if (req.headers.host !== origin.slice(7)) return end(403, "Host");
      const u = new URL(req.url, origin),
        p = u.pathname;
      if (req.method === "POST" && p === "/bridge") {
        if (
          req.headers.origin ||
          req.headers.authorization !== "Bearer " + ctx.write
        )
          return end(403, "Denied");
        if (Date.now() - last >= 1000) {
          last = Date.now();
          count = 0;
        }
        if (++count > 30) return end(429, "Rate");
        let b = "";
        req.setEncoding("utf8");
        for await (const chunk of req) {
          b += chunk;
          if (b.length > 12000) return end(413, "Size");
        }
        const e = JSON.parse(b);
        if (
          ![
            "VK Play",
            "MemeAlerts",
            "DonationAlerts",
            "YouTube",
            "Twitch",
          ].includes(e.source)
        )
          throw Error("Source");
        ctx.push(e);
        return end(200, "OK");
      }
      if (req.method !== "GET") return end(405, "GET");
      if (p === "/auth") {
        // Twitch возвращает токен во фрагменте. Передаём его по POST, не в URL.
        if (!u.search)
          return end(
            200,
            `<!doctype html><meta charset=utf-8><body>…<script>let hash=location.hash.slice(1);history.replaceState(null,'','/auth');fetch('/finish',{method:'POST',body:hash}).then(r=>r.text()).then(s=>document.body.textContent=s)</script>`,
            "text/html",
          );
        return end(200, await ctx.auth(u.searchParams));
      }
      if (!p.startsWith(base)) return end(404, "Not found");
      const f = p.slice(base.length);
      if (f === "feed") {
        res.writeHead(200, {
          "Content-Type": "text/event-stream",
          Connection: "keep-alive",
        });
        clients.add(res);
        res.on("close", () => clients.delete(res));
        send(res, ctx.snapshot());
        return;
      }
      if (f === "player") {
        res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
        res.setHeader(
          "Content-Security-Policy",
          "default-src 'none'; script-src 'self' https://www.youtube.com; style-src 'unsafe-inline'; frame-src https://www.youtube.com https://music.yandex.ru; connect-src 'self'; img-src data:",
        );
        return end(200, read("player.html"), "text/html; charset=utf-8");
      }
      res.setHeader(
        "Content-Security-Policy",
        "default-src 'none'; script-src 'self'; style-src 'unsafe-inline'; font-src 'self'; img-src https://cdn.7tv.app https://cdn.betterttv.net https://cdn.frankerfacez.com data:; connect-src 'self'; base-uri 'none'",
      );
      if (["chat", "obs", "events", "music"].includes(f))
        return end(200, read("view.html"), "text/html; charset=utf-8");
      if (["render.js", "view.js", "player.js"].includes(f))
        return end(200, read(f), "text/javascript; charset=utf-8");
      end(404, "Not found");
    } catch (err) {
      end(400, "Ошибка / Error: " + err.message);
    }
  });
  // Отдельный обработчик OAuth POST подключается до основного маршрута.
  const handler = srv.listeners("request")[0];
  srv.removeAllListeners("request");
  srv.on("request", async (req, res) => {
    if (req.method !== "POST" || req.url !== "/finish")
      return handler(req, res);
    if (req.headers.origin !== origin || req.headers.host !== origin.slice(7)) {
      res.writeHead(403);
      return res.end();
    }
    res.setHeader("Content-Type", "text/plain; charset=utf-8");
    let s = "";
    try {
      for await (const chunk of req) {
        s += chunk;
        if (s.length > 8192) throw Error("Size");
      }
      res.end(await ctx.auth(new URLSearchParams(s)));
    } catch (e) {
      res.end("Ошибка / Error: " + e.message);
    }
  });
  return new Promise((ok, no) => {
    srv.once("error", no);
    srv.listen(port, "127.0.0.1", () => {
      const timer = setInterval(() => {
        for (const r of clients) r.write(": ping\n\n");
      }, 15000);
      ok({
        broadcast,
        url: origin + base,
        close() {
          clearInterval(timer);
          clients.forEach((r) => r.end());
          srv.close();
          srv.closeAllConnections();
        },
      });
    });
  });
}
module.exports = { serve };
