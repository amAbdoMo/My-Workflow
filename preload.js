"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const electron_1 = require("electron");
electron_1.contextBridge.exposeInMainWorld("wizardStorage", {
    readProjectNotes: () => electron_1.ipcRenderer.invoke("wizard-project-notes:read"),
    writeProjectNotes: (notes) => electron_1.ipcRenderer.invoke("wizard-project-notes:write", notes),
});
electron_1.contextBridge.exposeInMainWorld("wizardApp", {
    privatePlugins: () => electron_1.ipcRenderer.invoke("wizard-github:private-plugins"),
    backup: (data) => electron_1.ipcRenderer.invoke("wizard-app:backup", data),
    restore: () => electron_1.ipcRenderer.invoke("wizard-app:restore"),
    notify: (payload) => electron_1.ipcRenderer.invoke("wizard-app:notify", payload),
});
electron_1.contextBridge.exposeInMainWorld("wizardImap", {
    testConnection: (account) => electron_1.ipcRenderer.invoke("wizard-imap:test", account),
    startMigration: (payload) => electron_1.ipcRenderer.invoke("wizard-imap:start", payload),
    exportBackup: (payload) => electron_1.ipcRenderer.invoke("wizard-imap:export-backup", payload),
    chooseBackup: () => electron_1.ipcRenderer.invoke("wizard-imap:choose-backup"),
    importBackup: (payload) => electron_1.ipcRenderer.invoke("wizard-imap:import-backup", payload),
    pauseMigration: () => electron_1.ipcRenderer.send("wizard-imap:pause"),
    resumeMigration: () => electron_1.ipcRenderer.send("wizard-imap:resume"),
    cancelMigration: () => electron_1.ipcRenderer.send("wizard-imap:cancel"),
    onProgress: (callback) => {
        const listener = (_event, update) => callback(update);
        electron_1.ipcRenderer.on("wizard-imap:progress", listener);
        return () => electron_1.ipcRenderer.removeListener("wizard-imap:progress", listener);
    },
});
