// Только публичные наборы. Клиенту отправляем таблицу «слово → HTTPS-картинка».
const { json } = require("./oauth");
module.exports = async function load(id, flags, issue) {
  const map = Object.create(null),
    tasks = [];
  function add(url, fn) {
    tasks.push(
      json(url)
        .then(fn)
        .catch((e) => issue(e.message)),
    );
  }
  if (flags["7TV"])
    for (const x of [
      "emote-sets/global",
      ...(id ? ["users/twitch/" + id] : []),
    ])
      add("https://7tv.io/v3/" + x, (r) => {
        for (let e of (r.emote_set || r).emotes)
          map[e.name] = `https://cdn.7tv.app/emote/${e.id}/2x.webp`;
      });
  if (flags.BTTV)
    for (const x of ["emotes/global", ...(id ? ["users/twitch/" + id] : [])])
      add("https://api.betterttv.net/3/cached/" + x, (r) => {
        for (let e of Array.isArray(r)
          ? r
          : [...r.channelEmotes, ...r.sharedEmotes])
          map[e.code] = `https://cdn.betterttv.net/emote/${e.id}/2x`;
      });
  if (flags.FFZ)
    for (const x of ["set/global", ...(id ? ["room/id/" + id] : [])])
      add("https://api.frankerfacez.com/v1/" + x, (r) => {
        for (let s of Object.values(r.sets))
          for (let e of s.emoticons)
            map[e.name] = `https://cdn.frankerfacez.com/emote/${e.id}/1`;
      });
  await Promise.all(tasks);
  return map;
};
