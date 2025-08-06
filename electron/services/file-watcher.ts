/**
 * File Watcher Service
 * 
 * Monitors file system changes in the active vault using chokidar.
 * Provides event coalescing to prevent UI freezing with large vaults.
 */

import chokidar from 'chokidar'
import { EventEmitter } from 'events'
import path from 'path'
import { createLogger } from './logger'
import { vaultManager } from './vault-manager'
import type {
  FileEvent,
  FileEventType,
  CoalescedFileEvents,
  Vault,
} from '../../src/types/vault'

const logger = createLogger('file-watcher')

// Event coalescing configuration
const COALESCING_DELAY = 500 // ms - delay before emitting coalesced events
const MAX_BATCH_SIZE = 100 // Maximum events per batch
const DEBOUNCE_TIMEOUT = 100 // ms - debounce rapid file changes

interface PendingEvent {
  event: FileEvent
  timestamp: number
}

class FileWatcher extends EventEmitter {
  private watcher: chokidar.FSWatcher | null = null
  private currentVault: Vault | null = null
  private pendingEvents: Map<string, PendingEvent> = new Map()
  private coalescingTimer: NodeJS.Timeout | null = null
  private isWatching = false

  constructor() {
    super()
    this.setMaxListeners(100) // Allow many file event listeners
  }

  /**
   * Start watching the current vault
   */
  async startWatching(vault: Vault): Promise<void> {
    logger.info('Starting file watcher', { vaultId: vault.id, path: vault.path })

    try {
      // Stop existing watcher
      await this.stopWatching()

      this.currentVault = vault
      const settings = vault.metadata.settings!

      // Configure chokidar watcher
      this.watcher = chokidar.watch(vault.path, {
        ignored: [
          // Ignore vault metadata and system files
          path.join(vault.path, '.vault.json'),
          // Apply user-defined ignore patterns
          ...settings.excludePatterns.map(pattern => 
            path.join(vault.path, pattern)
          ),
        ],
        persistent: true,
        ignoreInitial: false, // We want initial file events
        followSymlinks: false,
        awaitWriteFinish: {
          stabilityThreshold: 100,
          pollInterval: 50,
        },
        usePolling: false, // Use native file system events when possible
        interval: 1000, // Polling interval if usePolling is true
        binaryInterval: 2000,
      })

      // Set up event handlers
      this.setupEventHandlers()
      
      this.isWatching = true
      logger.info('File watcher started successfully', { vaultId: vault.id })

    } catch (error) {
      logger.error('Failed to start file watcher', error as Error, { vaultId: vault.id })
      await this.stopWatching()
      throw error
    }
  }

  /**
   * Stop watching files
   */
  async stopWatching(): Promise<void> {
    if (this.watcher) {
      logger.info('Stopping file watcher')
      
      // Clear pending events
      if (this.coalescingTimer) {
        clearTimeout(this.coalescingTimer)
        this.coalescingTimer = null
      }
      
      // Emit any remaining events
      if (this.pendingEvents.size > 0) {
        await this.emitCoalescedEvents()
      }

      // Close watcher
      await this.watcher.close()
      this.watcher = null
      this.currentVault = null
      this.isWatching = false
      
      logger.info('File watcher stopped')
    }
  }

  /**
   * Check if currently watching
   */
  isActive(): boolean {
    return this.isWatching && this.watcher !== null
  }

  /**
   * Get current vault being watched
   */
  getCurrentVault(): Vault | null {
    return this.currentVault
  }

  /**
   * Set up chokidar event handlers
   */
  private setupEventHandlers(): void {
    if (!this.watcher || !this.currentVault) {return}

    const vault = this.currentVault

    // File/directory added
    this.watcher.on('add', async (filePath, stats) => {
      await this.handleFileEvent('add', filePath, stats, vault)
    })

    this.watcher.on('addDir', async (dirPath, stats) => {
      await this.handleFileEvent('addDir', dirPath, stats, vault)
    })

    // File changed
    this.watcher.on('change', async (filePath, stats) => {
      await this.handleFileEvent('change', filePath, stats, vault)
    })

    // File/directory removed
    this.watcher.on('unlink', async (filePath) => {
      await this.handleFileEvent('unlink', filePath, undefined, vault)
    })

    this.watcher.on('unlinkDir', async (dirPath) => {
      await this.handleFileEvent('unlinkDir', dirPath, undefined, vault)
    })

    // Error handling
    this.watcher.on('error', (error) => {
      logger.error('File watcher error', error, { vaultId: vault.id })
      this.emit('error', error)
    })

    // Ready event
    this.watcher.on('ready', () => {
      logger.info('File watcher ready', { vaultId: vault.id })
      this.emit('ready')
    })
  }

  /**
   * Handle individual file system events
   */
  private async handleFileEvent(
    type: FileEventType,
    filePath: string,
    stats: unknown,
    vault: Vault
  ): Promise<void> {
    try {
      // Convert to vault-relative path
      const relativePath = vaultManager.toVaultRelativePath(filePath)
      if (!relativePath) {
        logger.warn('File event outside vault', { filePath, vaultPath: vault.path })
        return
      }

      // Skip if file is too large (with type checking)
      const maxFileSize = vault.metadata.settings?.maxFileSize || 50 * 1024 * 1024
      if (stats && typeof stats === 'object' && stats !== null && 'size' in stats) {
        const fileStats = stats as { size: number }
        if (fileStats.size > maxFileSize) {
          logger.debug('Skipping large file', { relativePath, size: fileStats.size })
          return
        }
      }

      // Create file event with proper type checking
      let eventStats: FileEvent['stats'] = undefined
      if (stats && typeof stats === 'object' && stats !== null) {
        const s = stats as { 
          size: number; 
          mtime: Date; 
          isFile: () => boolean; 
          isDirectory: () => boolean 
        }
        if ('size' in s && 'mtime' in s && 'isFile' in s && 'isDirectory' in s) {
          eventStats = {
            size: s.size,
            mtime: s.mtime,
            isFile: s.isFile(),
            isDirectory: s.isDirectory(),
          }
        }
      }

      const fileEvent: FileEvent = {
        type,
        path: relativePath,
        fullPath: filePath,
        timestamp: Date.now(),
        stats: eventStats,
      }

      logger.debug('File event', { type, relativePath })

      // Add to pending events (this handles debouncing)
      this.addPendingEvent(relativePath, fileEvent)

    } catch (error) {
      logger.error('Error handling file event', error as Error, { type, filePath })
    }
  }

  /**
   * Add event to pending list with debouncing
   */
  private addPendingEvent(path: string, event: FileEvent): void {
    // Update or add the event (latest event wins for the same path)
    this.pendingEvents.set(path, {
      event,
      timestamp: Date.now(),
    })

    // Start coalescing timer if not already running
    if (!this.coalescingTimer) {
      this.coalescingTimer = setTimeout(() => {
        this.emitCoalescedEvents()
      }, COALESCING_DELAY)
    }
  }

  /**
   * Emit coalesced events and clear pending list
   */
  private async emitCoalescedEvents(): Promise<void> {
    if (this.pendingEvents.size === 0) {return}

    if (!this.currentVault) {
      this.pendingEvents.clear()
      return
    }

    // Collect events
    const events: FileEvent[] = []
    const now = Date.now()

    for (const [, pendingEvent] of this.pendingEvents.entries()) {
      // Only include events that have been pending for at least debounce timeout
      if (now - pendingEvent.timestamp >= DEBOUNCE_TIMEOUT) {
        events.push(pendingEvent.event)
      }
    }

    if (events.length > 0) {
      // Split into batches if too many events
      const batches = this.chunkArray(events, MAX_BATCH_SIZE)
      
      for (const batch of batches) {
        const coalescedEvents: CoalescedFileEvents = {
          events: batch,
          timestamp: now,
          vaultId: this.currentVault.id,
        }

        logger.debug('Emitting coalesced file events', { count: batch.length })
        this.emit('file-events', coalescedEvents)
      }

      // Remove processed events
      for (const event of events) {
        this.pendingEvents.delete(event.path)
      }
    }

    // Clear timer
    if (this.coalescingTimer) {
      clearTimeout(this.coalescingTimer)
      this.coalescingTimer = null
    }

    // Schedule next emission if there are still pending events
    if (this.pendingEvents.size > 0) {
      this.coalescingTimer = setTimeout(() => {
        this.emitCoalescedEvents()
      }, COALESCING_DELAY)
    }
  }

  /**
   * Split array into chunks
   */
  private chunkArray<T>(array: T[], chunkSize: number): T[][] {
    const chunks: T[][] = []
    for (let i = 0; i < array.length; i += chunkSize) {
      chunks.push(array.slice(i, i + chunkSize))
    }
    return chunks
  }

  /**
   * Get statistics about pending events
   */
  getPendingEventStats(): { count: number; oldestTimestamp: number | null } {
    if (this.pendingEvents.size === 0) {
      return { count: 0, oldestTimestamp: null }
    }

    let oldestTimestamp = Date.now()
    for (const pendingEvent of this.pendingEvents.values()) {
      if (pendingEvent.timestamp < oldestTimestamp) {
        oldestTimestamp = pendingEvent.timestamp
      }
    }

    return {
      count: this.pendingEvents.size,
      oldestTimestamp,
    }
  }
}

// Export singleton instance
export const fileWatcher = new FileWatcher()