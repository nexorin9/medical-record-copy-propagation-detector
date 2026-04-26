import * as fs from 'fs';
import * as path from 'path';
import { DocumentLoader, MedicalRecord } from './engine/document-loader';
import { SimhashEngine, FingerprintResult, computeFingerprints } from './engine/simhash-engine';
import { SimilarityMatcher, SimilarPair, SimilarityMatrix } from './engine/similarity-matcher';
import { PropagationChainBuilder } from './engine/propagation-chain';
import { FrozenErrorNetwork } from './engine/frozen-error-network';
import { HTMLReporter } from './report/html-reporter';
import { CsvExporter } from './report/csv-exporter';

export interface AnalyzerConfig {
  inputDir: string;
  outputDir: string;
  threshold: number;
  format: string;
  parallel: number;
  verbose: boolean;
}

export interface AnalysisResult {
  documents: MedicalRecord[];
  fingerprints: FingerprintResult[];
  similarPairs: SimilarPair[];
  network: FrozenErrorNetwork;
  stats: {
    totalDocs: number;
    totalPairs: number;
    processingTime: number;
  };
}

/**
 * Main analyzer class that orchestrates the entire analysis pipeline
 */
export class MedicalRecordAnalyzer {
  private config: AnalyzerConfig;
  private documentLoader: DocumentLoader;
  private simhashEngine: SimhashEngine;
  private similarityMatcher: SimilarityMatcher;
  private propagationBuilder: PropagationChainBuilder;

  constructor(config: AnalyzerConfig) {
    this.config = config;
    this.documentLoader = new DocumentLoader();
    this.simhashEngine = new SimhashEngine(3, 64);
    this.similarityMatcher = new SimilarityMatcher(config.threshold, 100);
    this.propagationBuilder = new PropagationChainBuilder();
  }

  /**
   * Load documents from input directory
   */
  async loadDocuments(): Promise<MedicalRecord[]> {
    if (this.config.verbose) {
      console.log(`[INFO] Loading documents from ${this.config.inputDir}...`);
    }

    const documents = await this.documentLoader.loadDirectory(
      this.config.inputDir,
      { format: this.config.format as any }
    );

    if (this.config.verbose) {
      console.log(`[INFO] Loaded ${documents.length} documents`);
    }

    return documents;
  }

  /**
   * Compute fingerprints for all documents
   */
  computeFingerprints(documents: MedicalRecord[]): FingerprintResult[] {
    if (this.config.verbose) {
      console.log('[INFO] Computing fingerprints...');
    }

    const docsForFingerprint = documents.map(doc => ({
      id: doc.id,
      text: doc.content,
      timestamp: typeof doc.timestamp === 'number' ? doc.timestamp : new Date(doc.timestamp).getTime()
    }));

    return computeFingerprints(docsForFingerprint, this.simhashEngine);
  }

  /**
   * Match similar document pairs
   */
  matchSimilarities(documents: MedicalRecord[], fingerprints: FingerprintResult[]): SimilarPair[] {
    if (this.config.verbose) {
      console.log('[INFO] Finding similar pairs...');
    }

    // Build similarity matrix
    const matrix = this.similarityMatcher.buildSimilarityMatrix(documents, fingerprints);

    // Find similar pairs
    const pairs = this.similarityMatcher.findSimilarPairs(matrix);

    if (this.config.verbose) {
      console.log(`[INFO] Found ${pairs.length} similar pairs above threshold ${this.config.threshold}`);
    }

    return pairs;
  }

  /**
   * Build propagation chain from similar pairs
   */
  buildPropagationChains(
    documents: MedicalRecord[],
    similarPairs: SimilarPair[]
  ): { builder: PropagationChainBuilder; network: FrozenErrorNetwork; cycleInfo: { hasCycle: boolean; cycleCount: number } } {
    if (this.config.verbose) {
      console.log('[INFO] Building propagation chains...');
    }

    // Build document map
    const docMap = new Map<string, { dept: string; timestamp: number }>();
    documents.forEach(doc => {
      const ts = typeof doc.timestamp === 'number' ? doc.timestamp : new Date(doc.timestamp).getTime();
      docMap.set(doc.id, { dept: doc.dept, timestamp: ts });
    });

    // Build DAG
    const cycleInfo = this.propagationBuilder.buildDAG(docMap, similarPairs);

    // Check for cycles
    if (cycleInfo.hasCycle && this.config.verbose) {
      console.log(`[WARN] Detected ${cycleInfo.cycleCount} cycle(s) in propagation chain`);
      const cycles = this.propagationBuilder.getDetectedCycles();
      for (const cycle of cycles.slice(0, 5)) {
        console.log(`[WARN] Cycle: ${cycle.join(' -> ')}`);
      }
    }

    // Create frozen error network
    const network = new FrozenErrorNetwork();

    // Add nodes
    const nodes = this.propagationBuilder.getNodes();
    for (const [docId, node] of nodes) {
      network.addNode({
        docId: node.docId,
        dept: node.dept,
        timestamp: node.timestamp,
        frozenScore: node.frozenScore,
        inDegree: node.inDegree,
        outDegree: node.outDegree
      });
    }

    // Add edges
    const edges = this.propagationBuilder.getEdges();
    for (const [key, edge] of edges) {
      const [source, target] = key.split('->');
      network.addEdge({
        source,
        target,
        similarity: edge.similarity,
        propagationType: edge.propagationType
      });
    }

    // Identify clusters
    const clusters = this.propagationBuilder.identifyPropagationClusters();
    for (const cluster of clusters) {
      network.setCluster(cluster.clusterId, cluster.nodes);
    }

    return { builder: this.propagationBuilder, network, cycleInfo };
  }

  /**
   * Generate reports (HTML and CSV)
   */
  async generateReports(
    network: FrozenErrorNetwork,
    similarPairs: SimilarPair[],
    documents: MedicalRecord[]
  ): Promise<void> {
    if (this.config.verbose) {
      console.log('[INFO] Generating reports...');
    }

    // Ensure output directory exists
    if (!fs.existsSync(this.config.outputDir)) {
      fs.mkdirSync(this.config.outputDir, { recursive: true });
    }

    // Build propagation chain builder for source tracing
    const { builder } = this.buildPropagationChains(documents, similarPairs);

    // Generate HTML report
    const htmlReporter = new HTMLReporter(network, builder);
    const htmlPath = path.join(this.config.outputDir, 'report.html');
    const docContents = documents.map(d => ({ id: d.id, content: d.content }));
    const html = htmlReporter.generateFullReport(
      similarPairs.map(p => ({
        sourceId: p.sourceId,
        targetId: p.targetId,
        similarity: p.similarity,
        propagationType: p.hammingDistance < 5 ? 'template' : 'copy'
      })),
      undefined,
      docContents
    );
    fs.writeFileSync(htmlPath, html, 'utf-8');

    if (this.config.verbose) {
      console.log(`[INFO] HTML report saved to ${htmlPath}`);
    }

    // Generate CSV exports
    const csvExporter = new CsvExporter(network);
    const csvPath = path.join(this.config.outputDir, 'analysis_results.csv');
    await csvExporter.exportCombined(csvPath);

    if (this.config.verbose) {
      console.log(`[INFO] CSV report saved to ${csvPath}`);
    }
  }

  /**
   * Run full analysis pipeline
   */
  async analyze(): Promise<AnalysisResult> {
    const startTime = Date.now();

    // Step 1: Load documents
    const documents = await this.loadDocuments();

    // Step 2: Compute fingerprints
    const fingerprints = this.computeFingerprints(documents);

    // Step 3: Find similar pairs
    const similarPairs = this.matchSimilarities(documents, fingerprints);

    // Step 4: Build propagation chain and network
    const { network } = this.buildPropagationChains(documents, similarPairs);

    // Step 5: Generate reports
    await this.generateReports(network, similarPairs, documents);

    const processingTime = Date.now() - startTime;

    return {
      documents,
      fingerprints,
      similarPairs,
      network,
      stats: {
        totalDocs: documents.length,
        totalPairs: similarPairs.length,
        processingTime
      }
    };
  }
}

/**
 * Main entry function
 */
export async function main(config: AnalyzerConfig): Promise<AnalysisResult> {
  console.log('==========================================');
  console.log('  病历复制传播轨迹检测系统');
  console.log('  Medical Record Copy Propagation Detector');
  console.log('==========================================\n');

  const analyzer = new MedicalRecordAnalyzer(config);

  try {
    const result = await analyzer.analyze();

    console.log('\n==========================================');
    console.log('  分析完成！');
    console.log('==========================================');
    console.log(`  文档总数: ${result.stats.totalDocs}`);
    console.log(`  相似对数: ${result.stats.totalPairs}`);
    console.log(`  处理时间: ${result.stats.processingTime}ms`);
    console.log(`  输出目录: ${config.outputDir}`);
    console.log('==========================================\n');

    return result;
  } catch (error) {
    console.error('[ERROR] Analysis failed:', error);
    throw error;
  }
}

/**
 * CLI entry point
 */
export async function runFromCLI(): Promise<void> {
  const args = process.argv.slice(2);

  // Default config
  const config: AnalyzerConfig = {
    inputDir: './data',
    outputDir: './output',
    threshold: 0.85,
    format: 'all',
    parallel: 4,
    verbose: false
  };

  // Parse arguments
  for (let i = 0; i < args.length; i++) {
    if (args[i] === '-i' || args[i] === '--input') {
      config.inputDir = args[++i];
    } else if (args[i] === '-o' || args[i] === '--output') {
      config.outputDir = args[++i];
    } else if (args[i] === '-t' || args[i] === '--threshold') {
      config.threshold = parseFloat(args[++i]);
    } else if (args[i] === '-f' || args[i] === '--format') {
      config.format = args[++i];
    } else if (args[i] === '-p' || args[i] === '--parallel') {
      config.parallel = parseInt(args[++i], 10);
    } else if (args[i] === '--verbose') {
      config.verbose = true;
    }
  }

  await main(config);
}

// Run if called directly
if (require.main === module) {
  runFromCLI().catch(console.error);
}

export default MedicalRecordAnalyzer;