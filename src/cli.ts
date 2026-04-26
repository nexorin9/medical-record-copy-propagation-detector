#!/usr/bin/env node

import { Command } from 'commander';
import path from 'path';
import * as fs from 'fs';
import { main as runAnalysis, AnalyzerConfig } from './index';
import { ConfigLoader, toAnalyzerConfig, AnalyzerConfig as ConfigAnalyzerConfig } from './utils/config-loader';
import { InteractiveCLI, runInteractiveCLI } from './cli/interactive-cli';
import { IncrementalAnalyzer } from './engine/incremental-analyzer';
import { PropagationChainBuilder } from './engine/propagation-chain';
import { FrozenErrorNetwork } from './engine/frozen-error-network';
import { DocumentLoader } from './engine/document-loader';
import { SimhashEngine, computeFingerprints } from './engine/simhash-engine';
import { SimilarityMatcher } from './engine/similarity-matcher';
import { PDFExporter, exportReportToPDF } from './report/pdf-exporter';
import { SummaryReporter, generateExecutiveSummary } from './report/summary-reporter';

// Supported input formats
const SUPPORTED_FORMATS = ['json', 'txt', 'csv', 'all'];

// Progress indicator
class ProgressIndicator {
  private currentStep: number = 0;
  private totalSteps: number = 5;
  private stepNames: string[] = [
    '加载文档',
    '计算指纹',
    '匹配相似',
    '构建传播链',
    '生成报告'
  ];

  start(totalSteps: number = 5): void {
    this.totalSteps = totalSteps;
    this.currentStep = 0;
  }

  nextStep(): void {
    this.currentStep++;
  }

  showStep(step: number, message: string): void {
    const progress = '█'.repeat(step) + '░'.repeat(this.totalSteps - step);
    console.log(`\n[${progress}] 步骤 ${step}/${this.totalSteps}: ${message}`);
  }

  complete(): void {
    console.log(`\n[${'█'.repeat(this.totalSteps)}] 所有步骤完成！`);
  }
}

/**
 * Validate input directory exists
 */
function validateInputDirectory(dir: string): void {
  if (!fs.existsSync(dir)) {
    console.error(`\n[错误] 输入目录不存在: ${dir}`);
    console.error('请使用 -i/--input 参数指定一个存在的目录');
    console.error('示例: mr CPD -i ./data');
    process.exit(1);
  }

  if (!fs.statSync(dir).isDirectory()) {
    console.error(`\n[错误] 输入路径不是目录: ${dir}`);
    process.exit(1);
  }
}

/**
 * Validate output directory is writable
 */
function validateOutputDirectory(dir: string): void {
  const parentDir = path.dirname(dir);
  if (!fs.existsSync(parentDir)) {
    console.error(`\n[错误] 输出目录的父目录不存在: ${parentDir}`);
    process.exit(1);
  }
}

/**
 * Validate threshold value
 */
function validateThreshold(threshold: number): void {
  if (isNaN(threshold) || threshold < 0 || threshold > 1) {
    console.error(`\n[错误] 相似度阈值必须在 0 到 1 之间，当前值: ${threshold}`);
    process.exit(1);
  }
}

/**
 * Validate format value
 */
function validateFormat(format: string): void {
  const lowerFormat = format.toLowerCase();
  if (!SUPPORTED_FORMATS.includes(lowerFormat)) {
    console.error(`\n[错误] 不支持的格式: ${format}`);
    console.error(`支持的格式: ${SUPPORTED_FORMATS.join(', ')}`);
    process.exit(1);
  }
}

/**
 * Validate parallel value
 */
function validateParallel(parallel: number): void {
  if (isNaN(parallel) || parallel < 1 || parallel > 32) {
    console.error(`\n[错误] 并行度必须在 1 到 32 之间，当前值: ${parallel}`);
    process.exit(1);
  }
}

/**
 * Print formatted error message
 */
function printError(message: string, suggestion?: string): void {
  console.error(`\n[错误] ${message}`);
  if (suggestion) {
    console.error(`[建议] ${suggestion}`);
  }
}

/**
 * Print usage examples
 */
function printExamples(): void {
  console.log(`
使用示例:

  1. 基本用法（使用默认参数）:
     $ mr CPD -i ./data

  2. 指定相似度阈值（较低敏感度）:
     $ mr CPD -i ./data -t 0.75

  3. 指定输入输出目录:
     $ mr CPD -i ./medical_records -o ./results

  4. 只处理 JSON 格式:
     $ mr CPD -i ./data -f json

  5. 显示详细日志:
     $ mr CPD -i ./data --verbose

  6. 设置并行度:
     $ mr CPD -i ./data -p 8

  7. 增量分析模式（只分析新增或修改的文档）:
     $ mr CPD -i ./data --incremental

  8. 清除历史状态后重新分析:
     $ mr CPD -i ./data --clear-state

  9. 增量分析并指定输出目录:
     $ mr CPD -i ./data -o ./results --incremental

  10. 生成PDF报告:
     $ mr CPD -i ./data --pdf

  11. 生成执行摘要报告:
     $ mr CPD -i ./data --summary
`);
}

/**
 * Print welcome banner
 */
function printBanner(): void {
  console.log('==========================================');
  console.log('  病历复制传播轨迹检测系统');
  console.log('  Medical Record Copy Propagation Detector');
  console.log('==========================================');
}

/**
 * Print configuration summary
 */
function printConfig(config: AnalyzerConfig): void {
  console.log('\n当前配置:');
  console.log(`  输入目录: ${config.inputDir}`);
  console.log(`  输出目录: ${config.outputDir}`);
  console.log(`  相似度阈值: ${config.threshold}`);
  console.log(`  输入格式: ${config.format}`);
  console.log(`  并行度: ${config.parallel}`);
  if (config.verbose) {
    console.log('  日志级别: 详细模式');
  }
  console.log('');
}

/**
 * Main CLI setup
 */
const program = new Command();

program
  .name('mr CPD')
  .description('病历复制传播轨迹检测系统 — 用SimHash文本相似度检测跨文档复制传播轨迹，构建「冰冻错误网」可视化')
  .version('1.0.0');

program
  .option('-i, --input <directory>', '输入目录（包含病历文档）', './data')
  .option('-o, --output <directory>', '输出目录', './output')
  .option('-t, --threshold <number>', '相似度阈值（默认0.85，范围0-1）', '0.85')
  .option('-f, --format <format>', '输入格式（json/txt/csv/all）', 'all')
  .option('-p, --parallel <number>', '并行度（默认4，范围1-32）', '4')
  .option('-c, --config <file>', '配置文件路径（JSON格式）')
  .option('--verbose', '显示详细日志（包含每个步骤的进度）')
  .option('--interactive', '启动交互式配置向导，逐步选择分析参数')
  .option('--incremental', '启用增量分析模式，只分析新增或修改的文档')
  .option('--clear-state', '清除保存的增量分析状态')
  .option('--pdf', '同时生成PDF格式报告（基于HTML报告转换）')
  .option('--summary', '生成执行摘要单页报告（适合快速浏览和会议汇报）');

// Custom help
program.on('--help', () => {
  printExamples();
});

program.action(async (options) => {
  printBanner();

  // Handle interactive mode
  if (options.interactive) {
    const interactiveCLI = new InteractiveCLI();
    const config = await interactiveCLI.runInteractiveMode();
    if (!config) {
      process.exit(0);
    }
    // Run analysis with interactive config
    await runAnalysisWithConfig(config, interactiveCLI);
    return;
  }

  // Handle clear state mode
  if (options.clearState) {
    const incrementalAnalyzer = new IncrementalAnalyzer(0.85, options.output);
    incrementalAnalyzer.clearState();
    console.log('  ℹ 已清除增量分析状态');
    return;
  }

  // Load config from file if provided
  let fileConfig: ConfigAnalyzerConfig | null = null;
  if (options.config) {
    const configLoader = new ConfigLoader();
    try {
      configLoader.load(options.config);
      fileConfig = toAnalyzerConfig(configLoader.getConfig());
      console.log(`  ℹ 已加载配置文件: ${options.config}`);
    } catch (e) {
      console.error(`\n[错误] 无法加载配置文件: ${e}`);
      process.exit(1);
    }
  }

  // Parse and validate threshold
  const threshold = parseFloat(options.threshold);
  validateThreshold(threshold);

  // Parse and validate parallel
  const parallel = parseInt(options.parallel, 10);
  validateParallel(parallel);

  // Validate format
  validateFormat(options.format);

  // Validate input directory exists
  validateInputDirectory(options.input);

  // Validate output directory
  validateOutputDirectory(options.output);

  // Build config with priority: CLI args > config file > defaults
  const config: AnalyzerConfig = {
    inputDir: options.input,
    outputDir: options.output,
    threshold: threshold,
    format: options.format.toLowerCase(),
    parallel: parallel,
    verbose: options.verbose || false
  };

  // Handle incremental mode
  if (options.incremental) {
    await runIncrementalAnalysis(config, options.pdf);
    return;
  }

  // Run standard analysis
  await runAnalysisWithConfig(config, null, options);
});

/**
 * Run analysis with given config
 */
async function runAnalysisWithConfig(
  config: AnalyzerConfig,
  interactiveCLI: InteractiveCLI | null,
  options?: any
): Promise<void> {

  printConfig(config);

  // Initialize progress indicator
  const progress = new ProgressIndicator();

  try {
    // Step 1: Load documents
    progress.showStep(1, '加载文档');
    const { DocumentLoader } = await import('./engine/document-loader');
    const loader = new DocumentLoader();
    const documents = await loader.loadDirectory(config.inputDir, { format: config.format as any });
    progress.nextStep();
    console.log(`  ✓ 已加载 ${documents.length} 份文档`);

    // Step 2: Compute fingerprints
    progress.showStep(2, '计算SimHash指纹');
    const { SimhashEngine, computeFingerprints } = await import('./engine/simhash-engine');
    const simhashEngine = new SimhashEngine(3, 64);
    const docsForFingerprint = documents.map(doc => ({
      id: doc.id,
      text: doc.content,
      timestamp: typeof doc.timestamp === 'number' ? doc.timestamp : new Date(doc.timestamp).getTime()
    }));
    const fingerprints = computeFingerprints(docsForFingerprint, simhashEngine);
    progress.nextStep();
    console.log(`  ✓ 已计算 ${fingerprints.length} 个指纹`);

    // Step 3: Match similarities
    progress.showStep(3, '匹配相似文档对');
    const { SimilarityMatcher } = await import('./engine/similarity-matcher');
    const matcher = new SimilarityMatcher(config.threshold, 100, config.parallel);

    // Use parallel processing for large document sets
    let similarPairs;
    if (documents.length > 200 && config.parallel > 1) {
      console.log(`  ℹ 使用并行模式（并行度: ${config.parallel}）`);
      const matrix = await matcher.buildSimilarityMatrixParallel(documents, fingerprints, (processed, total) => {
        if (processed % 500 === 0 || processed === total) {
          process.stdout.write(`\r  ℹ 已处理 ${processed}/${total} 对...`);
        }
      });
      console.log('\n  ✓ 相似度矩阵构建完成');
      similarPairs = matcher.findSimilarPairs(matrix);
    } else {
      const matrix = matcher.buildSimilarityMatrix(documents, fingerprints);
      similarPairs = matcher.findSimilarPairs(matrix);
    }
    progress.nextStep();
    console.log(`  ✓ 发现 ${similarPairs.length} 对相似文档`);

    // Step 4: Build propagation chains
    progress.showStep(4, '构建传播链和冰冻错误网');
    const { PropagationChainBuilder } = await import('./engine/propagation-chain');
    const { FrozenErrorNetwork } = await import('./engine/frozen-error-network');
    const chainBuilder = new PropagationChainBuilder();
    const docMap = new Map<string, { dept: string; timestamp: number }>();
    documents.forEach(doc => {
      const ts = typeof doc.timestamp === 'number' ? doc.timestamp : new Date(doc.timestamp).getTime();
      docMap.set(doc.id, { dept: doc.dept, timestamp: ts });
    });
    const dagResult = chainBuilder.buildDAG(docMap, similarPairs);

    // 检查循环引用
    if (dagResult.hasCycle) {
      const cycles = chainBuilder.getDetectedCycles();
      console.warn(`  ⚠ 检测到 ${dagResult.cycleCount} 处循环引用`);
      for (const cycle of cycles.slice(0, 3)) {
        console.warn(`    循环: ${cycle.join(' → ')}`);
      }
      if (cycles.length > 3) {
        console.warn(`    ... 还有 ${cycles.length - 3} 处循环`);
      }
      // 自动移除循环边
      const removedCount = chainBuilder.removeCycleEdges();
      console.log(`  ℹ 已自动移除 ${removedCount} 条循环边`);
    }
    const network = new FrozenErrorNetwork();
    const nodes = chainBuilder.getNodes();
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
    const edges = chainBuilder.getEdges();
    for (const [key, edge] of edges) {
      const [source, target] = key.split('->');
      network.addEdge({
        source,
        target,
        similarity: edge.similarity,
        propagationType: edge.propagationType
      });
    }
    const clusters = chainBuilder.identifyPropagationClusters();
    for (const cluster of clusters) {
      network.setCluster(cluster.clusterId, cluster.nodes);
    }
    progress.nextStep();

    // Step 5: Generate reports
    progress.showStep(5, '生成HTML和CSV报告');
    await fs.promises.mkdir(config.outputDir, { recursive: true });
    const { HTMLReporter } = await import('./report/html-reporter');
    const { CsvExporter } = await import('./report/csv-exporter');
    const htmlReporter = new HTMLReporter(network, chainBuilder);
    const htmlPath = path.join(config.outputDir, 'report.html');
    const html = htmlReporter.generateFullReport(
      similarPairs.map(p => ({
        sourceId: p.sourceId,
        targetId: p.targetId,
        similarity: p.similarity,
        propagationType: p.hammingDistance < 5 ? 'template' : 'copy'
      }))
    );
    await fs.promises.writeFile(htmlPath, html, 'utf-8');
    const csvExporter = new CsvExporter(network);
    const csvPath = path.join(config.outputDir, 'analysis_results.csv');
    await csvExporter.exportCombined(csvPath);
    progress.complete();
    console.log(`  ✓ HTML报告: ${htmlPath}`);
    console.log(`  ✓ CSV报告: ${csvPath}`);

    // Generate PDF report if requested
    if ((options as any).pdf) {
      console.log('\n  ℹ 正在生成PDF报告...');
      try {
        const pdfExporter = new PDFExporter();
        const pdfPath = path.join(config.outputDir, 'report.pdf');
        await pdfExporter.exportToPDF(htmlPath, pdfPath);
        console.log(`  ✓ PDF报告: ${pdfPath}`);
      } catch (error) {
        console.warn(`  ⚠ PDF生成失败: ${error}`);
        console.warn('  ℹ 提示: PDF生成需要安装Chrome/Puppeteer依赖，如失败请使用HTML报告替代');
      }
    }

    // Generate executive summary report if requested
    if ((options as any).summary) {
      console.log('\n  ℹ 正在生成执行摘要报告...');
      const summaryReporter = new SummaryReporter(network, chainBuilder);
      const summaryPath = path.join(config.outputDir, 'executive-summary.html');
      await summaryReporter.saveExecutiveSummary(summaryPath);
      console.log(`  ✓ 执行摘要: ${summaryPath}`);
    }

    // Final stats
    console.log('\n==========================================');
    console.log('  分析完成！');
    console.log('==========================================');
    console.log(`  文档总数: ${documents.length}`);
    console.log(`  相似对数: ${similarPairs.length}`);
    console.log(`  输出目录: ${config.outputDir}`);
    console.log('==========================================\n');

  } catch (error) {
    console.error(`\n[ERROR] 分析失败: ${error}`);
    if (config.verbose && error instanceof Error) {
      console.error(error.stack);
    }
    process.exit(1);
  }
}

/**
 * 运行增量分析
 */
async function runIncrementalAnalysis(config: AnalyzerConfig, generatePdf: boolean = false): Promise<void> {
  printConfig(config);

  console.log('\n==========================================');
  console.log('  增量分析模式');
  console.log('==========================================\n');

  try {
    // 初始化增量分析器
    const incrementalAnalyzer = new IncrementalAnalyzer(config.threshold, config.outputDir);

    // 执行增量分析
    const result = await incrementalAnalyzer.analyzeIncremental(
      config.inputDir,
      config.outputDir,
      config.format
    );

    // 构建文档映射
    const docMap = new Map<string, { dept: string; timestamp: number }>();
    const allRecords = [
      ...result.changedFiles.unchanged,
      ...result.changedFiles.added,
      ...result.changedFiles.modified
    ];
    allRecords.forEach(doc => {
      const ts = typeof doc.timestamp === 'number' ? doc.timestamp : new Date(doc.timestamp).getTime();
      docMap.set(doc.id, { dept: doc.dept, timestamp: ts });
    });

    // 加载历史状态获取完整数据
    const state = incrementalAnalyzer.getCurrentState();
    if (!state) {
      console.error('\n[错误] 无法获取分析状态');
      process.exit(1);
    }

    // 构建传播链
    console.log('\n[增量分析] 构建传播链...');
    const chainBuilder = new PropagationChainBuilder();
    const dagResult = chainBuilder.buildDAG(docMap, result.similarPairs);

    // 检查循环引用
    if (dagResult.hasCycle) {
      console.warn(`  ⚠ 检测到 ${dagResult.cycleCount} 处循环引用，已自动移除`);
      chainBuilder.removeCycleEdges();
    }

    // 创建冰冻错误网
    const network = new FrozenErrorNetwork();
    const nodes = chainBuilder.getNodes();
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
    const edges = chainBuilder.getEdges();
    for (const [key, edge] of edges) {
      const [source, target] = key.split('->');
      network.addEdge({
        source,
        target,
        similarity: edge.similarity,
        propagationType: edge.propagationType
      });
    }
    const clusters = chainBuilder.identifyPropagationClusters();
    for (const cluster of clusters) {
      network.setCluster(cluster.clusterId, cluster.nodes);
    }

    // 生成报告
    console.log('\n[增量分析] 生成报告...');
    await fs.promises.mkdir(config.outputDir, { recursive: true });
    const { HTMLReporter } = await import('./report/html-reporter');
    const { CsvExporter } = await import('./report/csv-exporter');
    const htmlReporter = new HTMLReporter(network, chainBuilder);
    const htmlPath = path.join(config.outputDir, 'report.html');
    const docContents = allRecords.map(d => ({ id: d.id, content: d.content }));
    const html = htmlReporter.generateFullReport(
      result.similarPairs.map(p => ({
        sourceId: p.sourceId,
        targetId: p.targetId,
        similarity: p.similarity,
        propagationType: p.hammingDistance < 5 ? 'template' : 'copy'
      })),
      undefined,
      docContents
    );
    await fs.promises.writeFile(htmlPath, html, 'utf-8');

    const csvExporter = new CsvExporter(network);
    const csvPath = path.join(config.outputDir, 'analysis_results.csv');
    await csvExporter.exportCombined(csvPath);

    // Generate PDF report if requested
    if (generatePdf) {
      console.log('\n  ℹ 正在生成PDF报告...');
      try {
        const pdfExporter = new PDFExporter();
        const pdfPath = path.join(config.outputDir, 'report.pdf');
        await pdfExporter.exportToPDF(htmlPath, pdfPath);
        console.log(`  ✓ PDF报告: ${pdfPath}`);
      } catch (error) {
        console.warn(`  ⚠ PDF生成失败: ${error}`);
        console.warn('  ℹ 提示: PDF生成需要安装Chrome/Puppeteer依赖，如失败请使用HTML报告替代');
      }
    }

    // 最终统计
    console.log('\n==========================================');
    console.log('  增量分析完成！');
    console.log('==========================================');
    console.log(`  文档总数: ${allRecords.length}`);
    console.log(`  新增文档: ${result.changedFiles.added.length}`);
    console.log(`  修改文档: ${result.changedFiles.modified.length}`);
    console.log(`  删除文档: ${result.changedFiles.deleted.length}`);
    console.log(`  相似对数: ${result.similarPairs.length}`);
    console.log(`  处理时间: ${result.processingTime}ms`);
    console.log(`  输出目录: ${config.outputDir}`);
    console.log('==========================================\n');

  } catch (error) {
    console.error(`\n[错误] 增量分析失败: ${error}`);
    if (config.verbose && error instanceof Error) {
      console.error(error.stack);
    }
    process.exit(1);
  }
}

if (process.argv.length === 2) {
  program.help();
} else {
  program.parse(process.argv);
}

export { program };