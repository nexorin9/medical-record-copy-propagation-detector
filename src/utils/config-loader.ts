import * as fs from 'fs';
import * as path from 'path';

export interface ConfigFile {
  inputDir?: string;
  outputDir?: string;
  threshold?: number;
  format?: string;
  parallel?: number;
  verbose?: boolean;
}

export interface AnalyzerConfig {
  inputDir: string;
  outputDir: string;
  threshold: number;
  format: string;
  parallel: number;
  verbose: boolean;
}

const DEFAULT_CONFIG: ConfigFile = {
  inputDir: './data',
  outputDir: './output',
  threshold: 0.85,
  format: 'all',
  parallel: 4,
  verbose: false
};

/**
 * Load configuration from a JSON file
 */
export function loadConfigFile(configPath: string): ConfigFile {
  if (!fs.existsSync(configPath)) {
    throw new Error(`配置文件不存在: ${configPath}`);
  }

  const content = fs.readFileSync(configPath, 'utf-8');
  let config: ConfigFile;

  try {
    config = JSON.parse(content);
  } catch (e) {
    throw new Error(`配置文件格式错误，无法解析 JSON: ${configPath}`);
  }

  return config;
}

/**
 * Validate configuration values
 */
export function validateConfig(config: ConfigFile): string[] {
  const errors: string[] = [];

  if (config.threshold !== undefined) {
    if (typeof config.threshold !== 'number' || config.threshold < 0 || config.threshold > 1) {
      errors.push('threshold 必须在 0 到 1 之间');
    }
  }

  if (config.parallel !== undefined) {
    if (typeof config.parallel !== 'number' || config.parallel < 1 || config.parallel > 32) {
      errors.push('parallel 必须在 1 到 32 之间');
    }
  }

  if (config.format !== undefined) {
    const validFormats = ['json', 'txt', 'csv', 'all'];
    if (!validFormats.includes(config.format)) {
      errors.push(`format 必须是 ${validFormats.join('/')} 之一`);
    }
  }

  return errors;
}

/**
 * Merge config file with defaults
 */
export function mergeWithDefaults(config: ConfigFile): ConfigFile {
  return {
    inputDir: config.inputDir ?? DEFAULT_CONFIG.inputDir,
    outputDir: config.outputDir ?? DEFAULT_CONFIG.outputDir,
    threshold: config.threshold ?? DEFAULT_CONFIG.threshold,
    format: config.format ?? DEFAULT_CONFIG.format,
    parallel: config.parallel ?? DEFAULT_CONFIG.parallel,
    verbose: config.verbose ?? DEFAULT_CONFIG.verbose
  };
}

/**
 * Convert ConfigFile to AnalyzerConfig
 */
export function toAnalyzerConfig(config: ConfigFile): AnalyzerConfig {
  return {
    inputDir: config.inputDir ?? DEFAULT_CONFIG.inputDir!,
    outputDir: config.outputDir ?? DEFAULT_CONFIG.outputDir!,
    threshold: config.threshold ?? DEFAULT_CONFIG.threshold!,
    format: config.format ?? DEFAULT_CONFIG.format!,
    parallel: config.parallel ?? DEFAULT_CONFIG.parallel!,
    verbose: config.verbose ?? DEFAULT_CONFIG.verbose!
  };
}

/**
 * Create default config file at the given path
 */
export function createDefaultConfig(configPath: string): void {
  const dir = path.dirname(configPath);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  fs.writeFileSync(configPath, JSON.stringify(DEFAULT_CONFIG, null, 2), 'utf-8');
}

/**
 * ConfigLoader class for loading and managing configuration
 */
export class ConfigLoader {
  private configPath: string | null = null;
  private config: ConfigFile | null = null;

  /**
   * Set config file path and load it
   */
  load(configPath: string): void {
    this.configPath = configPath;
    this.config = loadConfigFile(configPath);

    const errors = validateConfig(this.config);
    if (errors.length > 0) {
      throw new Error(`配置文件验证失败:\n  - ${errors.join('\n  - ')}`);
    }
  }

  /**
   * Get loaded configuration
   */
  getConfig(): ConfigFile {
    if (!this.config) {
      return { ...DEFAULT_CONFIG };
    }
    return mergeWithDefaults(this.config);
  }

  /**
   * Check if config is loaded
   */
  isLoaded(): boolean {
    return this.config !== null;
  }

  /**
   * Get config file path
   */
  getConfigPath(): string | null {
    return this.configPath;
  }
}

export { DEFAULT_CONFIG };
