import { contextBridge, ipcRenderer } from "electron";

if (window.location.protocol === "file:") {
  contextBridge.exposeInMainWorld("toolsCenterDesktop", Object.freeze({
    getConfig: () => ipcRenderer.invoke("desktop:get-config"),
    connect: serverUrl => ipcRenderer.invoke("desktop:connect", serverUrl),
    forgetServer: () => ipcRenderer.invoke("desktop:forget-server"),
    onConnectionMessage: callback => {
      if (typeof callback !== "function") return () => {};
      const listener = (_event, message) => callback(String(message || ""));
      ipcRenderer.on("desktop:connection-message", listener);
      return () => ipcRenderer.removeListener("desktop:connection-message", listener);
    }
  }));
}
