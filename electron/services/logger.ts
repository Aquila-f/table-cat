/**
 * Logging Service
 *
 * Provides structured logging with rotating files, crash reporting, and multiple log levels.
 * Logs are written to both console (development) and files (production).
 */

import { app } from 'electron'
import { promises as fs } from 'fs'
import path from 'path'

export interface LogLevel {
  DEBUG: 0
  INFO: 1
  WARN: 2
  ERROR: 3
}

export const LOG_LEVELS: LogLevel = {
  DEBUG: 0,
  INFO: 1,
  WARN: 2,
  ERROR: 3,
} as const

type LogLevelKey = keyof LogLevel
type LogLevelValue = LogLevel[LogLevelKey]

interface LogEntry {
  timestamp: string
  level: LogLevelKey
  module: string
  message: string
  meta?: Record<string, unknown> | undefined
  error?:
    | {
        message: string
        stack?: string | undefined
        name: string
      }
    | undefined
}

class Logger {
  private module: string
  private logLevel: LogLevelValue
  private logDir: string
  private maxLogFiles = 10
  private maxLogSize = 10 * 1024 * 1024 // 10MB

  constructor(module: string, logLevel: LogLevelValue = LOG_LEVELS.INFO) {
    this.module = module
    this.logLevel = logLevel
    this.logDir = path.join(app.getPath('userData'), 'logs')
    this.ensureLogDirectory()
  }

  private async ensureLogDirectory(): Promise<void> {
    try {
      await fs.mkdir(this.logDir, { recursive: true })
    } catch (error) {
      console.error('Failed to create log directory:', error)
    }
  }

  private formatLogEntry(entry: LogEntry): string {
    const { timestamp, level, module, message, meta, error } = entry
    let logLine = `[${timestamp}] ${level.padEnd(5)} ${module}: ${message}`

    if (meta && Object.keys(meta).length > 0) {
      logLine += ` | meta: ${JSON.stringify(meta)}`
    }

    if (error) {
      logLine += ` | error: ${error.name}: ${error.message}`
      if (error.stack) {
        logLine += `\\n${error.stack}`
      }
    }

    return logLine
  }

  private async writeToFile(entry: LogEntry): Promise<void> {
    try {
      const logFile = path.join(this.logDir, 'application.log')
      const logLine = `${this.formatLogEntry(entry)}\\n`

      // Check file size and rotate if necessary
      try {
        const stats = await fs.stat(logFile)
        if (stats.size > this.maxLogSize) {
          await this.rotateLogFile(logFile)
        }
      } catch {
        // File doesn't exist, will be created
      }

      await fs.appendFile(logFile, logLine, 'utf-8')
    } catch (error) {
      console.error('Failed to write to log file:', error)
    }
  }

  private async rotateLogFile(currentLogFile: string): Promise<void> {
    try {
      // Rotate existing log files
      for (let i = this.maxLogFiles - 1; i >= 1; i--) {
        const oldFile = `${currentLogFile}.${i}`
        const newFile = `${currentLogFile}.${i + 1}`

        try {
          await fs.rename(oldFile, newFile)
        } catch {
          // File doesn't exist, continue
        }
      }

      // Move current log to .1
      await fs.rename(currentLogFile, `${currentLogFile}.1`)

      // Remove oldest log file if it exists
      try {
        await fs.unlink(`${currentLogFile}.${this.maxLogFiles}`)
      } catch {
        // File doesn't exist, that's fine
      }
    } catch (error) {
      console.error('Failed to rotate log file:', error)
    }
  }

  private async log(
    level: LogLevelKey,
    message: string,
    error?: Error,
    meta?: Record<string, unknown>
  ): Promise<void> {
    if (LOG_LEVELS[level] < this.logLevel) {
      return
    }

    const entry: LogEntry = {
      timestamp: new Date().toISOString(),
      level,
      module: this.module,
      message,
      meta,
    }

    if (error) {
      entry.error = {
        name: error.name,
        message: error.message,
        stack: error.stack ?? undefined,
      }
    }

    // Console output in development
    if (process.env['NODE_ENV'] === 'development') {
      const consoleMethod = level === 'ERROR' ? 'error' : level === 'WARN' ? 'warn' : 'log'
      // eslint-disable-next-line no-console
      console[consoleMethod](this.formatLogEntry(entry))
    }

    // Always write to file
    await this.writeToFile(entry)
  }

  async debug(message: string, meta?: Record<string, unknown>): Promise<void> {
    await this.log('DEBUG', message, undefined, meta)
  }

  async info(message: string, meta?: Record<string, unknown>): Promise<void> {
    await this.log('INFO', message, undefined, meta)
  }

  async warn(message: string, meta?: Record<string, unknown>): Promise<void> {
    await this.log('WARN', message, undefined, meta)
  }

  async error(message: string, error?: Error, meta?: Record<string, unknown>): Promise<void> {
    await this.log('ERROR', message, error, meta)
  }
}

// Logger factory
const loggers = new Map<string, Logger>()

export function createLogger(module: string, logLevel?: LogLevelValue): Logger {
  if (!loggers.has(module)) {
    loggers.set(module, new Logger(module, logLevel))
  }
  return loggers.get(module)!
}

// Global error handlers
export function setupGlobalErrorHandlers(): void {
  const logger = createLogger('global-error-handler')

  process.on('uncaughtException', error => {
    logger.error('Uncaught exception', error)
    // Don't exit immediately in development
    if (process.env['NODE_ENV'] !== 'development') {
      process.exit(1)
    }
  })

  process.on('unhandledRejection', (reason, promise) => {
    const error = reason instanceof Error ? reason : new Error(String(reason))
    logger.error('Unhandled promise rejection', error, { promise: promise.toString() })
  })
}
