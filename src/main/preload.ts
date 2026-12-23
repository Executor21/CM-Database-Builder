import { contextBridge, ipcRenderer, webUtils } from "electron";

// drag & drop of a file onto the window: the path is read here (a File object cannot be handed over to the page)
let dropCb: ((p: string) => void) | null = null;
window.addEventListener("dragover", e => { e.preventDefault(); });
window.addEventListener("drop", e => {
  e.preventDefault();
  const f = e.dataTransfer?.files?.[0];
  if (!f) return;
  try { const p = webUtils.getPathForFile(f); if (p && dropCb) dropCb(p); } catch { /* ignore */ }
});

contextBridge.exposeInMainWorld("cm", {
  pickFolder: (title: string, defaultPath?: string) => ipcRenderer.invoke("dialog:folder", title, defaultPath),
  pickOpen: (title: string, filters: { name: string; extensions: string[] }[]) => ipcRenderer.invoke("dialog:open", title, filters),
  pickSave: (title: string, defaultPath: string, filters: { name: string; extensions: string[] }[]) => ipcRenderer.invoke("dialog:save", title, defaultPath, filters),
  call: (fn: string, ...args: unknown[]) => ipcRenderer.invoke("core:call", fn, args),
  show: (p: string) => ipcRenderer.invoke("shell:show", p),
  url: (u: string) => ipcRenderer.invoke("shell:url", u),
  open: (p: string) => ipcRenderer.invoke("shell:open", p),
  onProgress: (fn: (p: { stage: string; done: number; total: number }) => void) => { ipcRenderer.removeAllListeners("core:progress"); ipcRenderer.on("core:progress", (_e, p) => fn(p)); },
  onDrop: (fn: (p: string) => void) => { dropCb = fn; },
  initialDir: () => ipcRenderer.invoke("app:initialDir"),
  version: () => ipcRenderer.invoke("app:version"),
  menuState: (st: { lang: string; theme: string }) => ipcRenderer.send("menu:state", st),
  onMenu: (fn: (action: string) => void) => { ipcRenderer.removeAllListeners("menu"); ipcRenderer.on("menu", (_e, a) => fn(a)); },
  onAsk: (fn: (q: any) => void) => { ipcRenderer.removeAllListeners("ask"); ipcRenderer.on("ask", (_e, q) => fn(q)); },
  answer: (id: number, r: number) => ipcRenderer.send("ask:answer:" + id, r),
});
