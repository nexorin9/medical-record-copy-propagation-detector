import natural from 'natural';
import { createErrorHandler } from '../utils/error-handler';

export interface FingerprintResult {
  docId: string;
  fingerprint: string;
  tokens: string[];
  timestamp: number;
}

/**
 * 验证文本输入
 */
function validateTextInput(text: string, docId: string): { valid: boolean; error?: string } {
  if (!text || text.trim().length === 0) {
    return { valid: false, error: `文档 ${docId} 内容为空` };
  }

  // 检查是否只包含空白字符和控制字符
  const cleaned = text.replace(/[\s\u0000-\u001F\u007F-\u009F]/g, '');
  if (cleaned.length === 0) {
    return { valid: false, error: `文档 ${docId} 仅包含空白字符` };
  }

  return { valid: true };
}

/**
 * Simple Chinese tokenizer using character n-grams
 * Falls back to whitespace tokenization for non-Chinese text
 */
function tokenizeChinese(text: string): string[] {
  // Check if text contains Chinese characters
  const hasChinese = /[\u4e00-\u9fa5]/.test(text);

  if (hasChinese) {
    // Use character-level n-grams for Chinese text (more robust)
    const chars: string[] = [];
    for (const char of text) {
      if (/[\u4e00-\u9fa5]/.test(char)) {
        chars.push(char);
      } else if (/\s/.test(char)) {
        // Keep track of word boundaries with special token
        chars.push(' ');
      }
    }

    // Filter out spaces and create character n-grams of size 2-4
    const chineseChars = chars.filter(c => c !== ' ');
    const tokens: string[] = [];

    // Character bigrams and trigrams for Chinese
    for (let i = 0; i <= chineseChars.length - 2; i++) {
      tokens.push(chineseChars.slice(i, i + 2).join(''));
    }
    for (let i = 0; i <= chineseChars.length - 3; i++) {
      tokens.push(chineseChars.slice(i, i + 3).join(''));
    }

    return tokens.filter(t => t.length >= 2);
  } else {
    // For non-Chinese text, use standard whitespace tokenization
    return text.split(/\s+/).filter(t => t.length >= 2);
  }
}

/**
 * SimHash fingerprint engine for Chinese medical records
 * Uses character n-gram tokenization with SimHash algorithm
 */
export class SimhashEngine {
  private cache: Map<string, FingerprintResult> = new Map();
  private ngramSize: number;
  private hashBits: number;
  private errorHandler = createErrorHandler();

  constructor(ngramSize: number = 3, hashBits: number = 64) {
    this.ngramSize = ngramSize;
    this.hashBits = hashBits;
  }

  /**
   * 获取错误处理器
   */
  getErrorHandler() {
    return this.errorHandler;
  }

  /**
   * 清理缓存
   */
  clearCache(): void {
    this.cache.clear();
  }

  /**
   * 获取缓存大小
   */
  getCacheSize(): number {
    return this.cache.size;
  }

  /**
   * Tokenize Chinese text using character n-grams
   */
  tokenize(text: string): string[] {
    return tokenizeChinese(text);
  }

  /**
   * Create n-grams from tokens
   */
  createNgrams(tokens: string[], n: number): string[] {
    const ngrams: string[] = [];
    for (let i = 0; i <= tokens.length - n; i++) {
      ngrams.push(tokens.slice(i, i + n).join(' '));
    }
    return ngrams;
  }

  /**
   * Compute SimHash fingerprint for text
   */
  computeFingerprint(docId: string, text: string, timestamp?: number): FingerprintResult {
    // 清理特殊字符
    const cleanedText = this.errorHandler.sanitizeString(text);

    // 验证输入
    const validation = validateTextInput(cleanedText, docId);
    if (!validation.valid) {
      this.errorHandler.logWarning('INVALID_TEXT_INPUT', validation.error!, docId);
      // 返回一个特殊标记的空指纹
      return {
        docId,
        fingerprint: '',
        tokens: [],
        timestamp: timestamp || Date.now()
      };
    }

    // Check cache first
    const cacheKey = `${docId}:${cleanedText}`;
    if (this.cache.has(cacheKey)) {
      return this.cache.get(cacheKey)!;
    }

    // Tokenize text (Chinese character n-grams or whitespace)
    const tokens = this.tokenize(cleanedText);

    // Create n-grams
    const ngrams = this.createNgrams(tokens, this.ngramSize);

    // Compute hash values for each n-gram
    const hashBits = this.hashBits;
    const v = new Array(hashBits).fill(0);

    for (const ngram of ngrams) {
      const hash = this.hashString(ngram);
      for (let i = 0; i < hashBits; i++) {
        // Check if bit i is set
        const bitValue = (hash >> i) & 1;
        v[i] += bitValue === 1 ? 1 : -1;
      }
    }

    // Generate fingerprint string
    let fingerprint = '';
    for (let i = 0; i < hashBits; i++) {
      fingerprint += v[i] > 0 ? '1' : '0';
    }

    const result: FingerprintResult = {
      docId,
      fingerprint,
      tokens,
      timestamp: timestamp || Date.now()
    };

    // Cache result
    this.cache.set(cacheKey, result);

    return result;
  }

  /**
   * Hash string to a numeric value
   * Using a simple but consistent djb2-like hash
   */
  private hashString(str: string): number {
    let hash = 5381;
    for (let i = 0; i < str.length; i++) {
      hash = (hash << 5) + hash + str.charCodeAt(i);
      hash = hash & hash; // Convert to 32bit integer
    }
    return Math.abs(hash);
  }

  /**
   * Compute Hamming distance between two fingerprints
   */
  getHammingDistance(fp1: string, fp2: string): number {
    // 处理空指纹（可能是无效输入）
    if (!fp1 || !fp2) {
      return fp1 === fp2 ? 0 : fp1.length + fp2.length;
    }
    if (fp1.length !== fp2.length) {
      throw new Error('Fingerprints must have the same length');
    }

    let distance = 0;
    for (let i = 0; i < fp1.length; i++) {
      if (fp1[i] !== fp2[i]) {
        distance++;
      }
    }
    return distance;
  }

  /**
   * Compute similarity based on Hamming distance
   * Returns value between 0 and 1 (1 = identical)
   */
  computeSimilarity(fp1: string, fp2: string): number {
    // 处理空指纹
    if (!fp1 || !fp2) {
      return fp1 === fp2 ? 1 : 0;
    }
    const distance = this.getHammingDistance(fp1, fp2);
    return 1 - distance / fp1.length;
  }
}

/**
 * Compute fingerprints for multiple documents
 */
export function computeFingerprints(
  docs: Array<{ id: string; text: string; timestamp?: number }>,
  engine?: SimhashEngine
): FingerprintResult[] {
  const simhashEngine = engine || new SimhashEngine();
  return docs.map(doc => simhashEngine.computeFingerprint(doc.id, doc.text, doc.timestamp));
}

/**
 * Compare two fingerprints and return similarity score
 */
export function compareFingerprints(fp1: string, fp2: string): number {
  const engine = new SimhashEngine();
  return engine.computeSimilarity(fp1, fp2);
}
