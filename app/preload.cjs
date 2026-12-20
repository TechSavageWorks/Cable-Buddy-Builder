'use strict';
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('CableBuddyDesktop', Object.freeze({
  appInfo: () => ipcRenderer.invoke('cbb:app-info'),
  loadSettings: () => ipcRenderer.invoke('cbb:load-settings'),
  saveSettings: value => ipcRenderer.invoke('cbb:save-settings', value),
  saveFile: (name, bytes, lastFolder) => ipcRenderer.invoke('cbb:save-file', { name: String(name), bytes, lastFolder }),
  saveFiles: (files, folderName, lastFolder) => ipcRenderer.invoke('cbb:save-files', { files: Array.from(files || [], f => ({ name: String(f.name), bytes: f.bytes })), folderName: String(folderName || ''), lastFolder }),
  showFile: file => ipcRenderer.invoke('cbb:show-file', String(file)),
  openFile: file => ipcRenderer.invoke('cbb:open-file', String(file)),
  openInBambu: (name, bytes) => ipcRenderer.invoke('cbb:open-in-bambu', { name: String(name), bytes }),
  findBambu: () => ipcRenderer.invoke('cbb:find-bambu'),
  openSettingsFolder: () => ipcRenderer.invoke('cbb:open-settings-folder'),
  getUpdateStatus: () => ipcRenderer.invoke('cbb:get-update-status'),
  checkUpdate: () => ipcRenderer.invoke('cbb:check-update'),
  downloadUpdate: () => ipcRenderer.invoke('cbb:download-update'),
  installUpdate: () => ipcRenderer.invoke('cbb:install-update'),
  openReleaseInfo: url => ipcRenderer.invoke('cbb:open-release', url),
  onUpdateStatus(callback) {
    if (typeof callback !== 'function') throw new TypeError('A callback is required.');
    const fn = (_e, s) => callback(s);
    ipcRenderer.on('cbb:update-status', fn);
    return () => ipcRenderer.removeListener('cbb:update-status', fn);
  },
}));
