// Главный процесс. Только он читает файлы, владеет OAuth и глобальными клавишами.
const {
  app,
  BrowserWindow,
  dialog,
  safeStorage,
  Tray,
  Menu,
  shell,
  clipboard,
  ipcMain,
  globalShortcut,
  session,
} = require("electron");
const fs = require("node:fs"),
  path = require("node:path"),
  { pathToFileURL } = require("node:url");
const { defaults, clean, matches, track } = require("./lib/core"),
  { serve } = require("./lib/server"),
  { oauth, rand } = require("./lib/oauth");
app.setName("StreamDesk");
const dir = app.getPath("userData"),
  file = (n) => path.join(dir, n),
  asset = (n) => path.join(__dirname, "assets", n);
function read(n, f) {
  try {
    return JSON.parse(fs.readFileSync(file(n), "utf8"));
  } catch {
    return f;
  }
}
function write(n, v) {
  fs.writeFileSync(file(n + ".tmp"), JSON.stringify(v));
  fs.renameSync(file(n + ".tmp"), file(n));
}
const cfg = { ...defaults(), ...read("settings.json", {}) },
  key = read("urls.json", { view: rand(), write: rand() });
let win,
  tray,
  server,
  player,
  popup,
  quitting = false,
  accounts = {},
  svc,
  emo = {},
  messages = [],
  stats = {},
  status = {},
  epoch = 0;
const save = () => write("settings.json", cfg),
  url = (id) => server.url + id;
const notify = (type, data) => {
  if (win && !win.isDestroyed()) win.webContents.send("signal", { type, data });
};
function publicTrack({ kind, title, id, album, seq }) {
  return { kind, title, id, album, seq };
}
// seq различает повторы одного трека в очереди.
function snapshot() {
  return {
    type: "init",
    styles: {
      chat: cfg.chat,
      obs: cfg.obs,
      events: cfg.events,
      music: cfg.events,
    },
    lang: cfg.lang,
    filters: cfg.filters,
    track: cfg.queue[0] ? publicTrack(cfg.queue[0]) : null,
    volume: cfg.musicVol,
    emo,
  };
}
const send = (m) => {
  server?.broadcast(m);
  notify("view", m);
};
function sync() {
  send(snapshot());
}
function info(e) {
  notify("notice", e.message || String(e));
}
function persist() {
  if (!safeStorage.isEncryptionAvailable())
    throw Error("Windows encryption unavailable");
  write(
    "vault.json",
    safeStorage.encryptString(JSON.stringify(accounts)).toString("base64"),
  );
}
const auth = oauth({
  cfg: () => cfg,
  save(s, t) {
    accounts[s] = t;
    persist();
  },
  get: (s) => accounts[s],
  connect: (s) => svc.start(s),
});
async function emotes(id) {
  let n = ++epoch;
  let result = await require("./lib/emotes")(id, cfg.emotes, info);
  if (n === epoch) {
    emo = result;
    sync();
  }
}
function signal(s, v) {
  if (status[s] === v) return;
  status[s] = v;
  notify("status", status);
  push({
    source: { tw: "Twitch", yt: "YouTube", da: "DonationAlerts" }[s],
    type: "system",
    text: v,
  });
}
svc = require("./lib/services").services({
  cfg: () => cfg,
  token: auth.token,
  emotes,
  status: signal,
  push,
});
function log(n, e, folder = dir) {
  try {
    fs.mkdirSync(folder, { recursive: true });
    fs.appendFileSync(path.join(folder, n), JSON.stringify(e) + "\n");
  } catch (err) {
    info(err);
  }
}
// Общая шина: протоколы сервисов дальше этой точки не нужны.
function push(raw) {
  let e = clean(raw);
  if (e.type !== "system") {
    let s = (stats[e.source] ??= { chat: 0, events: 0 });
    s[e.type === "chat" ? "chat" : "events"]++;
    notify("stats", stats);
  }
  if (cfg.logs) log("streamdesk.log", e, cfg.dir || dir);
  if (cfg.history && e.type === "chat") log("history.jsonl", e);
  messages.push(e);
  if (messages.length > 300) messages.shift();
  send({ type: "item", e });
  cfg.pads.forEach((p, i) => {
    if (matches(p, e)) play(i);
  });
  if (
    e.type === "reward" &&
    e.source === "Twitch" &&
    cfg.rewardId &&
    cfg.rewardId === e.reward &&
    cfg.queue.length < 100
  ) {
    try {
      enqueue(track(e.text));
    } catch (err) {
      info(err);
    }
  }
}
// Название из публичного oEmbed. Загружаем только с фиксированного домена, не URL из чата.
function enqueue(item) {
  cfg.queue.push(item);
  playlist();
  if (item.kind === "YouTube" && item.title === "YouTube · " + item.id) {
    require("./lib/oauth")
      .json(
        "https://www.youtube.com/oembed?format=json&url=" +
          encodeURIComponent("https://www.youtube.com/watch?v=" + item.id),
      )
      .then((x) => {
        if (x.title && cfg.queue.includes(item)) {
          item.title = String(x.title).slice(0, 160);
          playlist();
        }
      })
      .catch(() => {});
  }
}

function playlist() {
  if (cfg.queue[0] && !cfg.queue[0].seq) cfg.queue[0].seq = rand();
  save();
  sync();
  notify("queue", cfg.queue);
}
const limits = new Map();
function play(i) {
  let p = cfg.pads[i];
  if (!p || !p.path || Date.now() - (limits.get(i) || 0) < 350) return;
  limits.set(i, Date.now());
  notify("sound", {
    url: pathToFileURL(p.path).href,
    volume: cfg.padVol,
    out: cfg.padOut,
  });
}
function bind() {
  globalShortcut.unregisterAll();
  cfg.pads.forEach((p, i) => {
    if (p.trigger === "key" && p.key)
      try {
        if (!globalShortcut.register(p.key, () => play(i))) throw Error(p.key);
      } catch {
        info("Hotkey: " + p.key);
      }
  });
}
async function listen(port) {
  const fresh = await serve(
    { snapshot, push, auth: auth.auth, key: key.view, write: key.write },
    port,
  );
  server?.close();
  server = fresh;
  cfg.port = port;
  save();
  popup?.close();
  player?.close();
}
function bounds(id) {
  return cfg.geometry ? read(id + ".json", {}) : {};
}
function remember(w, id) {
  w.on("close", () => {
    if (cfg.geometry) write(id + ".json", w.getNormalBounds());
  });
}
function lock(w) {
  w.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
  w.webContents.on("will-navigate", (e) => e.preventDefault());
}
function external(id) {
  let isMusic = id === "player",
    w = isMusic ? player : popup;
  if (w && !w.isDestroyed()) return w.show();
  w = new BrowserWindow({
    width: isMusic ? 620 : 450,
    height: 630,
    ...bounds(id),
    backgroundColor: "#151826",
    icon: asset("icon.ico"),
    autoHideMenuBar: true,
    alwaysOnTop: !isMusic && cfg.top,
    webPreferences: {
      preload: isMusic ? path.join(__dirname, "player-preload.js") : undefined,
      partition: "persist:widgets",
      sandbox: true,
      backgroundThrottling: false,
      autoplayPolicy: "no-user-gesture-required",
    },
  });
  lock(w);
  remember(w, id);
  w.on("closed", () => {
    if (isMusic) player = null;
    else popup = null;
  });
  if (isMusic) player = w;
  else popup = w;
  w.loadURL(url(id));
}
// Не отдаём сайты или IPC из чужого фрейма в привилегированный обработчик.
ipcMain.handle("action", async (ev, op, a, b) => {
  if (
    ev.sender !== win.webContents ||
    ev.senderFrame !== win.webContents.mainFrame
  )
    throw Error("IPC");
  const platform = () => {
    if (!["tw", "da", "yt"].includes(a)) throw Error("Platform");
  };
  switch (op) {
    case "init":
      return {
        dir,
        cfg,
        status,
        stats,
        messages,
        view: snapshot(),
        base: server.url,
        version: app.getVersion(),
      };
    case "set": {
      let [k, f] = a.split(".");
      if (
        !Object.hasOwn(cfg, k) ||
        ["port", "queue", "pads", "lists", "dir"].includes(k)
      )
        throw Error("Setting");
      let target = f ? cfg[k] : cfg,
        name = f || k;
      if (
        !Object.hasOwn(target, name) ||
        typeof target[name] !== typeof b ||
        typeof b === "object"
      )
        throw Error("Value");
      target[name] = b;
      save();
      if (k === "emotes") emotes(svc.id());
      if (k === "top") popup?.setAlwaysOnTop(b);
      if (f || k === "lang" || k === "musicVol") sync();
      return;
    }
    case "listen":
      await listen(a);
      return server.url;
    case "copy":
      if (a === "write") clipboard.writeText(key.write);
      else if (["chat", "obs", "events", "music", "player"].includes(a))
        clipboard.writeText(url(a));
      return;
    case "connect":
      platform();
      return shell.openExternal(auth.start(a, b || ""));
    case "resume":
      platform();
      return svc.start(a);
    case "stop":
      platform();
      auth.cancel(a);
      svc.stop(a);
      if (b) {
        delete accounts[a];
        persist();
      }
      return;
    case "demo":
      push({
        source: "Demo",
        name: "Alex",
        text: a === "chat" ? "Всем привет! Hello, chat!" : "★ StreamDesk",
        roles: ["subscriber"],
        highlight: true,
        color: "#ad92ff",
        type: a,
      });
      return;
    case "open":
      return external(a === "player" ? "player" : "chat");
    case "file":
    case "folder": {
      let r = await dialog.showOpenDialog(
        win,
        op === "file"
          ? {
              properties: ["openFile"],
              filters: [
                {
                  name: "Audio",
                  extensions: ["wav", "mp3", "ogg", "flac", "m4a"],
                },
              ],
            }
          : { properties: ["openDirectory"] },
      );
      if (!r.canceled) {
        if (op === "folder") {
          cfg.dir = r.filePaths[0];
          save();
        }
        return r.filePaths[0];
      }
      return "";
    }
    case "pads":
      cfg.pads = a;
      save();
      bind();
      return;
    case "play":
      play(a);
      return;
    case "add":
      enqueue(track(a, b));
      return;
    case "remove":
      cfg.queue.splice(a, 1);
      playlist();
      return;
    case "move":
      if (cfg.queue[a] && a > 0) cfg.queue.unshift(...cfg.queue.splice(a, 1));
      playlist();
      return;
    case "list":
      if (a && !["__proto__", "constructor", "prototype"].includes(a)) {
        if (b === "save") cfg.lists[a] = cfg.queue.slice();
        if (b === "delete") delete cfg.lists[a];
        if (b === "load" && Object.hasOwn(cfg.lists, a))
          cfg.queue = cfg.lists[a].map((t) => ({ ...t, seq: rand() }));
        playlist();
      }
      return cfg.lists;
    case "reward":
      cfg.rewardId = await svc.reward(a, b);
      save();
      return cfg.rewardId;
    case "clear": {
      let ses = session.fromPartition("persist:widgets");
      await ses.clearCache();
      await ses.clearStorageData();
      await session.defaultSession.clearCache();
      player?.reload();
      popup?.reload();
      return;
    }
    case "data":
      return shell.openPath(dir);
    case "fonts":
      return new Promise((ok, no) => {
        // Список системных шрифтов через поставляемые в Windows PowerShell и .NET.
        require("node:child_process").execFile(
          "powershell.exe",
          [
            "-NoProfile",
            "-NonInteractive",
            "-Command",
            `[Console]::OutputEncoding=[System.Text.Encoding]::UTF8; Add-Type -AssemblyName System.Drawing; (New-Object System.Drawing.Text.InstalledFontCollection).Families | ForEach-Object {$_.Name}`,
          ],
          { windowsHide: true, timeout: 10000 },
          (e, result) => (e ? no(e) : ok(result.trim().split(/\r?\n/))),
        );
      });
    case "local": {
      let r = await dialog.showOpenDialog(win, {
        properties: ["openFile", "multiSelections"],
        filters: [
          { name: "Audio", extensions: ["wav", "mp3", "ogg", "m4a", "flac"] },
        ],
      });
      if (!r.canceled) {
        for (let p of r.filePaths)
          cfg.queue.push({
            kind: "Local",
            id: rand(),
            path: p,
            title: path.basename(p),
          });
        playlist();
      }
      return;
    }
    case "localUrl": {
      let t = cfg.queue[0];
      if (t?.kind === "Local" && t.id === a) return pathToFileURL(t.path).href;
      throw Error("Queue changed");
    }
    case "advance":
      if (cfg.queue[0]?.kind === "Local" && a === cfg.queue[0].id) {
        cfg.queue.shift();
        playlist();
      }
      return;
    case "update":
      return check();
  }
});

// Обновления работают в установленной NSIS-сборке; загрузка только с согласия.
let busy = false;
async function check() {
  if (
    !app.isPackaged ||
    !fs.existsSync(path.join(process.resourcesPath, "app-update.yml")) ||
    fs
      .readFileSync(path.join(process.resourcesPath, "app-update.yml"), "utf8")
      .includes("CHANGE_ME")
  )
    throw Error("NSIS + GitHub Releases");
  if (busy) return;
  busy = true;
  try {
    const u = require("electron-updater").autoUpdater;
    if (!u.listenerCount("error")) u.on("error", info);
    u.autoDownload = false;
    u.autoInstallOnAppQuit = false;
    const r = await u.checkForUpdates();
    if (!r?.isUpdateAvailable) {
      info("Актуальная версия / Up to date");
      return;
    }
    const answer = await dialog.showMessageBox(win, {
      message:
        "Установить обновление? / Install update? " + r.updateInfo.version,
      buttons: ["OK", "Позже / Later"],
      cancelId: 1,
    });
    if (!answer.response) {
      await u.downloadUpdate();
      quitting = true;
      u.quitAndInstall();
    }
  } finally {
    busy = false;
  }
}
function show() {
  if (win.isMinimized()) win.restore();
  win.show();
  win.focus();
}
if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on("second-instance", () => win && show());
  app.on("before-quit", () => {
    quitting = true;
  });
  app.on("will-quit", () => {
    server?.close();
    globalShortcut.unregisterAll();
  });
  app
    .whenReady()
    .then(async () => {
      fs.mkdirSync(dir, { recursive: true });
      write("urls.json", key);
      let enc = read("vault.json", "");
      if (enc)
        try {
          accounts = JSON.parse(
            safeStorage.decryptString(Buffer.from(enc, "base64")),
          );
        } catch {
          dialog.showErrorBox("OAuth", "Повторите вход / Sign in again");
        }
      try {
        await listen(cfg.port);
      } catch {
        let old = cfg.port;
        for (let i = 0; i < 15 && !server; i++)
          try {
            await listen(17845 + i);
          } catch {}
        if (!server) throw Error("No port");
        dialog.showErrorBox(
          "Port",
          old + " → " + cfg.port + " · Обновите адреса OBS / Change OBS URLs",
        );
      }
      win = new BrowserWindow({
        width: 1180,
        height: 840,
        ...bounds("main"),
        minWidth: 865,
        minHeight: 620,
        icon: asset("icon.ico"),
        autoHideMenuBar: true,
        webPreferences: {
          preload: path.join(__dirname, "preload.js"),
          sandbox: true,
          contextIsolation: true,
          backgroundThrottling: false,
          autoplayPolicy: "no-user-gesture-required",
        },
      });
      lock(win);
      remember(win, "main");
      win.on("close", (e) => {
        if (!quitting && cfg.tray) {
          e.preventDefault();
          win.hide();
        } else if (!quitting) {
          quitting = true;
          app.quit();
        }
      });
      tray = new Tray(asset("tray.png"));
      tray.setToolTip("StreamDesk");
      tray.on("click", show);
      tray.setContextMenu(
        Menu.buildFromTemplate([
          { label: "StreamDesk", click: show },
          { label: "Выход / Exit", click: () => app.quit() },
        ]),
      );
      session
        .fromPartition("persist:widgets")
        .setPermissionRequestHandler((_w, _p, reply) => reply(false));
      await win.loadFile(path.join(__dirname, "public/index.html"));
      bind();
      emotes();
      if (cfg.auto) for (const s of Object.keys(accounts)) svc.start(s);
      if (cfg.update && app.isPackaged) check().catch(info);
    })
    .catch((e) => {
      dialog.showErrorBox("StreamDesk", e.message);
      app.quit();
    });
}

ipcMain.on("ended", (ev, id) => {
  if (
    player &&
    ev.sender === player.webContents &&
    ev.senderFrame === player.webContents.mainFrame &&
    cfg.queue[0]?.id === id
  ) {
    cfg.queue.shift();
    playlist();
  }
});
