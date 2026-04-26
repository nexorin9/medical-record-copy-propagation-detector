import * as echarts from 'echarts';
import { FrozenErrorNetwork } from '../engine/frozen-error-network';

export interface HeatmapConfig {
  width?: number;
  height?: number;
  title?: string;
}

/**
 * Heatmap Visualizer
 * Generates ECharts heatmap for inter-departmental propagation
 */
export class HeatmapVisualizer {
  private network: FrozenErrorNetwork;

  constructor(network: FrozenErrorNetwork) {
    this.network = network;
  }

  /**
   * Calculate inter-departmental propagation matrix
   */
  calculatePropagationMatrix(): {
    departments: string[];
    matrix: number[][];
    maxValue: number;
  } {
    const departments = this.network.getDepartments();
    const deptCount = departments.length;

    // Initialize matrix
    const matrix: number[][] = [];
    for (let i = 0; i < deptCount; i++) {
      matrix.push(new Array(deptCount).fill(0));
    }

    // Count propagation edges between departments
    const edges = this.network.getEdges();
    for (const edge of edges) {
      const sourceNode = this.network.getNode(edge.source);
      const targetNode = this.network.getNode(edge.target);

      if (!sourceNode || !targetNode) {
        continue;
      }

      const sourceIdx = departments.indexOf(sourceNode.dept);
      const targetIdx = departments.indexOf(targetNode.dept);

      if (sourceIdx >= 0 && targetIdx >= 0) {
        // Propagation direction: source -> target
        matrix[sourceIdx][targetIdx] += 1;
      }
    }

    // Find max value for normalization
    let maxValue = 0;
    for (let i = 0; i < deptCount; i++) {
      for (let j = 0; j < deptCount; j++) {
        if (matrix[i][j] > maxValue) {
          maxValue = matrix[i][j];
        }
      }
    }

    return { departments, matrix, maxValue };
  }

  /**
   * Generate department propagation summary
   */
  generateDeptSummary(): Array<{
    dept: string;
    totalOut: number;
    totalIn: number;
    netFlow: number;
  }> {
    const departments = this.network.getDepartments();
    const summary: Array<{
      dept: string;
      totalOut: number;
      totalIn: number;
      netFlow: number;
    }> = [];

    const { matrix } = this.calculateMatrixWithLabels();

    for (let i = 0; i < departments.length; i++) {
      let totalOut = 0;
      let totalIn = 0;

      for (let j = 0; j < matrix[i].length; j++) {
        totalOut += matrix[i][j];
      }

      for (let k = 0; k < matrix.length; k++) {
        totalIn += matrix[k][i];
      }

      summary.push({
        dept: departments[i],
        totalOut,
        totalIn,
        netFlow: totalOut - totalIn
      });
    }

    return summary;
  }

  /**
   * Calculate matrix with proper labels
   */
  private calculateMatrixWithLabels(): {
    departments: string[];
    matrix: number[][];
  } {
    const departments = this.network.getDepartments();
    const deptCount = departments.length;

    const matrix: number[][] = [];
    for (let i = 0; i < deptCount; i++) {
      matrix.push(new Array(deptCount).fill(0));
    }

    const edges = this.network.getEdges();
    for (const edge of edges) {
      const sourceNode = this.network.getNode(edge.source);
      const targetNode = this.network.getNode(edge.target);

      if (!sourceNode || !targetNode) {
        continue;
      }

      const sourceIdx = departments.indexOf(sourceNode.dept);
      const targetIdx = departments.indexOf(targetNode.dept);

      if (sourceIdx >= 0 && targetIdx >= 0) {
        matrix[sourceIdx][targetIdx] += 1;
      }
    }

    return { departments, matrix };
  }

  /**
   * Generate ECharts heatmap series data
   */
  private generateHeatmapData(matrix: number[][], departments: string[]): number[][] {
    const data: number[][] = [];
    for (let i = 0; i < departments.length; i++) {
      for (let j = 0; j < departments.length; j++) {
        if (matrix[i][j] > 0) {
          data.push([j, i, matrix[i][j]]);
        }
      }
    }
    return data;
  }

  /**
   * Generate heatmap chart HTML
   */
  generateDeptHeatmap(config?: HeatmapConfig): string {
    const width = config?.width || 800;
    const height = config?.height || 600;
    const title = config?.title || '科室传播热力图';

    const { departments, matrix, maxValue } = this.calculatePropagationMatrix();

    if (departments.length === 0 || maxValue === 0) {
      return '<div class="heatmap-empty">暂无热力图数据</div>';
    }

    const heatmapData = this.generateHeatmapData(matrix, departments);
    const summary = this.generateDeptSummary();

    // Generate summary HTML
    const summaryRows = summary
      .sort((a, b) => b.netFlow - a.netFlow)
      .map(
        s => `
        <tr>
          <td>${s.dept}</td>
          <td>${s.totalOut}</td>
          <td>${s.totalIn}</td>
          <td style="color: ${s.netFlow > 0 ? '#e74c3c' : s.netFlow < 0 ? '#27ae60' : '#666'}">
            ${s.netFlow > 0 ? '+' : ''}${s.netFlow}
          </td>
        </tr>
      `
      )
      .join('');

    return `
      <div class="heatmap-container">
        <div class="heatmap-summary">
          <h4>科室传播统计</h4>
          <table class="heatmap-summary-table">
            <thead>
              <tr>
                <th>科室</th>
                <th>发出传播</th>
                <th>接收传播</th>
                <th>净流量</th>
              </tr>
            </thead>
            <tbody>
              ${summaryRows}
            </tbody>
          </table>
        </div>
        <div id="dept-heatmap" style="width: ${width}px; height: ${height}px;"></div>
        <script>
          (function() {
            var chart = echarts.init(document.getElementById('dept-heatmap'));
            var departments = ${JSON.stringify(departments)};
            var matrix = ${JSON.stringify(matrix)};
            var maxValue = ${maxValue};

            // Prepare heatmap data
            var heatmapData = [];
            for (var i = 0; i < departments.length; i++) {
              for (var j = 0; j < departments.length; j++) {
                if (matrix[i][j] > 0) {
                  heatmapData.push([j, i, matrix[i][j]]);
                }
              }
            }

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
                position: 'top',
                formatter: function(params) {
                  var source = departments[params.data[1]];
                  var target = departments[params.data[0]];
                  var value = params.data[2];
                  return '<div style="font-family: monospace;">' +
                    '<strong>传播方向:</strong> ' + source + ' → ' + target + '<br/>' +
                    '<strong>传播次数:</strong> ' + value +
                    '</div>';
                }
              },
              grid: {
                left: 120,
                right: 60,
                top: 60,
                bottom: 60,
                containLabel: false
              },
              xAxis: {
                type: 'category',
                data: departments,
                name: '目标科室',
                nameLocation: 'middle',
                nameGap: 35,
                axisLabel: {
                  rotate: 30,
                  interval: 0,
                  fontSize: 11
                },
                splitArea: {
                  show: true
                }
              },
              yAxis: {
                type: 'category',
                data: departments,
                name: '源科室',
                nameLocation: 'middle',
                nameGap: 80,
                axisLabel: {
                  interval: 0,
                  fontSize: 11
                },
                splitArea: {
                  show: true
                }
              },
              visualMap: {
                min: 0,
                max: maxValue,
                calculable: true,
                orient: 'horizontal',
                left: 'center',
                bottom: 10,
                inRange: {
                  color: ['#ffffff', '#ffcc00', '#ff6600', '#cc0000']
                },
                textStyle: {
                  color: '#333'
                }
              },
              series: [{
                name: '传播次数',
                type: 'heatmap',
                data: heatmapData,
                label: {
                  show: true,
                  formatter: function(params) {
                    return params.data[2];
                  },
                  fontSize: 10,
                  color: '#333'
                },
                emphasis: {
                  itemStyle: {
                    shadowBlur: 10,
                    shadowColor: 'rgba(0, 0, 0, 0.5)'
                  }
                }
              }],
              animation: true
            };

            chart.setOption(option);

            // Click handler to show detailed propagation paths
            chart.on('click', function(params) {
              if (params.data) {
                var sourceDept = departments[params.data[1]];
                var targetDept = departments[params.data[0]];
                var count = params.data[2];
                alert('从 ' + sourceDept + ' 到 ' + targetDept + ' 的传播次数: ' + count);
              }
            });

            // Handle resize
            window.addEventListener('resize', function() {
              chart.resize();
            });
          })();
        </script>
      </div>
    `;
  }

  /**
   * Generate simple matrix view (non-chart)
   */
  generateMatrixView(): string {
    const { departments, matrix, maxValue } = this.calculatePropagationMatrix();

    if (departments.length === 0) {
      return '<div class="matrix-empty">暂无矩阵数据</div>';
    }

    // Header row
    let html = '<div class="matrix-view"><table class="matrix-table"><thead><tr><th>源\\目标</th>';
    for (const dept of departments) {
      html += `<th>${dept}</th>`;
    }
    html += '</tr></thead><tbody>';

    // Data rows
    for (let i = 0; i < departments.length; i++) {
      html += `<tr><td class="row-label">${departments[i]}</td>`;
      for (let j = 0; j < departments.length; j++) {
        const value = matrix[i][j];
        const intensity = maxValue > 0 ? value / maxValue : 0;
        const bgColor = `rgba(255, 0, 0, ${intensity * 0.8})`;
        html += `<td style="background: ${bgColor}; color: ${intensity > 0.5 ? '#fff' : '#333'}">${value}</td>`;
      }
      html += '</tr>';
    }

    html += '</tbody></table></div>';
    return html;
  }
}

/**
 * Create heatmap visualizer from network
 */
export function createHeatmapVisualizer(network: FrozenErrorNetwork): HeatmapVisualizer {
  return new HeatmapVisualizer(network);
}
