/**
 * Vault File Operations Service
 * 
 * Handles file operations within vaults including vault-relative paths,
 * soft delete to trash, and attachment management.
 */

import { promises as fs } from 'fs'
import path from 'path'
import { v4 as uuidv4 } from 'uuid'
import { createHash } from 'crypto'
import { createLogger } from './logger'
import { vaultManager } from './vault-manager'
import type {
  VaultDirectory,
  VaultFile,
  TrashItem,
  Attachment,
  FileOperationOptions,
} from '../../src/types/vault'

const logger = createLogger('vault-file-ops')

class VaultFileOperations {
  /**
   * Read a file from the current vault
   */
  async readVaultFile(vaultRelativePath: string): Promise<string> {
    const absolutePath = vaultManager.toAbsolutePath(vaultRelativePath)
    if (!absolutePath) {
      throw new Error('No active vault')
    }

    if (!vaultManager.isPathInVault(absolutePath)) {
      throw new Error('Path is outside vault boundaries')
    }

    try {
      const content = await fs.readFile(absolutePath, 'utf-8')
      logger.debug('Read vault file', { path: vaultRelativePath, size: content.length })
      return content
    } catch (error) {
      logger.error('Failed to read vault file', error as Error, { path: vaultRelativePath })
      throw error
    }
  }

  /**
   * Write a file to the current vault
   */
  async writeVaultFile(
    vaultRelativePath: string,
    content: string,
    options: FileOperationOptions = {}
  ): Promise<void> {
    const absolutePath = vaultManager.toAbsolutePath(vaultRelativePath)
    if (!absolutePath) {
      throw new Error('No active vault')
    }

    if (!vaultManager.isPathInVault(absolutePath)) {
      throw new Error('Path is outside vault boundaries')
    }

    try {
      // Create parent directories if needed
      if (options.createParentDirs !== false) {
        const parentDir = path.dirname(absolutePath)
        await fs.mkdir(parentDir, { recursive: true })
      }

      // Check if file exists and handle overwrite/backup
      const fileExists = await this.fileExists(absolutePath)
      
      if (fileExists) {
        if (options.overwrite === false) {
          throw new Error('File already exists and overwrite is disabled')
        }
        
        if (options.backup) {
          await this.createBackup(absolutePath)
        }
      }

      await fs.writeFile(absolutePath, content, 'utf-8')
      logger.debug('Wrote vault file', { path: vaultRelativePath, size: content.length })

    } catch (error) {
      logger.error('Failed to write vault file', error as Error, { path: vaultRelativePath })
      throw error
    }
  }

  /**
   * Delete a file or directory (soft delete to trash by default)
   */
  async deleteVaultFile(vaultRelativePath: string, permanent = false): Promise<void> {
    const absolutePath = vaultManager.toAbsolutePath(vaultRelativePath)
    if (!absolutePath) {
      throw new Error('No active vault')
    }

    if (!vaultManager.isPathInVault(absolutePath)) {
      throw new Error('Path is outside vault boundaries')
    }

    try {
      const stats = await fs.stat(absolutePath)
      
      if (permanent) {
        // Permanent deletion
        if (stats.isDirectory()) {
          await fs.rm(absolutePath, { recursive: true, force: true })
        } else {
          await fs.unlink(absolutePath)
        }
        logger.info('Permanently deleted vault file', { path: vaultRelativePath })
      } else {
        // Soft delete to trash
        await this.moveToTrash(vaultRelativePath, absolutePath, stats)
        logger.info('Moved vault file to trash', { path: vaultRelativePath })
      }

    } catch (error) {
      logger.error('Failed to delete vault file', error as Error, { path: vaultRelativePath })
      throw error
    }
  }

  /**
   * Move a file or directory within the vault
   */
  async moveVaultFile(fromPath: string, toPath: string): Promise<void> {
    const fromAbsolute = vaultManager.toAbsolutePath(fromPath)
    const toAbsolute = vaultManager.toAbsolutePath(toPath)
    
    if (!fromAbsolute || !toAbsolute) {
      throw new Error('No active vault')
    }

    if (!vaultManager.isPathInVault(fromAbsolute) || !vaultManager.isPathInVault(toAbsolute)) {
      throw new Error('Path is outside vault boundaries')
    }

    try {
      // Create parent directory if needed
      const parentDir = path.dirname(toAbsolute)
      await fs.mkdir(parentDir, { recursive: true })

      await fs.rename(fromAbsolute, toAbsolute)
      logger.info('Moved vault file', { from: fromPath, to: toPath })

    } catch (error) {
      logger.error('Failed to move vault file', error as Error, { from: fromPath, to: toPath })
      throw error
    }
  }

  /**
   * Copy a file or directory within the vault
   */
  async copyVaultFile(fromPath: string, toPath: string): Promise<void> {
    const fromAbsolute = vaultManager.toAbsolutePath(fromPath)
    const toAbsolute = vaultManager.toAbsolutePath(toPath)
    
    if (!fromAbsolute || !toAbsolute) {
      throw new Error('No active vault')
    }

    if (!vaultManager.isPathInVault(fromAbsolute) || !vaultManager.isPathInVault(toAbsolute)) {
      throw new Error('Path is outside vault boundaries')
    }

    try {
      // Create parent directory if needed
      const parentDir = path.dirname(toAbsolute)
      await fs.mkdir(parentDir, { recursive: true })

      const stats = await fs.stat(fromAbsolute)
      
      if (stats.isDirectory()) {
        await this.copyDirectory(fromAbsolute, toAbsolute)
      } else {
        await fs.copyFile(fromAbsolute, toAbsolute)
      }
      
      logger.info('Copied vault file', { from: fromPath, to: toPath })

    } catch (error) {
      logger.error('Failed to copy vault file', error as Error, { from: fromPath, to: toPath })
      throw error
    }
  }

  /**
   * Create a directory in the vault
   */
  async createVaultDirectory(vaultRelativePath: string): Promise<void> {
    const absolutePath = vaultManager.toAbsolutePath(vaultRelativePath)
    if (!absolutePath) {
      throw new Error('No active vault')
    }

    if (!vaultManager.isPathInVault(absolutePath)) {
      throw new Error('Path is outside vault boundaries')
    }

    try {
      await fs.mkdir(absolutePath, { recursive: true })
      logger.debug('Created vault directory', { path: vaultRelativePath })
    } catch (error) {
      logger.error('Failed to create vault directory', error as Error, { path: vaultRelativePath })
      throw error
    }
  }

  /**
   * Get directory structure
   */
  async getVaultDirectory(vaultRelativePath = ''): Promise<VaultDirectory> {
    const absolutePath = vaultManager.toAbsolutePath(vaultRelativePath)
    if (!absolutePath) {
      throw new Error('No active vault')
    }

    try {
      return await this.buildDirectoryTree(absolutePath, vaultRelativePath)
    } catch (error) {
      logger.error('Failed to get vault directory', error as Error, { path: vaultRelativePath })
      throw error
    }
  }

  /**
   * Save an attachment to the vault
   */
  async saveAttachment(fileName: string, data: ArrayBuffer): Promise<Attachment> {
    const vault = vaultManager.getCurrentVault()
    if (!vault) {
      throw new Error('No active vault')
    }

    try {
      const attachmentsFolder = vault.metadata.settings?.attachmentsFolder || 'assets'
      const attachmentId = uuidv4()
      
      // Generate collision-proof filename
      const ext = path.extname(fileName)
      const baseName = path.basename(fileName, ext)
      const timestamp = Date.now()
      const collisionProofName = `${baseName}-${timestamp}-${attachmentId.substring(0, 8)}${ext}`
      
      const relativePath = path.join(attachmentsFolder, collisionProofName).replace(/\\/g, '/')
      const absolutePath = vaultManager.toAbsolutePath(relativePath)!
      
      // Ensure attachments directory exists
      const attachmentsDir = path.dirname(absolutePath)
      await fs.mkdir(attachmentsDir, { recursive: true })
      
      // Write file
      const buffer = Buffer.from(data)
      await fs.writeFile(absolutePath, buffer)
      
      // Calculate hash for deduplication
      const hash = createHash('sha256').update(buffer).digest('hex')
      
      // Determine MIME type from extension
      const mimeType = this.getMimeType(ext)
      
      const attachment: Attachment = {
        id: attachmentId,
        originalName: fileName,
        fileName: collisionProofName,
        filePath: relativePath,
        size: buffer.length,
        mimeType,
        createdAt: new Date().toISOString(),
        hash,
      }
      
      logger.info('Saved attachment', { 
        id: attachmentId, 
        originalName: fileName, 
        size: buffer.length 
      })
      
      return attachment

    } catch (error) {
      logger.error('Failed to save attachment', error as Error, { fileName })
      throw error
    }
  }

  /**
   * Get trash items
   */
  async getTrashItems(): Promise<TrashItem[]> {
    const vault = vaultManager.getCurrentVault()
    if (!vault) {
      throw new Error('No active vault')
    }

    try {
      const trashFolder = vault.metadata.settings?.trashFolder || '.trash'
      const trashPath = vaultManager.toAbsolutePath(trashFolder)!
      
      // Check if trash folder exists
      try {
        await fs.access(trashPath)
      } catch {
        return [] // No trash folder means no items
      }

      const trashIndexPath = path.join(trashPath, '.trash-index.json')
      
      try {
        const indexContent = await fs.readFile(trashIndexPath, 'utf-8')
        return JSON.parse(indexContent)
      } catch {
        return [] // No index file or corrupted
      }

    } catch (error) {
      logger.error('Failed to get trash items', error as Error)
      throw error
    }
  }

  /**
   * Restore an item from trash
   */
  async restoreFromTrash(trashItemId: string): Promise<void> {
    const vault = vaultManager.getCurrentVault()
    if (!vault) {
      throw new Error('No active vault')
    }

    try {
      const trashItems = await this.getTrashItems()
      const item = trashItems.find(t => t.id === trashItemId)
      
      if (!item) {
        throw new Error('Trash item not found')
      }

      const trashPath = vaultManager.toAbsolutePath(item.trashPath)!
      const originalPath = vaultManager.toAbsolutePath(item.originalPath)!
      
      // Create parent directory if needed
      const parentDir = path.dirname(originalPath)
      await fs.mkdir(parentDir, { recursive: true })
      
      // Move back to original location
      await fs.rename(trashPath, originalPath)
      
      // Remove from trash index
      const updatedItems = trashItems.filter(t => t.id !== trashItemId)
      await this.saveTrashIndex(updatedItems)
      
      logger.info('Restored from trash', { trashItemId, originalPath: item.originalPath })

    } catch (error) {
      logger.error('Failed to restore from trash', error as Error, { trashItemId })
      throw error
    }
  }

  /**
   * Empty trash folder
   */
  async emptyTrash(): Promise<void> {
    const vault = vaultManager.getCurrentVault()
    if (!vault) {
      throw new Error('No active vault')
    }

    try {
      const trashFolder = vault.metadata.settings?.trashFolder || '.trash'
      const trashPath = vaultManager.toAbsolutePath(trashFolder)!
      
      // Remove entire trash directory
      await fs.rm(trashPath, { recursive: true, force: true })
      
      // Recreate empty trash directory
      await fs.mkdir(trashPath, { recursive: true })
      
      logger.info('Emptied trash')

    } catch (error) {
      logger.error('Failed to empty trash', error as Error)
      throw error
    }
  }

  /**
   * Move file to trash (soft delete)
   */
  private async moveToTrash(vaultRelativePath: string, absolutePath: string, stats: { size?: number; isDirectory: () => boolean }): Promise<void> {
    const vault = vaultManager.getCurrentVault()!
    const trashFolder = vault.metadata.settings?.trashFolder || '.trash'
    const trashDirPath = vaultManager.toAbsolutePath(trashFolder)!
    
    // Ensure trash directory exists
    await fs.mkdir(trashDirPath, { recursive: true })
    
    // Generate unique trash filename
    const timestamp = Date.now()
    const trashId = uuidv4()
    const ext = path.extname(vaultRelativePath)
    const baseName = path.basename(vaultRelativePath, ext)
    const trashFileName = `${baseName}-${timestamp}-${trashId.substring(0, 8)}${ext}`
    const trashRelativePath = path.join(trashFolder, trashFileName).replace(/\\/g, '/')
    const trashAbsolutePath = vaultManager.toAbsolutePath(trashRelativePath)!
    
    // Move to trash
    await fs.rename(absolutePath, trashAbsolutePath)
    
    // Create trash item record
    const trashItem: TrashItem = {
      id: trashId,
      originalPath: vaultRelativePath,
      trashPath: trashRelativePath,
      deletedAt: new Date().toISOString(),
      size: stats.size || 0,
      isDirectory: stats.isDirectory(),
    }
    
    // Update trash index
    const trashItems = await this.getTrashItems()
    trashItems.push(trashItem)
    await this.saveTrashIndex(trashItems)
  }

  /**
   * Save trash index file
   */
  private async saveTrashIndex(trashItems: TrashItem[]): Promise<void> {
    const vault = vaultManager.getCurrentVault()!
    const trashFolder = vault.metadata.settings?.trashFolder || '.trash'
    const indexPath = vaultManager.toAbsolutePath(path.join(trashFolder, '.trash-index.json'))!
    
    await fs.writeFile(indexPath, JSON.stringify(trashItems, null, 2), 'utf-8')
  }

  /**
   * Check if file exists
   */
  private async fileExists(filePath: string): Promise<boolean> {
    try {
      await fs.access(filePath)
      return true
    } catch {
      return false
    }
  }

  /**
   * Create backup of existing file
   */
  private async createBackup(filePath: string): Promise<void> {
    const timestamp = Date.now()
    const backupPath = `${filePath}.backup-${timestamp}`
    await fs.copyFile(filePath, backupPath)
  }

  /**
   * Copy directory recursively
   */
  private async copyDirectory(srcDir: string, destDir: string): Promise<void> {
    await fs.mkdir(destDir, { recursive: true })
    
    const entries = await fs.readdir(srcDir, { withFileTypes: true })
    
    for (const entry of entries) {
      const srcPath = path.join(srcDir, entry.name)
      const destPath = path.join(destDir, entry.name)
      
      if (entry.isDirectory()) {
        await this.copyDirectory(srcPath, destPath)
      } else {
        await fs.copyFile(srcPath, destPath)
      }
    }
  }

  /**
   * Build directory tree recursively
   */
  private async buildDirectoryTree(absolutePath: string, relativePath: string): Promise<VaultDirectory> {
    const stats = await fs.stat(absolutePath)
    const entries = await fs.readdir(absolutePath, { withFileTypes: true })
    
    const children: (VaultFile | VaultDirectory)[] = []
    
    for (const entry of entries) {
      // Skip hidden files and vault metadata
      if (entry.name.startsWith('.') && entry.name !== '.trash') {
        continue
      }
      
      const childAbsolutePath = path.join(absolutePath, entry.name)
      const childRelativePath = relativePath ? path.join(relativePath, entry.name).replace(/\\/g, '/') : entry.name
      
      if (entry.isDirectory()) {
        const childDir = await this.buildDirectoryTree(childAbsolutePath, childRelativePath)
        children.push(childDir)
      } else {
        const childStats = await fs.stat(childAbsolutePath)
        const ext = path.extname(entry.name).substring(1).toLowerCase()
        const file: VaultFile = {
          path: childRelativePath,
          name: entry.name,
          size: childStats.size,
          mtime: childStats.mtime,
          isDirectory: false,
          extension: ext || undefined,
        }
        children.push(file)
      }
    }
    
    return {
      path: relativePath,
      name: path.basename(absolutePath),
      children,
      mtime: stats.mtime,
    }
  }

  /**
   * Get MIME type from file extension
   */
  private getMimeType(extension: string): string {
    const mimeTypes: Record<string, string> = {
      '.jpg': 'image/jpeg',
      '.jpeg': 'image/jpeg',
      '.png': 'image/png',
      '.gif': 'image/gif',
      '.webp': 'image/webp',
      '.svg': 'image/svg+xml',
      '.pdf': 'application/pdf',
      '.txt': 'text/plain',
      '.md': 'text/markdown',
      '.json': 'application/json',
      '.html': 'text/html',
      '.css': 'text/css',
      '.js': 'application/javascript',
      '.zip': 'application/zip',
    }
    
    return mimeTypes[extension.toLowerCase()] || 'application/octet-stream'
  }
}

// Export singleton instance
export const vaultFileOps = new VaultFileOperations()