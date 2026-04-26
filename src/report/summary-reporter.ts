import { FrozenErrorNetwork } from '../engine/frozen-error-network';
import { PropagationChainBuilder } from '../engine/propagation-chain';
import { SourceTracer } from '../engine/source-tracer';

export interface ExecutiveSummaryData {
  totalDocuments: number;
  totalEdges: number;
  totalClusters: number;
  maxFrozenScore: number;
  avgSimilarity: number;
  topPropagationChains: Array<{
    chainId: string;
    chainLength: number;
    chainNodes: string[];
    avgSimilarity: number;
  }>;
  sourceNodes: string[];
  departmentStats: Array<{
    dept: string;
    count: number;
    propagationRatio: number;
  }>;
  riskDocuments: Array<{
    docId: string;
    frozenScore: number;
    inDegree: number;
    outDegree: number;
  }>;
}

/**
 * Executive Summary Reporter
 * Generates a single-page executive summary report with key metrics and top propagation chains
 */
export class SummaryReporter {
  private network: FrozenErrorNetwork;
  private chainBuilder?: PropagationChainBuilder;
  private sourceTracer?: SourceTracer;

  constructor(network: FrozenErrorNetwork, chainBuilder?: PropagationChainBuilder) {
    this.network = network;
    this.chainBuilder = chainBuilder;
    if (chainBuilder) {
      this.sourceTracer = new SourceTracer(network, chainBuilder);
    }
  }

  /**
   * Generate executive summary data
   */
  generateSummaryData(): ExecutiveSummaryData {
    const stats = this.network.getNetworkStats();
    const edges = this.network.getEdges();

    // Calculate average similarity
    let totalSimilarity = 0;
    edges.forEach(e => {
      totalSimilarity += e.similarity;
    });
    const avgSimilarity = edges.length > 0 ? totalSimilarity / edges.length : 0;

    // Get top propagation chains
    const topChains = this.getTopPropagationChains(5);

    // Get source nodes
    const sourceNodes = this.sourceTracer
      ? this.sourceTracer.findOriginalSources().map(n => n.docId)
      : [];

    // Get department statistics
    const deptStats = this.getDepartmentStats();

    // Get high-risk documents (high frozen score or high out-degree)
    const riskDocs = this.getRiskDocuments(5);

    return {
      totalDocuments: stats.nodeCount,
      totalEdges: stats.edgeCount,
      totalClusters: stats.clusterCount,
      maxFrozenScore: stats.maxFrozenScore,
      avgSimilarity: avgSimilarity,
      topPropagationChains: topChains,
      sourceNodes: sourceNodes,
      departmentStats: deptStats,
      riskDocuments: riskDocs
    };
  }

  /**
   * Get top propagation chains by length
   */
  private getTopPropagationChains(limit: number): ExecutiveSummaryData['topPropagationChains'] {
    if (!this.chainBuilder) {
      return [];
    }

    const nodes = this.chainBuilder.getNodes();
    const edges = this.network.getEdges();
    const chains: Map<string, string[]> = new Map();

    // Simple chain detection: follow edges from source nodes
    const visited = new Set<string>();
    const sources = Array.from(nodes.values()).filter(n => n.inDegree === 0);

    sources.forEach(source => {
      let current = source.docId;
      const chain = [current];
      visited.add(current);

      // Follow outgoing edges
      let foundNext = true;
      while (foundNext) {
        foundNext = false;
        for (const edge of edges) {
          if (edge.source === current && !visited.has(edge.target)) {
            chain.push(edge.target);
            visited.add(edge.target);
            current = edge.target;
            foundNext = true;
            break;
          }
        }
      }

      if (chain.length > 1) {
        chains.set(chain[0], chain);
      }
    });

    // Sort by chain length and return top N
    return Array.from(chains.entries())
      .sort((a, b) => b[1].length - a[1].length)
      .slice(0, limit)
      .map(([chainId, chainNodes]) => {
        // Calculate avg similarity for this chain
        let totalSim = 0;
        let count = 0;
        for (let i = 0; i < chainNodes.length - 1; i++) {
          const edge = edges.find(
            e => e.source === chainNodes[i] && e.target === chainNodes[i + 1]
          );
          if (edge) {
            totalSim += edge.similarity;
            count++;
          }
        }
        return {
          chainId,
          chainLength: chainNodes.length,
          chainNodes,
          avgSimilarity: count > 0 ? totalSim / count : 0
        };
      });
  }

  /**
   * Get department statistics
   */
  private getDepartmentStats(): ExecutiveSummaryData['departmentStats'] {
    const depts = this.network.getDepartments();
    const edges = this.network.getEdges();
    const result: ExecutiveSummaryData['departmentStats'] = [];

    depts.forEach(dept => {
      const nodes = this.network.getNodesByDept(dept);
      const nodeIds = new Set(nodes.map(n => n.docId));

      // Calculate propagation ratio (out-degree / in-degree for this dept)
      let outCount = 0;
      let inCount = 0;
      edges.forEach(e => {
        if (nodeIds.has(e.source)) {
          outCount++;
        }
        if (nodeIds.has(e.target)) {
          inCount++;
        }
      });

      result.push({
        dept,
        count: nodes.length,
        propagationRatio: inCount > 0 ? outCount / inCount : outCount
      });
    });

    return result.sort((a, b) => b.count - a.count);
  }

  /**
   * Get high-risk documents
   */
  private getRiskDocuments(limit: number): ExecutiveSummaryData['riskDocuments'] {
    const nodes = this.network.getNodes();

    return nodes
      .map(n => ({
        docId: n.docId,
        frozenScore: n.frozenScore,
        inDegree: n.inDegree,
        outDegree: n.outDegree
      }))
      .sort((a, b) => {
        // Sort by frozen score first, then by out-degree
        const scoreDiff = b.frozenScore - a.frozenScore;
        if (scoreDiff !== 0) {
          return scoreDiff;
        }
        return b.outDegree - a.outDegree;
      })
      .slice(0, limit);
  }

  /**
   * Generate executive summary HTML report
   */
  generateExecutiveSummaryHTML(): string {
    const data = this.generateSummaryData();
    const generatedTime = new Date().toLocaleString('zh-CN');

    return `<!DOCTYPE html>
<html lang="zh-CN">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>执行摘要 - 冰冻错误网分析报告</title>
  <style>
    * {
      box-sizing: border-box;
      margin: 0;
      padding: 0;
    }
    body {
      font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif;
      background: linear-gradient(135deg, #f5f7fa 0%, #e4e8ec 100%);
      min-height: 100vh;
      padding: 30px;
      color: #333;
    }
    .container {
      max-width: 1000px;
      margin: 0 auto;
    }
    .header {
      background: linear-gradient(135deg, #667eea 0%, #764ba2 100%);
      color: white;
      padding: 35px 40px;
      border-radius: 16px;
      margin-bottom: 30px;
      text-align: center;
      box-shadow: 0 10px 40px rgba(102, 126, 234, 0.35);
    }
    .header h1 {
      font-size: 28px;
      font-weight: 600;
      margin-bottom: 8px;
    }
    .header p {
      font-size: 14px;
      opacity: 0.9;
    }
    .card {
      background: white;
      border-radius: 16px;
      padding: 25px 30px;
      margin-bottom: 20px;
      box-shadow: 0 4px 20px rgba(0, 0, 0, 0.06);
    }
    .card-title {
      font-size: 18px;
      font-weight: 600;
      color: #333;
      margin-bottom: 20px;
      padding-bottom: 12px;
      border-bottom: 2px solid #f0f0f0;
    }
    .metrics-grid {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(200px, 1fr));
      gap: 20px;
    }
    .metric-card {
      background: linear-gradient(135deg, #f8f9fa 0%, #fff 100%);
      border: 1px solid #e8e8e8;
      border-radius: 12px;
      padding: 20px;
      text-align: center;
      transition: transform 0.2s, box-shadow 0.2s;
    }
    .metric-card:hover {
      transform: translateY(-2px);
      box-shadow: 0 6px 20px rgba(0, 0, 0, 0.08);
    }
    .metric-value {
      font-size: 32px;
      font-weight: 700;
      color: #667eea;
      margin-bottom: 5px;
    }
    .metric-label {
      font-size: 13px;
      color: #666;
      text-transform: uppercase;
      letter-spacing: 0.5px;
    }
    .section-grid {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 20px;
    }
    .chain-item, .risk-item {
      background: #f8f9fa;
      border-radius: 10px;
      padding: 15px;
      margin-bottom: 12px;
    }
    .chain-header, .risk-header {
      display: flex;
      justify-content: space-between;
      align-items: center;
      margin-bottom: 10px;
    }
    .chain-id, .risk-doc {
      font-weight: 600;
      color: #333;
      font-size: 14px;
    }
    .chain-meta, .risk-score {
      font-size: 12px;
      color: #667eea;
      background: #e8f0fe;
      padding: 3px 10px;
      border-radius: 10px;
    }
    .chain-nodes {
      display: flex;
      flex-wrap: wrap;
      gap: 6px;
      margin-top: 8px;
    }
    .node-tag {
      background: white;
      border: 1px solid #ddd;
      padding: 4px 10px;
      border-radius: 12px;
      font-size: 11px;
      color: #555;
    }
    .node-tag.source {
      background: #667eea;
      color: white;
      border: none;
    }
    .dept-table {
      width: 100%;
      border-collapse: collapse;
    }
    .dept-table th {
      text-align: left;
      padding: 10px;
      background: #f8f9fa;
      color: #555;
      font-weight: 600;
      font-size: 12px;
      text-transform: uppercase;
    }
    .dept-table td {
      padding: 12px 10px;
      border-bottom: 1px solid #eee;
    }
    .dept-name {
      font-weight: 500;
      color: #333;
    }
    .progress-bar {
      height: 8px;
      background: #e8f0fe;
      border-radius: 4px;
      overflow: hidden;
    }
    .progress-fill {
      height: 100%;
      background: linear-gradient(90deg, #667eea, #764ba2);
      border-radius: 4px;
    }
    .source-list {
      display: flex;
      flex-wrap: wrap;
      gap: 8px;
    }
    .source-tag {
      background: linear-gradient(135deg, #667eea 0%, #764ba2 100%);
      color: white;
      padding: 6px 14px;
      border-radius: 20px;
      font-size: 12px;
      font-weight: 500;
    }
    .footer {
      text-align: center;
      padding: 25px;
      color: #999;
      font-size: 13px;
    }
    .highlight-box {
      background: linear-gradient(135deg, #fff9e6 0%, #fff 100%);
      border: 1px solid #ffe580;
      border-radius: 10px;
      padding: 15px 20px;
      margin-top: 15px;
    }
    .highlight-title {
      font-weight: 600;
      color: #b8860b;
      font-size: 14px;
      margin-bottom: 8px;
    }
    @media (max-width: 768px) {
      .section-grid {
        grid-template-columns: 1fr;
      }
      .metrics-grid {
        grid-template-columns: repeat(2, 1fr);
      }
    }
  </style>
</head>
<body>
  <div class="container">
    <div class="header">
      <h1>病历复制传播轨迹分析 - 执行摘要</h1>
      <p>生成时间: ${generatedTime}</p>
    </div>

    <!-- Key Metrics -->
    <div class="card">
      <div class="card-title">关键指标</div>
      <div class="metrics-grid">
        <div class="metric-card">
          <div class="metric-value">${data.totalDocuments}</div>
          <div class="metric-label">文档总数</div>
        </div>
        <div class="metric-card">
          <div class="metric-value">${data.totalEdges}</div>
          <div class="metric-label">传播边数</div>
        </div>
        <div class="metric-card">
          <div class="metric-value">${data.totalClusters}</div>
          <div class="metric-label">传播群簇</div>
        </div>
        <div class="metric-card">
          <div class="metric-value">${(data.avgSimilarity * 100).toFixed(1)}%</div>
          <div class="metric-label">平均相似度</div>
        </div>
      </div>
    </div>

    <!-- Two Column Layout -->
    <div class="section-grid">
      <!-- Left: Top Propagation Chains -->
      <div class="card">
        <div class="card-title">Top 传播链</div>
        ${
          data.topPropagationChains.length > 0
            ? data.topPropagationChains
                .map(
                  chain => `
          <div class="chain-item">
            <div class="chain-header">
              <span class="chain-id">链#${chain.chainId}</span>
              <span class="chain-meta">${chain.chainLength} 个文档 · ${(chain.avgSimilarity * 100).toFixed(1)}% 均相似度</span>
            </div>
            <div class="chain-nodes">
              ${chain.chainNodes
                .map(
                  (node, idx) => `
                <span class="node-tag ${idx === 0 ? 'source' : ''}">${node}</span>
              `
                )
                .join(' → ')}
            </div>
          </div>
        `
                )
                .join('')
            : '<p style="color: #999; text-align: center; padding: 20px;">暂无传播链数据</p>'
        }
      </div>

      <!-- Right: High Risk Documents -->
      <div class="card">
        <div class="card-title">高风险文档</div>
        ${
          data.riskDocuments.length > 0
            ? data.riskDocuments
                .map(
                  doc => `
          <div class="risk-item">
            <div class="risk-header">
              <span class="risk-doc">${doc.docId}</span>
              <span class="risk-score">冰冻分数: ${doc.frozenScore.toFixed(2)}</span>
            </div>
            <div style="font-size: 12px; color: #666;">
              入度: ${doc.inDegree} · 出度: ${doc.outDegree}
            </div>
          </div>
        `
                )
                .join('')
            : '<p style="color: #999; text-align: center; padding: 20px;">暂无高风险文档</p>'
        }
      </div>
    </div>

    <!-- Source Nodes -->
    <div class="card">
      <div class="card-title">传播源头节点</div>
      ${
        data.sourceNodes.length > 0
          ? `
        <div class="source-list">
          ${data.sourceNodes.map(node => `<span class="source-tag">${node}</span>`).join('')}
        </div>
        <div class="highlight-box">
          <div class="highlight-title">信息来源</div>
          <p style="font-size: 13px; color: #666;">以上节点为检测到的传播源头（零号文档），可能为模板病历的原始来源。请重点核查这些文档的内容是否规范。</p>
        </div>
      `
          : '<p style="color: #999; text-align: center; padding: 20px;">未检测到明确的传播源头</p>'
      }
    </div>

    <!-- Department Statistics -->
    <div class="card">
      <div class="card-title">科室分布统计</div>
      <table class="dept-table">
        <thead>
          <tr>
            <th>科室</th>
            <th>文档数</th>
            <th>传播比率</th>
          </tr>
        </thead>
        <tbody>
          ${data.departmentStats
            .map(
              dept => `
            <tr>
              <td class="dept-name">${dept.dept}</td>
              <td>${dept.count}</td>
              <td style="width: 150px;">
                <div class="progress-bar">
                  <div class="progress-fill" style="width: ${Math.min(100, dept.propagationRatio * 20)}%"></div>
                </div>
              </td>
            </tr>
          `
            )
            .join('')}
        </tbody>
      </table>
    </div>

    <!-- Footer -->
    <div class="footer">
      <p>冰冻错误网分析系统 | 病历复制传播轨迹检测</p>
    </div>
  </div>
</body>
</html>`;
  }

  /**
   * Save executive summary report to file
   */
  async saveExecutiveSummary(filePath: string): Promise<void> {
    const fs = require('fs').promises;
    const html = this.generateExecutiveSummaryHTML();
    await fs.writeFile(filePath, html, 'utf-8');
  }
}

/**
 * Quick generate executive summary
 */
export function generateExecutiveSummary(
  network: FrozenErrorNetwork,
  outputPath: string,
  chainBuilder?: PropagationChainBuilder
): void {
  const reporter = new SummaryReporter(network, chainBuilder);
  reporter.saveExecutiveSummary(outputPath);
}
