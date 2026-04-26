import * as readline from 'readline';
import * as fs from 'fs';
import * as path from 'path';
import { AnalyzerConfig } from '../index';

const SUPPORTED_FORMATS = ['json', 'txt', 'csv', 'all'];
const DEFAULT_THRESHOLD = 0.85;
const DEFAULT_PARALLEL = 4;

/**
 * Interactive CLI for step-by-step analysis configuration
 */
export class InteractiveCLI {
  private rl: readline.Interface;

  constructor() {
    this.rl = readline.createInterface({
      input: process.stdin,
      output: process.stdout
    });
  }

  /**
   * Close the readline interface
   */
  close(): void {
    this.rl.close();
  }

  /**
   * Ask a question and get the answer
   */
  private async ask(question: string): Promise<string> {
    return new Promise(resolve => {
      this.rl.question(question, answer => {
        resolve(answer);
      });
    });
  }

  /**
   * Print a styled header
   */
  private printHeader(text: string): void {
    console.log('\n' + '='.repeat(50));
    console.log(`  ${text}`);
    console.log('='.repeat(50));
  }

  /**
   * Print a styled info message
   */
  private printInfo(text: string): void {
    console.log(`  ℹ ${text}`);
  }

  /**
   * Print a styled success message
   */
  private printSuccess(text: string): void {
    console.log(`  ✓ ${text}`);
  }

  /**
   * Print a styled warning message
   */
  private printWarning(text: string): void {
    console.log(`  ⚠ ${text}`);
  }

  /**
   * Print available directories in current path
   */
  private listAvailableDirectories(basePath: string = '.'): string[] {
    try {
      const items = fs.readdirSync(basePath, { withFileTypes: true });
      return items
        .filter(
          item => item.isDirectory() && !item.name.startsWith('.') && item.name !== 'node_modules'
        )
        .map(item => path.join(basePath, item.name));
    } catch {
      return [];
    }
  }

  /**
   * Get default input directory by scanning for common data directories
   */
  private findDefaultInputDir(): string | null {
    const possibleDirs = ['./data', './medical_records', './records', './input'];
    for (const dir of possibleDirs) {
      if (fs.existsSync(dir) && fs.statSync(dir).isDirectory()) {
        return dir;
      }
    }
    // List available directories
    const available = this.listAvailableDirectories('.');
    if (available.length > 0) {
      return available[0];
    }
    return null;
  }

  /**
   * Validate directory exists
   */
  private validateDirectory(dir: string): boolean {
    return fs.existsSync(dir) && fs.statSync(dir).isDirectory();
  }

  /**
   * Run the interactive configuration flow
   */
  async runInteractiveMode(): Promise<AnalyzerConfig | null> {
    console.log('\n');
    this.printHeader('病历复制传播轨迹检测系统 - 交互模式');
    console.log('\n  欢迎使用交互式配置向导！');
    console.log('  请按提示逐步选择分析参数。\n');

    // Step 1: Select input directory
    this.printHeader('步骤 1/5: 选择输入目录');
    this.printInfo('请输入包含病历文档的目录路径');
    this.printInfo('(留空将自动查找可能的目录，按 Enter 使用默认值)');

    const defaultDir = this.findDefaultInputDir();
    if (defaultDir) {
      this.printInfo(`发现可用目录: ${defaultDir}`);
    }

    const inputDir = await this.ask(`\n  输入目录 [${defaultDir || './data'}]: `);
    const finalInputDir = inputDir.trim() || defaultDir || './data';

    if (!this.validateDirectory(finalInputDir)) {
      this.printWarning(`目录不存在或无效: ${finalInputDir}`);
      this.printInfo('将使用默认目录 ./data');
    }
    this.printSuccess(`输入目录: ${finalInputDir}`);

    // Step 2: Select output directory
    this.printHeader('步骤 2/5: 选择输出目录');
    this.printInfo('分析结果将保存到指定目录');

    const outputDir = await this.ask('\n  输出目录 [./output]: ');
    const finalOutputDir = outputDir.trim() || './output';
    this.printSuccess(`输出目录: ${finalOutputDir}`);

    // Step 3: Select similarity threshold
    this.printHeader('步骤 3/5: 设置相似度阈值');
    this.printInfo('阈值范围: 0.0 - 1.0');
    this.printInfo('  - 较低值 (0.70-0.80): 更敏感，会检测更多相似对');
    this.printInfo('  - 中等值 (0.80-0.90): 平衡模式（推荐）');
    this.printInfo('  - 较高值 (0.90-1.00): 更严格，只检测高度相似');

    const threshold = await this.ask(`\n  相似度阈值 [${DEFAULT_THRESHOLD}]: `);
    let finalThreshold = DEFAULT_THRESHOLD;
    if (threshold.trim()) {
      const parsed = parseFloat(threshold.trim());
      if (!isNaN(parsed) && parsed >= 0 && parsed <= 1) {
        finalThreshold = parsed;
      } else {
        this.printWarning(`无效阈值 "${threshold.trim()}"，使用默认值 ${DEFAULT_THRESHOLD}`);
      }
    }
    this.printSuccess(`相似度阈值: ${finalThreshold}`);

    // Step 4: Select input format
    this.printHeader('步骤 4/5: 选择输入格式');
    this.printInfo('支持的格式:');
    this.printInfo('  - json: 只处理 JSON 格式文件');
    this.printInfo('  - txt: 只处理文本文件');
    this.printInfo('  - csv: 只处理 CSV 文件');
    this.printInfo('  - all: 处理所有支持的格式（默认）');

    const format = await this.ask('\n  输入格式 [all]: ');
    let finalFormat = 'all';
    if (format.trim()) {
      const fmt = format.trim().toLowerCase();
      if (SUPPORTED_FORMATS.includes(fmt)) {
        finalFormat = fmt;
      } else {
        this.printWarning(`不支持的格式 "${fmt}"，使用默认值 all`);
      }
    }
    this.printSuccess(`输入格式: ${finalFormat}`);

    // Step 5: Select parallel processing degree
    this.printHeader('步骤 5/5: 设置并行度');
    this.printInfo('并行度控制同时处理的文档数量');
    this.printInfo('  - 较高值可以加快处理速度');
    this.printInfo('  - 如果内存不足，建议使用较低值 (1-4)');

    const parallel = await this.ask(`\n  并行度 [${DEFAULT_PARALLEL}]: `);
    let finalParallel = DEFAULT_PARALLEL;
    if (parallel.trim()) {
      const parsed = parseInt(parallel.trim(), 10);
      if (!isNaN(parsed) && parsed >= 1 && parsed <= 32) {
        finalParallel = parsed;
      } else {
        this.printWarning(`无效并行度 "${parallel.trim()}"，使用默认值 ${DEFAULT_PARALLEL}`);
      }
    }
    this.printSuccess(`并行度: ${finalParallel}`);

    // Configuration summary
    this.printHeader('配置摘要');
    console.log('\n  您选择的配置:');
    console.log(`    输入目录:  ${finalInputDir}`);
    console.log(`    输出目录:  ${finalOutputDir}`);
    console.log(`    相似度阈值: ${finalThreshold}`);
    console.log(`    输入格式:  ${finalFormat}`);
    console.log(`    并行度:    ${finalParallel}`);

    // Confirm
    console.log('\n');
    const confirm = await this.ask('  确认开始分析? (Y/n): ');
    const confirmed = confirm.trim().toLowerCase() !== 'n';

    if (!confirmed) {
      this.printWarning('用户取消操作');
      this.close();
      return null;
    }

    this.printSuccess('开始分析...');

    return {
      inputDir: finalInputDir,
      outputDir: finalOutputDir,
      threshold: finalThreshold,
      format: finalFormat,
      parallel: finalParallel,
      verbose: false
    };
  }

  /**
   * Display results summary in interactive mode
   */
  async displayResultsSummary(results: {
    documentCount: number;
    similarPairCount: number;
    clusterCount: number;
    outputDir: string;
  }): Promise<void> {
    this.printHeader('分析结果摘要');

    console.log('\n  关键指标:');
    console.log(`    文档总数:      ${results.documentCount}`);
    console.log(`    相似对数:      ${results.similarPairCount}`);
    console.log(`    传播群簇数:    ${results.clusterCount}`);

    console.log('\n  输出文件:');
    console.log(`    HTML报告: ${path.join(results.outputDir, 'report.html')}`);
    console.log(`    CSV报告:  ${path.join(results.outputDir, 'analysis_results.csv')}`);

    console.log('\n');
    const viewReport = await this.ask('  是否打开HTML报告? (y/N): ');
    if (viewReport.trim().toLowerCase() === 'y') {
      const reportPath = path.join(results.outputDir, 'report.html');
      if (fs.existsSync(reportPath)) {
        // Try to open with default browser (platform-specific)
        const openCommand =
          process.platform === 'win32'
            ? 'start'
            : process.platform === 'darwin'
              ? 'open'
              : 'xdg-open';
        try {
          require('child_process').execSync(`${openCommand} "${reportPath}"`, { stdio: 'ignore' });
          this.printSuccess('已在浏览器中打开报告');
        } catch {
          this.printInfo(`报告文件: ${reportPath}`);
        }
      } else {
        this.printWarning('报告文件不存在');
      }
    }

    const again = await this.ask('\n  是否进行新的分析? (y/N): ');
    if (again.trim().toLowerCase() === 'y') {
      this.close();
    }
  }
}

/**
 * Create and run interactive CLI
 */
export async function runInteractiveCLI(): Promise<AnalyzerConfig | null> {
  const cli = new InteractiveCLI();
  const config = await cli.runInteractiveMode();
  return config;
}
