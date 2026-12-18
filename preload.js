// Маленький мост из изолированного окна в main.js. Нет прямого доступа к Node.js.
const { contextBridge, ipcRenderer } = require("electron");
contextBridge.exposeInMainWorld("desk", {
  call: (...args) => ipcRenderer.invoke("action", ...args),
  listen: (f) => ipcRenderer.on("signal", (_, data) => f(data)),
});
