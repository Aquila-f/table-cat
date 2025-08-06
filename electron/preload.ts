import { contextBridge, ipcRenderer } from 'electron'
import type { AppAPI } from '../src/types/api'

/**
 * Secure Preload Script
 *
 * This script runs in the renderer process but has access to Node.js APIs.
 * It creates a secure bridge between the main and renderer processes using contextBridge.
 *
 * Security principles:
 * - No raw ipcRenderer exposure
 * - Typed, versioned API contract
 * - Channel validation for all IPC calls
 */

// Allowed IPC channels - whitelist approach
const ALLOWED_CHANNELS = {
  // File system
  'fs:readFile': true,
  'fs:writeFile': true,
  'fs:exists': true,
  'fs:mkdir': true,
  'fs:readdir': true,
  'fs:stat': true,
  'fs:delete': true,

  // System
  'system:getPlatform': true,
  'system:getVersion': true,
  'system:getAppPath': true,
  'system:getUserDataPath': true,

  // Window
  'window:minimize': true,
  'window:maximize': true,
  'window:unmaximize': true,
  'window:close': true,
  'window:isMaximized': true,
  'window:setTitle': true,

  // Logging
  'log:info': true,
  'log:warn': true,
  'log:error': true,
  'log:debug': true,

  // Features
  'features:isEnabled': true,
  'features:getAllFlags': true,

  // Vault management
  'vault:createVault': true,
  'vault:openVault': true,
  'vault:closeVault': true,
  'vault:switchVault': true,
  'vault:getCurrentVault': true,
  'vault:getVaultList': true,
  'vault:getMRUVaults': true,

  // Vault file operations
  'vault:readVaultFile': true,
  'vault:writeVaultFile': true,
  'vault:deleteVaultFile': true,
  'vault:moveVaultFile': true,
  'vault:copyVaultFile': true,
  'vault:createVaultDirectory': true,
  'vault:getVaultDirectory': true,

  // Attachments
  'vault:saveAttachment': true,
  'vault:getAttachment': true,
  'vault:deleteAttachment': true,

  // Trash
  'vault:getTrashItems': true,
  'vault:restoreFromTrash': true,
  'vault:emptyTrash': true,

  // Search
  'vault:searchVault': true,
} as const

type AllowedChannel = keyof typeof ALLOWED_CHANNELS

// Secure invoke wrapper with channel validation
function secureInvoke<T = unknown>(channel: AllowedChannel, ...args: unknown[]): Promise<T> {
  if (!ALLOWED_CHANNELS[channel]) {
    throw new Error(`Unauthorized IPC channel: ${channel}`)
  }
  return ipcRenderer.invoke(channel, ...args)
}

// Create the secure API implementation
const api: AppAPI = {
  version: 1,

  fs: {
    readFile: (path: string) => secureInvoke('fs:readFile', path),
    writeFile: (path: string, content: string) => secureInvoke('fs:writeFile', path, content),
    exists: (path: string) => secureInvoke('fs:exists', path),
    mkdir: (path: string) => secureInvoke('fs:mkdir', path),
    readdir: (path: string) => secureInvoke('fs:readdir', path),
    stat: (path: string) => secureInvoke('fs:stat', path),
    delete: (path: string) => secureInvoke('fs:delete', path),
  },

  system: {
    getPlatform: () => secureInvoke('system:getPlatform'),
    getVersion: () => secureInvoke('system:getVersion'),
    getAppPath: () => secureInvoke('system:getAppPath'),
    getUserDataPath: () => secureInvoke('system:getUserDataPath'),
  },

  window: {
    minimize: () => secureInvoke('window:minimize'),
    maximize: () => secureInvoke('window:maximize'),
    unmaximize: () => secureInvoke('window:unmaximize'),
    close: () => secureInvoke('window:close'),
    isMaximized: () => secureInvoke('window:isMaximized'),
    setTitle: (title: string) => secureInvoke('window:setTitle', title),
  },

  log: {
    info: (message: string, meta?: Record<string, unknown>) =>
      secureInvoke('log:info', message, meta),
    warn: (message: string, meta?: Record<string, unknown>) =>
      secureInvoke('log:warn', message, meta),
    error: (message: string, error?: Error, meta?: Record<string, unknown>) =>
      secureInvoke('log:error', message, error?.message, error?.stack, meta),
    debug: (message: string, meta?: Record<string, unknown>) =>
      secureInvoke('log:debug', message, meta),
  },

  features: {
    isEnabled: (flag: string) => secureInvoke('features:isEnabled', flag),
    getAllFlags: () => secureInvoke('features:getAllFlags'),
  },

  vault: {
    // Vault lifecycle
    createVault: (options) => secureInvoke('vault:createVault', options),
    openVault: (path: string) => secureInvoke('vault:openVault', path),
    closeVault: () => secureInvoke('vault:closeVault'),
    switchVault: (vaultId: string) => secureInvoke('vault:switchVault', vaultId),

    // Vault information
    getCurrentVault: () => secureInvoke('vault:getCurrentVault'),
    getVaultList: () => secureInvoke('vault:getVaultList'),
    getMRUVaults: () => secureInvoke('vault:getMRUVaults'),

    // File operations (vault-relative paths)
    readVaultFile: (path: string) => secureInvoke('vault:readVaultFile', path),
    writeVaultFile: (path: string, content: string, options?) =>
      secureInvoke('vault:writeVaultFile', path, content, options),
    deleteVaultFile: (path: string, permanent?: boolean) =>
      secureInvoke('vault:deleteVaultFile', path, permanent),
    moveVaultFile: (fromPath: string, toPath: string) =>
      secureInvoke('vault:moveVaultFile', fromPath, toPath),
    copyVaultFile: (fromPath: string, toPath: string) =>
      secureInvoke('vault:copyVaultFile', fromPath, toPath),

    // Directory operations
    createVaultDirectory: (path: string) => secureInvoke('vault:createVaultDirectory', path),
    getVaultDirectory: (path?: string) => secureInvoke('vault:getVaultDirectory', path),

    // Attachment handling
    saveAttachment: (fileName: string, data: ArrayBuffer) =>
      secureInvoke('vault:saveAttachment', fileName, data),
    getAttachment: (attachmentId: string) => secureInvoke('vault:getAttachment', attachmentId),
    deleteAttachment: (attachmentId: string) => secureInvoke('vault:deleteAttachment', attachmentId),

    // Trash operations
    getTrashItems: () => secureInvoke('vault:getTrashItems'),
    restoreFromTrash: (trashItemId: string) => secureInvoke('vault:restoreFromTrash', trashItemId),
    emptyTrash: () => secureInvoke('vault:emptyTrash'),

    // Search
    searchVault: (options) => secureInvoke('vault:searchVault', options),

    // File watching events (placeholder - would need event subscription system)
    onFileEvent: (_callback) => {
      // This would need a proper event subscription mechanism
      // For now, return a no-op cleanup function
      return () => {}
    },
  },
}

// Expose the secure API to the renderer process
contextBridge.exposeInMainWorld('app', api)
