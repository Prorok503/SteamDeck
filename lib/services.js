// Каждый источник нормализует сообщения. При отключении старые запросы теряют право отправлять данные.
const { json } = require("./oauth"),
  { videoId } = require("./core");
function services(c) {
  const active = new Map();
  let broadcaster = "";
  function stop(s) {
    let a = active.get(s);
    active.delete(s);
    if (a) {
      clearInterval(a.validation);
      clearTimeout(a.timer);
      a.ws?.close();
    }
    c.status(s, "off");
    if (s === "tw") {
      broadcaster = "";
      c.emotes("");
    }
  }
  async function helix(resource, body) {
    let headers = {
      "Client-Id": c.cfg().tw,
      Authorization: "Bearer " + (await c.token("tw")),
    };
    return json(
      "https://api.twitch.tv/helix/" + resource,
      body
        ? {
            method: "POST",
            headers: { ...headers, "Content-Type": "application/json" },
            body: JSON.stringify(body),
          }
        : { headers },
    );
  }
  async function reward(title, cost) {
    if (!broadcaster || !c.cfg().manage)
      throw Error("Twitch: channel:manage:redemptions");
    if (!title.trim() || !Number.isInteger(cost) || cost < 1 || cost > 1e8)
      throw Error("Title / cost");
    return (
      await helix(
        "channel_points/custom_rewards?broadcaster_id=" + broadcaster,
        {
          title: title.slice(0, 45),
          cost,
          is_user_input_required: true,
          prompt: "YouTube / Яндекс Музыка — URL",
        },
      )
    ).data[0].id;
  }
  function start(s) {
    stop(s);
    const a = {};
    active.set(s, a);
    const live = () => active.get(s) === a;
    const state = (x) => live() && c.status(s, x),
      push = (e) => live() && c.push(e);
    state("connecting");
    const later = (fn, ms) => {
      if (live())
        a.timer = setTimeout(() => {
          if (live()) Promise.resolve().then(fn).catch(fail);
        }, ms);
    };
    function fail(e) {
      if (!live()) return;
      state(e.message);
      clearInterval(a.validation);
      clearTimeout(a.timer);
      if (a.ws) {
        a.ws.onclose = null;
        a.ws.close();
      }
      if (![400, 401, 403].includes(e.status)) later(() => start(s), 30000);
    }
    async function twitch() {
      // Валидация при подключении и затем каждый час для долгих эфиров.
      async function validate() {
        let r = await json("https://id.twitch.tv/oauth2/validate", {
          headers: { Authorization: "OAuth " + (await c.token("tw")) },
        });
        if (r.client_id !== c.cfg().tw)
          throw Object.assign(Error("Twitch Client ID"), { status: 401 });
      }
      await validate();
      if (!live()) return;
      a.validation = setInterval(() => validate().catch(fail), 3600000);
      let me = (await helix("users")).data[0];
      if (!live()) return;
      broadcaster = me.id;
      c.emotes(me.id);
      const id = me.id,
        config = c.cfg();
      let seen = new Set();
      function socket(url, migrate = false) {
        if (!live()) return;
        let ws = (a.ws = new WebSocket(url));
        const current = () => live() && ws === a.ws;
        const watchdog = (ms) => {
          clearTimeout(a.timer);
          later(() => {
            throw Error("Twitch timeout");
          }, ms);
        };
        let timeout = 25000;
        watchdog(timeout);
        ws.onclose = () => {
          if (current()) fail(Error("WebSocket closed"));
        };
        ws.onerror = () => {};
        ws.onmessage = async ({ data }) => {
          if (!current()) return;
          try {
            const { metadata: m, payload: p } = JSON.parse(data);
            watchdog(timeout);
            if (seen.has(m.message_id)) return;
            seen.add(m.message_id);
            if (seen.size > 2000) seen.delete(seen.values().next().value);
            if (m.message_type === "session_reconnect") {
              let u = new URL(p.session.reconnect_url);
              if (u.protocol === "wss:" && u.hostname.endsWith(".twitch.tv")) {
                socket(u.href, true);
                ws.close();
              }
              return;
            }
            if (m.message_type === "session_welcome") {
              timeout = (p.session.keepalive_timeout_seconds + 7) * 1000;
              watchdog(timeout);
              if (migrate) return;
              let topics = [["channel.chat.message", { user_id: id }]];
              if (config.follows)
                topics.push(["channel.follow", { moderator_user_id: id }, "2"]);
              if (config.subs)
                topics.push(
                  ["channel.subscribe"],
                  ["channel.subscription.gift"],
                  ["channel.subscription.message"],
                );
              if (config.bits) topics.push(["channel.cheer"]);
              if (config.rewards || config.manage)
                topics.push([
                  "channel.channel_points_custom_reward_redemption.add",
                ]);
              topics.push(["channel.raid", { to_broadcaster_user_id: id }]);
              let errors = [];
              for (let [type, extra, version = "1"] of topics) {
                if (!current()) return;
                try {
                  await helix("eventsub/subscriptions", {
                    type,
                    version,
                    condition:
                      type === "channel.raid"
                        ? extra
                        : { broadcaster_user_id: id, ...extra },
                    transport: {
                      method: "websocket",
                      session_id: p.session.id,
                    },
                  });
                } catch (e) {
                  if (type === "channel.chat.message") throw e;
                  errors.push(type + ": " + e.message);
                }
              }
              state(errors.length ? errors.join("; ") : "online");
              return;
            }
            if (m.message_type === "revocation")
              return state(p.subscription.type + " · " + p.subscription.status);
            if (m.message_type !== "notification") return;
            let e = p.event;
            if (m.subscription_type === "channel.chat.message")
              return push({
                source: "Twitch",
                type: "chat",
                name: e.chatter_user_name,
                text: e.message.text,
                color: e.color,
                roles: e.badges.map((b) => b.set_id),
                highlight: e.message_type === "channel_points_highlighted",
              });
            let type = {
              "channel.follow": "follow",
              "channel.subscribe": "subscribe",
              "channel.subscription.gift": "gift",
              "channel.subscription.message": "subscribe",
              "channel.cheer": "cheer",
              "channel.raid": "raid",
              "channel.channel_points_custom_reward_redemption.add": "reward",
            }[m.subscription_type];
            if (type)
              push({
                source: "Twitch",
                type,
                name:
                  e.user_name || e.from_broadcaster_user_name || "Anonymous",
                reward: e.reward?.id,
                text:
                  type === "reward"
                    ? e.user_input || e.reward.title
                    : type === "cheer"
                      ? e.bits + " bits · " + e.message
                      : e.message?.text || e.total || e.viewers || e.tier || "",
              });
          } catch (e) {
            if (current()) fail(e);
          }
        };
      }
      socket("wss://eventsub.wss.twitch.tv/ws");
    }
    // Пагинация YouTube: соблюдаем pollingIntervalMillis, пропускаем накопленные до подключения сообщения первой страницы.
    async function youtube() {
      const get = async (path) =>
        json("https://www.googleapis.com/youtube/v3/" + path, {
          headers: { Authorization: "Bearer " + (await c.token("yt")) },
        });
      let id = videoId(c.cfg().video);
      if (!id) throw Object.assign(Error("Video ID"), { status: 400 });
      let chat = (await get("videos?part=liveStreamingDetails&id=" + id))
        .items[0]?.liveStreamingDetails?.activeLiveChatId;
      if (!chat) throw Error("No active live chat");
      let cursor = "",
        first = true;
      async function poll() {
        let r = await get(
          "liveChat/messages?part=snippet,authorDetails&liveChatId=" +
            encodeURIComponent(chat) +
            "&pageToken=" +
            encodeURIComponent(cursor),
        );
        if (!first)
          for (let { snippet: t, authorDetails: u = {} } of r.items || []) {
            const type =
              {
                textMessageEvent: "chat",
                superChatEvent: "donation",
                superStickerEvent: "donation",
                newSponsorEvent: "subscribe",
                memberMilestoneChatEvent: "subscribe",
                membershipGiftingEvent: "gift",
                giftMembershipReceivedEvent: "gift",
              }[t.type] || "other";
            push({
              type,
              source: "YouTube",
              name: u.displayName,
              text: t.displayMessage || t.type,
              highlight: type === "donation",
              roles: [
                u.isChatModerator && "moderator",
                u.isChatOwner && "broadcaster",
                u.isChatSponsor && "subscriber",
              ].filter(Boolean),
            });
          }
        first = false;
        cursor = r.nextPageToken;
        state("online");
        if (!cursor || r.offlineAt) return state("offline");
        later(poll, Math.max(3000, r.pollingIntervalMillis || 5000));
      }
      await poll();
    }
    async function donation() {
      let seen = new Set(),
        first = true;
      async function poll() {
        let r = await json(
          "https://www.donationalerts.com/api/v1/alerts/donations",
          { headers: { Authorization: "Bearer " + (await c.token("da")) } },
        );
        let list = r.data || [];
        for (const d of list.reverse()) {
          if (!first && !seen.has(d.id))
            push({
              source: "DonationAlerts",
              type: "donation",
              name: d.username,
              text: d.amount + " " + d.currency + " · " + (d.message || ""),
            });
          seen.add(d.id);
        }
        if (seen.size > 2000) seen = new Set(list.map((d) => d.id));
        first = false;
        state("online");
        later(poll, 15000);
      }
      await poll();
    }
    later({ tw: twitch, yt: youtube, da: donation }[s], 0);
  }
  return { start, stop, reward, id: () => broadcaster };
}
module.exports = { services };
