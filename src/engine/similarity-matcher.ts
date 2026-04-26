import { SimhashEngine, FingerprintResult } from './simhash-engine';
import { MedicalRecord } from './document-loader';

export interface SimilarPair {
  sourceId: string;
  targetId: string;
  similarity: number;
  hammingDistance: number;
}

export interface SimilarityMatrix {
  [docId: string]: {
    [docId: string]: number;
  };
}

export interface MatchOptions {
  threshold?: number;
  batchSize?: number;
  maxWorkers?: number;
}

/**
 * 相似度匹配器
 * 对文档集合进行两两相似度计算，构建相似度矩阵
 */
export class SimilarityMatcher {
  private engine: SimhashEngine;
  private threshold: number;
  private batchSize: number;
  private maxWorkers: number;
  private similarityCache: Map<string, number> = new Map();

  constructor(threshold: number = 0.85, batchSize: number = 100, maxWorkers: number = 4) {
    this.engine = new SimhashEngine();
    this.threshold = threshold;
    this.batchSize = batchSize;
    this.maxWorkers = maxWorkers;
  }

  /**
   * 生成缓存键
   */
  private getCacheKey(fp1: string, fp2: string): string {
    // 确保一致的键顺序
    return fp1 <= fp2 ? `${fp1}:${fp2}` : `${fp2}:${fp1}`;
  }

  /**
   * 计算两个指纹之间的相似度（带缓存）
   */
  private computeSimilarityCached(fp1: string, fp2: string): number {
    const cacheKey = this.getCacheKey(fp1, fp2);
    if (this.similarityCache.has(cacheKey)) {
      return this.similarityCache.get(cacheKey)!;
    }

    const similarity = this.engine.computeSimilarity(fp1, fp2);
    this.similarityCache.set(cacheKey, similarity);
    return similarity;
  }

  /**
   * 构建相似度矩阵
   * @param records 病历记录列表
   * @param fingerprints 预计算的指纹列表（可选）
   * @returns 相似度矩阵
   */
  buildSimilarityMatrix(
    records: MedicalRecord[],
    fingerprints?: FingerprintResult[]
  ): SimilarityMatrix {
    // 计算所有文档的指纹
    const fps =
      fingerprints ||
      records.map(record =>
        this.engine.computeFingerprint(
          record.id,
          record.content,
          new Date(record.timestamp).getTime()
        )
      );

    const matrix: SimilarityMatrix = {};
    const n = records.length;

    // 初始化矩阵
    for (const record of records) {
      matrix[record.id] = {};
    }

    // 计算两两相似度（只计算上三角）
    for (let i = 0; i < n; i++) {
      const fp1 = fps[i];
      for (let j = i + 1; j < n; j++) {
        const fp2 = fps[j];
        const similarity = this.computeSimilarityCached(fp1.fingerprint, fp2.fingerprint);
        matrix[fp1.docId][fp2.docId] = similarity;
        matrix[fp2.docId][fp1.docId] = similarity;
      }
      // 对角线设为1（自身相似度）
      matrix[fp1.docId][fp1.docId] = 1.0;
    }

    return matrix;
  }

  /**
   * 批量构建相似度矩阵（分批处理以优化内存）
   */
  async buildSimilarityMatrixBatch(
    records: MedicalRecord[],
    fingerprints: FingerprintResult[],
    onProgress?: (processed: number, total: number) => void
  ): Promise<SimilarityMatrix> {
    const matrix: SimilarityMatrix = {};
    const n = records.length;
    const totalPairs = (n * (n - 1)) / 2;

    // 初始化矩阵
    for (const record of records) {
      matrix[record.id] = {};
    }

    let processedPairs = 0;

    // 分批处理
    for (let batchStart = 0; batchStart < n; batchStart += this.batchSize) {
      const batchEnd = Math.min(batchStart + this.batchSize, n);

      for (let i = batchStart; i < batchEnd; i++) {
        const fp1 = fingerprints[i];
        for (let j = i + 1; j < n; j++) {
          const fp2 = fingerprints[j];
          const similarity = this.computeSimilarityCached(fp1.fingerprint, fp2.fingerprint);
          matrix[fp1.docId][fp2.docId] = similarity;
          matrix[fp2.docId][fp1.docId] = similarity;
          processedPairs++;
        }
        matrix[fp1.docId][fp1.docId] = 1.0;
      }

      // 报告进度
      if (onProgress) {
        onProgress(processedPairs, totalPairs);
      }

      // 让出控制权（用于大文档集）
      if (batchEnd < n) {
        await new Promise(resolve => setImmediate(resolve));
      }
    }

    return matrix;
  }

  /**
   * 并行构建相似度矩阵（使用 Promise.all 实现并行计算）
   */
  async buildSimilarityMatrixParallel(
    records: MedicalRecord[],
    fingerprints: FingerprintResult[],
    onProgress?: (processed: number, total: number) => void
  ): Promise<SimilarityMatrix> {
    const matrix: SimilarityMatrix = {};
    const n = records.length;

    // 初始化矩阵
    for (const record of records) {
      matrix[record.id] = {};
    }

    // 将工作分成多个 chunk，每个 chunk 可以并行处理
    const chunkSize = Math.ceil(n / this.maxWorkers);
    const totalPairs = (n * (n - 1)) / 2;
    let processedPairs = 0;

    const processChunk = async (chunkIdx: number): Promise<void> => {
      const startIdx = chunkIdx * chunkSize;
      const endIdx = Math.min(startIdx + chunkSize, n);

      // 收集该 chunk 内所有需要的配对计算
      const chunkPairs: Array<{ i: number; j: number }> = [];
      for (let i = startIdx; i < endIdx; i++) {
        for (let j = i + 1; j < n; j++) {
          chunkPairs.push({ i, j });
        }
      }

      // 并行计算该 chunk 的所有相似度
      const promises = chunkPairs.map(async ({ i, j }) => {
        const fp1 = fingerprints[i];
        const fp2 = fingerprints[j];
        return this.computeSimilarityCached(fp1.fingerprint, fp2.fingerprint);
      });

      // 等待所有计算完成
      const results = await Promise.all(promises);

      // 填充矩阵
      for (let k = 0; k < chunkPairs.length; k++) {
        const { i, j } = chunkPairs[k];
        const similarity = results[k];
        const fp1 = fingerprints[i];
        const fp2 = fingerprints[j];

        matrix[fp1.docId][fp2.docId] = similarity;
        matrix[fp2.docId][fp1.docId] = similarity;
      }

      // 更新进度
      processedPairs += chunkPairs.length;
      if (onProgress) {
        onProgress(processedPairs, totalPairs);
      }
    };

    // 并行处理所有 chunks
    const chunkPromises: Promise<void>[] = [];
    for (let chunkIdx = 0; chunkIdx < this.maxWorkers; chunkIdx++) {
      if (chunkIdx * chunkSize < n) {
        chunkPromises.push(processChunk(chunkIdx));
      }
    }

    await Promise.all(chunkPromises);

    // 设置对角线
    for (let i = 0; i < n; i++) {
      matrix[fingerprints[i].docId][fingerprints[i].docId] = 1.0;
    }

    return matrix;
  }

  /**
   * 设置最大并行数
   */
  setMaxWorkers(workers: number): void {
    this.maxWorkers = Math.max(1, Math.min(32, workers));
  }

  /**
   * 获取当前最大并行数
   */
  getMaxWorkers(): number {
    return this.maxWorkers;
  }

  /**
   * 查找超过阈值的相似对
   * @param matrix 相似度矩阵
   * @param threshold 相似度阈值（可选，覆盖默认值）
   * @returns 相似对列表
   */
  findSimilarPairs(matrix: SimilarityMatrix, threshold?: number): SimilarPair[] {
    const effectiveThreshold = threshold || this.threshold;
    const pairs: SimilarPair[] = [];
    const docIds = Object.keys(matrix);

    for (let i = 0; i < docIds.length; i++) {
      const sourceId = docIds[i];
      for (let j = i + 1; j < docIds.length; j++) {
        const targetId = docIds[j];
        const similarity = matrix[sourceId][targetId];

        if (similarity >= effectiveThreshold) {
          const fp1 = this.getFingerprintByDocId(sourceId, matrix);
          const fp2 = this.getFingerprintByDocId(targetId, matrix);
          const hammingDistance = fp1 && fp2 ? this.engine.getHammingDistance(fp1, fp2) : 0;

          pairs.push({
            sourceId,
            targetId,
            similarity,
            hammingDistance
          });
        }
      }
    }

    // 按相似度降序排序
    return pairs.sort((a, b) => b.similarity - a.similarity);
  }

  /**
   * 辅助方法：根据docId获取指纹（从缓存构建的矩阵中获取）
   */
  private getFingerprintByDocId(docId: string, matrix: SimilarityMatrix): string | null {
    // 注意：由于我们使用SimHash引擎计算相似度，但指纹未存储在矩阵中
    // 这里返回null，实际的hammingDistance在后续实现中需要指纹信息
    // 为保持接口兼容，我们可以在创建SimilarPair时暂时不计算hamming distance
    return null;
  }

  /**
   * 获取某文档的所有相似文档
   * @param docId 目标文档ID
   * @param matrix 相似度矩阵
   * @param threshold 相似度阈值（可选）
   * @returns 相似文档列表，按相似度降序
   */
  getSimilarDocuments(
    docId: string,
    matrix: SimilarityMatrix,
    threshold?: number
  ): Array<{ docId: string; similarity: number }> {
    const effectiveThreshold = threshold || this.threshold;
    const similarDocs: Array<{ docId: string; similarity: number }> = [];

    const docSimilarities = matrix[docId];
    if (!docSimilarities) {
      return similarDocs;
    }

    for (const [targetId, similarity] of Object.entries(docSimilarities)) {
      if (targetId !== docId && similarity >= effectiveThreshold) {
        similarDocs.push({ docId: targetId, similarity });
      }
    }

    // 按相似度降序排序
    return similarDocs.sort((a, b) => b.similarity - a.similarity);
  }

  /**
   * 获取相似度矩阵的统计信息
   */
  getMatrixStats(matrix: SimilarityMatrix): {
    totalDocs: number;
    totalPairs: number;
    avgSimilarity: number;
    maxSimilarity: number;
    minSimilarity: number;
    pairsAboveThreshold: number;
  } {
    const docIds = Object.keys(matrix);
    const totalDocs = docIds.length;
    const totalPairs = (totalDocs * (totalDocs - 1)) / 2;

    let sumSimilarity = 0;
    let maxSimilarity = 0;
    let minSimilarity = 1;
    let pairsAboveThreshold = 0;

    for (let i = 0; i < docIds.length; i++) {
      for (let j = i + 1; j < docIds.length; j++) {
        const similarity = matrix[docIds[i]][docIds[j]];
        sumSimilarity += similarity;
        maxSimilarity = Math.max(maxSimilarity, similarity);
        minSimilarity = Math.min(minSimilarity, similarity);
        if (similarity >= this.threshold) {
          pairsAboveThreshold++;
        }
      }
    }

    return {
      totalDocs,
      totalPairs,
      avgSimilarity: totalPairs > 0 ? sumSimilarity / totalPairs : 0,
      maxSimilarity,
      minSimilarity,
      pairsAboveThreshold
    };
  }

  /**
   * 清除缓存
   */
  clearCache(): void {
    this.similarityCache.clear();
  }

  /**
   * 获取缓存大小
   */
  getCacheSize(): number {
    return this.similarityCache.size;
  }

  /**
   * 设置阈值
   */
  setThreshold(threshold: number): void {
    this.threshold = threshold;
  }

  /**
   * 获取当前阈值
   */
  getThreshold(): number {
    return this.threshold;
  }
}

/**
 * 创建相似度匹配器
 */
export function createMatcher(threshold?: number, batchSize?: number): SimilarityMatcher {
  return new SimilarityMatcher(threshold, batchSize);
}

/**
 * 快速查找文档对的相似度
 */
export function quickCompare(
  doc1: { id: string; content: string },
  doc2: { id: string; content: string },
  threshold: number = 0.85
): SimilarPair | null {
  const matcher = new SimilarityMatcher(threshold);
  const fp1 = matcher['engine'].computeFingerprint(doc1.id, doc1.content);
  const fp2 = matcher['engine'].computeFingerprint(doc2.id, doc2.content);
  const similarity = matcher['engine'].computeSimilarity(fp1.fingerprint, fp2.fingerprint);

  if (similarity >= threshold) {
    return {
      sourceId: doc1.id,
      targetId: doc2.id,
      similarity,
      hammingDistance: matcher['engine'].getHammingDistance(fp1.fingerprint, fp2.fingerprint)
    };
  }

  return null;
}
