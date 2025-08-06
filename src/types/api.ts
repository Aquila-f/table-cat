/**
 * Secure IPC API Contract - Version 1
 *
 * This defines the versioned API surface exposed to the renderer process.
 * All filesystem/network operations must go through this secure interface.
 */

// File system operations
export interface FileSystemAPI {
  readFile(path: string): Promise<string>
  writeFile(path: string, content: string): Promise<void>
  exists(path: string): Promise<boolean>
  mkdir(path: string): Promise<void>
  readdir(path: string): Promise<string[]>
  stat(path: string): Promise<{ isFile: boolean; isDirectory: boolean; size: number; mtime: Date }>
  delete(path: string): Promise<void>
}

// System information
export interface SystemAPI {
  getPlatform(): Promise<string>
  getVersion(): Promise<string>
  getAppPath(): Promise<string>
  getUserDataPath(): Promise<string>
}

// Window management
export interface WindowAPI {
  minimize(): Promise<void>
  maximize(): Promise<void>
  unmaximize(): Promise<void>
  close(): Promise<void>
  isMaximized(): Promise<boolean>
  setTitle(title: string): Promise<void>
}

// Logging and observability
export interface LogAPI {
  info(message: string, meta?: Record<string, unknown>): Promise<void>
  warn(message: string, meta?: Record<string, unknown>): Promise<void>
  error(message: string, error?: Error, meta?: Record<string, unknown>): Promise<void>
  debug(message: string, meta?: Record<string, unknown>): Promise<void>
}

// Feature flags
export interface FeatureFlagsAPI {
  isEnabled(flag: string): Promise<boolean>
  getAllFlags(): Promise<Record<string, boolean>>
}

// Vault management
export interface VaultAPI {
  // Vault lifecycle
  createVault(options: import('./vault').CreateVaultOptions): Promise<import('./vault').VaultOperationResult>
  openVault(path: string): Promise<import('./vault').VaultOperationResult>
  closeVault(): Promise<void>
  switchVault(vaultId: string): Promise<import('./vault').VaultOperationResult>
  
  // Vault information
  getCurrentVault(): Promise<import('./vault').Vault | null>
  getVaultList(): Promise<import('./vault').Vault[]>
  getMRUVaults(): Promise<import('./vault').MRUVault[]>
  
  // File operations (vault-relative paths)
  readVaultFile(path: string): Promise<string>
  writeVaultFile(path: string, content: string, options?: import('./vault').FileOperationOptions): Promise<void>
  deleteVaultFile(path: string, permanent?: boolean): Promise<void>
  moveVaultFile(fromPath: string, toPath: string): Promise<void>
  copyVaultFile(fromPath: string, toPath: string): Promise<void>
  
  // Directory operations
  createVaultDirectory(path: string): Promise<void>
  getVaultDirectory(path?: string): Promise<import('./vault').VaultDirectory>
  
  // Attachment handling
  saveAttachment(fileName: string, data: ArrayBuffer): Promise<import('./vault').Attachment>
  getAttachment(attachmentId: string): Promise<import('./vault').Attachment | null>
  deleteAttachment(attachmentId: string): Promise<void>
  
  // Trash operations
  getTrashItems(): Promise<import('./vault').TrashItem[]>
  restoreFromTrash(trashItemId: string): Promise<void>
  emptyTrash(): Promise<void>
  
  // Search
  searchVault(options: import('./vault').VaultSearchOptions): Promise<import('./vault').VaultSearchResult[]>
  
  // File watching events (renderer subscribes to these)
  onFileEvent(callback: (event: import('./vault').CoalescedFileEvents) => void): () => void
}

// Main API surface - versioned
export interface AppAPI {
  readonly version: 1
  readonly fs: FileSystemAPI
  readonly system: SystemAPI
  readonly window: WindowAPI
  readonly log: LogAPI
  readonly features: FeatureFlagsAPI
  readonly vault: VaultAPI
}

// Global type augmentation
declare global {
  interface Window {
    app: AppAPI
  }
}

export {}
