import fs from 'fs';
import path from 'path';

/**
 * 错误处理配置接口
 */
export interface ErrorHandlerConfig {
  maxFileSizeBytes: number; // 最大文件大小（字节），默认 50MB
  chunkSizeBytes: number; // 分块读取大小，默认 1MB
  encoding: BufferEncoding; // 文件编码，默认 utf-8
  skipEmptyFiles: boolean; // 跳过空文件，默认 true
  warnOnEncodingIssues: boolean; // 编码问题时发出警告，默认 true
}

/**
 * 错误/警告信息接口
 */
export interface ErrorInfo {
  type: 'error' | 'warning';
  code: string;
  message: string;
  filePath?: string;
  details?: any;
}

/**
 * 文件读取结果接口
 */
export interface FileReadResult {
  content: string;
  warnings: ErrorInfo[];
  isTruncated: boolean;
  wasChunked: boolean;
}

/**
 * 默认配置
 */
const DEFAULT_CONFIG: ErrorHandlerConfig = {
  maxFileSizeBytes: 50 * 1024 * 1024, // 50MB
  chunkSizeBytes: 1024 * 1024, // 1MB
  encoding: 'utf-8',
  skipEmptyFiles: true,
  warnOnEncodingIssues: true
};

/**
 * 边界情况错误处理器
 * 统一处理：空文件、超大文件、格式错误、循环引用、编码问题
 */
export class ErrorHandler {
  private config: ErrorHandlerConfig;
  private errors: ErrorInfo[] = [];
  private warnings: ErrorInfo[] = [];

  constructor(config: Partial<ErrorHandlerConfig> = {}) {
    this.config = { ...DEFAULT_CONFIG, ...config };
  }

  /**
   * 记录错误
   */
  logError(code: string, message: string, filePath?: string, details?: any): void {
    this.errors.push({ type: 'error', code, message, filePath, details });
  }

  /**
   * 记录警告
   */
  logWarning(code: string, message: string, filePath?: string, details?: any): void {
    this.warnings.push({ type: 'warning', code, message, filePath, details });
  }

  /**
   * 获取所有错误
   */
  getErrors(): ErrorInfo[] {
    return [...this.errors];
  }

  /**
   * 获取所有警告
   */
  getWarnings(): ErrorInfo[] {
    return [...this.warnings];
  }

  /**
   * 清除所有记录
   */
  clear(): void {
    this.errors = [];
    this.warnings = [];
  }

  /**
   * 检查文件是否存在且不为空
   */
  validateFileExists(filePath: string): boolean {
    if (!fs.existsSync(filePath)) {
      this.logError('FILE_NOT_FOUND', `文件不存在: ${filePath}`, filePath);
      return false;
    }

    const stats = fs.statSync(filePath);
    if (stats.size === 0) {
      if (this.config.skipEmptyFiles) {
        this.logWarning('EMPTY_FILE', `空文件已跳过: ${filePath}`, filePath);
        return false;
      } else {
        this.logError('EMPTY_FILE', `空文件: ${filePath}`, filePath);
        return false;
      }
    }

    return true;
  }

  /**
   * 检查文件大小是否超限
   */
  validateFileSize(filePath: string): { valid: boolean; isLarge: boolean; stats: fs.Stats } {
    const stats = fs.statSync(filePath);
    const isLarge = stats.size > this.config.maxFileSizeBytes;

    if (isLarge) {
      this.logWarning(
        'LARGE_FILE',
        `大文件检测: ${filePath} (${this.formatBytes(stats.size)})`,
        filePath,
        {
          size: stats.size,
          maxSize: this.config.maxFileSizeBytes
        }
      );
    }

    return { valid: !isLarge, isLarge, stats };
  }

  /**
   * 读取文件内容，带边界情况处理
   */
  readFileWithErrorHandling(filePath: string): FileReadResult {
    const warnings: ErrorInfo[] = [];
    let isTruncated = false;
    let wasChunked = false;

    // 检查文件是否存在
    if (!fs.existsSync(filePath)) {
      this.logError('FILE_NOT_FOUND', `文件不存在: ${filePath}`, filePath);
      return { content: '', warnings: [], isTruncated: false, wasChunked: false };
    }

    let content = '';
    const stats = fs.statSync(filePath);

    // 处理空文件
    if (stats.size === 0) {
      if (this.config.skipEmptyFiles) {
        this.logWarning('EMPTY_FILE', `空文件已跳过: ${filePath}`, filePath);
        return {
          content: '',
          warnings: [this.warnings[this.warnings.length - 1]],
          isTruncated: false,
          wasChunked: false
        };
      } else {
        this.logWarning('EMPTY_FILE', `空文件: ${filePath}`, filePath);
        return {
          content: '',
          warnings: [this.warnings[this.warnings.length - 1]],
          isTruncated: false,
          wasChunked: false
        };
      }
    }

    // 处理超大文件 - 使用分块读取
    if (stats.size > this.config.maxFileSizeBytes) {
      warnings.push({
        type: 'warning',
        code: 'LARGE_FILE_CHUNKED',
        message: `超大文件使用分块读取: ${filePath} (${this.formatBytes(stats.size)})`,
        filePath,
        details: { size: stats.size }
      });
      wasChunked = true;
      isTruncated = true;
      content = this.readFileChunked(filePath, warnings);
    } else {
      // 普通文件读取
      try {
        content = fs.readFileSync(filePath, this.config.encoding);
        // 处理 BOM
        content = this.removeBOM(content, filePath, warnings);
      } catch (err: any) {
        // 编码错误处理
        if (this.config.warnOnEncodingIssues) {
          this.handleEncodingError(filePath, err, warnings);
        }
        // 尝试用其他编码读取
        content = this.readFileWithFallbackEncoding(filePath, warnings);
      }
    }

    // 检查内容是否为空（读取后）
    if (content.trim().length === 0) {
      if (this.config.skipEmptyFiles) {
        warnings.push({
          type: 'warning',
          code: 'EMPTY_CONTENT',
          message: `文件内容为空或仅包含空白字符: ${filePath}`,
          filePath
        });
      }
    }

    return { content, warnings, isTruncated, wasChunked };
  }

  /**
   * 分块读取大文件
   */
  private readFileChunked(filePath: string, warnings: ErrorInfo[]): string {
    const chunks: string[] = [];
    let totalRead = 0;
    const maxBytes = this.config.maxFileSizeBytes;

    const fd = fs.openSync(filePath, 'r');
    const buffer = Buffer.alloc(this.config.chunkSizeBytes);

    try {
      let bytesRead = fs.readSync(fd, buffer, 0, this.config.chunkSizeBytes, totalRead);
      totalRead += bytesRead;

      while (bytesRead > 0 && totalRead <= maxBytes) {
        chunks.push(buffer.toString(this.config.encoding, 0, bytesRead));
        bytesRead = fs.readSync(fd, buffer, 0, this.config.chunkSizeBytes, totalRead);
        totalRead += bytesRead;
      }

      if (totalRead > maxBytes) {
        warnings.push({
          type: 'warning',
          code: 'FILE_TRUNCATED',
          message: `文件已被截断以避免内存问题: ${filePath}`,
          filePath,
          details: { readBytes: totalRead, maxBytes }
        });
      }
    } finally {
      fs.closeSync(fd);
    }

    return chunks.join('');
  }

  /**
   * 移除 UTF-8 BOM
   */
  private removeBOM(content: string, filePath: string, warnings: ErrorInfo[]): string {
    if (content.charCodeAt(0) === 0xfeff) {
      warnings.push({
        type: 'warning',
        code: 'BOM_REMOVED',
        message: `已移除文件BOM标记: ${filePath}`,
        filePath
      });
      return content.slice(1);
    }
    return content;
  }

  /**
   * 处理编码错误
   */
  private handleEncodingError(filePath: string, err: any, warnings: ErrorInfo[]): void {
    warnings.push({
      type: 'warning',
      code: 'ENCODING_ERROR',
      message: `编码错误，使用兼容模式读取: ${filePath}`,
      filePath,
      details: { error: err.message }
    });
  }

  /**
   * 使用备用编码读取文件
   */
  private readFileWithFallbackEncoding(filePath: string, warnings: ErrorInfo[]): string {
    const encodings: BufferEncoding[] = ['utf-8', 'latin1', 'ascii', 'utf16le'];

    for (const enc of encodings) {
      try {
        const content = fs.readFileSync(filePath, enc);
        warnings.push({
          type: 'warning',
          code: 'FALLBACK_ENCODING',
          message: `使用备用编码 ${enc} 读取: ${filePath}`,
          filePath,
          details: { encoding: enc }
        });
        return content;
      } catch {
        continue;
      }
    }

    warnings.push({
      type: 'error',
      code: 'UNREADABLE_FILE',
      message: `无法使用任何编码读取文件: ${filePath}`,
      filePath
    });
    return '';
  }

  /**
   * 检测传播链中的循环引用
   * 使用 DFS 检测图中是否存在环
   */
  detectCyclesInPropagationChain(
    nodes: Map<string, { docId: string; timestamp: number }>,
    edges: Map<string, { source: string; target: string }>
  ): { hasCycle: boolean; cycleNodes: string[] } {
    const visited = new Set<string>();
    const recursionStack = new Set<string>();
    const cycleNodes: string[] = [];

    // 构建邻接表
    const adjacencyList = new Map<string, string[]>();
    for (const [key, edge] of edges) {
      if (!adjacencyList.has(edge.source)) {
        adjacencyList.set(edge.source, []);
      }
      adjacencyList.get(edge.source)!.push(edge.target);
    }

    // DFS 检测环
    const dfs = (nodeId: string, path: string[]): boolean => {
      visited.add(nodeId);
      recursionStack.add(nodeId);

      const neighbors = adjacencyList.get(nodeId) || [];
      for (const neighbor of neighbors) {
        if (!visited.has(neighbor)) {
          if (dfs(neighbor, [...path, neighbor])) {
            return true;
          }
        } else if (recursionStack.has(neighbor)) {
          // 发现环
          const cycleStart = path.indexOf(neighbor);
          if (cycleStart !== -1) {
            cycleNodes.push(...path.slice(cycleStart));
          } else {
            cycleNodes.push(...path, neighbor);
          }
          return true;
        }
      }

      recursionStack.delete(nodeId);
      return false;
    };

    // 对所有节点执行 DFS
    for (const [nodeId] of nodes) {
      if (!visited.has(nodeId)) {
        if (dfs(nodeId, [nodeId])) {
          return { hasCycle: true, cycleNodes: [...new Set(cycleNodes)] };
        }
      }
    }

    return { hasCycle: false, cycleNodes: [] };
  }

  /**
   * 处理格式错误
   */
  handleFormatError(
    format: string,
    content: string,
    filePath: string
  ): { valid: boolean; error?: string } {
    switch (format.toLowerCase()) {
      case 'json':
        return this.validateJsonFormat(content, filePath);
      case 'csv':
        return this.validateCsvFormat(content, filePath);
      default:
        return { valid: true };
    }
  }

  /**
   * 验证 JSON 格式
   */
  private validateJsonFormat(
    content: string,
    filePath: string
  ): { valid: boolean; error?: string } {
    try {
      JSON.parse(content);
      return { valid: true };
    } catch (err: any) {
      const errorMsg = `JSON 格式错误: ${filePath}`;
      this.logError('INVALID_JSON', errorMsg, filePath, { error: err.message });
      return { valid: false, error: `${errorMsg}\n  详情: ${err.message}` };
    }
  }

  /**
   * 验证 CSV 格式
   */
  private validateCsvFormat(content: string, filePath: string): { valid: boolean; error?: string } {
    const lines = content.split('\n');

    if (lines.length < 2) {
      const errorMsg = `CSV 文件至少需要包含表头和一行数据: ${filePath}`;
      this.logError('INVALID_CSV', errorMsg, filePath, { lines: lines.length });
      return { valid: false, error: errorMsg };
    }

    // 检查列数一致性
    const headerCols = lines[0].split(',').length;
    for (let i = 1; i < Math.min(lines.length, 10); i++) {
      const rowCols = lines[i].split(',').length;
      if (rowCols !== headerCols) {
        const errorMsg = `CSV 列数不一致: ${filePath} (行 ${i + 1})`;
        this.logError('INVALID_CSV_COLUMNS', errorMsg, filePath, {
          expected: headerCols,
          actual: rowCols,
          line: i + 1
        });
        return { valid: false, error: errorMsg };
      }
    }

    return { valid: true };
  }

  /**
   * 清理字符串中的特殊字符
   */
  sanitizeString(input: string): string {
    // 移除零宽字符和控制字符
    return input
      .replace(/[\u0000-\u001F\u007F-\u009F]/g, '') // 移除控制字符
      .replace(/\u200B/g, '') // 移除零宽空格
      .replace(/\u200C/g, '') // 移除零宽非连接符
      .replace(/\u200D/g, '') // 移除零宽连接符
      .replace(/\uFEFF/g, ''); // 移除 BOM
  }

  /**
   * 格式化字节大小
   */
  private formatBytes(bytes: number): string {
    if (bytes < 1024) {
      return `${bytes} B`;
    }
    if (bytes < 1024 * 1024) {
      return `${(bytes / 1024).toFixed(2)} KB`;
    }
    if (bytes < 1024 * 1024 * 1024) {
      return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
    }
    return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
  }

  /**
   * 获取错误摘要
   */
  getErrorSummary(): {
    errorCount: number;
    warningCount: number;
    errors: ErrorInfo[];
    warnings: ErrorInfo[];
  } {
    return {
      errorCount: this.errors.length,
      warningCount: this.warnings.length,
      errors: [...this.errors],
      warnings: [...this.warnings]
    };
  }

  /**
   * 打印错误摘要
   */
  printSummary(): void {
    if (this.warnings.length > 0) {
      console.log('\n[警告摘要]');
      for (const w of this.warnings) {
        console.log(`  ⚠ [${w.code}] ${w.message}`);
        if (w.details) {
          console.log('    详情:', w.details);
        }
      }
    }

    if (this.errors.length > 0) {
      console.log('\n[错误摘要]');
      for (const e of this.errors) {
        console.log(`  ✗ [${e.code}] ${e.message}`);
        if (e.details) {
          console.log('    详情:', e.details);
        }
      }
    }
  }
}

/**
 * 全局错误处理器实例
 */
export const globalErrorHandler = new ErrorHandler();

/**
 * 创建专用错误处理器
 */
export function createErrorHandler(config?: Partial<ErrorHandlerConfig>): ErrorHandler {
  return new ErrorHandler(config);
}

/**
 * 验证 JSON 字符串是否有效
 */
export function isValidJson(str: string): boolean {
  try {
    JSON.parse(str);
    return true;
  } catch {
    return false;
  }
}

/**
 * 安全解析 JSON（带默认值）
 */
export function safeJsonParse<T>(str: string, defaultValue: T): T {
  try {
    return JSON.parse(str);
  } catch {
    return defaultValue;
  }
}
