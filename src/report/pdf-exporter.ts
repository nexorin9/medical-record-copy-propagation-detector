import fs from 'fs';
import path from 'path';

export interface PDFExporterOptions {
  pageSize?: 'A4' | 'Letter' | 'Legal';
  printBackground?: boolean;
  marginTop?: number;
  marginBottom?: number;
  marginLeft?: number;
  marginRight?: number;
  displayHeaderFooter?: boolean;
  headerTemplate?: string;
  footerTemplate?: string;
}

const DEFAULT_OPTIONS: PDFExporterOptions = {
  pageSize: 'A4',
  printBackground: true,
  marginTop: 0.75,
  marginBottom: 0.75,
  marginLeft: 0.5,
  marginRight: 0.5,
  displayHeaderFooter: true,
  headerTemplate:
    '<div style="font-size: 10px; text-align: center; width: 100%; margin-top: 10px;">冰冻错误网分析报告</div>',
  footerTemplate: `
    <div style="font-size: 10px; text-align: center; width: 100%; margin-bottom: 10px;">
      第 <span class="pageNumber"></span> 页 / 共 <span class="totalPages"></span> 页
    </div>
  `
};

/**
 * PDFExporter - Converts HTML reports to PDF format using puppeteer
 */
export class PDFExporter {
  private options: PDFExporterOptions;

  constructor(options: PDFExporterOptions = {}) {
    this.options = { ...DEFAULT_OPTIONS, ...options };
  }

  /**
   * Export HTML file to PDF
   */
  async exportToPDF(htmlPath: string, outputPath: string): Promise<void> {
    // Validate input file exists
    if (!fs.existsSync(htmlPath)) {
      throw new Error(`HTML file not found: ${htmlPath}`);
    }

    // Ensure output directory exists
    const outputDir = path.dirname(outputPath);
    if (!fs.existsSync(outputDir)) {
      fs.mkdirSync(outputDir, { recursive: true });
    }

    // Dynamic import for puppeteer to avoid type issues
    const puppeteer = require('puppeteer');

    const browser = await puppeteer.launch({
      headless: true,
      args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-dev-shm-usage', '--disable-gpu']
    });

    try {
      const page = await browser.newPage();

      // Set viewport for consistent rendering
      await page.setViewport({
        width: 1200,
        height: 800,
        deviceScaleFactor: 1
      });

      // Load the HTML file
      const htmlContent = fs.readFileSync(htmlPath, 'utf-8');
      await page.setContent(htmlContent, { waitUntil: 'networkidle0' });

      // Wait for ECharts to render
      await this.waitForCharts(page);

      // Generate PDF
      const pdfOptions: any = {
        path: outputPath,
        format: this.options.pageSize,
        printBackground: this.options.printBackground,
        margin: {
          top: this.options.marginTop ? `${this.options.marginTop}in` : undefined,
          bottom: this.options.marginBottom ? `${this.options.marginBottom}in` : undefined,
          left: this.options.marginLeft ? `${this.options.marginLeft}in` : undefined,
          right: this.options.marginRight ? `${this.options.marginRight}in` : undefined
        },
        displayHeaderFooter: this.options.displayHeaderFooter,
        headerTemplate: this.options.headerTemplate,
        footerTemplate: this.options.footerTemplate
      };

      await page.pdf(pdfOptions);

      // Verify file was created
      if (!fs.existsSync(outputPath)) {
        throw new Error('PDF file was not created');
      }
    } finally {
      await browser.close();
    }
  }

  /**
   * Wait for ECharts to finish rendering
   */
  private async waitForCharts(page: any): Promise<void> {
    try {
      // Give initial render time for charts to fully initialize
      await new Promise(resolve => setTimeout(resolve, 2500));
    } catch (e) {
      // Continue even if chart waiting fails
      console.warn('Warning: Could not wait for charts to render');
    }
  }

  /**
   * Export multiple HTML files to separate PDFs
   */
  async exportMultiple(files: Array<{ htmlPath: string; outputPath: string }>): Promise<void> {
    for (const file of files) {
      await this.exportToPDF(file.htmlPath, file.outputPath);
    }
  }
}

/**
 * Quick export function for CLI usage
 */
export async function exportReportToPDF(
  htmlPath: string,
  outputPath: string,
  options?: PDFExporterOptions
): Promise<void> {
  const exporter = new PDFExporter(options);
  await exporter.exportToPDF(htmlPath, outputPath);
}
