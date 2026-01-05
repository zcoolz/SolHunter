/**
 * SolHunter Desktop - Electron Main Process
 * Handles window management and backend scanner
 */

const { app, BrowserWindow, ipcMain } = require('electron');
const path = require('path');
const Store = require('electron-store');

// Import scanner modules from parent (we'll copy them or reference them)
const store = new Store();

let mainWindow;
let scanner = null;

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1400,
    height: 900,
    minWidth: 1000,
    minHeight: 700,
    title: 'SolHunter',
    backgroundColor: '#0a0a0a',
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
      preload: path.join(__dirname, 'preload.js')
    }
  });

  // In development, load from React dev server
  // In production, load from build folder
  const isDev = process.env.NODE_ENV === 'development' || !app.isPackaged;

  if (isDev) {
    mainWindow.loadURL('http://localhost:3000');
    mainWindow.webContents.openDevTools();
  } else {
    mainWindow.loadFile(path.join(__dirname, 'build', 'index.html'));
  }

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

app.whenReady().then(createWindow);

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});

app.on('activate', () => {
  if (BrowserWindow.getAllWindows().length === 0) {
    createWindow();
  }
});

// IPC Handlers for communication with React frontend

// Get saved settings
ipcMain.handle('get-settings', () => {
  return store.get('settings', {
    filters: {
      requireTwitter: true,
      requireTelegram: true,
      requireWebsite: false,
      minLiquidity: 1000,
      requireMintRevoked: true,
      requireFreezeRevoked: true,
      maxRiskScore: 50,
      maxTop10HolderPct: 50,
      maxAgeMs: 1800000
    },
    wallets: [],
    birdeyeApiKey: ''
  });
});

// Save settings
ipcMain.handle('save-settings', (event, settings) => {
  store.set('settings', settings);
  return true;
});

// Get candidates
ipcMain.handle('get-candidates', () => {
  return store.get('candidates', []);
});

// Add candidate
ipcMain.handle('add-candidate', (event, candidate) => {
  const candidates = store.get('candidates', []);
  candidates.unshift(candidate);
  store.set('candidates', candidates.slice(0, 100)); // Keep last 100
  return true;
});

// Get watchlist
ipcMain.handle('get-watchlist', () => {
  return store.get('watchlist', []);
});

// Scanner control
ipcMain.handle('start-scanner', () => {
  // Scanner will be implemented in renderer with websocket
  return { status: 'ok' };
});

ipcMain.handle('stop-scanner', () => {
  return { status: 'ok' };
});

// Open external URL
ipcMain.handle('open-external', (event, url) => {
  require('electron').shell.openExternal(url);
  return true;
});
