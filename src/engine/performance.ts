import { SimhashEngine, FingerprintResult } from './simhash-engine';
import { MedicalRecord } from './document-loader';
import * as fs from 'fs';
import * as path from 'path';

/**
 * Batch processor for handling large document sets
 * Processes documents in chunks to optimize memory usage
 */
export class BatchProcessor<T, R> {
  private batchSize: number;
  private maxWorkers: number;

  constructor(batchSize: number = 100, maxWorkers: number = 4) {
    this.batchSize = batchSize;
    this.maxWorkers = maxWorkers;
  }

  /**
   * Process items in batches with optional parallel execution
   */
  async processBatch(
    items: T[],
    processor: (batch: T[]) => Promise<R[]>,
    onProgress?: (processed: number, total: number) => void
  ): Promise<R[]> {
    const results: R[] = [];
    const totalBatches = Math.ceil(items.length / this.batchSize);

    for (let i = 0; i < items.length; i += this.batchSize) {
      const batch = items.slice(i, i + this.batchSize);
      const batchResults = await processor(batch);
      results.push(...batchResults);

      if (onProgress) {
        const processed = Math.min(i + this.batchSize, items.length);
        onProgress(processed, items.length);
      }
    }

    return results;
  }

  /**
   * Process batches in parallel (limited concurrency)
   */
  async processParallel(
    items: T[],
    processor: (item: T, index: number) => Promise<R>,
    onProgress?: (completed: number, total: number) => void
  ): Promise<R[]> {
    const results: R[] = new Array(items.length);
    let completed = 0;

    const processChunk = async (start: number, end: number): Promise<void> => {
      const promises: Promise<void>[] = [];

      for (let i = start; i < end; i++) {
        promises.push(
          processor(items[i], i).then(result => {
            results[i] = result;
            completed++;
            if (onProgress) {
              onProgress(completed, items.length);
            }
          })
        );
      }

      await Promise.all(promises);
    };

    // Process in chunks based on maxWorkers
    const chunkSize = Math.ceil(items.length / this.maxWorkers);
    const chunks: Promise<void>[] = [];

    for (let i = 0; i < items.length; i += chunkSize) {
      const end = Math.min(i + chunkSize, items.length);
      chunks.push(processChunk(i, end));
    }

    await Promise.all(chunks);
    return results;
  }

  /**
   * Get optimal batch size based on item count and worker count
   */
  getOptimalBatchSize(itemCount: number): number {
    const minBatchSize = 10;
    const idealBatches = this.maxWorkers * 4; // Aim for 4 batches per worker
    const calculated = Math.ceil(itemCount / idealBatches);
    return Math.max(minBatchSize, calculated);
  }
}

/**
 * Incremental fingerprint cache for avoiding recomputation
 */
export interface FingerprintCache {
  docId: string;
  fingerprint: string;
  timestamp: number;
  filePath: string;
  fileModifiedTime: number;
  contentHash: string;
}

export class IncrementalFingerprintCache {
  private cache: Map<string, FingerprintCache> = new Map();
  private cacheFilePath: string;
  private engine: SimhashEngine;

  constructor(cacheFilePath: string = './.fingerprint-cache.json') {
    this.cacheFilePath = cacheFilePath;
    this.engine = new SimhashEngine();
  }

  /**
   * Load cache from disk
   */
  async load(): Promise<void> {
    try {
      if (fs.existsSync(this.cacheFilePath)) {
        const data = await fs.promises.readFile(this.cacheFilePath, 'utf-8');
        const cacheArray: FingerprintCache[] = JSON.parse(data);
        for (const item of cacheArray) {
          this.cache.set(item.docId, item);
        }
        console.log(`[INFO] Loaded ${this.cache.size} cached fingerprints`);
      }
    } catch (error) {
      console.warn('[WARN] Failed to load fingerprint cache:', error);
    }
  }

  /**
   * Save cache to disk
   */
  async save(): Promise<void> {
    try {
      const cacheArray = Array.from(this.cache.values());
      await fs.promises.writeFile(this.cacheFilePath, JSON.stringify(cacheArray, null, 2), 'utf-8');
    } catch (error) {
      console.warn('[WARN] Failed to save fingerprint cache:', error);
    }
  }

  /**
   * Calculate content hash for change detection
   */
  private async calculateContentHash(content: string): Promise<string> {
    const crypto = await import('crypto');
    return crypto.createHash('md5').update(content).digest('hex');
  }

  /**
   * Get file modified time
   */
  private getFileModifiedTime(filePath: string): number {
    try {
      const stat = fs.statSync(filePath);
      return stat.mtimeMs;
    } catch {
      return 0;
    }
  }

  /**
   * Check if document needs recomputation
   */
  async needsUpdate(
    docId: string,
    content: string,
    filePath: string
  ): Promise<{ needsUpdate: boolean; cachedFingerprint?: string }> {
    const cached = this.cache.get(docId);

    if (!cached) {
      return { needsUpdate: true };
    }

    const fileModifiedTime = this.getFileModifiedTime(filePath);
    const contentHash = await this.calculateContentHash(content);

    if (
      cached.filePath !== filePath ||
      cached.fileModifiedTime !== fileModifiedTime ||
      cached.contentHash !== contentHash
    ) {
      return { needsUpdate: true };
    }

    return { needsUpdate: false, cachedFingerprint: cached.fingerprint };
  }

  /**
   * Compute and cache fingerprint for a document
   */
  async computeAndCache(
    docId: string,
    content: string,
    filePath: string,
    timestamp?: number
  ): Promise<FingerprintResult> {
    const fingerprint = this.engine.computeFingerprint(docId, content, timestamp);

    const fileModifiedTime = this.getFileModifiedTime(filePath);
    const contentHash = await this.calculateContentHash(content);

    this.cache.set(docId, {
      docId,
      fingerprint: fingerprint.fingerprint,
      timestamp: fingerprint.timestamp,
      filePath,
      fileModifiedTime,
      contentHash
    });

    return fingerprint;
  }

  /**
   * Get cached fingerprint directly
   */
  getCached(docId: string): FingerprintCache | undefined {
    return this.cache.get(docId);
  }

  /**
   * Clear the cache
   */
  clear(): void {
    this.cache.clear();
  }

  /**
   * Get cache size
   */
  size(): number {
    return this.cache.size;
  }
}

/**
 * Streaming file reader for large documents
 */
export class StreamingDocumentReader {
  private chunkSize: number = 64 * 1024; // 64KB chunks

  /**
   * Read file in streaming mode for memory efficiency
   */
  async *readFileStream(filePath: string): AsyncGenerator<string, void, unknown> {
    const handle = await fs.promises.open(filePath, 'r');
    try {
      const buffer = Buffer.alloc(this.chunkSize);
      let remaining = '';

      while (true) {
        const { bytesRead } = await handle.read(buffer, 0, this.chunkSize);
        if (bytesRead === 0) {
          break;
        }

        const chunk = buffer.slice(0, bytesRead).toString('utf-8');
        const combined = remaining + chunk;
        const lines = combined.split('\n');

        // Keep the last incomplete line for next chunk
        remaining = lines.pop() || '';

        for (const line of lines) {
          yield line;
        }
      }

      // Yield any remaining content
      if (remaining) {
        yield remaining;
      }
    } finally {
      await handle.close();
    }
  }

  /**
   * Read large file and return content (for smaller files)
   */
  async readLargeFile(filePath: string, maxSize: number = 10 * 1024 * 1024): Promise<string> {
    const stat = await fs.promises.stat(filePath);
    if (stat.size > maxSize) {
      throw new Error(`File too large: ${filePath} (${stat.size} bytes, max ${maxSize})`);
    }
    return fs.promises.readFile(filePath, 'utf-8');
  }

  /**
   * Set chunk size for streaming
   */
  setChunkSize(size: number): void {
    this.chunkSize = size;
  }
}

/**
 * Progress tracker for long-running operations
 */
export class ProgressTracker {
  private total: number;
  private current: number;
  private startTime: number;
  private tasks: Map<string, { start: number; end?: number; weight?: number }> = new Map();
  private taskWeights: Map<string, number> = new Map();
  private lastUpdateTime: number;
  private lastUpdateProgress: number;

  constructor(total: number) {
    this.total = total;
    this.current = 0;
    this.startTime = Date.now();
    this.lastUpdateTime = Date.now();
    this.lastUpdateProgress = 0;
  }

  /**
   * Set weighted progress (for tasks with different weights)
   */
  setTaskWeight(taskName: string, weight: number): void {
    this.taskWeights.set(taskName, weight);
    this.tasks.get(taskName)!.weight = weight;
  }

  /**
   * Start tracking a named task
   */
  startTask(taskName: string, weight?: number): void {
    this.tasks.set(taskName, { start: Date.now(), weight });
    if (weight !== undefined) {
      this.taskWeights.set(taskName, weight);
    }
  }

  /**
   * Complete a named task
   */
  completeTask(taskName: string): void {
    const task = this.tasks.get(taskName);
    if (task) {
      task.end = Date.now();
    }
  }

  /**
   * Update progress
   */
  update(completed: number = 1): void {
    this.current = Math.min(this.current + completed, this.total);
    this.lastUpdateTime = Date.now();
    this.lastUpdateProgress = this.current;
  }

  /**
   * Set absolute progress value
   */
  setProgress(value: number): void {
    this.current = Math.min(value, this.total);
    this.lastUpdateTime = Date.now();
    this.lastUpdateProgress = this.current;
  }

  /**
   * Get progress percentage
   */
  getProgress(): number {
    return this.total > 0 ? (this.current / this.total) * 100 : 0;
  }

  /**
   * Get current progress as fraction
   */
  getProgressFraction(): { current: number; total: number; percentage: number } {
    const percentage = this.total > 0 ? (this.current / this.total) * 100 : 0;
    return { current: this.current, total: this.total, percentage };
  }

  /**
   * Estimate remaining time in milliseconds
   */
  getEstimatedRemainingTime(): number {
    const elapsed = Date.now() - this.startTime;
    if (this.current === 0) {
      return 0;
    }
    const rate = elapsed / this.current;
    return rate * (this.total - this.current);
  }

  /**
   * Get current processing rate (items per second)
   */
  getProcessingRate(): number {
    const elapsed = (Date.now() - this.startTime) / 1000;
    return elapsed > 0 ? this.current / elapsed : 0;
  }

  /**
   * Format remaining time as human readable string
   */
  formatRemainingTime(): string {
    const ms = this.getEstimatedRemainingTime();
    if (ms === 0) {
      return '完成';
    }

    const seconds = Math.floor(ms / 1000);
    const minutes = Math.floor(seconds / 60);
    const hours = Math.floor(minutes / 60);

    if (hours > 0) {
      return `${hours}小时${minutes % 60}分钟`;
    } else if (minutes > 0) {
      return `${minutes}分钟${seconds % 60}秒`;
    } else {
      return `${seconds}秒`;
    }
  }

  /**
   * Format processing rate
   */
  formatProcessingRate(): string {
    const rate = this.getProcessingRate();
    if (rate >= 1) {
      return `${rate.toFixed(1)}/秒`;
    } else {
      const perMinute = rate * 60;
      return `${perMinute.toFixed(1)}/分钟`;
    }
  }

  /**
   * Render progress bar to string
   */
  renderProgressBar(width: number = 40): string {
    const filled = Math.round((this.current / this.total) * width);
    const empty = width - filled;
    const bar = '█'.repeat(filled) + '░'.repeat(Math.max(0, empty));
    const percentage = this.getProgress().toFixed(1);
    return `[${bar}] ${percentage}%`;
  }

  /**
   * Render full progress line with stats
   */
  renderProgressLine(width: number = 40): string {
    const progressBar = this.renderProgressBar(width);
    const rate = this.formatProcessingRate();
    const eta = this.formatRemainingTime();
    return `${progressBar} ${rate} 剩余: ${eta}`;
  }

  /**
   * Get task timings
   */
  getTaskTimings(): Record<string, number> {
    const timings: Record<string, number> = {};
    for (const [name, task] of this.tasks) {
      if (task.end) {
        timings[name] = task.end - task.start;
      }
    }
    return timings;
  }

  /**
   * Get summary of all tasks
   */
  getTaskSummary(): Array<{ name: string; duration?: number; status: 'running' | 'completed' }> {
    const summary: Array<{ name: string; duration?: number; status: 'running' | 'completed' }> = [];
    for (const [name, task] of this.tasks) {
      summary.push({
        name,
        duration: task.end ? task.end - task.start : undefined,
        status: task.end ? 'completed' : 'running'
      });
    }
    return summary;
  }

  /**
   * Reset the tracker
   */
  reset(): void {
    this.current = 0;
    this.startTime = Date.now();
    this.tasks.clear();
    this.lastUpdateTime = Date.now();
    this.lastUpdateProgress = 0;
  }
}

/**
 * Progress bar renderer for CLI
 * Uses only console output, no external dependencies
 */
export class ProgressBarRenderer {
  private tracker: ProgressTracker;
  private description: string;
  private width: number;
  private lastLineLength: number;

  constructor(tracker: ProgressTracker, description: string = '', width: number = 40) {
    this.tracker = tracker;
    this.description = description;
    this.width = width;
    this.lastLineLength = 0;
  }

  /**
   * Render current progress to console
   */
  render(): void {
    const { current, total, percentage } = this.tracker.getProgressFraction();
    const filled = Math.round((current / total) * this.width);
    const empty = this.width - filled;
    const bar = '█'.repeat(filled) + '░'.repeat(Math.max(0, empty));
    const rate = this.tracker.formatProcessingRate();
    const eta = this.tracker.formatRemainingTime();

    let line = `${this.description ? this.description + ' ' : ''}[${bar}] ${percentage.toFixed(1)}% (${current}/${total}) ${rate} 剩余: ${eta}`;

    // Clear previous line by padding with spaces
    const padding = Math.max(0, this.lastLineLength - line.length);
    line = line + ' '.repeat(padding);

    process.stdout.write('\r' + line);
    this.lastLineLength = line.length;
  }

  /**
   * Clear the progress line
   */
  clear(): void {
    process.stdout.write('\r' + ' '.repeat(this.lastLineLength) + '\r');
    this.lastLineLength = 0;
  }

  /**
   * Complete and show final status
   */
  complete(): void {
    this.clear();
    const { total } = this.tracker.getProgressFraction();
    console.log(`✓ 完成: ${total} 项任务`);
  }
}

/**
 * Multi-step progress tracker for analysis pipeline
 */
export class AnalysisProgressTracker {
  private steps: Array<{
    name: string;
    status: 'pending' | 'running' | 'completed' | 'failed';
    startTime?: number;
    endTime?: number;
  }>;
  private currentStepIndex: number;
  private totalSteps: number;

  constructor(steps: string[]) {
    this.steps = steps.map(name => ({ name, status: 'pending' }));
    this.currentStepIndex = 0;
    this.totalSteps = steps.length;
  }

  /**
   * Start a specific step
   */
  startStep(index: number): void {
    if (index >= 0 && index < this.steps.length) {
      this.steps[index].status = 'running';
      this.steps[index].startTime = Date.now();
      this.currentStepIndex = index;
    }
  }

  /**
   * Start next step
   */
  startNextStep(): void {
    this.startStep(this.currentStepIndex + 1);
  }

  /**
   * Complete current step
   */
  completeCurrentStep(success: boolean = true): void {
    if (this.currentStepIndex >= 0 && this.currentStepIndex < this.steps.length) {
      const step = this.steps[this.currentStepIndex];
      step.status = success ? 'completed' : 'failed';
      step.endTime = Date.now();
    }
  }

  /**
   * Mark step as failed
   */
  failStep(index: number): void {
    if (index >= 0 && index < this.steps.length) {
      this.steps[index].status = 'failed';
      this.steps[index].endTime = Date.now();
    }
  }

  /**
   * Get current step name
   */
  getCurrentStepName(): string {
    if (this.currentStepIndex >= 0 && this.currentStepIndex < this.steps.length) {
      return this.steps[this.currentStepIndex].name;
    }
    return '';
  }

  /**
   * Render progress visualization
   */
  render(): string {
    let output = '\n';
    for (let i = 0; i < this.steps.length; i++) {
      const step = this.steps[i];
      const stepNum = `步骤 ${i + 1}/${this.totalSteps}`;
      let statusIcon: string;
      let duration = '';

      switch (step.status) {
        case 'completed':
          statusIcon = '✓';
          if (step.startTime && step.endTime) {
            duration = ` (${((step.endTime - step.startTime) / 1000).toFixed(1)}s)`;
          }
          break;
        case 'running':
          statusIcon = '⟳';
          break;
        case 'failed':
          statusIcon = '✗';
          break;
        default:
          statusIcon = '○';
      }

      const prefix = i === this.currentStepIndex ? '▶' : ' ';
      output += `${prefix} ${statusIcon} ${stepNum}: ${step.name}${duration}\n`;
    }
    return output;
  }

  /**
   * Get overall progress percentage
   */
  getProgress(): number {
    const completed = this.steps.filter(s => s.status === 'completed').length;
    return (completed / this.totalSteps) * 100;
  }

  /**
   * Check if all steps completed
   */
  isComplete(): boolean {
    return this.steps.every(s => s.status === 'completed');
  }

  /**
   * Check if any step failed
   */
  hasFailed(): boolean {
    return this.steps.some(s => s.status === 'failed');
  }

  /**
   * Get total duration
   */
  getTotalDuration(): number {
    const firstStart = Math.min(...this.steps.filter(s => s.startTime).map(s => s.startTime!));
    const lastEnd = Math.max(...this.steps.filter(s => s.endTime).map(s => s.endTime!));
    return lastEnd - firstStart;
  }
}
