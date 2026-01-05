/**
 * SolHunter Desktop - Preload Script
 * Exposes safe APIs to the renderer process
 */

const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('solhunter', {
  // Settings
  getSettings: () => ipcRenderer.invoke('get-settings'),
  saveSettings: (settings) => ipcRenderer.invoke('save-settings', settings),

  // Candidates
  getCandidates: () => ipcRenderer.invoke('get-candidates'),
  addCandidate: (candidate) => ipcRenderer.invoke('add-candidate', candidate),

  // Watchlist
  getWatchlist: () => ipcRenderer.invoke('get-watchlist'),

  // Scanner control
  startScanner: () => ipcRenderer.invoke('start-scanner'),
  stopScanner: () => ipcRenderer.invoke('stop-scanner'),

  // External links
  openExternal: (url) => ipcRenderer.invoke('open-external', url),

  // Listen for scanner events
  onCandidate: (callback) => {
    ipcRenderer.on('new-candidate', (event, data) => callback(data));
  },
  onStatus: (callback) => {
    ipcRenderer.on('scanner-status', (event, data) => callback(data));
  },
  onPumpToken: (callback) => {
    ipcRenderer.on('pump-token', (event, data) => callback(data));
  },
  onVolumeSpike: (callback) => {
    ipcRenderer.on('volume-spike', (event, data) => callback(data));
  }
});
