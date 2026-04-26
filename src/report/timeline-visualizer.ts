import * as echarts from 'echarts';
import { FrozenErrorNetwork, FrozenNode, FrozenEdge } from '../engine/frozen-error-network';

export interface TimelineChartConfig {
  width?: number;
  height?: number;
  title?: string;
  departments?: string[];
}

export interface TimelineDataPoint {
  docId: string;
  timestamp: number;
  dept: string;
  frozenScore: number;
  inDegree: number;
  outDegree: number;
}

export interface TimelineEdge {
  source: string;
  target: string;
  similarity: number;
  timestamp: number;
  propagationType: string;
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
 * Timeline Visualizer
 * Generates ECharts timeline visualization for document propagation over time
 */
export class TimelineVisualizer {
  private network: FrozenErrorNetwork;
  private deptColors: Map<string, string> = new Map();
  private allDepts: string[] = [];

  constructor(network: FrozenErrorNetwork) {
    this.network = network;
    this.initializeDeptColors();
  }

  /**
   * Initialize department colors
   */
  private initializeDeptColors(): void {
    this.allDepts = this.network.getDepartments();
    this.allDepts.forEach((dept, idx) => {
      this.deptColors.set(dept, DEFAULT_COLORS[idx % DEFAULT_COLORS.length]);
    });
  }

  /**
   * Get color for department
   */
  private getDeptColor(dept: string): string {
    return this.deptColors.get(dept) || '#999';
  }

  /**
   * Convert timestamp to date string
   */
  private formatTimestamp(ts: number): string {
    const date = new Date(ts);
    return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
  }

  /**
   * Generate timeline data points from network nodes
   */
  generateTimelineData(filterDept?: string): TimelineDataPoint[] {
    const nodes = this.network.getNodes();
    const dataPoints: TimelineDataPoint[] = [];

    for (const node of nodes) {
      if (filterDept && node.dept !== filterDept) {
        continue;
      }

      dataPoints.push({
        docId: node.docId,
        timestamp: node.timestamp,
        dept: node.dept,
        frozenScore: node.frozenScore,
        inDegree: node.inDegree,
        outDegree: node.outDegree
      });
    }

    // Sort by timestamp
    dataPoints.sort((a, b) => a.timestamp - b.timestamp);

    return dataPoints;
  }

  /**
   * Generate edges for timeline visualization
   */
  generateTimelineEdges(filterDept?: string): TimelineEdge[] {
    const edges = this.network.getEdges();
    const timelineEdges: TimelineEdge[] = [];

    for (const edge of edges) {
      const sourceNode = this.network.getNode(edge.source);
      const targetNode = this.network.getNode(edge.target);

      if (!sourceNode || !targetNode) {
        continue;
      }

      // If filtering by dept, include only edges within that dept
      if (filterDept && sourceNode.dept !== filterDept && targetNode.dept !== filterDept) {
        continue;
      }

      // Use the later timestamp as the edge timestamp
      const edgeTimestamp = Math.max(sourceNode.timestamp, targetNode.timestamp);

      timelineEdges.push({
        source: edge.source,
        target: edge.target,
        similarity: edge.similarity,
        timestamp: edgeTimestamp,
        propagationType: edge.propagationType
      });
    }

    return timelineEdges;
  }

  /**
   * Generate ECharts scatter series for nodes
   */
  private generateNodeSeries(dataPoints: TimelineDataPoint[]): any[] {
    const series: any[] = [];

    // Group nodes by department
    const deptGroups = new Map<string, TimelineDataPoint[]>();
    for (const point of dataPoints) {
      if (!deptGroups.has(point.dept)) {
        deptGroups.set(point.dept, []);
      }
      deptGroups.get(point.dept)!.push(point);
    }

    // Create a series for each department
    for (const [dept, points] of deptGroups) {
      const data = points.map(p => ({
        value: [p.timestamp, p.frozenScore, p.docId, p.inDegree, p.outDegree, p.dept],
        docId: p.docId,
        dept: p.dept,
        frozenScore: p.frozenScore
      }));

      series.push({
        name: dept,
        type: 'scatter',
        symbolSize: (data: any) => Math.max(8, Math.min(40, data[1] * 8 + 10)),
        data: data,
        emphasis: {
          scale: 1.5,
          focus: 'self'
        },
        itemStyle: {
          color: this.getDeptColor(dept),
          borderColor: '#fff',
          borderWidth: 1
        }
      });
    }

    return series;
  }

  /**
   * Generate ECharts graph series for edges
   */
  private generateEdgeSeries(dataPoints: TimelineDataPoint[], edges: TimelineEdge[]): any[] {
    const series: any[] = [];

    // Create a mapping from docId to index in dataPoints
    const docIdToIndex = new Map<string, number>();
    dataPoints.forEach((p, idx) => docIdToIndex.set(p.docId, idx));

    // Prepare edge data with coordinates
    const edgeData: any[] = [];
    for (const edge of edges) {
      const sourceIdx = docIdToIndex.get(edge.source);
      const targetIdx = docIdToIndex.get(edge.target);

      if (sourceIdx === undefined || targetIdx === undefined) {
        continue;
      }

      const sourceNode = dataPoints[sourceIdx];
      const targetNode = dataPoints[targetIdx];

      edgeData.push({
        source: edge.source,
        target: edge.target,
        value: edge.similarity,
        coords: [
          [sourceNode.timestamp, sourceNode.frozenScore],
          [targetNode.timestamp, targetNode.frozenScore]
        ],
        similarity: edge.similarity,
        propagationType: edge.propagationType
      });
    }

    if (edgeData.length > 0) {
      series.push({
        name: '传播边',
        type: 'lines',
        coordinateSystem: 'cartesian2d',
        data: edgeData,
        lineStyle: {
          width: (props: any) => Math.max(1, props.data.similarity * 4),
          color: (props: any) =>
            props.data.propagationType === 'template' ? '#5470c6' : '#91cc75',
          opacity: 0.6,
          curveness: 0.1
        },
        emphasis: {
          lineStyle: {
            width: 3,
            opacity: 1
          }
        },
        effect: {
          show: true,
          period: 2,
          trailLength: 0.3,
          symbol: 'arrow',
          symbolSize: 4,
          color: '#ff6b6b'
        }
      });
    }

    return series;
  }

  /**
   * Generate timeline chart HTML
   */
  generateTimelineChart(config?: TimelineChartConfig): string {
    const width = config?.width || 1200;
    const height = config?.height || 500;
    const title = config?.title || '传播时间线';
    const depts = config?.departments || this.allDepts;

    // Get all data points (no filter initially for the base chart)
    const allDataPoints = this.generateTimelineData();
    const allEdges = this.generateTimelineEdges();

    if (allDataPoints.length === 0) {
      return '<div class="timeline-empty">暂无时间线数据</div>';
    }

    // Find min/max timestamps for x-axis
    const timestamps = allDataPoints.map(p => p.timestamp);
    const minTime = Math.min(...timestamps);
    const maxTime = Math.max(...timestamps);

    // Build department filter options
    const deptFilterOptions = this.allDepts
      .map(dept => `<option value="${dept}">${dept}</option>`)
      .join('');

    // Generate series data
    const nodeSeries = this.generateNodeSeries(allDataPoints);
    const edgeSeries = this.generateEdgeSeries(allDataPoints, allEdges);

    return `
      <div class="timeline-container">
        <div class="timeline-controls">
          <label>
            科室筛选：
            <select id="timeline-dept-filter" onchange="filterTimeline(this.value)">
              <option value="">全部科室</option>
              ${deptFilterOptions}
            </select>
          </label>
          <div class="timeline-legend">
            ${this.allDepts
              .map(
                dept => `
              <span class="legend-item">
                <span class="legend-color" style="background: ${this.getDeptColor(dept)}"></span>
                ${dept}
              </span>
            `
              )
              .join('')}
          </div>
        </div>
        <div id="timeline-chart" style="width: ${width}px; height: ${height}px;"></div>
        <script>
          (function() {
            var chart = echarts.init(document.getElementById('timeline-chart'));
            var allData = ${JSON.stringify(allDataPoints)};
            var allEdges = ${JSON.stringify(allEdges)};
            var deptColors = ${JSON.stringify(Object.fromEntries(this.deptColors))};

            function getDeptColor(dept) {
              return deptColors[dept] || '#999';
            }

            function filterData(deptFilter) {
              var filteredPoints = deptFilter
                ? allData.filter(function(p) { return p.dept === deptFilter; })
                : allData;

              var filteredEdges = deptFilter
                ? allEdges.filter(function(e) {
                    var src = allData.find(function(p) { return p.docId === e.source; });
                    var tgt = allData.find(function(p) { return p.docId === e.target; });
                    return src && tgt && (src.dept === deptFilter || tgt.dept === deptFilter);
                  })
                : allEdges;

              // Group by department for series
              var deptGroups = {};
              for (var i = 0; i < filteredPoints.length; i++) {
                var p = filteredPoints[i];
                if (!deptGroups[p.dept]) deptGroups[p.dept] = [];
                deptGroups[p.dept].push({
                  value: [p.timestamp, p.frozenScore, p.docId, p.inDegree, p.outDegree, p.dept],
                  docId: p.docId,
                  dept: p.dept,
                  frozenScore: p.frozenScore
                });
              }

              var nodeSeries = [];
              for (var dept in deptGroups) {
                nodeSeries.push({
                  name: dept,
                  type: 'scatter',
                  symbolSize: function(data) {
                    return Math.max(8, Math.min(40, data[1] * 8 + 10));
                  },
                  data: deptGroups[dept],
                  emphasis: {
                    scale: 1.5,
                    focus: 'self'
                  },
                  itemStyle: {
                    color: getDeptColor(dept),
                    borderColor: '#fff',
                    borderWidth: 1
                  }
                });
              }

              // Edge series
              var docIdToIndex = {};
              filteredPoints.forEach(function(p, idx) { docIdToIndex[p.docId] = idx; });

              var edgeData = [];
              for (var i = 0; i < filteredEdges.length; i++) {
                var e = filteredEdges[i];
                var srcIdx = docIdToIndex[e.source];
                var tgtIdx = docIdToIndex[e.target];
                if (srcIdx === undefined || tgtIdx === undefined) continue;

                var srcPt = filteredPoints[srcIdx];
                var tgtPt = filteredPoints[tgtIdx];

                edgeData.push({
                  source: e.source,
                  target: e.target,
                  value: e.similarity,
                  coords: [
                    [srcPt.timestamp, srcPt.frozenScore],
                    [tgtPt.timestamp, tgtPt.frozenScore]
                  ],
                  similarity: e.similarity,
                  propagationType: e.propagationType
                });
              }

              var edgeSeries = [];
              if (edgeData.length > 0) {
                edgeSeries.push({
                  name: '传播边',
                  type: 'lines',
                  coordinateSystem: 'cartesian2d',
                  data: edgeData,
                  lineStyle: {
                    width: function(props) { return Math.max(1, props.data.similarity * 4); },
                    color: function(props) { return props.data.propagationType === 'template' ? '#5470c6' : '#91cc75'; },
                    opacity: 0.6,
                    curveness: 0.1
                  },
                  emphasis: {
                    lineStyle: {
                      width: 3,
                      opacity: 1
                    }
                  },
                  effect: {
                    show: true,
                    period: 2,
                    trailLength: 0.3,
                    symbol: 'arrow',
                    symbolSize: 4,
                    color: '#ff6b6b'
                  }
                });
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
                  trigger: 'item',
                  formatter: function(params) {
                    if (params.seriesType === 'scatter') {
                      var data = params.data;
                      return '<div style="font-family: monospace;">' +
                        '<strong>文档ID:</strong> ' + data.docId + '<br/>' +
                        '<strong>科室:</strong> ' + data.dept + '<br/>' +
                        '<strong>时间:</strong> ' + new Date(data.value[0]).toLocaleString('zh-CN') + '<br/>' +
                        '<strong>冰冻分数:</strong> ' + data.frozenScore.toFixed(2) + '<br/>' +
                        '<strong>入度:</strong> ' + data.value[3] + '<br/>' +
                        '<strong>出度:</strong> ' + data.value[4] +
                        '</div>';
                    } else if (params.seriesType === 'lines') {
                      return '<div style="font-family: monospace;">' +
                        '<strong>传播:</strong> ' + params.data.source + ' → ' + params.data.target + '<br/>' +
                        '<strong>相似度:</strong> ' + (params.data.similarity * 100).toFixed(1) + '%<br/>' +
                        '<strong>类型:</strong> ' + (params.data.propagationType === 'template' ? '模板传播' : '引用复制') +
                        '</div>';
                    }
                    return '';
                  }
                },
                legend: {
                  data: ${JSON.stringify(this.allDepts)},
                  bottom: 10,
                  type: 'scroll'
                },
                grid: {
                  left: 80,
                  right: 40,
                  top: 60,
                  bottom: 60
                },
                xAxis: {
                  type: 'time',
                  name: '时间',
                  nameLocation: 'middle',
                  nameGap: 35,
                  min: ${minTime},
                  max: ${maxTime},
                  axisLabel: {
                    formatter: function(value) {
                      var d = new Date(value);
                      return d.getFullYear() + '-' + (d.getMonth() + 1) + '-' + d.getDate();
                    },
                    rotate: 30
                  },
                  splitLine: {
                    show: true,
                    lineStyle: {
                      type: 'dashed',
                      opacity: 0.3
                    }
                  }
                },
                yAxis: {
                  type: 'value',
                  name: '冰冻分数',
                  nameLocation: 'middle',
                  nameGap: 50,
                  axisLabel: {
                    formatter: function(value) {
                      return value.toFixed(1);
                    }
                  },
                  splitLine: {
                    show: true,
                    lineStyle: {
                      type: 'dashed',
                      opacity: 0.3
                    }
                  }
                },
                dataZoom: [
                  {
                    type: 'inside',
                    xAxisIndex: 0,
                    filterMode: 'none'
                  },
                  {
                    type: 'slider',
                    xAxisIndex: 0,
                    height: 20,
                    bottom: 30,
                    start: 0,
                    end: 100,
                    textStyle: {
                      color: '#666'
                    }
                  }
                ],
                animation: true,
                series: nodeSeries.concat(edgeSeries)
              };

              chart.setOption(option, true);
            }

            // Initial render
            filterData('');

            // Filter handler
            window.filterTimeline = filterData;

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
   * Generate timeline statistics
   */
  generateTimelineStats(): {
    totalDocs: number;
    dateRange: { start: string; end: string };
    docsPerDept: Map<string, number>;
    avgDocsPerDay: number;
  } {
    const nodes = this.network.getNodes();
    const timestamps = nodes.map(n => n.timestamp);

    const docsPerDept = new Map<string, number>();
    for (const node of nodes) {
      docsPerDept.set(node.dept, (docsPerDept.get(node.dept) || 0) + 1);
    }

    timestamps.sort((a, b) => a - b);
    const minTime = timestamps[0] || Date.now();
    const maxTime = timestamps[timestamps.length - 1] || Date.now();

    const daySpan = Math.max(1, Math.ceil((maxTime - minTime) / (1000 * 60 * 60 * 24)));

    return {
      totalDocs: nodes.length,
      dateRange: {
        start: this.formatTimestamp(minTime),
        end: this.formatTimestamp(maxTime)
      },
      docsPerDept,
      avgDocsPerDay: nodes.length / daySpan
    };
  }
}

/**
 * Create timeline visualizer from network
 */
export function createTimelineVisualizer(network: FrozenErrorNetwork): TimelineVisualizer {
  return new TimelineVisualizer(network);
}
