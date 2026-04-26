import * as echarts from 'echarts';
import { FrozenErrorNetwork, FrozenNode, FrozenEdge } from '../engine/frozen-error-network';

export interface NetworkVisualizationData {
  nodes: any[];
  edges: any[];
}

export interface ForceGraphConfig {
  width: number;
  height: number;
  title: string;
}

const DEFAULT_COLORS = [
  '#5470c6',
  '#91cc75',
  '#fac858',
  '#ee6666',
  '#73c0de',
  '#3ba272',
  '#fc8452',
  '#9a60b4',
  '#ea7ccc',
  '#66b3ff'
];

/**
 * Frozen Network Visualizer
 * Generates ECharts visualizations for the frozen error network
 */
export class FrozenNetworkVisualizer {
  private network: FrozenErrorNetwork;
  private deptColors: Map<string, string> = new Map();

  constructor(network: FrozenErrorNetwork) {
    this.network = network;
  }

  /**
   * Generate network data for ECharts
   */
  generateNetworkData(): NetworkVisualizationData {
    const nodes = this.network.getNodes();
    const edges = this.network.getEdges();
    const clusters = this.network.getClusters();

    // Assign colors to departments
    const depts = this.network.getDepartments();
    depts.forEach((dept, idx) => {
      this.deptColors.set(dept, DEFAULT_COLORS[idx % DEFAULT_COLORS.length]);
    });

    const echartsNodes: any[] = [];
    const echartsEdges: any[] = [];

    // Generate nodes
    for (const node of nodes) {
      const size = Math.max(10, Math.min(60, node.frozenScore * 8 + 15));
      const color = this.deptColors.get(node.dept) || '#999';

      echartsNodes.push({
        id: node.docId,
        name: node.docId,
        value: [node.x || 0, node.y || 0],
        dept: node.dept,
        timestamp: node.timestamp,
        frozenScore: node.frozenScore,
        inDegree: node.inDegree,
        outDegree: node.outDegree,
        cluster: node.cluster || '',
        symbolSize: size,
        itemStyle: {
          color: color,
          borderColor: node.cluster ? color : '#fff',
          borderWidth: node.cluster ? 2 : 1
        },
        emphasis: {
          focus: 'adjacency',
          itemStyle: {
            borderColor: '#ffd700',
            borderWidth: 3
          }
        }
      });
    }

    // Generate edges
    for (const edge of edges) {
      const sourceNode = this.network.getNode(edge.source);
      const targetNode = this.network.getNode(edge.target);

      if (!sourceNode || !targetNode) {
        continue;
      }

      echartsEdges.push({
        source: edge.source,
        target: edge.target,
        similarity: Math.round(edge.similarity * 100) / 100,
        propagationType: edge.propagationType,
        lineStyle: {
          width: Math.max(1, edge.similarity * 4),
          color: edge.propagationType === 'template' ? '#5470c6' : '#91cc75',
          opacity: Math.max(0.4, edge.similarity * 0.8),
          curveness: 0.1
        },
        emphasis: {
          lineStyle: {
            width: Math.max(2, edge.similarity * 6),
            opacity: 1
          }
        }
      });
    }

    return { nodes: echartsNodes, edges: echartsEdges };
  }

  /**
   * Render force graph (力导向图)
   */
  renderForceGraph(data: NetworkVisualizationData, config?: Partial<ForceGraphConfig>): string {
    const width = config?.width || 1200;
    const height = config?.height || 800;
    const title = config?.title || '冰冻错误网 - 力导向图';

    return `
      <div id="force-graph" style="width: ${width}px; height: ${height}px;"></div>
      <script>
        (function() {
          var chart = echarts.init(document.getElementById('force-graph'));

          var option = {
            title: {
              text: '${title}',
              left: 'center',
              top: 10,
              textStyle: {
                fontSize: 18,
                fontWeight: 'bold',
                color: '#333'
              }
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
                    '<strong>相似度:</strong> ' + params.data.similarity + '<br/>' +
                    '<strong>类型:</strong> ' + params.data.propagationType +
                    '</div>';
                }
              }
            },
            legend: {
              data: ${JSON.stringify(this.network.getDepartments())},
              bottom: 10,
              type: 'scroll'
            },
            animation: true,
            series: [{
              name: '冰冻错误网',
              type: 'graph',
              layout: 'force',
              data: ${JSON.stringify(data.nodes)},
              links: ${JSON.stringify(data.edges)},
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
              lineStyle: {
                width: 2,
                curveness: 0.1
              },
              emphasis: {
                focus: 'adjacency',
                lineStyle: {
                  width: 4
                }
              },
              force: {
                repulsion: {
                  global: false,
                  range: [50, 500]
                },
                edgeLength: [80, 200],
                gravity: 0.1,
                layoutAnimation: true
              },
              categories: ${JSON.stringify(
                this.network.getDepartments().map(dept => ({ name: dept }))
              )}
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
   * Render sankey graph (桑基图) for propagation paths
   */
  renderSankeyGraph(data: NetworkVisualizationData, config?: Partial<ForceGraphConfig>): string {
    const width = config?.width || 1200;
    const height = config?.height || 600;
    const title = config?.title || '传播路径桑基图';

    // Build sankey data from edges
    const nodesMap = new Map<string, { name: string }>();
    const links: any[] = [];

    for (const edge of data.edges) {
      if (!nodesMap.has(edge.source)) {
        nodesMap.set(edge.source, { name: edge.source });
      }
      if (!nodesMap.has(edge.target)) {
        nodesMap.set(edge.target, { name: edge.target });
      }
      links.push({
        source: edge.source,
        target: edge.target,
        value: Math.round(edge.similarity * 100)
      });
    }

    return `
      <div id="sankey-graph" style="width: ${width}px; height: ${height}px;"></div>
      <script>
        (function() {
          var chart = echarts.init(document.getElementById('sankey-graph'));

          var option = {
            title: {
              text: '${title}',
              left: 'center',
              top: 10,
              textStyle: {
                fontSize: 18,
                fontWeight: 'bold',
                color: '#333'
              }
            },
            tooltip: {
              trigger: 'item',
              formatter: function(params) {
                if (params.dataType === 'edge') {
                  return '<div style="font-family: monospace;">' +
                    '<strong>传播:</strong> ' + params.data.source + ' → ' + params.data.target + '<br/>' +
                    '<strong>权重:</strong> ' + params.data.value +
                    '</div>';
                }
                return params.data.name;
              }
            },
            series: [{
              name: '传播路径',
              type: 'sankey',
              layout: 'none',
              data: ${JSON.stringify(Array.from(nodesMap.values()))},
              links: ${JSON.stringify(links)},
              lineStyle: {
                width: 2,
                curveness: 0.5,
                opacity: 0.6
              },
              emphasis: {
                focus: 'adjacency'
              },
              label: {
                position: 'right'
              },
              nodeAlign: 'left',
              layoutIterations: 32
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
   * Generate complete HTML report with visualizations
   */
  generateHTMLReport(outputPath?: string): string {
    const networkData = this.generateNetworkData();
    const stats = this.network.getNetworkStats();
    const centralNodes = this.network.findCentralNodes(5);
    const depts = this.network.getDepartments();

    const html = `<!DOCTYPE html>
<html lang="zh-CN">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>冰冻错误网分析报告</title>
  <script src="https://cdn.jsdelivr.net/npm/echarts@5.4.3/dist/echarts.min.js"></script>
  <style>
    body {
      font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif;
      margin: 0;
      padding: 20px;
      background-color: #f5f5f5;
    }
    .container {
      max-width: 1400px;
      margin: 0 auto;
    }
    .header {
      background: linear-gradient(135deg, #667eea 0%, #764ba2 100%);
      color: white;
      padding: 30px;
      border-radius: 12px;
      margin-bottom: 20px;
      text-align: center;
    }
    .header h1 {
      margin: 0 0 10px 0;
      font-size: 28px;
    }
    .header p {
      margin: 0;
      opacity: 0.9;
    }
    .stats-grid {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(200px, 1fr));
      gap: 15px;
      margin-bottom: 20px;
    }
    .stat-card {
      background: white;
      padding: 20px;
      border-radius: 10px;
      box-shadow: 0 2px 8px rgba(0,0,0,0.08);
      text-align: center;
    }
    .stat-card .value {
      font-size: 32px;
      font-weight: bold;
      color: #667eea;
    }
    .stat-card .label {
      font-size: 14px;
      color: #666;
      margin-top: 5px;
    }
    .section {
      background: white;
      padding: 25px;
      border-radius: 10px;
      box-shadow: 0 2px 8px rgba(0,0,0,0.08);
      margin-bottom: 20px;
    }
    .section h2 {
      margin: 0 0 20px 0;
      color: #333;
      font-size: 20px;
      border-bottom: 2px solid #667eea;
      padding-bottom: 10px;
    }
    .visualization {
      margin: 20px 0;
      text-align: center;
    }
    .central-nodes {
      display: flex;
      flex-wrap: wrap;
      gap: 10px;
    }
    .central-node {
      background: #f0f4ff;
      padding: 10px 15px;
      border-radius: 20px;
      border: 1px solid #d0d8ff;
    }
    .central-node strong {
      color: #667eea;
    }
    table {
      width: 100%;
      border-collapse: collapse;
      margin-top: 15px;
    }
    th, td {
      padding: 12px;
      text-align: left;
      border-bottom: 1px solid #eee;
    }
    th {
      background: #f8f9fa;
      font-weight: 600;
      color: #333;
    }
    tr:hover {
      background: #f8f9fa;
    }
    .dept-legend {
      display: flex;
      flex-wrap: wrap;
      gap: 15px;
      margin: 15px 0;
    }
    .dept-item {
      display: flex;
      align-items: center;
      gap: 8px;
    }
    .dept-color {
      width: 16px;
      height: 16px;
      border-radius: 4px;
    }
  </style>
</head>
<body>
  <div class="container">
    <div class="header">
      <h1>冰冻错误网分析报告</h1>
      <p>病历复制传播轨迹检测结果</p>
    </div>

    <div class="stats-grid">
      <div class="stat-card">
        <div class="value">${stats.nodeCount}</div>
        <div class="label">文档总数</div>
      </div>
      <div class="stat-card">
        <div class="value">${stats.edgeCount}</div>
        <div class="label">传播边数</div>
      </div>
      <div class="stat-card">
        <div class="value">${stats.clusterCount}</div>
        <div class="label">传播群簇</div>
      </div>
      <div class="stat-card">
        <div class="value">${stats.avgInDegree.toFixed(2)}</div>
        <div class="label">平均入度</div>
      </div>
      <div class="stat-card">
        <div class="value">${stats.avgOutDegree.toFixed(2)}</div>
        <div class="label">平均出度</div>
      </div>
      <div class="stat-card">
        <div class="value">${stats.maxFrozenScore.toFixed(2)}</div>
        <div class="label">最高冰冻分数</div>
      </div>
    </div>

    <div class="section">
      <h2>科室分布</h2>
      <div class="dept-legend">
        ${depts
          .map(
            (dept, idx) =>
              `<div class="dept-item">
            <div class="dept-color" style="background: ${DEFAULT_COLORS[idx % DEFAULT_COLORS.length]}"></div>
            <span>${dept}</span>
          </div>`
          )
          .join('')}
      </div>
    </div>

    <div class="section">
      <h2>传播中心节点 (Top 5)</h2>
      <div class="central-nodes">
        ${centralNodes
          .map(
            node =>
              `<div class="central-node">
            <strong>${node.docId}</strong> (分数: ${node.frozenScore.toFixed(2)}, 入度: ${node.inDegree}, 出度: ${node.outDegree})
          </div>`
          )
          .join('')}
      </div>
    </div>

    <div class="section">
      <h2>冰冻错误网 - 力导向图</h2>
      <div class="visualization">
        ${this.renderForceGraph(networkData, { width: 1200, height: 600 })}
      </div>
    </div>

    <div class="section">
      <h2>传播路径桑基图</h2>
      <div class="visualization">
        ${this.renderSankeyGraph(networkData, { width: 1200, height: 500 })}
      </div>
    </div>
  </div>
</body>
</html>`;

    return html;
  }
}

/**
 * Create a visualizer from network
 */
export function createNetworkVisualizer(network: FrozenErrorNetwork): FrozenNetworkVisualizer {
  return new FrozenNetworkVisualizer(network);
}

/**
 * Generate standalone HTML file
 */
export function generateVisualizationHTML(network: FrozenErrorNetwork, outputPath: string): void {
  const visualizer = new FrozenNetworkVisualizer(network);
  const html = visualizer.generateHTMLReport();
  // Note: In actual usage, this would write to file system
  // For now, we return the HTML string
}
