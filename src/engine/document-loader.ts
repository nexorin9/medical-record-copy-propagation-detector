import fs from 'fs';
import path from 'path';
import { glob } from 'glob';
import { ErrorHandler, createErrorHandler } from '../utils/error-handler';

export interface MedicalRecord {
  id: string;
  dept: string;
  timestamp: string;
  content: string;
  filePath: string;
}

export interface LoadOptions {
  format: 'txt' | 'json' | 'csv' | 'all';
  recursive?: boolean;
}

/**
 * 文档加载器接口
 */
export interface IDocumentLoader {
  loadTextFile(filePath: string): Promise<string>;
  loadJsonFile(filePath: string): Promise<MedicalRecord | MedicalRecord[]>;
  loadCsvFile(filePath: string): Promise<MedicalRecord[]>;
  loadDirectory(dirPath: string, options?: LoadOptions): Promise<MedicalRecord[]>;
  parseMedicalRecord(content: string, filePath: string): MedicalRecord;
  getErrorHandler(): ErrorHandler;
}

/**
 * 多格式文档加载器
 * 支持加载 txt/json/csv 格式的病历文档
 */
export class DocumentLoader implements IDocumentLoader {
  private textEncoding: BufferEncoding = 'utf-8';
  private errorHandler: ErrorHandler;

  constructor(errorHandler?: ErrorHandler) {
    this.errorHandler = errorHandler || createErrorHandler();
  }

  /**
   * 获取错误处理器
   */
  getErrorHandler(): ErrorHandler {
    return this.errorHandler;
  }

  /**
   * 加载文本文件
   */
  async loadTextFile(filePath: string): Promise<string> {
    if (!fs.existsSync(filePath)) {
      throw new Error(`文件不存在: ${filePath}`);
    }

    const readResult = this.errorHandler.readFileWithErrorHandling(filePath);

    // 记录警告
    for (const warning of readResult.warnings) {
      console.warn(`  ⚠ ${warning.message}`);
    }

    // 检查内容是否为空
    if (readResult.content.trim().length === 0) {
      this.errorHandler.logWarning('EMPTY_CONTENT', `文件内容为空: ${filePath}`, filePath);
      return '';
    }

    // 清理特殊字符
    return this.errorHandler.sanitizeString(readResult.content);
  }

  /**
   * 加载 JSON 文件
   */
  async loadJsonFile(filePath: string): Promise<MedicalRecord | MedicalRecord[]> {
    if (!fs.existsSync(filePath)) {
      throw new Error(`文件不存在: ${filePath}`);
    }

    const readResult = this.errorHandler.readFileWithErrorHandling(filePath);

    for (const warning of readResult.warnings) {
      console.warn(`  ⚠ ${warning.message}`);
    }

    if (readResult.content.trim().length === 0) {
      this.errorHandler.logWarning('EMPTY_CONTENT', `JSON文件内容为空: ${filePath}`, filePath);
      return [];
    }

    // 验证 JSON 格式
    const validation = this.errorHandler.handleFormatError('json', readResult.content, filePath);
    if (!validation.valid) {
      throw new Error(validation.error);
    }

    const data = JSON.parse(readResult.content);
    // Handle both single object and array
    if (Array.isArray(data)) {
      return data.map(item => this.normalizeJsonRecord(item, filePath));
    }
    return this.normalizeJsonRecord(data, filePath);
  }

  /**
   * 加载 CSV 文件
   */
  async loadCsvFile(filePath: string): Promise<MedicalRecord[]> {
    if (!fs.existsSync(filePath)) {
      throw new Error(`文件不存在: ${filePath}`);
    }

    const readResult = this.errorHandler.readFileWithErrorHandling(filePath);

    for (const warning of readResult.warnings) {
      console.warn(`  ⚠ ${warning.message}`);
    }

    if (readResult.content.trim().length === 0) {
      this.errorHandler.logWarning('EMPTY_CONTENT', `CSV文件内容为空: ${filePath}`, filePath);
      return [];
    }

    // 验证 CSV 格式
    const validation = this.errorHandler.handleFormatError('csv', readResult.content, filePath);
    if (!validation.valid) {
      throw new Error(validation.error);
    }

    return this.parseCsvRecords(readResult.content, filePath);
  }

  /**
   * 加载目录中的所有文档
   */
  async loadDirectory(
    dirPath: string,
    options: LoadOptions = { format: 'all', recursive: true }
  ): Promise<MedicalRecord[]> {
    if (!fs.existsSync(dirPath)) {
      throw new Error(`目录不存在: ${dirPath}`);
    }

    const records: MedicalRecord[] = [];
    const patterns = this.getGlobPatterns(dirPath, options.format, options.recursive);

    for (const pattern of patterns) {
      const files = await glob(pattern);
      for (const file of files) {
        try {
          const ext = path.extname(file).toLowerCase();
          if (ext === '.txt') {
            const content = await this.loadTextFile(file);
            records.push(this.parseMedicalRecord(content, file));
          } else if (ext === '.json') {
            const result = await this.loadJsonFile(file);
            if (Array.isArray(result)) {
              records.push(...result);
            } else {
              records.push(result);
            }
          } else if (ext === '.csv') {
            const csvRecords = await this.loadCsvFile(file);
            records.push(...csvRecords);
          }
        } catch (error) {
          console.warn(
            `加载文件失败 ${file}: ${error instanceof Error ? error.message : String(error)}`
          );
        }
      }
    }

    return records;
  }

  /**
   * 解析文本内容为病历记录
   * txt格式: 第一行为ID, 第二行为科室, 第三行为时间, 剩余为正文
   */
  parseMedicalRecord(content: string, filePath: string): MedicalRecord {
    const lines = content
      .split('\n')
      .map(line => line.trim())
      .filter(line => line.length > 0);

    // 尝试从文件路径提取信息
    const fileName = path.basename(filePath, path.extname(filePath));
    const dirName = path.dirname(filePath);

    // 默认值
    let id = fileName;
    let dept = this.extractDeptFromPath(dirName);
    let timestamp = this.extractTimestampFromPath(dirName) || this.getCurrentTimestamp();
    let contentText = content;

    // 尝试解析标题行格式: ID|科室|时间
    if (lines.length > 0 && lines[0].includes('|')) {
      const parts = lines[0].split('|');
      if (parts.length >= 3) {
        id = parts[0].trim();
        dept = parts[1].trim();
        timestamp = parts[2].trim();
        contentText = lines.slice(1).join('\n');
      } else if (parts.length >= 2) {
        id = parts[0].trim();
        dept = parts[1].trim();
        contentText = lines.slice(2).join('\n');
      }
    } else if (lines.length >= 3) {
      // 假设第一行是ID, 第二行是科室, 第三行是时间
      id = lines[0];
      dept = lines[1];
      timestamp = lines[2];
      contentText = lines.slice(3).join('\n');
    }

    return {
      id,
      dept: dept || '未知科室',
      timestamp: timestamp || this.getCurrentTimestamp(),
      content: contentText,
      filePath
    };
  }

  /**
   * 从路径中提取科室信息
   */
  private extractDeptFromPath(dirPath: string): string {
    // 常见科室关键词
    const deptKeywords = [
      '内科',
      '外科',
      '儿科',
      '妇产科',
      '骨科',
      '神经科',
      '心内科',
      '消化科',
      '呼吸科',
      '肿瘤科',
      '急诊',
      'ICU',
      '麻醉科',
      '眼科',
      '耳鼻喉科',
      '皮肤科',
      '中医科',
      '康复科',
      '放射科',
      '检验科',
      '病理科',
      '超声科',
      '心电图',
      '药剂科',
      '信息科',
      '医务科',
      '护理部'
    ];

    for (const keyword of deptKeywords) {
      if (dirPath.includes(keyword)) {
        return keyword;
      }
    }
    return '未知科室';
  }

  /**
   * 从路径中提取时间戳
   */
  private extractTimestampFromPath(dirPath: string): string | null {
    // 匹配日期格式: YYYY-MM-DD 或 YYYYMMDD
    const dateMatch = dirPath.match(/(\d{4}[-/]\d{2}[-/]\d{2})|(\d{8})/);
    if (dateMatch) {
      const dateStr = dateMatch[0];
      return dateStr.replace(/[-/]/g, '');
    }
    return null;
  }

  /**
   * 获取当前时间戳
   */
  private getCurrentTimestamp(): string {
    const now = new Date();
    return now.toISOString().split('T')[0];
  }

  /**
   * 获取glob patterns
   * 注意：glob需要使用正斜杠，Windows路径需要转换
   */
  private getGlobPatterns(dirPath: string, format: string, recursive?: boolean): string[] {
    const recursiveStr = recursive !== false ? '**' : '*';
    // 转换为正斜杠以兼容glob
    const normalizedPath = dirPath.replace(/\\/g, '/');
    if (format === 'all') {
      return [
        `${normalizedPath}/${recursiveStr}/*.txt`,
        `${normalizedPath}/${recursiveStr}/*.json`,
        `${normalizedPath}/${recursiveStr}/*.csv`
      ];
    }
    return [`${normalizedPath}/${recursiveStr}/*.${format}`];
  }

  /**
   * 规范化JSON记录
   */
  private normalizeJsonRecord(data: any, filePath: string): MedicalRecord {
    // 支持多种JSON格式
    return {
      id: data.id || data.record_id || data.no || path.basename(filePath, '.json'),
      dept: data.dept || data.department || data.section || '未知科室',
      timestamp:
        data.timestamp || data.time || data.create_time || data.date || this.getCurrentTimestamp(),
      content: data.content || data.text || data.body || JSON.stringify(data),
      filePath
    };
  }

  /**
   * 解析CSV记录
   */
  private parseCsvRecords(content: string, filePath: string): MedicalRecord[] {
    const lines = content.split('\n').filter(line => line.trim().length > 0);
    if (lines.length < 2) {
      return [];
    }

    // 解析表头
    const headers = this.parseCsvLine(lines[0]);
    const records: MedicalRecord[] = [];

    for (let i = 1; i < lines.length; i++) {
      const values = this.parseCsvLine(lines[i]);
      if (values.length !== headers.length) {
        continue;
      }

      const record: any = {};
      headers.forEach((header, index) => {
        record[header.trim()] = values[index]?.trim() || '';
      });

      records.push(this.normalizeJsonRecord(record, filePath));
    }

    return records;
  }

  /**
   * 简单CSV行解析
   */
  private parseCsvLine(line: string): string[] {
    const result: string[] = [];
    let current = '';
    let inQuotes = false;

    for (const char of line) {
      if (char === '"') {
        inQuotes = !inQuotes;
      } else if (char === ',' && !inQuotes) {
        result.push(current);
        current = '';
      } else {
        current += char;
      }
    }
    result.push(current);
    return result;
  }
}

// 导出单例
export const documentLoader = new DocumentLoader();
