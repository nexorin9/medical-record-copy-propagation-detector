import * as fs from 'fs';
import * as path from 'path';

export enum LogLevel {
  DEBUG = 0,
  INFO = 1,
  WARN = 2,
  ERROR = 3,
  SILENT = 4
}

export interface LogEntry {
  timestamp: string;
  level: string;
  message: string;
  module?: string;
  data?: Record<string, any>;
}

export interface LoggerConfig {
  level: LogLevel;
  outputDir: string;
  logFileName: string;
  maxFileSize: number;
  maxFiles: number;
  consoleOutput: boolean;
  fileOutput: boolean;
  jsonFormat: boolean;
}

const DEFAULT_CONFIG: LoggerConfig = {
  level: LogLevel.INFO,
  outputDir: './logs',
  logFileName: 'app.log',
  maxFileSize: 10 * 1024 * 1024, // 10MB
  maxFiles: 5,
  consoleOutput: true,
  fileOutput: true,
  jsonFormat: true
};

export class Logger {
  private config: LoggerConfig;
  private logFilePath: string;
  private fileWriteStream: fs.WriteStream | null = null;
  private moduleName: string;

  constructor(moduleName: string = 'app', config: Partial<LoggerConfig> = {}) {
    this.moduleName = moduleName;
    this.config = { ...DEFAULT_CONFIG, ...config };
    this.logFilePath = path.join(this.config.outputDir, this.config.logFileName);

    if (this.config.fileOutput) {
      this.ensureLogDirectory();
      this.rotateLogFile();
    }
  }

  private ensureLogDirectory(): void {
    if (!fs.existsSync(this.config.outputDir)) {
      fs.mkdirSync(this.config.outputDir, { recursive: true });
    }
  }

  private rotateLogFile(): void {
    try {
      if (fs.existsSync(this.logFilePath)) {
        const stats = fs.statSync(this.logFilePath);
        if (stats.size > this.config.maxFileSize) {
          const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
          const rotatedPath = this.logFilePath + '.' + timestamp + '.rotated';
          fs.renameSync(this.logFilePath, rotatedPath);

          // Clean up old rotated files
          this.cleanupOldLogs();
        }
      }
    } catch (error) {
      console.warn('[Logger] Failed to rotate log file:', error);
    }
  }

  private cleanupOldLogs(): void {
    try {
      const files = fs
        .readdirSync(this.config.outputDir)
        .filter(f => f.endsWith('.rotated'))
        .map(f => ({
          name: f,
          path: path.join(this.config.outputDir, f),
          mtime: fs.statSync(path.join(this.config.outputDir, f)).mtime.getTime()
        }))
        .sort((a, b) => b.mtime - a.mtime);

      // Keep only maxFiles
      const filesToDelete = files.slice(this.config.maxFiles);
      for (const file of filesToDelete) {
        fs.unlinkSync(file.path);
      }
    } catch (error) {
      console.warn('[Logger] Failed to cleanup old logs:', error);
    }
  }

  private getLevelName(level: LogLevel): string {
    return LogLevel[level];
  }

  private formatMessage(level: LogLevel, message: string, data?: Record<string, any>): string {
    const entry: LogEntry = {
      timestamp: new Date().toISOString(),
      level: this.getLevelName(level),
      message,
      module: this.moduleName,
      data
    };

    if (this.config.jsonFormat) {
      return JSON.stringify(entry);
    }

    // Human-readable format
    let formatted = `[${entry.timestamp}] [${entry.level}] [${entry.module}] ${message}`;
    if (data && Object.keys(data).length > 0) {
      formatted += ' ' + JSON.stringify(data);
    }
    return formatted;
  }

  private writeToFile(formattedMessage: string): void {
    if (!this.config.fileOutput) {
      return;
    }

    try {
      if (!this.fileWriteStream) {
        this.fileWriteStream = fs.createWriteStream(this.logFilePath, { flags: 'a' });
      }
      this.fileWriteStream.write(formattedMessage + '\n');
    } catch (error) {
      console.warn('[Logger] Failed to write to log file:', error);
    }
  }

  private shouldLog(level: LogLevel): boolean {
    return level >= this.config.level;
  }

  /**
   * Set log level
   */
  setLevel(level: LogLevel): void {
    this.config.level = level;
  }

  /**
   * Set log level from string
   */
  setLevelFromString(levelStr: string): void {
    const upper = levelStr.toUpperCase();
    if (upper === 'DEBUG') {
      this.config.level = LogLevel.DEBUG;
    } else if (upper === 'INFO') {
      this.config.level = LogLevel.INFO;
    } else if (upper === 'WARN' || upper === 'WARNING') {
      this.config.level = LogLevel.WARN;
    } else if (upper === 'ERROR') {
      this.config.level = LogLevel.ERROR;
    } else if (upper === 'SILENT' || upper === 'QUIET') {
      this.config.level = LogLevel.SILENT;
    }
  }

  /**
   * Get current log level
   */
  getLevel(): LogLevel {
    return this.config.level;
  }

  /**
   * Debug level log
   */
  debug(message: string, data?: Record<string, any>): void {
    if (!this.shouldLog(LogLevel.DEBUG)) {
      return;
    }

    const formatted = this.formatMessage(LogLevel.DEBUG, message, data);
    if (this.config.consoleOutput) {
      console.debug(formatted);
    }
    this.writeToFile(formatted);
  }

  /**
   * Info level log
   */
  info(message: string, data?: Record<string, any>): void {
    if (!this.shouldLog(LogLevel.INFO)) {
      return;
    }

    const formatted = this.formatMessage(LogLevel.INFO, message, data);
    if (this.config.consoleOutput) {
      console.log(formatted);
    }
    this.writeToFile(formatted);
  }

  /**
   * Warn level log
   */
  warn(message: string, data?: Record<string, any>): void {
    if (!this.shouldLog(LogLevel.WARN)) {
      return;
    }

    const formatted = this.formatMessage(LogLevel.WARN, message, data);
    if (this.config.consoleOutput) {
      console.warn(formatted);
    }
    this.writeToFile(formatted);
  }

  /**
   * Error level log
   */
  error(message: string, data?: Record<string, any>): void {
    if (!this.shouldLog(LogLevel.ERROR)) {
      return;
    }

    const formatted = this.formatMessage(LogLevel.ERROR, message, data);
    if (this.config.consoleOutput) {
      console.error(formatted);
    }
    this.writeToFile(formatted);
  }

  /**
   * Log with custom level
   */
  log(level: LogLevel, message: string, data?: Record<string, any>): void {
    switch (level) {
      case LogLevel.DEBUG:
        this.debug(message, data);
        break;
      case LogLevel.INFO:
        this.info(message, data);
        break;
      case LogLevel.WARN:
        this.warn(message, data);
        break;
      case LogLevel.ERROR:
        this.error(message, data);
        break;
    }
  }

  /**
   * Create a child logger with a different module name
   */
  child(childModuleName: string): Logger {
    return new Logger(`${this.moduleName}:${childModuleName}`, this.config);
  }

  /**
   * Flush and close the logger
   */
  async close(): Promise<void> {
    if (this.fileWriteStream) {
      await new Promise<void>(resolve => {
        this.fileWriteStream!.end(() => {
          this.fileWriteStream = null;
          resolve();
        });
      });
    }
  }

  /**
   * Get log file path
   */
  getLogFilePath(): string {
    return this.logFilePath;
  }
}

// Default application logger
export const appLogger = new Logger('mr CPD');

// Utility functions for quick logging
export function createLogger(moduleName: string): Logger {
  return new Logger(moduleName);
}

export function setDefaultLevel(level: LogLevel): void {
  appLogger.setLevel(level);
}

export function setDefaultLevelFromString(levelStr: string): void {
  appLogger.setLevelFromString(levelStr);
}
