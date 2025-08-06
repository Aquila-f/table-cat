/**
 * Vault Manager Service
 * 
 * Manages vault lifecycle, metadata, and provides vault-relative path operations.
 * Handles vault creation, opening, switching, and maintains MRU list.
 */

import { app } from 'electron'
import { promises as fs } from 'fs'
import path from 'path'
import { v4 as uuidv4 } from 'uuid'
import { createLogger } from './logger'
import type {
  Vault,
  VaultMetadata,
  VaultSettings,
  MRUVault,
  CreateVaultOptions,
  VaultOperationResult,
} from '../../src/types/vault'

const logger = createLogger('vault-manager')

// Default vault settings
const DEFAULT_VAULT_SETTINGS: VaultSettings = {
  attachmentsFolder: 'assets',
  trashFolder: '.trash',
  indexInterval: 5000, // 5 seconds
  maxFileSize: 50 * 1024 * 1024, // 50MB
  excludePatterns: [
    'node_modules/**',
    '.git/**',
    '.DS_Store',
    'Thumbs.db',
    '*.tmp',
    '*.log',
  ],
}

class VaultManager {
  private currentVault: Vault | null = null
  private vaultList: Vault[] = []
  private mruList: MRUVault[] = []
  private readonly configPath: string
  private readonly mruPath: string

  constructor() {
    const userDataPath = app.getPath('userData')
    this.configPath = path.join(userDataPath, 'vaults.json')
    this.mruPath = path.join(userDataPath, 'mru-vaults.json')
  }

  /**
   * Initialize vault manager - load existing vaults and MRU list
   */
  async initialize(): Promise<void> {
    logger.info('Initializing vault manager')

    try {
      await this.loadVaultList()
      await this.loadMRUList()
      logger.info('Vault manager initialized successfully', {
        vaultCount: this.vaultList.length,
        mruCount: this.mruList.length,
      })
    } catch (error) {
      logger.error('Failed to initialize vault manager', error as Error)
      // Initialize with empty lists if loading fails
      this.vaultList = []
      this.mruList = []
    }
  }

  /**
   * Create a new vault
   */
  async createVault(options: CreateVaultOptions): Promise<VaultOperationResult> {
    logger.info('Creating new vault', { name: options.name, path: options.path })

    try {
      // Validate path
      const vaultPath = path.resolve(options.path)
      
      // Check if directory exists and is empty or doesn't exist
      try {
        const stats = await fs.stat(vaultPath)
        if (stats.isFile()) {
          return { success: false, error: 'Path points to a file, not a directory' }
        }
        
        const files = await fs.readdir(vaultPath)
        if (files.length > 0 && !files.every(f => f.startsWith('.'))) {
          return { success: false, error: 'Directory is not empty' }
        }
      } catch (error) {
        // Directory doesn't exist, we'll create it
        await fs.mkdir(vaultPath, { recursive: true })
      }

      // Create vault metadata
      const vaultId = uuidv4()
      const now = new Date().toISOString()
      
      const metadata: VaultMetadata = {
        uuid: vaultId,
        name: options.name,
        createdAt: now,
        modifiedAt: now,
        appVersion: app.getVersion(),
        description: options.description,
        settings: { ...DEFAULT_VAULT_SETTINGS, ...options.settings },
      }

      // Write .vault.json
      const metadataPath = path.join(vaultPath, '.vault.json')
      await fs.writeFile(metadataPath, JSON.stringify(metadata, null, 2), 'utf-8')

      // Create essential directories
      const settings = metadata.settings!
      await fs.mkdir(path.join(vaultPath, settings.attachmentsFolder), { recursive: true })
      await fs.mkdir(path.join(vaultPath, settings.trashFolder), { recursive: true })

      // Create vault object
      const vault: Vault = {
        id: vaultId,
        name: options.name,
        path: vaultPath,
        metadata,
        isActive: false,
        lastOpened: now,
      }

      // Add to vault list and save
      this.vaultList.push(vault)
      await this.saveVaultList()

      logger.info('Vault created successfully', { vaultId, path: vaultPath })
      return { success: true, vault }

    } catch (error) {
      logger.error('Failed to create vault', error as Error, { options })
      return { success: false, error: (error as Error).message }
    }
  }

  /**
   * Open an existing vault
   */
  async openVault(vaultPath: string): Promise<VaultOperationResult> {
    logger.info('Opening vault', { path: vaultPath })

    try {
      const resolvedPath = path.resolve(vaultPath)
      
      // Check if directory exists
      const stats = await fs.stat(resolvedPath)
      if (!stats.isDirectory()) {
        return { success: false, error: 'Path is not a directory' }
      }

      // Load vault metadata
      const metadataPath = path.join(resolvedPath, '.vault.json')
      let metadata: VaultMetadata

      try {
        const metadataContent = await fs.readFile(metadataPath, 'utf-8')
        metadata = JSON.parse(metadataContent)
      } catch (error) {
        // No .vault.json found - create one for existing directory
        logger.warn('No .vault.json found, creating one', { path: resolvedPath })
        
        const vaultId = uuidv4()
        const now = new Date().toISOString()
        const vaultName = path.basename(resolvedPath)
        
        metadata = {
          uuid: vaultId,
          name: vaultName,
          createdAt: now,
          modifiedAt: now,
          appVersion: app.getVersion(),
          settings: DEFAULT_VAULT_SETTINGS,
        }

        await fs.writeFile(metadataPath, JSON.stringify(metadata, null, 2), 'utf-8')
      }

      // Create vault object
      const now = new Date().toISOString()
      const vault: Vault = {
        id: metadata.uuid,
        name: metadata.name,
        path: resolvedPath,
        metadata: {
          ...metadata,
          modifiedAt: now,
          settings: { ...DEFAULT_VAULT_SETTINGS, ...metadata.settings },
        },
        isActive: false,
        lastOpened: now,
      }

      // Check if vault already exists in list
      const existingIndex = this.vaultList.findIndex(v => v.id === vault.id)
      if (existingIndex !== -1) {
        // Update existing vault
        this.vaultList[existingIndex] = vault
      } else {
        // Add new vault
        this.vaultList.push(vault)
      }

      await this.saveVaultList()

      logger.info('Vault opened successfully', { vaultId: vault.id, path: resolvedPath })
      return { success: true, vault }

    } catch (error) {
      logger.error('Failed to open vault', error as Error, { path: vaultPath })
      return { success: false, error: (error as Error).message }
    }
  }

  /**
   * Switch to a vault (make it active)
   */
  async switchVault(vaultId: string): Promise<VaultOperationResult> {
    logger.info('Switching vault', { vaultId })

    try {
      // Find the vault
      const vault = this.vaultList.find(v => v.id === vaultId)
      if (!vault) {
        return { success: false, error: 'Vault not found' }
      }

      // Verify vault still exists
      try {
        await fs.access(vault.path)
      } catch (error) {
        // Vault path no longer exists, remove from list
        this.vaultList = this.vaultList.filter(v => v.id !== vaultId)
        await this.saveVaultList()
        return { success: false, error: 'Vault directory no longer exists' }
      }

      // Deactivate current vault
      if (this.currentVault) {
        const currentIndex = this.vaultList.findIndex(v => v.id === this.currentVault!.id)
        if (currentIndex !== -1) {
          this.vaultList[currentIndex]!.isActive = false
        }
      }

      // Activate new vault
      const vaultIndex = this.vaultList.findIndex(v => v.id === vaultId)
      if (vaultIndex !== -1) {
        this.vaultList[vaultIndex]!.isActive = true
        this.vaultList[vaultIndex]!.lastOpened = new Date().toISOString()
        
        this.currentVault = this.vaultList[vaultIndex]!

        // Update MRU list
        await this.updateMRU(this.currentVault)
        await this.saveVaultList()

        logger.info('Vault switched successfully', { vaultId, path: vault.path })
        return { success: true, vault: this.currentVault }
      } else {
        return { success: false, error: 'Vault not found in list' }
      }

    } catch (error) {
      logger.error('Failed to switch vault', error as Error, { vaultId })
      return { success: false, error: (error as Error).message }
    }
  }

  /**
   * Close current vault
   */
  async closeVault(): Promise<void> {
    if (this.currentVault) {
      logger.info('Closing vault', { vaultId: this.currentVault.id })
      
      // Deactivate vault
      const vaultIndex = this.vaultList.findIndex(v => v.id === this.currentVault!.id)
      if (vaultIndex !== -1) {
        this.vaultList[vaultIndex]!.isActive = false
      }
      
      this.currentVault = null
      await this.saveVaultList()
    }
  }

  /**
   * Get current active vault
   */
  getCurrentVault(): Vault | null {
    return this.currentVault
  }

  /**
   * Get all vaults
   */
  getVaultList(): Vault[] {
    return [...this.vaultList]
  }

  /**
   * Get MRU vault list
   */
  getMRUVaults(): MRUVault[] {
    return [...this.mruList]
  }

  /**
   * Convert absolute path to vault-relative path
   */
  toVaultRelativePath(absolutePath: string): string | null {
    if (!this.currentVault) {return null}
    
    const vaultPath = this.currentVault.path
    if (!absolutePath.startsWith(vaultPath)) {return null}
    
    const relativePath = path.relative(vaultPath, absolutePath)
    return relativePath.replace(/\\/g, '/') // Normalize to forward slashes
  }

  /**
   * Convert vault-relative path to absolute path
   */
  toAbsolutePath(vaultRelativePath: string): string | null {
    if (!this.currentVault) {return null}
    
    // Normalize path separators
    const normalizedPath = vaultRelativePath.replace(/\//g, path.sep)
    return path.join(this.currentVault.path, normalizedPath)
  }

  /**
   * Validate if a path is within the current vault
   */
  isPathInVault(absolutePath: string): boolean {
    if (!this.currentVault) {return false}
    
    const resolvedPath = path.resolve(absolutePath)
    const vaultPath = path.resolve(this.currentVault.path)
    
    return resolvedPath.startsWith(vaultPath + path.sep) || resolvedPath === vaultPath
  }

  /**
   * Load vault list from disk
   */
  private async loadVaultList(): Promise<void> {
    try {
      const content = await fs.readFile(this.configPath, 'utf-8')
      this.vaultList = JSON.parse(content)
      
      // Find currently active vault
      this.currentVault = this.vaultList.find(v => v.isActive) || null
    } catch (error) {
      // File doesn't exist or is corrupted
      this.vaultList = []
      this.currentVault = null
    }
  }

  /**
   * Save vault list to disk
   */
  private async saveVaultList(): Promise<void> {
    try {
      await fs.writeFile(this.configPath, JSON.stringify(this.vaultList, null, 2), 'utf-8')
    } catch (error) {
      logger.error('Failed to save vault list', error as Error)
    }
  }

  /**
   * Load MRU list from disk
   */
  private async loadMRUList(): Promise<void> {
    try {
      const content = await fs.readFile(this.mruPath, 'utf-8')
      this.mruList = JSON.parse(content)
    } catch (error) {
      // File doesn't exist or is corrupted
      this.mruList = []
    }
  }

  /**
   * Save MRU list to disk
   */
  private async saveMRUList(): Promise<void> {
    try {
      await fs.writeFile(this.mruPath, JSON.stringify(this.mruList, null, 2), 'utf-8')
    } catch (error) {
      logger.error('Failed to save MRU list', error as Error)
    }
  }

  /**
   * Update MRU list with current vault
   */
  private async updateMRU(vault: Vault): Promise<void> {
    const mruItem: MRUVault = {
      id: vault.id,
      name: vault.name,
      path: vault.path,
      lastOpened: vault.lastOpened,
    }

    // Remove existing entry
    this.mruList = this.mruList.filter(item => item.id !== vault.id)
    
    // Add to front
    this.mruList.unshift(mruItem)
    
    // Keep only last 10 items
    this.mruList = this.mruList.slice(0, 10)
    
    await this.saveMRUList()
  }
}

// Export singleton instance
export const vaultManager = new VaultManager()