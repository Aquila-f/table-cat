/**
 * Vault Data Types
 * 
 * Defines the data structures for vault management, file system operations,
 * and file watching events in the TableCat application.
 */

// Vault metadata stored in .vault.json
export interface VaultMetadata {
  uuid: string
  name: string
  createdAt: string // ISO string
  modifiedAt: string // ISO string
  appVersion: string
  description?: string | undefined
  settings?: VaultSettings | undefined
}

// Vault settings
export interface VaultSettings {
  attachmentsFolder: string // Default: 'assets'
  trashFolder: string // Default: '.trash'
  indexInterval: number // File indexing interval in ms
  maxFileSize: number // Maximum file size to index (in bytes)
  excludePatterns: string[] // Glob patterns to exclude from indexing
}

// Vault information for the application
export interface Vault {
  id: string // UUID
  name: string
  path: string // Absolute path to vault directory
  metadata: VaultMetadata
  isActive: boolean
  lastOpened: string // ISO string
}

// Most Recently Used vault list
export interface MRUVault {
  id: string
  name: string
  path: string
  lastOpened: string
}

// File system event types from chokidar
export type FileEventType = 'add' | 'addDir' | 'change' | 'unlink' | 'unlinkDir' | 'move'

// File system event data
export interface FileEvent {
  type: FileEventType
  path: string // Vault-relative path
  fullPath: string // Absolute path
  timestamp: number
  stats?: {
    size: number
    mtime: Date
    isFile: boolean
    isDirectory: boolean
  } | undefined
  // For move events
  oldPath?: string | undefined
  oldFullPath?: string | undefined
}

// Coalesced file events for batch processing
export interface CoalescedFileEvents {
  events: FileEvent[]
  timestamp: number
  vaultId: string
}

// File information within a vault
export interface VaultFile {
  path: string // Vault-relative path
  name: string
  size: number
  mtime: Date
  isDirectory: boolean
  extension?: string | undefined
  // For markdown files
  title?: string | undefined
  tags?: string[] | undefined
  links?: string[] | undefined // Outgoing links to other files
  backlinks?: string[] | undefined // Incoming links from other files
}

// Directory structure
export interface VaultDirectory {
  path: string // Vault-relative path
  name: string
  children: (VaultFile | VaultDirectory)[]
  mtime: Date
}

// Attachment information
export interface Attachment {
  id: string
  originalName: string
  fileName: string // Collision-proof name
  filePath: string // Vault-relative path
  size: number
  mimeType: string
  createdAt: string
  hash?: string // For deduplication
}

// Soft delete record
export interface TrashItem {
  id: string
  originalPath: string // Original vault-relative path
  trashPath: string // Path in .trash folder
  deletedAt: string
  size: number
  isDirectory: boolean
  metadata?: Record<string, unknown>
}

// Vault creation options
export interface CreateVaultOptions {
  name: string
  path: string
  description?: string
  settings?: Partial<VaultSettings>
}

// Vault operation results
export interface VaultOperationResult {
  success: boolean
  message?: string
  vault?: Vault
  error?: string
}

// File operation options
export interface FileOperationOptions {
  createParentDirs?: boolean
  overwrite?: boolean
  backup?: boolean
}

// Search options for vault files
export interface VaultSearchOptions {
  query: string
  fileTypes?: string[]
  includeContent?: boolean
  maxResults?: number
  caseSensitive?: boolean
}

// Search result
export interface VaultSearchResult {
  file: VaultFile
  matches: {
    line: number
    text: string
    column: number
  }[]
  score: number
}