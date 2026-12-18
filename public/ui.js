// Состояние меняется через IPC. Для каждого элемента задаём путь в settings.json.
"use strict";
let C,
  S,
  tab = 0,
  mode = "chat",
  widget = "music",
  toastTimer,
  preview,
  devices = [],
  fonts = ["Segoe UI", "Arial", "Consolas", "Tahoma", "Verdana"],
  draft = "",
  current = "Mix";
const q = (s) => document.querySelector(s),
  root = q("section"),
  call = (...args) => desk.call(...args);
const t = (s) => s.split("|")[C.lang === "en" ? 1 : 0] ?? s.split("|")[0];
function el(tag, box, txt, cls) {
  let n = document.createElement(tag);
  if (box) box.append(n);
  if (txt != null) n.textContent = txt;
  if (cls) n.className = cls;
  return n;
}
const row = (p) => el("div", p, null, "row"),
  fields = (p) => el("div", p, null, "fields"),
  note = (p, x) => el("p", p, t(x));
function card(p, title, sub) {
  const box = el("div", p, null, "card");
  let titleRow = el("div", box, null, "title");
  el("h2", titleRow, t(title));
  if (sub) note(box, sub);
  return box;
}
function toast(msg) {
  let b = q("output");
  b.hidden = false;
  b.textContent = msg.message || msg;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (b.hidden = true), 4800);
}
window.onunhandledrejection = (e) => toast(e.reason);
function button(p, x, fn, cls) {
  let b = el("button", p, t(x), cls);
  b.onclick = async () => {
    b.disabled = true;
    try {
      await fn();
    } catch (e) {
      toast(e);
    } finally {
      b.disabled = false;
    }
  };
  return b;
}
function input(p, x, val = "", kind = "text", opts) {
  let l = el("label", p, t(x)),
    i = el(opts ? "select" : "input", l);
  if (opts) {
    for (let [k, v] of Object.entries(opts)) i.add(new Option(t(v), k));
  } else i.type = kind;
  i.value = val;
  return i;
}
function check(p, x, v, change) {
  let l = el("label", p, null, "check"),
    i = el("input", l);
  i.type = "checkbox";
  i.checked = v;
  l.append(t(x));
  i.onchange = () => change(i.checked);
  return i;
}
function setting(p, k, label, opts, min, max) {
  let [a, b] = k.split("."),
    obj = b ? C[a] : C,
    key = b || a,
    v = obj[key];
  async function put(x) {
    await call("set", k, x);
    obj[key] = x;
    if (a === "musicVol") audio.volume = x / 100;
    if (a === "musicOut") sink(audio, x);
    if (a === "padVol") sounds.forEach((z) => (z.volume = x / 100));
    if (a === "theme") theme();
    if (a === "lang") render();
  }
  if (typeof v === "boolean") return check(p, label, v, put);
  if (opts === "css") {
    let i = el("textarea", p);
    i.placeholder = ".message { border-radius: 0; }";
    i.value = v;
    i.onchange = () => put(i.value);
    return i;
  }
  let number = typeof v === "number",
    i = input(
      p,
      label,
      v,
      number ? (opts === "range" ? "range" : "number") : opts || "text",
      typeof opts === "object" ? opts : null,
    );
  if (min != null) i.min = min;
  if (max != null) i.max = max;
  i.onchange = () => {
    if (!i.checkValidity() || (number && !i.value)) {
      i.value = obj[key];
      return;
    }
    put(number ? +i.value : i.value.trim());
  };
  return i;
}
const pages = [
  "Сервисы|Services",
  "Чат|Chat",
  "Виджеты|Widgets",
  "Плагины|Plugins",
  "Общие|General",
];
const types = {
  follow: "Отслеживание|Follow",
  subscribe: "Подписка|Subscription",
  gift: "Подарочная подписка|Gift sub",
  reward: "Награда|Reward",
  donation: "Донат|Donation",
  raid: "Рейд|Raid",
  cheer: "Биты|Bits",
  like: "Лайк|Like",
  other: "Другое|Other",
};
const paths = [
  "M10 13a5 5 0 0 0 7 0l4-4a5 5 0 0 0-7-7l-2 2M14 11a5 5 0 0 0-7 0l-4 4a5 5 0 0 0 7 7l2-2",
  "M3 4H21V17H10L4 22V17H3Z M7 9H17M7 13H13",
  "M3 3H10V10H3ZM14 3H21V10H14ZM3 14H10V21H3ZM14 14H21V21H14Z",
  "M8 3V8M16 3V8M5 8H19V12Q19 18 12 18T5 12ZM12 18V22",
  "M3 6H7M12 6H21M3 18H13M18 18H21M3 12H11M16 12H21M7 4H11V8H7ZM12 10H16V14H12ZM13 16H17V20H13Z",
];
function theme() {
  document.documentElement.classList.toggle(
    "light",
    C.theme === "light" ||
      (C.theme === "system" &&
        matchMedia("(prefers-color-scheme: light)").matches),
  );
}
matchMedia("(prefers-color-scheme: light)").onchange = theme;
function states() {
  for (let k of ["tw", "da", "yt"]) {
    let b = q("#state" + k);
    if (b) {
      const s = S.status[k] || "off";
      b.textContent = t(
        {
          off: "Отключено|Offline",
          online: "В сети|Online",
          connecting: "Подключение…|Connecting…",
          offline: "Эфир завершён|Stream ended",
        }[s] || s,
      );
      b.className = "badge" + (s === "online" ? " ok" : "");
    }
  }
}
function services() {
  let a = card(
    root,
    "Подключение каналов|Connect channels",
    "Сначала зарегистрируйте OAuth-приложение. Адрес возврата для текущего порта:|Register an OAuth client first. Current redirect URI:",
  );
  el("code", a, "http://127.0.0.1:" + C.port + "/auth");
  for (let [k, name, sub] of [
    [
      "tw",
      "Twitch",
      "Ваш канал • Чтение чата и рейды. После изменения прав повторите вход.|Your channel • Chat read and raids. Sign in again after changing scopes.",
    ],
    [
      "yt",
      "YouTube Live",
      "Чтение активного чата • youtube.readonly|Read active live chat • youtube.readonly",
    ],
    [
      "da",
      "DonationAlerts",
      "Чтение новых донатов каждые 15 с • oauth-donation-index|New donations every 15 s • oauth-donation-index",
    ],
  ]) {
    let b = card(root, name, sub);
    el("span", b.firstChild, null, "badge").id = "state" + k;
    let f = fields(b);
    setting(f, k, "Client ID");
    let secret = k !== "tw" ? input(f, "Client secret", "", "password") : null;
    if (k === "yt") setting(f, "video", "URL эфира / ID|Stream URL / ID");
    if (k === "tw") {
      let g = fields(b);
      for (let [id, label] of Object.entries({
        follows: types.follow,
        subs: types.subscribe,
        bits: types.cheer,
        rewards: "Чтение наград|Read rewards",
        manage: "Создание наград|Manage rewards",
      }))
        setting(g, id, label);
    }
    let r = row(b);
    button(
      r,
      "Привязать|Authorize",
      async () => {
        await call("connect", k, secret?.value);
        if (secret) secret.value = "";
      },
      "primary",
    );
    button(r, "Подключить|Connect", () => call("resume", k));
    button(r, "Отключить|Stop", () => call("stop", k));
    button(r, "Забыть|Forget", () => call("stop", k, true), "danger");
  }
  states();
  let b = card(
    root,
    "VK Play  /  MemeAlerts",
    "Локальный вход для внешнего адаптера. Прямой авторизации нет. Формат запроса — в README.|Local input for an external adapter. No direct OAuth. See README for the request format.",
  );
  el("code", b, "POST http://127.0.0.1:" + C.port + "/bridge");
  button(row(b), "Копировать ключ записи|Copy write key", () => copy("write"));
}
async function copy(k) {
  await call("copy", k);
  toast(t("Скопировано|Copied"));
}
function link(p, id, x) {
  let r = row(p);
  let i = input(r, x, S.base + id);
  i.readOnly = true;
  i.onclick = () => i.select();
  button(r, "Копировать|Copy", () => copy(id));
}

// Просмотр и анализ: счётчики за сеанс, поиск по последним 300 сообщениям.
function analyse() {
  let g = q("#stats");
  if (!g) return;
  g.replaceChildren();
  let total = 0,
    events = 0;
  for (let s of Object.values(S.stats)) {
    total += s.chat;
    events += s.events;
  }
  for (let [v, k] of [
    [total, "Сообщения|Messages"],
    [events, "События|Events"],
    [
      new Set(
        S.messages
          .filter((x) => x.type === "chat")
          .map((x) => x.source + ":" + x.name),
      ).size,
      "Авторы в ленте|Authors in buffer",
    ],
  ]) {
    let b = el("div", g);
    el("div", b, v, "stat");
    el("small", b, t(k));
  }
  q("#platforms").textContent = Object.entries(S.stats)
    .map(([k, v]) => k + " " + v.chat + " / " + v.events)
    .join("     •     ");
  let word = q("#find").value.toLowerCase(),
    list = q("#log");
  list.replaceChildren();
  for (let x of S.messages.slice().reverse()) {
    let txt = [
      new Date(x.at).toLocaleTimeString(),
      x.source,
      label(x.type, C.lang),
      x.name,
      x.text,
    ].join(" · ");
    if (txt.toLowerCase().includes(word)) el("div", list, txt);
  }
}
function tabs(obj, active, change) {
  let r = row(root);
  for (let [k, v] of Object.entries(obj))
    button(
      r,
      v,
      () => {
        change(k);
        render();
      },
      active === k ? "on" : "",
    );
}
function chat() {
  tabs(
    {
      chat: "Окно стримера|Streamer window",
      obs: "Чат OBS|OBS chat",
      stats: "Анализ|Analytics",
    },
    mode,
    (k) => (mode = k),
  );
  if (mode === "stats") {
    let b = card(
      root,
      "Текущий сеанс|Current session",
      "По платформам: сообщения / события. Учитываются тесты. Поиск по последним 300 записям.|Per service: messages / events. Includes tests. Search the last 300 entries.",
    );
    fields(b).id = "stats";
    el("p", b).id = "platforms";
    let i = input(
      b,
      "Поиск: автор, текст, источник|Search author, text, service",
    );
    i.id = "find";
    i.oninput = analyse;
    el("div", b, null, "log").id = "log";
    analyse();
    return;
  }
  stylePanel(mode);
}
function stylePanel(id) {
  let e = id === "events",
    b = card(root, "Предпросмотр|Preview");
  link(b, id, "URL • " + id);
  preview = feed(el("div", b, null, "preview"), id);
  preview(S.view);
  for (let [i, name] of ["Pixel", "Luna"].entries())
    preview({
      type: "item",
      e: {
        source: i ? "YouTube" : "Twitch",
        type: e ? (i ? "follow" : "subscribe") : "chat",
        roles: i ? [] : ["moderator"],
        at: Date.now(),
        color: i ? "#ff9b9b" : "#9ae6ff",
        name,
        text: e
          ? "★"
          : t(
              i
                ? "Какой красивый чат!|Love this chat!"
                : "Всем привет!|Hello everyone!",
            ),
      },
    });
  for (let m of S.messages.slice(-12)) preview({ type: "item", e: m });
  let f = fields(b);
  const s = (k, ...args) => setting(f, id + "." + k, ...args);
  s("direction", "Новые сообщения|Newest at", {
    bottom: "Снизу|Bottom",
    top: "Сверху|Top",
  });
  s("align", "Выравнивание|Alignment", {
    left: "Слева|Left",
    center: "По центру|Center",
    right: "Справа|Right",
  });
  let font = s("font", "Шрифт Windows|Windows font");
  font.setAttribute("list", "fonts");
  let list = el("datalist", b);
  list.id = "fonts";
  const options = () =>
    list.replaceChildren(...fonts.map((x) => new Option(x, x)));
  options();
  font.onfocus = async () => {
    try {
      fonts = await call("fonts");
      options();
    } catch {
      toast(t("Введите название вручную|Type a font family manually"));
    }
  };
  s("size", "Размер, px|Size, px", "", 9, 140);
  s("life", "Скрыть через, с (0 = нет)|Hide after, s (0 = never)", "", 0, 3600);
  s("speed", "Анимация, мс|Animation, ms", "", 0, 10000);
  const fx = {
    none: "Нет|None",
    fade: "Затухание|Fade",
    slide: "Сдвиг|Slide",
    zoom: "Масштаб|Zoom",
  };
  s("enter", "Появление|In", fx);
  s("exit", "Исчезновение|Out", fx);
  s("bg", "Фон|Background", "color");
  s("ink", "Текст|Text", "color");
  s("opacity", "Плотность фона, %|Opacity, %", "range", 0, 100);
  f = fields(b);
  for (let [k, v] of Object.entries({
    system: "Системные|System",
    time: "Время|Time",
    icon: "Платформа|Platform",
    roles: "Роли|Roles",
    colors: "Цвет ника|Name colors",
  }))
    s(k, v);
  if (id === "chat") setting(f, "top", "Поверх окон|Always on top");
  note(
    b,
    "CSS • .feed .message .author .body .time .role .icon .event .highlight .emote",
  );
  s("css", "CSS", "css");
}
function widgets() {
  tabs(
    { music: "Музыка|Music", events: "События|Events" },
    widget,
    (k) => (widget = k),
  );
  if (widget === "events") {
    let b = card(root, "Фильтры OBS|OBS filters");
    let f = fields(b);
    for (let [k, x] of Object.entries(types)) setting(f, "filters." + k, x);
    let r = row(b),
      kind = input(r, "Событие|Event", "follow", "", types);
    button(r, "Отправить тест|Send test", () => call("demo", kind.value));
    stylePanel("events");
    return;
  }
  music();
}
// Устройства возвращаются Chromium. Не запрашиваем микрофон ради их названий.
function volume(b, key) {
  let f = fields(b);
  let opts = { "": "Системное|Default" };
  devices.forEach((v, i) => {
    if (v.deviceId) opts[v.deviceId] = v.label || "Audio " + (i + 1);
  });
  if (C[key + "Out"] && !opts[C[key + "Out"]])
    opts[C[key + "Out"]] = "? " + C[key + "Out"].slice(0, 8);
  setting(f, key + "Out", "Устройство вывода|Output device", opts);
  setting(f, key + "Vol", "Громкость, %|Volume, %", "range", 0, 100);
  button(f, "Обновить список|Refresh devices", async () => {
    await outputs();
    render();
  });
}
function queue() {
  let b = q("#queue");
  if (!b) return;
  b.replaceChildren();
  if (!C.queue.length) note(b, "Пока нет треков|No tracks yet");
  C.queue.forEach((v, i) => {
    let r = row(b);
    el("small", r, i ? String(i + 1) : "▶");
    el("span", r, v.kind, "badge");
    el("div", r, v.title);
    if (i) button(r, "↑", () => call("move", i));
    button(r, "×", () => call("remove", i), "danger");
  });
}
function music() {
  let b = card(
    root,
    "Плеер|Player",
    "Запускайте плеер в одном месте, чтобы не удвоить звук. Автопереход YouTube — в окне приложения. Яндекс: управление внутри плеера, переход вручную.|Run one player to avoid duplicate audio. YouTube advances in the app window. Use Yandex controls and advance manually.",
  );
  link(b, "music", "OBS • Сейчас играет|OBS • Now playing");
  link(b, "player", "OBS • Плеер со звуком|OBS • Player with audio");
  let r = row(b);
  button(
    r,
    "▶  Открыть плеер|▶  Open player",
    () => call("open", "player"),
    "primary",
  );
  button(r, "Файл: ▶ / Ⅱ|File: ▶ / Ⅱ", () => {
    if (localKey) return audio.paused ? audio.play() : audio.pause();
  });
  button(r, "Следующий  →|Next  →", () => call("remove", 0));
  volume(b, "music");
  note(
    b,
    "Выбор выхода — для локальных файлов. Интернет-плееры используют системный микшер или OBS. Громкость Яндекса — внутри плеера.|Output selection is for local files. Route web players via system mixer or OBS. Yandex volume is in the embed.",
  );
  b = card(root, "Очередь|Queue");
  r = row(b);
  let uri = input(r, "YouTube / Яндекс Музыка"),
    title = input(r, "Название|Track name");
  button(
    r,
    "+  Добавить|+  Add",
    async () => {
      await call("add", uri.value, title.value);
      uri.value = title.value = "";
    },
    "primary",
  );
  button(row(b), "+ Аудиофайл с ПК|+ Local audio file", () => call("local"));
  el("div", b).id = "queue";
  queue();
  b = card(
    root,
    "Плейлисты|Playlists",
    "Сохранение заменит одноимённый список. Загрузка заменит очередь.|Save overwrites this list. Load replaces the queue.",
  );
  r = row(b);
  let n = input(r, "Имя|Name", current);
  button(r, "Сохранить очередь|Save queue", async () => {
    if (!n.value.trim()) return;
    current = n.value.trim();
    C.lists = await call("list", current, "save");
    render();
  });
  for (let k of Object.keys(C.lists)) {
    let r = row(b);
    el("div", r, k + "  ·  " + C.lists[k].length);
    button(r, "Загрузить|Load", async () => {
      current = k;
      await call("list", k, "load");
      n.value = k;
    });
    button(
      r,
      "×",
      async () => {
        C.lists = await call("list", k, "delete");
        render();
      },
      "danger",
    );
  }
  b = card(
    root,
    "Twitch • Заказ трека|Twitch • Song requests",
    "Только для каналов с баллами. Включите создание наград и повторите вход. Зритель вводит URL. Очередь общая, ссылки не модерируются.|Requires channel points. Enable reward management and reauthorize. Viewer submits a URL. No moderation.",
  );
  let id = setting(
    b,
    "rewardId",
    "ID награды (пусто — выкл.)|Reward ID (blank = off)",
  );
  r = row(b);
  let name = input(r, "Название|Name", t("Заказ трека|Song request")),
    cost = input(r, "Цена|Cost", 500, "number");
  button(r, "Создать на Twitch|Create on Twitch", async () => {
    if (confirm(t("Создать настоящую награду?|Create a real reward?")))
      id.value = C.rewardId = await call("reward", name.value, +cost.value);
  });
}

// Сохраняем все правила атомарно; main перерегистрирует горячие клавиши.
function plugins() {
  let b = card(
    root,
    "SoundPad",
    "Глобальные клавиши в формате Electron, например Ctrl+Alt+1. Повтор одного звука ограничен интервалом 350 мс.|Global Electron accelerators, e.g. Ctrl+Alt+1. Same sound cooldown: 350 ms.",
  );
  volume(b, "pad");
  const store = async (refresh = false) => {
    await call("pads", C.pads);
    if (refresh) render();
  };
  button(
    b,
    "+ Добавить звук|+ Add sound",
    async () => {
      let path = await call("file");
      if (path) {
        C.pads.push({
          path,
          trigger: "key",
          key: "",
          filter: "all",
          word: "",
          role: "moderator",
          event: "follow",
        });
        await store(true);
      }
    },
    "primary",
  );
  C.pads.forEach((v, i) => {
    let b = card(root, "Pad " + (i + 1));
    el("p", b, v.path);
    let f = fields(b);
    function field(key, title, options, refresh) {
      let x = input(f, title, v[key], "text", options);
      x.onchange = () => {
        v[key] = x.value.trim();
        store(refresh);
      };
      return x;
    }
    field(
      "trigger",
      "Триггер|Trigger",
      {
        key: "Клавиша|Shortcut",
        message: "Сообщение|Message",
        event: "Событие|Event",
      },
      true,
    );
    if (v.trigger === "key")
      field("key", "Сочетание|Shortcut").placeholder = "Ctrl+Alt+1";
    else if (v.trigger === "event") field("event", "Событие|Event", types);
    else {
      field(
        "filter",
        "Сообщения|Messages",
        {
          all: "Все|All",
          role: "По роли|Role",
          highlight: "Выделенные|Highlighted",
        },
        true,
      );
      if (v.filter === "role")
        field("role", "Роль (moderator, vip…)|Role (moderator, vip…)");
      field("word", "Содержит (необязательно)|Contains (optional)");
    }
    let r = row(b);
    button(r, "▶  Тест|▶  Test", () => call("play", i), "on");
    button(r, "Заменить файл|Replace file", async () => {
      let p = await call("file");
      if (p) {
        v.path = p;
        await store(true);
      }
    });
    button(
      r,
      "Удалить|Delete",
      () => {
        C.pads.splice(i, 1);
        return store(true);
      },
      "danger",
    );
  });
}
function general() {
  let b = card(root, "Интерфейс|Interface");
  let f = fields(b);
  setting(f, "lang", "Язык / Language", { ru: "Русский", en: "English" });
  setting(f, "theme", "Тема|Theme", {
    system: "Системная|System",
    dark: "Тёмная|Dark",
    light: "Светлая|Light",
  });
  f = fields(b);
  for (let [k, x] of Object.entries({
    auto: "Автоподключение|Auto-connect",
    tray: "При закрытии — в трей|Close to tray",
    geometry: "Запоминать окна|Remember windows",
  }))
    setting(f, k, x);
  b = card(
    root,
    "Локальный сервер|Local server",
    "После смены порта обновите ссылки OBS и адреса возврата OAuth. Окна чата и плеера закроются.|Changing port closes the player and chat. Update OBS URLs and OAuth redirect addresses.",
  );
  let r = row(b),
    port = input(r, "127.0.0.1  •  Порт|127.0.0.1  •  Port", C.port, "number");
  button(
    r,
    "Применить|Apply",
    async () => {
      if (+port.value === C.port) return;
      S.base = await call("listen", +port.value);
      C.port = +port.value;
      render();
    },
    "primary",
  );
  b = card(
    root,
    "Сторонние эмодзи|Third-party emotes",
    "Глобальные наборы и подключённый Twitch-канал|Global sets and connected Twitch channel",
  );
  f = fields(b);
  for (let k of Object.keys(C.emotes)) setting(f, "emotes." + k, k);
  b = card(
    root,
    "Хранение данных|Data storage",
    "Логи включают текст и имена. История чата пишется в history.jsonl. Удаление файлов вручную.|Logs include names and content. Chat history goes to history.jsonl. Delete files manually.",
  );
  f = fields(b);
  setting(f, "logs", "Сохранять лог|Save logs");
  setting(f, "history", "Сохранять историю|Save chat history");
  el("p", b, C.dir || S.dir);
  r = row(b);
  button(r, "Папка лога|Log folder", async () => {
    let dir = await call("folder");
    if (dir) {
      C.dir = dir;
      render();
    }
  });
  button(r, "Открыть данные|Open data folder", () => call("data"));
  button(
    r,
    "Сброс браузера|Reset browser",
    async () => {
      if (
        confirm(
          t(
            "Удалить кеш и cookies плеера? Привязки останутся.|Clear player cookies and cache? Connections are kept.",
          ),
        )
      ) {
        await call("clear");
        toast("OK");
      }
    },
    "danger",
  );
  b = card(
    root,
    "StreamDesk  " + S.version,
    "Обновления GitHub Releases — только в настроенной установочной сборке.|GitHub Releases requires a configured installer build.",
  );
  setting(b, "update", "Проверять при запуске|Check on launch");
  button(row(b), "Проверить обновления|Check for updates", () =>
    call("update"),
  );
}
function render() {
  preview = null;
  theme();
  document.documentElement.lang = C.lang;
  let nav = q("nav"),
    bar = q("#bar");
  for (let p of [nav, bar, root]) p.replaceChildren();
  pages.forEach((x, i) => {
    let b = button(
      nav,
      x,
      () => {
        tab = i;
        render();
        q("main").scrollTop = 0;
      },
      i === tab ? "on" : "",
    );
    let svg = document.createElementNS("http://www.w3.org/2000/svg", "svg"),
      path = document.createElementNS(svg.namespaceURI, "path");
    svg.setAttribute("viewBox", "0 0 24 24");
    path.setAttribute("d", paths[i]);
    svg.append(path);
    b.prepend(svg);
  });
  q("footer").textContent = "●  127.0.0.1:" + C.port + "   ·   v" + S.version;
  el("h1", bar, t(pages[tab]));
  button(bar, "Тест чата|Test chat", () => call("demo", "chat"));
  button(bar, "Тест события|Test event", () => call("demo", "follow"));
  button(
    bar,
    "Окно чата  ↗|Pop out chat  ↗",
    () => call("open", "chat"),
    "primary",
  );
  [services, chat, widgets, plugins, general][tab]();
}
async function outputs() {
  try {
    devices = (await navigator.mediaDevices.enumerateDevices()).filter(
      (x) => x.kind === "audiooutput",
    );
  } catch {}
}
const sounds = new Set();
async function sound(d) {
  let a = new Audio(d.url);
  sounds.add(a);
  a.onended = a.onerror = () => sounds.delete(a);
  a.volume = d.volume / 100;
  try {
    if (d.out) await a.setSinkId(d.out);
    await a.play();
  } catch (e) {
    sounds.delete(a);
    toast(e);
  }
}
async function init() {
  S = await call("init");
  C = S.cfg;
  desk.listen(({ type, data }) => {
    switch (type) {
      case "status":
        S.status = data;
        states();
        break;
      case "notice":
        toast(data);
        break;
      case "stats":
        S.stats = data;
        break;
      case "sound":
        sound(data);
        break;
      case "queue":
        C.queue = data;
        queue();
        local(data[0]?.kind === "Local" ? data[0] : null);
        break;
      case "view":
        if (data.type === "init") S.view = data;
        else {
          S.messages.push(data.e);
          if (S.messages.length > 300) S.messages.shift();
          analyse();
        }
        preview?.(data);
        break;
    }
  });
  await outputs();
  render();
  if (C.queue[0]?.kind === "Local") local(C.queue[0]);
}
// Локальная музыка не отдаётся HTTP-сервером. Путь к файлу остаётся на ПК.
const audio = new Audio();
let localKey = "";
async function local(song) {
  if ((song?.id || "") === localKey) return;
  localKey = song?.id || "";
  audio.pause();
  audio.removeAttribute("src");
  if (!song) return;
  audio.src = await call("localUrl", song.id);
  audio.volume = C.musicVol / 100;
  await sink(audio, C.musicOut);
  await audio.play();
}
async function sink(a, out) {
  if (a.setSinkId)
    try {
      await a.setSinkId(out);
    } catch {
      toast(t("Выход недоступен|Device unavailable"));
    }
}
audio.onended = () => call("advance", localKey);
init();
