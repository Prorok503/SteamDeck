const { contextBridge, ipcRenderer } = require("electron");
if (process.isMainFrame)
  contextBridge.exposeInMainWorld("control", {
    ended: (id) => ipcRenderer.send("ended", id),
  });
