import { FrozenErrorNetwork, FrozenNetworkStats } from '../engine/frozen-error-network';
import { PropagationCluster } from '../engine/propagation-chain';
import { FrozenNetworkVisualizer, NetworkVisualizationData } from './frozen-network-visualizer';
import { TimelineVisualizer } from './timeline-visualizer';
import { HeatmapVisualizer } from './heatmap-visualizer';
import { SourceTracer } from '../engine/source-tracer';
import { FragmentLocator, FragmentLocationResult } from '../engine/fragment-locator';

export interface ReportSection {
  title: string;
  content: string;
}

export interface SimilarPairData {
  sourceId: string;
  targetId: string;
  similarity: number;
  propagationType: string;
}

export interface ClusterSummary {
  clusterId: string;
  nodeCount: number;
  nodeIds: string[];
  rootNodes: string[];
  propagationType: string;
  avgSimilarity: number;
}

/**
 * HTML Reporter
 * Generates comprehensive HTML reports with all analysis sections
 */
export class HTMLReporter {
  private network: FrozenErrorNetwork;
  private visualizer: FrozenNetworkVisualizer;
  private timelineVisualizer: TimelineVisualizer;
  private heatmapVisualizer: HeatmapVisualizer;
  private sourceTracer: SourceTracer | null = null;
  private fragmentLocator: FragmentLocator;
  private stats: FrozenNetworkStats;

  constructor(network: FrozenErrorNetwork, chainBuilder?: any) {
    this.network = network;
    this.visualizer = new FrozenNetworkVisualizer(network);
    this.timelineVisualizer = new TimelineVisualizer(network);
    this.heatmapVisualizer = new HeatmapVisualizer(network);
    this.fragmentLocator = new FragmentLocator();
    this.stats = network.getNetworkStats();
    if (chainBuilder) {
      this.sourceTracer = new SourceTracer(network, chainBuilder);
    }
  }

  /**
   * Generate summary section with key statistics
   */
  generateSummarySection(): ReportSection {
    const centralNodes = this.network.findCentralNodes(5);
    const depts = this.network.getDepartments();

    const summaryHTML = `
      <div class="stats-grid">
        <div class="stat-card">
          <div class="value">${this.stats.nodeCount}</div>
          <div class="label">文档总数</div>
        </div>
        <div class="stat-card">
          <div class="value">${this.stats.edgeCount}</div>
          <div class="label">传播边数</div>
        </div>
        <div class="stat-card">
          <div class="value">${this.stats.clusterCount}</div>
          <div class="label">传播群簇</div>
        </div>
        <div class="stat-card">
          <div class="value">${this.stats.avgInDegree.toFixed(2)}</div>
          <div class="label">平均入度</div>
        </div>
        <div class="stat-card">
          <div class="value">${this.stats.avgOutDegree.toFixed(2)}</div>
          <div class="label">平均出度</div>
        </div>
        <div class="stat-card">
          <div class="value">${this.stats.maxFrozenScore.toFixed(2)}</div>
          <div class="label">最高冰冻分数</div>
        </div>
        <div class="stat-card">
          <div class="value">${this.stats.avgFrozenScore.toFixed(2)}</div>
          <div class="label">平均冰冻分数</div>
        </div>
        <div class="stat-card">
          <div class="value">${depts.length}</div>
          <div class="label">涉及科室数</div>
        </div>
      </div>

      <div class="info-cards" style="margin-top: 20px;">
        <div class="info-card">
          <h4>传播中心节点 (Top 5)</h4>
          <ul>
            ${centralNodes
              .map(
                n =>
                  `<li><strong>${n.docId}</strong>: 分数=${n.frozenScore.toFixed(2)}, 入度=${n.inDegree}, 出度=${n.outDegree}</li>`
              )
              .join('')}
          </ul>
        </div>
        <div class="info-card">
          <h4>科室分布</h4>
          <ul>
            ${depts
              .map(d => {
                const nodes = this.network.getNodesByDept(d);
                return `<li><strong>${d}</strong>: ${nodes.length} 份文档</li>`;
              })
              .join('')}
          </ul>
        </div>
      </div>
    `;

    return {
      title: '统计摘要',
      content: summaryHTML
    };
  }

  /**
   * Generate network visualization section
   */
  generateNetworkSection(): ReportSection {
    const networkData = this.visualizer.generateNetworkData();

    const forceGraph = this.visualizer.renderForceGraph(networkData, {
      width: 1200,
      height: 600,
      title: '冰冻错误网 - 力导向图'
    });

    const sankeyGraph = this.visualizer.renderSankeyGraph(networkData, {
      width: 1200,
      height: 500,
      title: '传播路径桑基图'
    });

    return {
      title: '传播网络可视化',
      content: `
        <div class="visualization-section">
          <h3>力导向图</h3>
          <p>节点大小反映冰冻分数，颜色反映科室归属，边的粗细反映相似度。</p>
          ${forceGraph}
        </div>
        <div class="visualization-section" style="margin-top: 30px;">
          <h3>桑基图</h3>
          <p>展示文档间的传播路径，流量宽度反映传播强度。</p>
          ${sankeyGraph}
        </div>
      `
    };
  }

  /**
   * Generate detail table of similar document pairs
   */
  generateDetailTable(similarPairs: SimilarPairData[] = []): ReportSection {
    const edges = this.network.getEdges();

    // If no pairs provided, use network edges
    if (similarPairs.length === 0) {
      similarPairs = Array.from(edges.values()).map(e => ({
        sourceId: e.source,
        targetId: e.target,
        similarity: e.similarity,
        propagationType: e.propagationType
      }));
    }

    // Sort by similarity descending
    similarPairs.sort((a, b) => b.similarity - a.similarity);

    const tableHTML = `
      <table>
        <thead>
          <tr>
            <th>序号</th>
            <th>源文档</th>
            <th>目标文档</th>
            <th>相似度</th>
            <th>传播类型</th>
          </tr>
        </thead>
        <tbody>
          ${similarPairs
            .slice(0, 100)
            .map(
              (pair, idx) => `
            <tr>
              <td>${idx + 1}</td>
              <td><code>${pair.sourceId}</code></td>
              <td><code>${pair.targetId}</code></td>
              <td>${(pair.similarity * 100).toFixed(1)}%</td>
              <td>
                <span class="badge badge-${pair.propagationType === 'template' ? 'primary' : 'secondary'}">
                  ${pair.propagationType === 'template' ? '模板传播' : '引用复制'}
                </span>
              </td>
            </tr>
          `
            )
            .join('')}
        </tbody>
      </table>
      ${similarPairs.length > 100 ? `<p style="text-align: center; color: #666; margin-top: 10px;">显示前 100 条，共 ${similarPairs.length} 条</p>` : ''}
    `;

    return {
      title: '相似文档对明细',
      content: tableHTML
    };
  }

  /**
   * Generate cluster analysis section
   */
  generateClusterSection(clusters: PropagationCluster[] = []): ReportSection {
    // If no clusters provided, use network clusters
    if (clusters.length === 0) {
      const networkClusters = this.network.getClusters();
      clusters = Array.from(networkClusters.entries()).map(([clusterId, nodeIds]) => ({
        clusterId,
        nodes: nodeIds,
        rootNodes: nodeIds.slice(0, 1), // Simplified
        propagationType: 'copy' as const
      }));
    }

    // Generate cluster summaries
    const clusterSummaries: ClusterSummary[] = clusters.map(c => {
      const nodes = c.nodes
        .map(id => this.network.getNode(id))
        .filter((n): n is NonNullable<typeof n> => n !== undefined);
      const edges = nodes.flatMap(n => this.network.getEdgesForNode(n.docId));
      const avgSim =
        edges.length > 0 ? edges.reduce((sum, e) => sum + e.similarity, 0) / edges.length : 0;

      return {
        clusterId: c.clusterId,
        nodeCount: c.nodes.length,
        nodeIds: c.nodes,
        rootNodes: c.rootNodes,
        propagationType: c.propagationType,
        avgSimilarity: avgSim
      };
    });

    const clusterHTML = `
      <div class="cluster-grid">
        ${clusterSummaries
          .map(
            cluster => `
          <div class="cluster-card">
            <h4>${cluster.clusterId}</h4>
            <ul>
              <li>节点数: <strong>${cluster.nodeCount}</strong></li>
              <li>源头节点: <strong>${cluster.rootNodes.join(', ') || '无'}</strong></li>
              <li>传播类型: <strong>${cluster.propagationType === 'template' ? '模板传播' : cluster.propagationType === 'copy' ? '引用复制' : '混合'}</strong></li>
              <li>平均相似度: <strong>${(cluster.avgSimilarity * 100).toFixed(1)}%</strong></li>
            </ul>
            <div class="cluster-nodes">
              ${
                cluster.nodeCount <= 10
                  ? cluster.nodeIds.map(n => `<span class="node-tag">${n}</span>`).join('')
                  : cluster.nodeIds
                      .slice(0, 10)
                      .map(n => `<span class="node-tag">${n}</span>`)
                      .join('') + `<span class="node-tag">+${cluster.nodeCount - 10} more</span>`
              }
            </div>
          </div>
        `
          )
          .join('')}
      </div>
    `;

    return {
      title: '传播群簇分析',
      content: clusterHTML
    };
  }

  /**
   * Generate timeline section showing document propagation over time
   */
  generateTimelineSection(): ReportSection {
    const timelineChart = this.timelineVisualizer.generateTimelineChart({
      width: 1200,
      height: 500,
      title: '传播时间线'
    });

    const timelineStats = this.timelineVisualizer.generateTimelineStats();

    const statsHTML = `
      <div class="timeline-stats">
        <div class="stat-item">
          <span class="stat-label">文档总数</span>
          <span class="stat-value">${timelineStats.totalDocs}</span>
        </div>
        <div class="stat-item">
          <span class="stat-label">时间范围</span>
          <span class="stat-value">${timelineStats.dateRange.start} ~ ${timelineStats.dateRange.end}</span>
        </div>
        <div class="stat-item">
          <span class="stat-label">日均文档</span>
          <span class="stat-value">${timelineStats.avgDocsPerDay.toFixed(2)}</span>
        </div>
      </div>
      <div class="dept-distribution">
        <h4>科室分布</h4>
        <div class="dept-bars">
          ${Array.from(timelineStats.docsPerDept.entries())
            .map(([dept, count]) => {
              const maxCount = Math.max(...Array.from(timelineStats.docsPerDept.values()));
              const percentage = (count / maxCount) * 100;
              return `
              <div class="dept-bar-item">
                <span class="dept-name">${dept}</span>
                <div class="dept-bar">
                  <div class="dept-bar-fill" style="width: ${percentage}%"></div>
                </div>
                <span class="dept-count">${count}</span>
              </div>
            `;
            })
            .join('')}
        </div>
      </div>
    `;

    return {
      title: '传播时间线',
      content: `
        <div class="visualization-section">
          ${statsHTML}
          ${timelineChart}
        </div>
      `
    };
  }

  /**
   * Generate heatmap section showing inter-departmental propagation
   */
  generateHeatmapSection(): ReportSection {
    const heatmapChart = this.heatmapVisualizer.generateDeptHeatmap({
      width: 800,
      height: 600,
      title: '科室传播热力图'
    });

    const summary = this.heatmapVisualizer.generateDeptSummary();

    const summaryHTML =
      summary.length > 0
        ? `
      <div class="heatmap-summary-stats">
        <div class="stat-item">
          <span class="stat-label">涉及科室数</span>
          <span class="stat-value">${summary.length}</span>
        </div>
        <div class="stat-item">
          <span class="stat-label">净流出最多</span>
          <span class="stat-value">${summary.sort((a, b) => b.netFlow - a.netFlow)[0]?.dept || '-'}</span>
        </div>
        <div class="stat-item">
          <span class="stat-label">净流入最多</span>
          <span class="stat-value">${summary.sort((a, b) => a.netFlow - b.netFlow)[0]?.dept || '-'}</span>
        </div>
      </div>
    `
        : '';

    return {
      title: '科室传播热力图',
      content: `
        <div class="visualization-section">
          ${summaryHTML}
          ${heatmapChart}
        </div>
      `
    };
  }

  /**
   * Generate source tracing section showing propagation origins
   */
  generateSourceTracingSection(): ReportSection {
    if (!this.sourceTracer) {
      return {
        title: '传播源头追溯',
        content: '<p class="source-tracing-empty">传播源头追溯功能不可用（未提供传播链构建器）</p>'
      };
    }

    const traceResult = this.sourceTracer.analyze();
    const html = this.sourceTracer.generateSourceTracingHTML();

    return {
      title: '传播源头追溯',
      content: `
        <div class="visualization-section">
          ${html}
          ${this.generateSourceHighlightedNetwork()}
        </div>
      `
    };
  }

  /**
   * Generate fragment section showing copied text segments
   */
  generateFragmentSection(
    documents: Array<{ id: string; content: string }>,
    similarPairs: SimilarPairData[]
  ): ReportSection {
    const fragmentResults = this.fragmentLocator.findAllCopiedFragments(
      documents,
      similarPairs.map(p => ({
        sourceId: p.sourceId,
        targetId: p.targetId,
        similarity: p.similarity
      }))
    );

    const fragmentHTML = this.fragmentLocator.generateFragmentComparisonHTML(fragmentResults);

    return {
      title: '复制片段定位',
      content: `<div class="fragment-section">${fragmentHTML}</div>`
    };
  }

  /**
   * Generate source highlighted network visualization
   */
  private generateSourceHighlightedNetwork(): string {
    if (!this.sourceTracer) {
      return '';
    }

    const highlightedNodes = this.sourceTracer.getHighlightedNodes();
    const edges = this.network.getEdges();

    return `
      <h4>源头高亮网络图</h4>
      <div id="source-network-graph" style="width: 1200px; height: 600px;"></div>
      <script>
        (function() {
          var chart = echarts.init(document.getElementById('source-network-graph'));

          var option = {
            title: {
              text: '传播源头高亮网络图',
              subtext: '菱形节点为传播源头',
              left: 'center',
              top: 10
            },
            tooltip: {
              trigger: 'item',
              formatter: function(params) {
                if (params.dataType === 'node') {
                  return '<div style="font-family: monospace;">' +
                    '<strong>文档ID:</strong> ' + params.data.id + '<br/>' +
                    '<strong>科室:</strong> ' + params.data.dept + '<br/>' +
                    '<strong>冰冻分数:</strong> ' + params.data.frozenScore.toFixed(2) + '<br/>' +
                    '<strong>入度:</strong> ' + params.data.inDegree + '<br/>' +
                    '<strong>出度:</strong> ' + params.data.outDegree +
                    '</div>';
                } else {
                  return '<div style="font-family: monospace;">' +
                    '<strong>传播:</strong> ' + params.data.source + ' → ' + params.data.target + '<br/>' +
                    '<strong>相似度:</strong> ' + params.data.similarity +
                    '</div>';
                }
              }
            },
            legend: {
              data: ['源头', '传播节点'],
              bottom: 10
            },
            animation: true,
            series: [{
              name: '冰冻错误网',
              type: 'graph',
              layout: 'force',
              data: ${JSON.stringify(highlightedNodes)},
              links: ${JSON.stringify(
                Array.from(edges.values()).map(e => ({
                  source: e.source,
                  target: e.target,
                  similarity: Math.round(e.similarity * 100) / 100,
                  lineStyle: {
                    width: Math.max(1, e.similarity * 4),
                    color: e.propagationType === 'template' ? '#5470c6' : '#91cc75',
                    opacity: Math.max(0.4, e.similarity * 0.8),
                    curveness: 0.1
                  }
                }))
              )},
              roam: true,
              draggable: true,
              label: {
                show: true,
                position: 'right',
                fontSize: 10,
                formatter: function(params) {
                  return params.data.id.length > 15
                    ? params.data.id.substring(0, 12) + '...'
                    : params.data.id;
                }
              },
              emphasis: {
                focus: 'adjacency'
              },
              force: {
                repulsion: {
                  global: false,
                  range: [50, 500]
                },
                edgeLength: [80, 200],
                gravity: 0.1,
                layoutAnimation: true
              }
            }]
          };

          chart.setOption(option);
          window.addEventListener('resize', function() {
            chart.resize();
          });
        })();
      </script>
    `;
  }

  /**
   * Generate full report with all sections
   */
  generateFullReport(
    similarPairs?: SimilarPairData[],
    clusters?: PropagationCluster[],
    documents?: Array<{ id: string; content: string }>
  ): string {
    const summary = this.generateSummarySection();
    const network = this.generateNetworkSection();
    const detailTable = this.generateDetailTable(similarPairs || []);
    const clusterSection = this.generateClusterSection(clusters || []);
    const timeline = this.generateTimelineSection();
    const heatmap = this.generateHeatmapSection();
    const sourceTracing = this.generateSourceTracingSection();
    const fragmentSection = documents
      ? this.generateFragmentSection(documents, similarPairs || [])
      : null;

    return `<!DOCTYPE html>
<html lang="zh-CN">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>冰冻错误网分析报告</title>
  <script src="https://cdn.jsdelivr.net/npm/echarts@5.4.3/dist/echarts.min.js"></script>
  <style>
    * {
      box-sizing: border-box;
    }
    body {
      font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif;
      margin: 0;
      padding: 0;
      background-color: #f8f9fa;
      color: #333;
      line-height: 1.6;
    }
    .container {
      max-width: 1400px;
      margin: 0 auto;
      padding: 20px;
    }
    .header {
      background: linear-gradient(135deg, #667eea 0%, #764ba2 100%);
      color: white;
      padding: 40px;
      border-radius: 16px;
      margin-bottom: 30px;
      text-align: center;
      box-shadow: 0 10px 30px rgba(102, 126, 234, 0.3);
    }
    .header h1 {
      margin: 0 0 10px 0;
      font-size: 32px;
      font-weight: 600;
    }
    .header p {
      margin: 0;
      opacity: 0.9;
      font-size: 16px;
    }
    .stats-grid {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(180px, 1fr));
      gap: 15px;
      margin-bottom: 30px;
    }
    .stat-card {
      background: white;
      padding: 20px;
      border-radius: 12px;
      box-shadow: 0 2px 12px rgba(0,0,0,0.06);
      text-align: center;
      transition: transform 0.2s;
    }
    .stat-card:hover {
      transform: translateY(-2px);
      box-shadow: 0 4px 16px rgba(0,0,0,0.1);
    }
    .stat-card .value {
      font-size: 28px;
      font-weight: 700;
      color: #667eea;
      margin-bottom: 5px;
    }
    .stat-card .label {
      font-size: 13px;
      color: #666;
      text-transform: uppercase;
      letter-spacing: 0.5px;
    }
    .section {
      background: white;
      padding: 30px;
      border-radius: 16px;
      box-shadow: 0 2px 12px rgba(0,0,0,0.06);
      margin-bottom: 25px;
    }
    .section h2 {
      margin: 0 0 25px 0;
      color: #333;
      font-size: 22px;
      font-weight: 600;
      border-left: 4px solid #667eea;
      padding-left: 15px;
    }
    .section h3 {
      margin: 20px 0 15px 0;
      color: #555;
      font-size: 18px;
    }
    .info-cards {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(300px, 1fr));
      gap: 20px;
      margin-top: 20px;
    }
    .info-card {
      background: #f8f9fa;
      padding: 20px;
      border-radius: 10px;
    }
    .info-card h4 {
      margin: 0 0 15px 0;
      color: #667eea;
      font-size: 16px;
    }
    .info-card ul {
      margin: 0;
      padding-left: 20px;
    }
    .info-card li {
      margin-bottom: 8px;
      color: #555;
    }
    table {
      width: 100%;
      border-collapse: collapse;
      margin-top: 15px;
      font-size: 14px;
    }
    th, td {
      padding: 14px 12px;
      text-align: left;
      border-bottom: 1px solid #eee;
    }
    th {
      background: linear-gradient(135deg, #667eea 0%, #764ba2 100%);
      color: white;
      font-weight: 600;
      text-transform: uppercase;
      font-size: 12px;
      letter-spacing: 0.5px;
    }
    tr {
      transition: background 0.2s;
    }
    tr:hover {
      background: #f8f9fa;
    }
    code {
      background: #f0f4ff;
      padding: 2px 6px;
      border-radius: 4px;
      font-size: 12px;
      color: #667eea;
    }
    .badge {
      display: inline-block;
      padding: 4px 10px;
      border-radius: 12px;
      font-size: 11px;
      font-weight: 600;
      text-transform: uppercase;
    }
    .badge-primary {
      background: #e8f0fe;
      color: #667eea;
    }
    .badge-secondary {
      background: #e8f5e9;
      color: #4caf50;
    }
    .cluster-grid {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(280px, 1fr));
      gap: 20px;
    }
    .cluster-card {
      background: linear-gradient(135deg, #f8f9fa 0%, #e8f0fe 100%);
      padding: 20px;
      border-radius: 12px;
      border: 1px solid #d0d8ff;
    }
    .cluster-card h4 {
      margin: 0 0 15px 0;
      color: #667eea;
      font-size: 16px;
    }
    .cluster-card ul {
      margin: 0 0 15px 0;
      padding-left: 20px;
    }
    .cluster-card li {
      margin-bottom: 6px;
      color: #555;
      font-size: 14px;
    }
    .cluster-nodes {
      display: flex;
      flex-wrap: wrap;
      gap: 6px;
    }
    .node-tag {
      background: white;
      padding: 4px 10px;
      border-radius: 12px;
      font-size: 11px;
      color: #666;
      border: 1px solid #ddd;
    }
    .visualization {
      margin: 20px 0;
      text-align: center;
    }
    .visualization-section {
      margin: 20px 0;
    }
    .timeline-stats {
      display: flex;
      gap: 30px;
      margin-bottom: 20px;
      padding: 15px;
      background: #f8f9fa;
      border-radius: 10px;
    }
    .stat-item {
      display: flex;
      flex-direction: column;
    }
    .stat-item .stat-label {
      font-size: 12px;
      color: #666;
      text-transform: uppercase;
    }
    .stat-item .stat-value {
      font-size: 18px;
      font-weight: 600;
      color: #667eea;
    }
    .dept-distribution {
      margin: 15px 0;
    }
    .dept-distribution h4 {
      margin: 0 0 10px 0;
      color: #555;
      font-size: 14px;
    }
    .dept-bars {
      display: flex;
      flex-direction: column;
      gap: 8px;
    }
    .dept-bar-item {
      display: flex;
      align-items: center;
      gap: 10px;
    }
    .dept-name {
      width: 80px;
      font-size: 12px;
      color: #555;
    }
    .dept-bar {
      flex: 1;
      height: 16px;
      background: #e8f0fe;
      border-radius: 8px;
      overflow: hidden;
    }
    .dept-bar-fill {
      height: 100%;
      background: linear-gradient(135deg, #667eea 0%, #764ba2 100%);
      border-radius: 8px;
      transition: width 0.3s ease;
    }
    .dept-count {
      width: 30px;
      font-size: 12px;
      color: #666;
      text-align: right;
    }
    .timeline-controls {
      display: flex;
      justify-content: space-between;
      align-items: center;
      margin-bottom: 15px;
      padding: 10px 15px;
      background: #f8f9fa;
      border-radius: 10px;
    }
    .timeline-controls label {
      display: flex;
      align-items: center;
      gap: 8px;
      font-size: 14px;
      color: #555;
    }
    .timeline-controls select {
      padding: 6px 12px;
      border: 1px solid #ddd;
      border-radius: 6px;
      font-size: 14px;
      background: white;
      cursor: pointer;
    }
    .timeline-legend {
      display: flex;
      flex-wrap: wrap;
      gap: 15px;
    }
    .legend-item {
      display: flex;
      align-items: center;
      gap: 6px;
      font-size: 12px;
      color: #555;
    }
    .legend-color {
      width: 12px;
      height: 12px;
      border-radius: 3px;
    }
    .timeline-empty {
      padding: 40px;
      text-align: center;
      color: #999;
      background: #f8f9fa;
      border-radius: 10px;
    }
    .heatmap-empty {
      padding: 40px;
      text-align: center;
      color: #999;
      background: #f8f9fa;
      border-radius: 10px;
    }
    .heatmap-summary-stats {
      display: flex;
      gap: 30px;
      margin-bottom: 20px;
      padding: 15px;
      background: #f8f9fa;
      border-radius: 10px;
    }
    .heatmap-summary-stats .stat-item {
      display: flex;
      flex-direction: column;
    }
    .heatmap-summary-stats .stat-label {
      font-size: 12px;
      color: #666;
      text-transform: uppercase;
    }
    .heatmap-summary-stats .stat-value {
      font-size: 18px;
      font-weight: 600;
      color: #667eea;
    }
    .heatmap-summary-table {
      width: 100%;
      border-collapse: collapse;
      margin: 15px 0;
    }
    .heatmap-summary-table th {
      background: #667eea;
      color: white;
      padding: 10px;
      text-align: center;
    }
    .heatmap-summary-table td {
      padding: 8px 12px;
      text-align: center;
      border-bottom: 1px solid #eee;
    }
    .fragment-summary {
      display: flex;
      gap: 30px;
      margin-bottom: 20px;
      padding: 15px;
      background: #f8f9fa;
      border-radius: 10px;
    }
    .fragment-stat {
      display: flex;
      flex-direction: column;
    }
    .fragment-stat .stat-label {
      font-size: 12px;
      color: #666;
      text-transform: uppercase;
    }
    .fragment-stat .stat-value {
      font-size: 18px;
      font-weight: 600;
      color: #667eea;
    }
    .fragment-pair-card {
      background: #f8f9fa;
      border-radius: 12px;
      padding: 20px;
      margin-bottom: 20px;
      border: 1px solid #e8f0fe;
    }
    .pair-title {
      margin: 0 0 15px 0;
      color: #333;
      font-size: 16px;
      display: flex;
      justify-content: space-between;
      align-items: center;
    }
    .pair-stats {
      font-size: 12px;
      color: #666;
      font-weight: normal;
    }
    .fragment-list {
      display: flex;
      flex-direction: column;
      gap: 10px;
    }
    .fragment-item {
      background: white;
      padding: 15px;
      border-radius: 8px;
      border: 1px solid #eee;
    }
    .fragment-header {
      display: flex;
      justify-content: space-between;
      align-items: center;
      margin-bottom: 8px;
    }
    .fragment-badge {
      background: #667eea;
      color: white;
      padding: 2px 8px;
      border-radius: 10px;
      font-size: 11px;
      font-weight: 600;
    }
    .fragment-meta {
      font-size: 12px;
      color: #666;
    }
    .fragment-content {
      font-family: 'Courier New', monospace;
      font-size: 13px;
      color: #555;
      background: #f8f9fa;
      padding: 10px;
      border-radius: 6px;
      word-break: break-all;
      line-height: 1.5;
    }
    .fragment-more {
      text-align: center;
      color: #999;
      font-size: 13px;
      padding: 10px;
    }
    .fragment-empty {
      padding: 40px;
      text-align: center;
      color: #999;
      background: #f8f9fa;
      border-radius: 10px;
    }
    .copied-fragment {
      background-color: #fff3cd;
      padding: 1px 3px;
      border-radius: 3px;
    }
    .footer {
      text-align: center;
      padding: 30px;
      color: #999;
      font-size: 14px;
    }
  </style>
</head>
<body>
  <div class="container">
    <div class="header">
      <h1>冰冻错误网分析报告</h1>
      <p>病历复制传播轨迹检测系统 | ${new Date().toLocaleString('zh-CN')}</p>
    </div>

    <div class="section">
      <h2>${summary.title}</h2>
      ${summary.content}
    </div>

    <div class="section">
      <h2>${network.title}</h2>
      ${network.content}
    </div>

    <div class="section">
      <h2>${timeline.title}</h2>
      ${timeline.content}
    </div>

    <div class="section">
      <h2>${heatmap.title}</h2>
      ${heatmap.content}
    </div>

    <div class="section">
      <h2>${sourceTracing.title}</h2>
      ${sourceTracing.content}
    </div>

    ${
      fragmentSection
        ? `
    <div class="section">
      <h2>${fragmentSection.title}</h2>
      ${fragmentSection.content}
    </div>
    `
        : ''
    }

    <div class="section">
      <h2>${detailTable.title}</h2>
      ${detailTable.content}
    </div>

    <div class="section">
      <h2>${clusterSection.title}</h2>
      ${clusterSection.content}
    </div>

    <div class="footer">
      <p>由 冰冻错误网分析系统 生成</p>
    </div>
  </div>
</body>
</html>`;
  }

  /**
   * Save report to file
   */
  async saveReport(
    filePath: string,
    similarPairs?: SimilarPairData[],
    clusters?: PropagationCluster[],
    documents?: Array<{ id: string; content: string }>
  ): Promise<void> {
    const fs = require('fs').promises;
    const html = this.generateFullReport(similarPairs, clusters, documents);
    await fs.writeFile(filePath, html, 'utf-8');
  }
}

/**
 * Create HTML reporter from network
 */
export function createHTMLReporter(network: FrozenErrorNetwork): HTMLReporter {
  return new HTMLReporter(network);
}

/**
 * Quick generate report
 */
export function generateReport(
  network: FrozenErrorNetwork,
  outputPath: string,
  similarPairs?: SimilarPairData[],
  clusters?: PropagationCluster[]
): void {
  const reporter = new HTMLReporter(network);
  reporter.saveReport(outputPath, similarPairs, clusters);
}
