/**
 * Feature Flag Service
 *
 * Provides a simple feature flag system for enabling/disabling features
 * during development and in production.
 */

import { app } from 'electron'
import { promises as fs } from 'fs'
import path from 'path'
import { createLogger } from './logger'

const logger = createLogger('feature-flags')

interface FeatureFlags {
  [key: string]: boolean
}

// Default feature flags
const DEFAULT_FLAGS: FeatureFlags = {
  'dev-tools': process.env['NODE_ENV'] === 'development',
  'crash-reporting': true,
  'auto-updater': false,
  analytics: false,
  'debug-logging': process.env['NODE_ENV'] === 'development',
  'experimental-features': false,
}

let currentFlags: FeatureFlags = { ...DEFAULT_FLAGS }
let flagsLoaded = false

/**
 * Get the path to the feature flags file
 */
function getFlagsFilePath(): string {
  return path.join(app.getPath('userData'), 'feature-flags.json')
}

/**
 * Load feature flags from disk
 */
export async function loadFeatureFlags(): Promise<void> {
  try {
    const flagsPath = getFlagsFilePath()
    const flagsContent = await fs.readFile(flagsPath, 'utf-8')
    const diskFlags = JSON.parse(flagsContent) as FeatureFlags

    // Merge with defaults, giving precedence to disk values
    currentFlags = { ...DEFAULT_FLAGS, ...diskFlags }
    flagsLoaded = true

    logger.info('Feature flags loaded successfully', { flags: currentFlags })
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
      // File doesn't exist, use defaults and create it
      await saveFeatureFlags()
      logger.info('Feature flags file created with defaults', { flags: currentFlags })
    } else {
      logger.error('Failed to load feature flags, using defaults', error as Error)
    }
    flagsLoaded = true
  }
}

/**
 * Save current feature flags to disk
 */
export async function saveFeatureFlags(): Promise<void> {
  try {
    const flagsPath = getFlagsFilePath()
    await fs.writeFile(flagsPath, JSON.stringify(currentFlags, null, 2), 'utf-8')
    logger.debug('Feature flags saved successfully')
  } catch (error) {
    logger.error('Failed to save feature flags', error as Error)
  }
}

/**
 * Get a specific feature flag value
 */
export function getFeatureFlag(flag: string): boolean {
  if (!flagsLoaded) {
    logger.warn('Feature flags not loaded yet, using default', {
      flag,
      value: DEFAULT_FLAGS[flag] ?? false,
    })
    return DEFAULT_FLAGS[flag] ?? false
  }

  const value = currentFlags[flag] ?? false
  logger.debug('Feature flag accessed', { flag, value })
  return value
}

/**
 * Set a feature flag value
 */
export async function setFeatureFlag(flag: string, value: boolean): Promise<void> {
  const oldValue = currentFlags[flag]
  currentFlags[flag] = value

  logger.info('Feature flag updated', { flag, oldValue, newValue: value })

  // Persist to disk
  await saveFeatureFlags()
}

/**
 * Get all feature flags
 */
export function getAllFeatureFlags(): FeatureFlags {
  return { ...currentFlags }
}

/**
 * Reset all feature flags to defaults
 */
export async function resetFeatureFlags(): Promise<void> {
  currentFlags = { ...DEFAULT_FLAGS }
  await saveFeatureFlags()
  logger.info('Feature flags reset to defaults', { flags: currentFlags })
}

/**
 * Initialize feature flags system
 */
export async function initializeFeatureFlags(): Promise<void> {
  logger.info('Initializing feature flags system')
  await loadFeatureFlags()
}
