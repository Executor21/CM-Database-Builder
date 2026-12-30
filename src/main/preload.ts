import { contextBridge, ipcRenderer, webUtils } from "electron";

// drag & drop of a file onto the window: the path is read here (a File object cannot be handed over to the page)
let dropCb: ((p: string) => void) | null = null;
window.addEventListener("dragover", e => { e.preventDefault(); });
window.addEventListener("drop", e => {
  e.preventDefault();
  const f = e.dataTransfer?.files?.[0];
  if (!f) return;
  // Electron 22 (the Windows 7 exe) has no webUtils
  try { const p = webUtils ? webUtils.getPathForFile(f) : (f as any).path; if (p && dropCb) dropCb(p); } catch { /* ignore */ }
});

contextBridge.exposeInMainWorld("cm", {
  pickFolder: (title: string, defaultPath?: string) => ipcRenderer.invoke("dialog:folder", title, defaultPath),
  pickOpen: (title: string, filters: { name: string; extensions: string[] }[]) => ipcRenderer.invoke("dialog:open", title, filters),
  pickSave: (title: string, defaultPath: string, filters: { name: string; extensions: string[] }[]) => ipcRenderer.invoke("dialog:save", title, defaultPath, filters),
  /** label: what the change is about, for the list of changes and Undo */
  call: (label: string, fn: string, ...args: unknown[]) => ipcRenderer.invoke("core:call", fn, args, label),
  show: (p: string) => ipcRenderer.invoke("shell:show", p),
  url: (u: string) => ipcRenderer.invoke("shell:url", u),
  open: (p: string) => ipcRenderer.invoke("shell:open", p),
  onProgress: (fn: (p: { stage: string; done: number; total: number }) => void) => { ipcRenderer.removeAllListeners("core:progress"); ipcRenderer.on("core:progress", (_e, p) => fn(p)); },
  onDrop: (fn: (p: string) => void) => { dropCb = fn; },
  initialDir: () => ipcRenderer.invoke("app:initialDir"),
  version: () => ipcRenderer.invoke("app:version"),
  menuState: (st: { lang: string; recent: string[]; undo: string; redo: string; tips: boolean; theme: string }) => ipcRenderer.send("menu:state", st),
  setTheme: (t: string) => ipcRenderer.send("theme", t),
  onMenu: (fn: (action: string) => void) => { ipcRenderer.removeAllListeners("menu"); ipcRenderer.on("menu", (_e, a) => fn(a)); },
  onClosing: (fn: (writing: boolean) => void) => { ipcRenderer.removeAllListeners("closing"); ipcRenderer.on("closing", (_e, w) => fn(w)); },
  /** stops the work in progress; the database goes back to how it was */
  cancel: () => ipcRenderer.invoke("core:cancel"),
  draftsFolder: () => ipcRenderer.invoke("app:drafts"),
  closeAnswer: (yes: boolean) => ipcRenderer.send("close:answer", yes),
});
