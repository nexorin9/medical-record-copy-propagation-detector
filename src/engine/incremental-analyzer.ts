import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { DocumentLoader, MedicalRecord } from './document-loader';
import { SimhashEngine, FingerprintResult, computeFingerprints } from './simhash-engine';
import { SimilarityMatcher, SimilarPair, SimilarityMatrix } from './similarity-matcher';

export interface AnalysisState {
  version: string;
  lastAnalysisTime: number;
  documents: MedicalRecord[];
  fingerprints: FingerprintResult[];
  matrix: SimilarityMatrix;
  fileSignatures: { [docId: string]: string };
  config: {
    inputDir: string;
    threshold: number;
    format: string;
  };
}

export interface ChangedFiles {
  added: MedicalRecord[];
  modified: MedicalRecord[];
  deleted: string[];
  unchanged: MedicalRecord[];
}

export interface IncrementalResult {
  similarPairs: SimilarPair[];
  changedFiles: ChangedFiles;
  processingTime: number;
  isIncremental: boolean;
}

/**
 * 增量分析器
 * 支持只分析新增或修改的文档，提升大规模数据处理效率
 */
export class IncrementalAnalyzer {
  private documentLoader: DocumentLoader;
  private simhashEngine: SimhashEngine;
  private matcher: SimilarityMatcher;
  private stateFilePath: string;
  private currentState: AnalysisState | null = null;

  constructor(
    private threshold: number = 0.85,
    private stateDir: string = './output'
  ) {
    this.documentLoader = new DocumentLoader();
    this.simhashEngine = new SimhashEngine(3, 64);
    this.matcher = new SimilarityMatcher(threshold, 100);
    this.stateFilePath = path.join(this.stateDir, '.analysis_state.json');
  }

  /**
   * 计算文件的 MD5 签名
   */
  private computeFileSignature(filePath: string): string {
    try {
      const content = fs.readFileSync(filePath);
      return crypto.createHash('md5').update(content).digest('hex');
    } catch {
      return '';
    }
  }

  /**
   * 计算文档内容的签名
   */
  private computeContentSignature(record: MedicalRecord): string {
    const content = `${record.id}|${record.dept}|${record.timestamp}|${record.content}`;
    return crypto.createHash('md5').update(content).digest('hex');
  }

  /**
   * 加载之前保存的分析状态
   */
  loadState(): AnalysisState | null {
    try {
      if (fs.existsSync(this.stateFilePath)) {
        const content = fs.readFileSync(this.stateFilePath, 'utf-8');
        const state = JSON.parse(content) as AnalysisState;
        console.log(`  ℹ 已加载历史分析状态 (${state.documents.length} 份文档)`);
        return state;
      }
    } catch (e) {
      console.warn(`  ⚠ 无法加载历史状态: ${e}`);
    }
    return null;
  }

  /**
   * 保存分析状态
   */
  saveState(state: AnalysisState): void {
    try {
      // 确保目录存在
      if (!fs.existsSync(this.stateDir)) {
        fs.mkdirSync(this.stateDir, { recursive: true });
      }
      fs.writeFileSync(this.stateFilePath, JSON.stringify(state, null, 2), 'utf-8');
      console.log(`  ✓ 分析状态已保存到 ${this.stateFilePath}`);
    } catch (e) {
      console.error(`  ✗ 保存状态失败: ${e}`);
    }
  }

  /**
   * 检测变化的文件
   */
  async detectChangedFiles(inputDir: string, format: string): Promise<ChangedFiles> {
    const currentRecords = await this.documentLoader.loadDirectory(inputDir, {
      format: format as any,
      recursive: true
    });

    const previousState = this.loadState();
    if (!previousState) {
      // 首次运行，所有文件都是新增
      return {
        added: currentRecords,
        modified: [],
        deleted: [],
        unchanged: []
      };
    }

    const previousSignatures = previousState.fileSignatures || {};
    const previousDocMap = new Map<string, MedicalRecord>();
    previousState.documents.forEach(doc => {
      previousDocMap.set(doc.id, doc);
    });

    const changed: ChangedFiles = {
      added: [],
      modified: [],
      deleted: [],
      unchanged: []
    };

    // 检查当前文件的状态
    const currentIds = new Set<string>();
    for (const record of currentRecords) {
      currentIds.add(record.id);
      const currentSig = this.computeContentSignature(record);
      const previousSig = previousSignatures[record.id];

      if (!previousSig) {
        // 新增文件
        changed.added.push(record);
      } else if (currentSig !== previousSig) {
        // 修改文件
        changed.modified.push(record);
      } else {
        // 未变化
        changed.unchanged.push(record);
      }
    }

    // 检查删除的文件
    for (const docId of Object.keys(previousSignatures)) {
      if (!currentIds.has(docId)) {
        changed.deleted.push(docId);
      }
    }

    return changed;
  }

  /**
   * 更新指纹数据
   */
  updateFingerprints(
    changedFiles: ChangedFiles,
    previousState: AnalysisState | null
  ): FingerprintResult[] {
    if (!previousState) {
      // 首次运行，计算所有指纹
      return computeFingerprints(
        changedFiles.added.map(doc => ({
          id: doc.id,
          text: doc.content,
          timestamp:
            typeof doc.timestamp === 'number' ? doc.timestamp : new Date(doc.timestamp).getTime()
        })),
        this.simhashEngine
      );
    }

    const fingerprints: FingerprintResult[] = [];
    const existingFingerprints = new Map<string, FingerprintResult>();

    // 保留未变化文件的指纹
    for (const fp of previousState.fingerprints) {
      existingFingerprints.set(fp.docId, fp);
    }

    // 处理新增文件
    for (const record of changedFiles.added) {
      const fp = this.simhashEngine.computeFingerprint(
        record.id,
        record.content,
        typeof record.timestamp === 'number'
          ? record.timestamp
          : new Date(record.timestamp).getTime()
      );
      fingerprints.push(fp);
      existingFingerprints.set(record.id, fp);
    }

    // 处理修改文件（重新计算）
    for (const record of changedFiles.modified) {
      const fp = this.simhashEngine.computeFingerprint(
        record.id,
        record.content,
        typeof record.timestamp === 'number'
          ? record.timestamp
          : new Date(record.timestamp).getTime()
      );
      fingerprints.push(fp);
      existingFingerprints.set(record.id, fp);
    }

    // 保留未变化文件的指纹
    for (const record of changedFiles.unchanged) {
      const existing = existingFingerprints.get(record.id);
      if (existing) {
        fingerprints.push(existing);
      }
    }

    return fingerprints;
  }

  /**
   * 更新相似度矩阵
   */
  updateSimilarityMatrix(
    changedFiles: ChangedFiles,
    previousState: AnalysisState | null,
    allRecords: MedicalRecord[],
    fingerprints: FingerprintResult[]
  ): SimilarityMatrix {
    if (!previousState) {
      // 首次运行，构建完整矩阵
      return this.matcher.buildSimilarityMatrix(allRecords, fingerprints);
    }

    const matrix: SimilarityMatrix = { ...previousState.matrix };
    const fpMap = new Map<string, FingerprintResult>();
    fingerprints.forEach(fp => fpMap.set(fp.docId, fp));

    // 收集所有需要重新计算的文档ID
    const needsRecalc = new Set<string>();
    changedFiles.added.forEach(r => needsRecalc.add(r.id));
    changedFiles.modified.forEach(r => needsRecalc.add(r.id));
    changedFiles.deleted.forEach(id => delete matrix[id]);

    // 移除被删除文档的相关边
    for (const docId of Object.keys(matrix)) {
      for (const deletedId of changedFiles.deleted) {
        if (matrix[docId][deletedId] !== undefined) {
          delete matrix[docId][deletedId];
        }
      }
    }

    // 重新计算与变化文档相关的相似度
    const allDocIds = allRecords.map(r => r.id);
    const allFpMap = new Map<string, FingerprintResult>();
    for (const fp of fingerprints) {
      allFpMap.set(fp.docId, fp);
    }

    // 对每对需要重新计算的文档
    for (const recalcId of needsRecalc) {
      const fp1 = allFpMap.get(recalcId);
      if (!fp1) {
        continue;
      }

      matrix[recalcId] = matrix[recalcId] || {};
      matrix[recalcId][recalcId] = 1.0;

      for (const otherId of allDocIds) {
        if (otherId === recalcId) {
          continue;
        }

        const fp2 = allFpMap.get(otherId);
        if (!fp2) {
          continue;
        }

        const similarity = this.simhashEngine.computeSimilarity(fp1.fingerprint, fp2.fingerprint);
        matrix[recalcId][otherId] = similarity;
        matrix[otherId] = matrix[otherId] || {};
        matrix[otherId][recalcId] = similarity;
      }
    }

    return matrix;
  }

  /**
   * 执行增量分析
   */
  async analyzeIncremental(
    inputDir: string,
    outputDir: string,
    format: string = 'all'
  ): Promise<IncrementalResult> {
    const startTime = Date.now();

    // 加载历史状态
    const previousState = this.loadState();

    // 检测变化的文件
    console.log('\n[增量分析] 检测文件变化...');
    const changedFiles = await this.detectChangedFiles(inputDir, format);

    console.log(`  新增: ${changedFiles.added.length} 份`);
    console.log(`  修改: ${changedFiles.modified.length} 份`);
    console.log(`  删除: ${changedFiles.deleted.length} 份`);
    console.log(`  未变: ${changedFiles.unchanged.length} 份`);

    if (
      changedFiles.added.length === 0 &&
      changedFiles.modified.length === 0 &&
      changedFiles.deleted.length === 0
    ) {
      console.log('\n  ℹ 没有检测到文件变化，使用历史结果');
      if (previousState) {
        this.currentState = previousState;
        const pairs = this.matcher.findSimilarPairs(previousState.matrix);
        return {
          similarPairs: pairs,
          changedFiles,
          processingTime: Date.now() - startTime,
          isIncremental: true
        };
      }
    }

    // 收集所有当前文档
    const allRecords: MedicalRecord[] = [
      ...changedFiles.unchanged,
      ...changedFiles.added,
      ...changedFiles.modified
    ];

    // 更新指纹
    console.log('\n[增量分析] 更新指纹...');
    const fingerprints = this.updateFingerprints(changedFiles, previousState);
    console.log(`  ✓ 已计算 ${fingerprints.length} 个指纹`);

    // 更新相似度矩阵
    console.log('\n[增量分析] 更新相似度矩阵...');
    const matrix = this.updateSimilarityMatrix(
      changedFiles,
      previousState,
      allRecords,
      fingerprints
    );

    // 查找相似对
    const similarPairs = this.matcher.findSimilarPairs(matrix);
    console.log(`  ✓ 发现 ${similarPairs.length} 对相似文档`);

    // 构建文件签名
    const fileSignatures: { [docId: string]: string } = {};
    for (const record of allRecords) {
      fileSignatures[record.id] = this.computeContentSignature(record);
    }

    // 保存状态
    const newState: AnalysisState = {
      version: '1.0.0',
      lastAnalysisTime: Date.now(),
      documents: allRecords,
      fingerprints,
      matrix,
      fileSignatures,
      config: {
        inputDir,
        threshold: this.threshold,
        format
      }
    };
    this.saveState(newState);
    this.currentState = newState;

    return {
      similarPairs,
      changedFiles,
      processingTime: Date.now() - startTime,
      isIncremental: true
    };
  }

  /**
   * 获取当前状态
   */
  getCurrentState(): AnalysisState | null {
    return this.currentState;
  }

  /**
   * 清除保存的状态
   */
  clearState(): void {
    try {
      if (fs.existsSync(this.stateFilePath)) {
        fs.unlinkSync(this.stateFilePath);
        console.log('  ✓ 已清除分析状态');
      }
    } catch (e) {
      console.error(`  ✗ 清除状态失败: ${e}`);
    }
  }

  /**
   * 检查是否存在历史状态
   */
  hasExistingState(): boolean {
    return fs.existsSync(this.stateFilePath);
  }
}

/**
 * 创建增量分析器
 */
export function createIncrementalAnalyzer(
  threshold?: number,
  stateDir?: string
): IncrementalAnalyzer {
  return new IncrementalAnalyzer(threshold, stateDir);
}
