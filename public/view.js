const draw = feed(
  document.querySelector("#feed"),
  location.pathname.split("/").pop(),
);
// EventSource автоматически восстанавливает соединение.
new EventSource("feed").onmessage = (e) => draw(JSON.parse(e.data));
