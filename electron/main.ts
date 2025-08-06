import { app, BrowserWindow, shell } from 'electron'
import { fileURLToPath } from 'node:url'
import path from 'node:path'
import { createLogger, setupGlobalErrorHandlers } from './services/logger'
import { initializeFeatureFlags, getFeatureFlag } from './services/feature-flags'
import { registerIpcHandlers, unregisterIpcHandlers } from './services/ipc-handlers'
import { vaultManager } from './services/vault-manager'

// const require = createRequire(import.meta.url) // Commented out as not used
const __dirname = path.dirname(fileURLToPath(import.meta.url))

// Initialize logging and error handling
const logger = createLogger('main')
setupGlobalErrorHandlers()

// The built directory structure
//
// ├─┬─┬ dist
// │ │ └── index.html
// │ │
// │ ├─┬ dist-electron
// │ │ ├── main.js
// │ │ └── preload.mjs
// │
process.env.APP_ROOT = path.join(__dirname, '..')

// 🚧 Use ['ENV_NAME'] avoid vite:define plugin - Vite@2.x
export const VITE_DEV_SERVER_URL = process.env['VITE_DEV_SERVER_URL']
export const MAIN_DIST = path.join(process.env.APP_ROOT, 'dist-electron')
export const RENDERER_DIST = path.join(process.env.APP_ROOT, 'dist')

process.env.VITE_PUBLIC = VITE_DEV_SERVER_URL
  ? path.join(process.env.APP_ROOT, 'public')
  : RENDERER_DIST

let win: BrowserWindow | null = null

// Single instance lock
const gotTheLock = app.requestSingleInstanceLock()

if (!gotTheLock) {
  logger.info('Another instance is already running, quitting')
  app.quit()
} else {
  app.on('second-instance', () => {
    // Someone tried to run a second instance, focus our window instead
    if (win) {
      if (win.isMinimized()) {
        win.restore()
      }
      win.focus()
    }
  })
}

async function createWindow() {
  logger.info('Creating main window')

  win = new BrowserWindow({
    width: 1200,
    height: 800,
    minWidth: 800,
    minHeight: 600,
    icon: path.join(process.env.VITE_PUBLIC, 'electron-vite.svg'),
    show: false, // Don't show until ready
    titleBarStyle: process.platform === 'darwin' ? 'hiddenInset' : 'default',
    webPreferences: {
      // Security settings
      contextIsolation: true,
      nodeIntegration: false,
      nodeIntegrationInWorker: false,
      nodeIntegrationInSubFrames: false,
      // enableRemoteModule: false, // Deprecated in newer Electron versions
      allowRunningInsecureContent: false,
      experimentalFeatures: false,
      webSecurity: true,

      // Preload script
      preload: path.join(__dirname, 'preload.mjs'),

      // Content Security Policy
      additionalArguments: ['--disable-features=VizDisplayCompositor'],
    },
  })

  // Security: Prevent new window creation
  win.webContents.setWindowOpenHandler(({ url }) => {
    // Open external links in the default browser
    shell.openExternal(url)
    return { action: 'deny' }
  })

  // Security: Prevent navigation to external URLs
  win.webContents.on('will-navigate', (event, navigationUrl) => {
    const parsedUrl = new URL(navigationUrl)

    // Allow navigation to dev server or local files
    if (VITE_DEV_SERVER_URL && navigationUrl.startsWith(VITE_DEV_SERVER_URL)) {
      return
    }

    if (parsedUrl.protocol === 'file:') {
      return
    }

    // Block all other navigation
    event.preventDefault()
    logger.warn('Blocked navigation attempt', { url: navigationUrl })
  })

  // Show window when ready
  win.once('ready-to-show', () => {
    win?.show()

    // Open DevTools in development
    if (getFeatureFlag('dev-tools')) {
      win?.webContents.openDevTools()
    }

    logger.info('Main window shown')
  })

  // Window event logging
  win.on('closed', () => {
    logger.info('Main window closed')
    win = null
  })

  // Set Content Security Policy
  if (!VITE_DEV_SERVER_URL) {
    win.webContents.session.webRequest.onHeadersReceived((details, callback) => {
      callback({
        responseHeaders: {
          ...details.responseHeaders,
          'Content-Security-Policy': [
            "default-src 'self'; " +
              "script-src 'self' 'unsafe-inline'; " +
              "style-src 'self' 'unsafe-inline'; " +
              "img-src 'self' data: https:; " +
              "font-src 'self' data:; " +
              "connect-src 'self'; " +
              "object-src 'none'; " +
              "base-uri 'self'; " +
              "form-action 'self';",
          ],
        },
      })
    })
  }

  // Load the application
  try {
    if (VITE_DEV_SERVER_URL) {
      await win.loadURL(VITE_DEV_SERVER_URL)
      logger.info('Loaded development server', { url: VITE_DEV_SERVER_URL })
    } else {
      await win.loadFile(path.join(RENDERER_DIST, 'index.html'))
      logger.info('Loaded production build')
    }
  } catch (error) {
    logger.error('Failed to load application', error as Error)
  }
}

// Quit when all windows are closed, except on macOS. There, it's common
// for applications and their menu bar to stay active until the user quits
// explicitly with Cmd + Q.
app.on('window-all-closed', () => {
  logger.info('All windows closed')
  if (process.platform !== 'darwin') {
    app.quit()
  }
})

app.on('activate', async () => {
  // On OS X it's common to re-create a window in the app when the
  // dock icon is clicked and there are no other windows open.
  if (BrowserWindow.getAllWindows().length === 0) {
    await createWindow()
  }
})

// App initialization
async function initializeApp(): Promise<void> {
  try {
    logger.info('Initializing application', {
      version: app.getVersion(),
      platform: process.platform,
      arch: process.arch,
      nodeVersion: process.version,
    })

    // Initialize services
    await initializeFeatureFlags()
    await vaultManager.initialize()

    // Register IPC handlers
    registerIpcHandlers()

    // Create main window
    await createWindow()

    logger.info('Application initialized successfully')
  } catch (error) {
    logger.error('Failed to initialize application', error as Error)
    app.quit()
  }
}

// Security: Prevent new window creation from renderer
app.on('web-contents-created', (_, contents) => {
  contents.setWindowOpenHandler(() => {
    logger.warn('Blocked new window creation attempt')
    return { action: 'deny' }
  })
})

// Cleanup on quit
app.on('before-quit', () => {
  logger.info('Application quitting')
  unregisterIpcHandlers()
})

// Start the application
app.whenReady().then(initializeApp)
