import { FrozenNode, FrozenEdge, FrozenErrorNetwork } from './frozen-error-network';
import { PropagationNode, PropagationEdge, PropagationChainBuilder } from './propagation-chain';

export interface SourceInfo {
  docId: string;
  dept: string;
  timestamp: number;
  downstreamCount: number; // How many documents propagated from this source
  propagationStrength: number; // Total similarity sum of outgoing edges
  clusterId?: string;
}

export interface PropagationTreeNode {
  docId: string;
  depth: number;
  children: PropagationTreeNode[];
  similarity: number; // Similarity from parent
}

export interface SourceTraceResult {
  sources: SourceInfo[];
  trees: Map<string, PropagationTreeNode>;
  orphanNodes: string[]; // Nodes with no clear source
}

/**
 * Source Tracer
 * Traces the origin of propagation chains - identifies "patient zero" documents
 * that served as templates for copy propagation
 */
export class SourceTracer {
  private network: FrozenErrorNetwork;
  private chainBuilder: PropagationChainBuilder;

  constructor(network: FrozenErrorNetwork, chainBuilder: PropagationChainBuilder) {
    this.network = network;
    this.chainBuilder = chainBuilder;
  }

  /**
   * Find all original sources (nodes with inDegree = 0)
   * These are the "patient zero" documents that started propagation chains
   */
  findOriginalSources(): SourceInfo[] {
    const nodes = this.network.getNodes();
    const sources: SourceInfo[] = [];

    for (const node of nodes) {
      // Source nodes have inDegree = 0 (no incoming edges)
      if (node.inDegree === 0) {
        const downstreamCount = this.countDownstream(node.docId);
        const propagationStrength = this.calculatePropagationStrength(node.docId);

        sources.push({
          docId: node.docId,
          dept: node.dept,
          timestamp: node.timestamp,
          downstreamCount,
          propagationStrength,
          clusterId: node.cluster
        });
      }
    }

    // Sort by downstream count descending
    return sources.sort((a, b) => b.downstreamCount - a.downstreamCount);
  }

  /**
   * Count how many documents propagated from a given source
   */
  private countDownstream(sourceId: string): number {
    const edges = this.network.getEdges();
    let count = 0;

    for (const edge of edges) {
      if (edge.source === sourceId) {
        count++;
      }
    }

    return count;
  }

  /**
   * Calculate total propagation strength (sum of similarities of outgoing edges)
   */
  private calculatePropagationStrength(sourceId: string): number {
    const edges = this.network.getEdges();
    let total = 0;

    for (const edge of edges) {
      if (edge.source === sourceId) {
        total += edge.similarity;
      }
    }

    return total;
  }

  /**
   * Trace propagation tree from a source document
   */
  tracePropagationTree(sourceId: string): PropagationTreeNode | null {
    const sourceNode = this.network.getNode(sourceId);
    if (!sourceNode) {
      return null;
    }

    const visited = new Set<string>();
    const root: PropagationTreeNode = {
      docId: sourceId,
      depth: 0,
      children: [],
      similarity: 1.0 // Root has similarity 1.0 to itself
    };

    // BFS to build tree
    const queue: Array<{ node: PropagationTreeNode; parentId: string }> = [];
    visited.add(sourceId);

    // Find direct children
    const edges = this.network.getEdges();
    const childrenEdges = edges.filter(e => e.source === sourceId);

    for (const edge of childrenEdges) {
      const childNode: PropagationTreeNode = {
        docId: edge.target,
        depth: 1,
        children: [],
        similarity: edge.similarity
      };
      root.children.push(childNode);
      queue.push({ node: childNode, parentId: edge.target });
      visited.add(edge.target);
    }

    // Continue BFS
    while (queue.length > 0) {
      const { node, parentId } = queue.shift()!;
      const childEdges = edges.filter(e => e.source === node.docId && !visited.has(e.target));

      for (const edge of childEdges) {
        const childNode: PropagationTreeNode = {
          docId: edge.target,
          depth: node.depth + 1,
          children: [],
          similarity: edge.similarity
        };
        node.children.push(childNode);
        queue.push({ node: childNode, parentId: edge.target });
        visited.add(edge.target);
      }
    }

    return root;
  }

  /**
   * Trace all propagation trees for all sources
   */
  traceAllTrees(): Map<string, PropagationTreeNode> {
    const sources = this.findOriginalSources();
    const trees = new Map<string, PropagationTreeNode>();

    for (const source of sources) {
      const tree = this.tracePropagationTree(source.docId);
      if (tree) {
        trees.set(source.docId, tree);
      }
    }

    return trees;
  }

  /**
   * Find orphan nodes (nodes that have incoming edges but no clear source path)
   * These might be part of cycles or have disconnected propagation chains
   */
  findOrphanNodes(): string[] {
    const nodes = this.network.getNodes();
    const sources = this.findOriginalSources();
    const sourceIds = new Set(sources.map(s => s.docId));

    const reachableFromSources = new Set<string>();
    const trees = this.traceAllTrees();

    for (const tree of trees.values()) {
      this.collectNodes(tree, reachableFromSources);
    }

    const orphans: string[] = [];
    for (const node of nodes) {
      if (!sourceIds.has(node.docId) && !reachableFromSources.has(node.docId)) {
        orphans.push(node.docId);
      }
    }

    return orphans;
  }

  /**
   * Collect all node IDs from a propagation tree
   */
  private collectNodes(tree: PropagationTreeNode, nodeSet: Set<string>): void {
    nodeSet.add(tree.docId);
    for (const child of tree.children) {
      this.collectNodes(child, nodeSet);
    }
  }

  /**
   * Get source nodes for each cluster
   */
  getSourcesByCluster(): Map<string, SourceInfo[]> {
    const sources = this.findOriginalSources();
    const byCluster = new Map<string, SourceInfo[]>();

    for (const source of sources) {
      const clusterId = source.clusterId || 'default';
      if (!byCluster.has(clusterId)) {
        byCluster.set(clusterId, []);
      }
      byCluster.get(clusterId)!.push(source);
    }

    return byCluster;
  }

  /**
   * Generate HTML content showing source tracing results
   */
  generateSourceTracingHTML(): string {
    const sources = this.findOriginalSources();
    const orphanNodes = this.findOrphanNodes();
    const byCluster = this.getSourcesByCluster();

    if (sources.length === 0) {
      return '<div class="source-tracing-empty"><p>未发现明确的传播源头（所有节点均有入边）。</p></div>';
    }

    const totalDownstream = sources.reduce((sum, s) => sum + s.downstreamCount, 0);

    const html = `
      <div class="source-tracing-stats">
        <div class="stat-item">
          <span class="stat-label">传播源头数</span>
          <span class="stat-value">${sources.length}</span>
        </div>
        <div class="stat-item">
          <span class="stat-label">下游传播总数</span>
          <span class="stat-value">${totalDownstream}</span>
        </div>
        <div class="stat-item">
          <span class="stat-label">孤立节点数</span>
          <span class="stat-value">${orphanNodes.length}</span>
        </div>
      </div>
      <div class="source-list">
        <h4>传播源头详情</h4>
        ${Array.from(byCluster.entries())
          .map(
            ([clusterId, clusterSources]) => `
          <div class="source-cluster">
            <h5>群簇 ${clusterId} (${clusterSources.length} 个源头)</h5>
            <table class="source-table">
              <thead>
                <tr>
                  <th>文档ID</th>
                  <th>科室</th>
                  <th>时间</th>
                  <th>下游数</th>
                  <th>传播强度</th>
                </tr>
              </thead>
              <tbody>
                ${clusterSources
                  .map(
                    s => `
                  <tr class="source-row" data-doc-id="${s.docId}">
                    <td><code>${s.docId}</code></td>
                    <td>${s.dept}</td>
                    <td>${new Date(s.timestamp).toLocaleString('zh-CN')}</td>
                    <td><span class="badge badge-outgoing">${s.downstreamCount}</span></td>
                    <td>${s.propagationStrength.toFixed(2)}</td>
                  </tr>
                `
                  )
                  .join('')}
              </tbody>
            </table>
          </div>
        `
          )
          .join('')}
      </div>
      ${
        orphanNodes.length > 0
          ? `
        <div class="orphan-nodes">
          <h4>孤立节点（无明确传播路径）</h4>
          <div class="orphan-tags">
            ${orphanNodes.map(n => `<span class="node-tag orphan">${n}</span>`).join('')}
          </div>
        </div>
      `
          : ''
      }
    `;

    return html;
  }

  /**
   * Get ECharts nodes with source highlighting
   */
  getHighlightedNodes(): any[] {
    const sources = this.findOriginalSources();
    const sourceIds = new Set(sources.map(s => s.docId));
    const nodes = this.network.getNodes();

    return nodes.map(node => {
      const isSource = sourceIds.has(node.docId);
      return {
        id: node.docId,
        name: node.docId,
        dept: node.dept,
        timestamp: node.timestamp,
        frozenScore: node.frozenScore,
        inDegree: node.inDegree,
        outDegree: node.outDegree,
        cluster: node.cluster,
        x: node.x,
        y: node.y,
        // Highlight source nodes with special symbol and color
        symbol: isSource ? 'diamond' : 'circle',
        symbolSize: isSource
          ? Math.max(15, node.frozenScore * 5 + 15)
          : Math.max(8, node.frozenScore * 3 + 8),
        itemStyle: {
          color: node.color,
          borderColor: isSource ? '#ff4757' : undefined,
          borderWidth: isSource ? 3 : undefined
        }
      };
    });
  }

  /**
   * Perform full source trace analysis
   */
  analyze(): SourceTraceResult {
    return {
      sources: this.findOriginalSources(),
      trees: this.traceAllTrees(),
      orphanNodes: this.findOrphanNodes()
    };
  }
}

/**
 * Create SourceTracer from network and chain builder
 */
export function createSourceTracer(
  network: FrozenErrorNetwork,
  chainBuilder: PropagationChainBuilder
): SourceTracer {
  return new SourceTracer(network, chainBuilder);
}
