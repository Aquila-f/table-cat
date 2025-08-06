/**
 * IPC Handlers - Main Process
 *
 * This module contains all IPC handlers that respond to secure API calls from the renderer.
 * All filesystem and system operations are handled here with proper security checks.
 */

import { ipcMain, app, BrowserWindow } from 'electron'
import { promises as fs } from 'fs'
import path from 'path'
import { createLogger } from './logger'
import { getFeatureFlag, getAllFeatureFlags } from './feature-flags'
import { vaultManager } from './vault-manager'
import { fileWatcher } from './file-watcher'
import { vaultFileOps } from './vault-file-ops'

const logger = createLogger('ipc-handlers')

/**
 * Security helper to validate file paths
 * Prevents directory traversal attacks
 */
function validatePath(filePath: string): string {
  const normalized = path.normalize(filePath)
  const resolved = path.resolve(normalized)

  // Ensure path is within allowed directories (user data or app data)
  const userDataPath = app.getPath('userData')
  const appPath = app.getAppPath()

  if (!resolved.startsWith(userDataPath) && !resolved.startsWith(appPath)) {
    throw new Error(`Path outside allowed directories: ${resolved}`)
  }

  return resolved
}

/**
 * Register all IPC handlers
 */
export function registerIpcHandlers(): void {
  logger.info('Registering IPC handlers')

  // File System Handlers
  ipcMain.handle('fs:readFile', async (_, filePath: string) => {
    try {
      const validPath = validatePath(filePath)
      const content = await fs.readFile(validPath, 'utf-8')
      logger.debug('File read successfully', { path: validPath })
      return content
    } catch (error) {
      logger.error('Failed to read file', error as Error, { path: filePath })
      throw error
    }
  })

  ipcMain.handle('fs:writeFile', async (_, filePath: string, content: string) => {
    try {
      const validPath = validatePath(filePath)
      await fs.writeFile(validPath, content, 'utf-8')
      logger.debug('File written successfully', { path: validPath, size: content.length })
    } catch (error) {
      logger.error('Failed to write file', error as Error, { path: filePath })
      throw error
    }
  })

  ipcMain.handle('fs:exists', async (_, filePath: string) => {
    try {
      const validPath = validatePath(filePath)
      await fs.access(validPath)
      return true
    } catch {
      return false
    }
  })

  ipcMain.handle('fs:mkdir', async (_, dirPath: string) => {
    try {
      const validPath = validatePath(dirPath)
      await fs.mkdir(validPath, { recursive: true })
      logger.debug('Directory created successfully', { path: validPath })
    } catch (error) {
      logger.error('Failed to create directory', error as Error, { path: dirPath })
      throw error
    }
  })

  ipcMain.handle('fs:readdir', async (_, dirPath: string) => {
    try {
      const validPath = validatePath(dirPath)
      const entries = await fs.readdir(validPath)
      logger.debug('Directory read successfully', { path: validPath, count: entries.length })
      return entries
    } catch (error) {
      logger.error('Failed to read directory', error as Error, { path: dirPath })
      throw error
    }
  })

  ipcMain.handle('fs:stat', async (_, filePath: string) => {
    try {
      const validPath = validatePath(filePath)
      const stats = await fs.stat(validPath)
      return {
        isFile: stats.isFile(),
        isDirectory: stats.isDirectory(),
        size: stats.size,
        mtime: stats.mtime,
      }
    } catch (error) {
      logger.error('Failed to stat file', error as Error, { path: filePath })
      throw error
    }
  })

  ipcMain.handle('fs:delete', async (_, filePath: string) => {
    try {
      const validPath = validatePath(filePath)
      const stats = await fs.stat(validPath)

      if (stats.isDirectory()) {
        await fs.rmdir(validPath, { recursive: true })
      } else {
        await fs.unlink(validPath)
      }

      logger.debug('File/directory deleted successfully', { path: validPath })
    } catch (error) {
      logger.error('Failed to delete file/directory', error as Error, { path: filePath })
      throw error
    }
  })

  // System Handlers
  ipcMain.handle('system:getPlatform', async () => {
    return process.platform
  })

  ipcMain.handle('system:getVersion', async () => {
    return app.getVersion()
  })

  ipcMain.handle('system:getAppPath', async () => {
    return app.getAppPath()
  })

  ipcMain.handle('system:getUserDataPath', async () => {
    return app.getPath('userData')
  })

  // Window Handlers
  ipcMain.handle('window:minimize', async event => {
    const window = BrowserWindow.fromWebContents(event.sender)
    window?.minimize()
  })

  ipcMain.handle('window:maximize', async event => {
    const window = BrowserWindow.fromWebContents(event.sender)
    if (window?.isMaximized()) {
      window.unmaximize()
    } else {
      window?.maximize()
    }
  })

  ipcMain.handle('window:unmaximize', async event => {
    const window = BrowserWindow.fromWebContents(event.sender)
    window?.unmaximize()
  })

  ipcMain.handle('window:close', async event => {
    const window = BrowserWindow.fromWebContents(event.sender)
    window?.close()
  })

  ipcMain.handle('window:isMaximized', async event => {
    const window = BrowserWindow.fromWebContents(event.sender)
    return window?.isMaximized() ?? false
  })

  ipcMain.handle('window:setTitle', async (event, title: string) => {
    const window = BrowserWindow.fromWebContents(event.sender)
    window?.setTitle(title)
  })

  // Logging Handlers
  ipcMain.handle('log:info', async (_, message: string, meta?: Record<string, unknown>) => {
    logger.info(message, meta)
  })

  ipcMain.handle('log:warn', async (_, message: string, meta?: Record<string, unknown>) => {
    logger.warn(message, meta)
  })

  ipcMain.handle(
    'log:error',
    async (
      _,
      message: string,
      errorMessage?: string,
      stack?: string,
      meta?: Record<string, unknown>
    ) => {
      const error = errorMessage ? new Error(errorMessage) : undefined
      if (error && stack) {
        error.stack = stack
      }
      logger.error(message, error, meta)
    }
  )

  ipcMain.handle('log:debug', async (_, message: string, meta?: Record<string, unknown>) => {
    logger.debug(message, meta)
  })

  // Feature Flag Handlers
  ipcMain.handle('features:isEnabled', async (_, flag: string) => {
    return getFeatureFlag(flag)
  })

  ipcMain.handle('features:getAllFlags', async () => {
    return getAllFeatureFlags()
  })

  // Vault Management Handlers
  ipcMain.handle('vault:createVault', async (_, options) => {
    try {
      return await vaultManager.createVault(options)
    } catch (error) {
      logger.error('Failed to create vault', error as Error, { options })
      return { success: false, error: (error as Error).message }
    }
  })

  ipcMain.handle('vault:openVault', async (_, vaultPath: string) => {
    try {
      const result = await vaultManager.openVault(vaultPath)
      
      // Start file watching if vault opened successfully
      if (result.success && result.vault) {
        await fileWatcher.startWatching(result.vault)
      }
      
      return result
    } catch (error) {
      logger.error('Failed to open vault', error as Error, { vaultPath })
      return { success: false, error: (error as Error).message }
    }
  })

  ipcMain.handle('vault:closeVault', async () => {
    try {
      await fileWatcher.stopWatching()
      await vaultManager.closeVault()
    } catch (error) {
      logger.error('Failed to close vault', error as Error)
      throw error
    }
  })

  ipcMain.handle('vault:switchVault', async (_, vaultId: string) => {
    try {
      const result = await vaultManager.switchVault(vaultId)
      
      // Update file watching
      if (result.success && result.vault) {
        await fileWatcher.startWatching(result.vault)
      } else {
        await fileWatcher.stopWatching()
      }
      
      return result
    } catch (error) {
      logger.error('Failed to switch vault', error as Error, { vaultId })
      return { success: false, error: (error as Error).message }
    }
  })

  ipcMain.handle('vault:getCurrentVault', async () => {
    return vaultManager.getCurrentVault()
  })

  ipcMain.handle('vault:getVaultList', async () => {
    return vaultManager.getVaultList()
  })

  ipcMain.handle('vault:getMRUVaults', async () => {
    return vaultManager.getMRUVaults()
  })

  // Vault File Operations Handlers
  ipcMain.handle('vault:readVaultFile', async (_, vaultPath: string) => {
    try {
      return await vaultFileOps.readVaultFile(vaultPath)
    } catch (error) {
      logger.error('Failed to read vault file', error as Error, { vaultPath })
      throw error
    }
  })

  ipcMain.handle('vault:writeVaultFile', async (_, vaultPath: string, content: string, options) => {
    try {
      await vaultFileOps.writeVaultFile(vaultPath, content, options)
    } catch (error) {
      logger.error('Failed to write vault file', error as Error, { vaultPath })
      throw error
    }
  })

  ipcMain.handle('vault:deleteVaultFile', async (_, vaultPath: string, permanent = false) => {
    try {
      await vaultFileOps.deleteVaultFile(vaultPath, permanent)
    } catch (error) {
      logger.error('Failed to delete vault file', error as Error, { vaultPath, permanent })
      throw error
    }
  })

  ipcMain.handle('vault:moveVaultFile', async (_, fromPath: string, toPath: string) => {
    try {
      await vaultFileOps.moveVaultFile(fromPath, toPath)
    } catch (error) {
      logger.error('Failed to move vault file', error as Error, { fromPath, toPath })
      throw error
    }
  })

  ipcMain.handle('vault:copyVaultFile', async (_, fromPath: string, toPath: string) => {
    try {
      await vaultFileOps.copyVaultFile(fromPath, toPath)
    } catch (error) {
      logger.error('Failed to copy vault file', error as Error, { fromPath, toPath })
      throw error
    }
  })

  ipcMain.handle('vault:createVaultDirectory', async (_, vaultPath: string) => {
    try {
      await vaultFileOps.createVaultDirectory(vaultPath)
    } catch (error) {
      logger.error('Failed to create vault directory', error as Error, { vaultPath })
      throw error
    }
  })

  ipcMain.handle('vault:getVaultDirectory', async (_, vaultPath?: string) => {
    try {
      return await vaultFileOps.getVaultDirectory(vaultPath)
    } catch (error) {
      logger.error('Failed to get vault directory', error as Error, { vaultPath })
      throw error
    }
  })

  // Attachment Handlers
  ipcMain.handle('vault:saveAttachment', async (_, fileName: string, data: ArrayBuffer) => {
    try {
      return await vaultFileOps.saveAttachment(fileName, data)
    } catch (error) {
      logger.error('Failed to save attachment', error as Error, { fileName })
      throw error
    }
  })

  ipcMain.handle('vault:getAttachment', async (_, attachmentId: string) => {
    try {
      // This would require an attachment index - placeholder for now
      return null
    } catch (error) {
      logger.error('Failed to get attachment', error as Error, { attachmentId })
      throw error
    }
  })

  ipcMain.handle('vault:deleteAttachment', async (_, attachmentId: string) => {
    try {
      // This would require an attachment index - placeholder for now
    } catch (error) {
      logger.error('Failed to delete attachment', error as Error, { attachmentId })
      throw error
    }
  })

  // Trash Handlers
  ipcMain.handle('vault:getTrashItems', async () => {
    try {
      return await vaultFileOps.getTrashItems()
    } catch (error) {
      logger.error('Failed to get trash items', error as Error)
      throw error
    }
  })

  ipcMain.handle('vault:restoreFromTrash', async (_, trashItemId: string) => {
    try {
      await vaultFileOps.restoreFromTrash(trashItemId)
    } catch (error) {
      logger.error('Failed to restore from trash', error as Error, { trashItemId })
      throw error
    }
  })

  ipcMain.handle('vault:emptyTrash', async () => {
    try {
      await vaultFileOps.emptyTrash()
    } catch (error) {
      logger.error('Failed to empty trash', error as Error)
      throw error
    }
  })

  // Search Handler (placeholder)
  ipcMain.handle('vault:searchVault', async (_, options) => {
    try {
      // Placeholder - would implement full-text search
      return []
    } catch (error) {
      logger.error('Failed to search vault', error as Error, { options })
      throw error
    }
  })

  logger.info('IPC handlers registered successfully')
}

/**
 * Cleanup IPC handlers
 */
export function unregisterIpcHandlers(): void {
  logger.info('Unregistering IPC handlers')

  const channels = [
    'fs:readFile',
    'fs:writeFile',
    'fs:exists',
    'fs:mkdir',
    'fs:readdir',
    'fs:stat',
    'fs:delete',
    'system:getPlatform',
    'system:getVersion',
    'system:getAppPath',
    'system:getUserDataPath',
    'window:minimize',
    'window:maximize',
    'window:unmaximize',
    'window:close',
    'window:isMaximized',
    'window:setTitle',
    'log:info',
    'log:warn',
    'log:error',
    'log:debug',
    'features:isEnabled',
    'features:getAllFlags',
    // Vault channels
    'vault:createVault',
    'vault:openVault',
    'vault:closeVault',
    'vault:switchVault',
    'vault:getCurrentVault',
    'vault:getVaultList',
    'vault:getMRUVaults',
    'vault:readVaultFile',
    'vault:writeVaultFile',
    'vault:deleteVaultFile',
    'vault:moveVaultFile',
    'vault:copyVaultFile',
    'vault:createVaultDirectory',
    'vault:getVaultDirectory',
    'vault:saveAttachment',
    'vault:getAttachment',
    'vault:deleteAttachment',
    'vault:getTrashItems',
    'vault:restoreFromTrash',
    'vault:emptyTrash',
    'vault:searchVault',
  ]

  channels.forEach(channel => {
    ipcMain.removeAllListeners(channel)
  })

  logger.info('IPC handlers unregistered successfully')
}
