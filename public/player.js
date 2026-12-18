// Воспроизведение только официальным iframe. Страница OBS не управляет очередью.
let prev = "",
  yt,
  volume = 70,
  serial = 0;
let ready;
const api = new Promise((resolve) => (ready = resolve));
window.onYouTubeIframeAPIReady = () => ready();
function load() {
  if (document.querySelector('script[src^="https"]')) return;
  let js = document.createElement("script");
  js.src = "https://www.youtube.com/iframe_api";
  document.head.append(js);
}
new EventSource("feed").onmessage = async (e) => {
  let m = JSON.parse(e.data);
  if (m.type !== "init") return;
  let t = m.track;
  volume = m.volume;
  yt?.setVolume?.(volume);
  let k = t ? t.kind + "|" + t.id + "|" + t.seq : "empty";
  if (prev === k) {
    if (t)
      document.querySelector("#caption").textContent = t.kind + " · " + t.title;
    return;
  }
  prev = k;
  let current = ++serial;
  yt?.destroy?.();
  yt = null;
  let main = document.querySelector("main");
  main.replaceChildren();
  document.querySelector("#caption").textContent = t
    ? t.kind + " · " + t.title
    : m.lang === "en"
      ? "Queue is empty"
      : "Очередь пуста";
  if (!t || t.kind === "Local") return;
  if (t.kind === "YouTube") {
    load();
    await api;
    if (current !== serial) return;
    let holder = document.createElement("div");
    main.append(holder);
    yt = new YT.Player(holder, {
      videoId: t.id,
      playerVars: { autoplay: 1, origin: location.origin },
      events: {
        onReady: (x) => x.target.setVolume(volume),
        onStateChange: (x) => {
          if (x.data === 0 && current === serial) window.control?.ended(t.id);
        },
      },
    });
  } else {
    let frame = document.createElement("iframe");
    frame.allow = "autoplay; encrypted-media";
    frame.src =
      "https://music.yandex.ru/iframe/track/" +
      t.id +
      (t.album ? "/" + t.album : "");
    main.append(frame);
  }
};
