import { PropagationNode, PropagationEdge, PropagationCluster } from './propagation-chain';

export interface FrozenNode {
  docId: string;
  dept: string;
  timestamp: number;
  frozenScore: number;
  inDegree: number;
  outDegree: number;
  // Extended attributes for visualization
  x?: number;
  y?: number;
  cluster?: string;
  size?: number;
  color?: string;
}

export interface FrozenEdge {
  source: string;
  target: string;
  similarity: number;
  propagationType: 'template' | 'copy';
  // Extended attributes for visualization
  weight?: number;
  color?: string;
}

export interface FrozenNetworkStats {
  nodeCount: number;
  edgeCount: number;
  avgInDegree: number;
  avgOutDegree: number;
  maxInDegree: number;
  maxOutDegree: number;
  clusterCount: number;
  avgFrozenScore: number;
  maxFrozenScore: number;
}

/**
 * Frozen Error Network
 * Data model for the visualization network
 */
export class FrozenErrorNetwork {
  private nodes: Map<string, FrozenNode> = new Map();
  private edges: Map<string, FrozenEdge> = new Map();
  private clusters: Map<string, string[]> = new Map();

  constructor() {}

  /**
   * Add a node to the network
   */
  addNode(node: FrozenNode): void {
    this.nodes.set(node.docId, node);
  }

  /**
   * Add an edge to the network
   */
  addEdge(edge: FrozenEdge): void {
    const key = `${edge.source}->${edge.target}`;
    this.edges.set(key, edge);
  }

  /**
   * Add multiple nodes
   */
  addNodes(nodes: FrozenNode[]): void {
    for (const node of nodes) {
      this.addNode(node);
    }
  }

  /**
   * Add multiple edges
   */
  addEdges(edges: FrozenEdge[]): void {
    for (const edge of edges) {
      this.addEdge(edge);
    }
  }

  /**
   * Set cluster for nodes
   */
  setCluster(clusterId: string, nodeIds: string[]): void {
    this.clusters.set(clusterId, nodeIds);
    for (const nodeId of nodeIds) {
      const node = this.nodes.get(nodeId);
      if (node) {
        node.cluster = clusterId;
      }
    }
  }

  /**
   * Get node by ID
   */
  getNode(docId: string): FrozenNode | undefined {
    return this.nodes.get(docId);
  }

  /**
   * Get all nodes
   */
  getNodes(): FrozenNode[] {
    return Array.from(this.nodes.values());
  }

  /**
   * Get all edges
   */
  getEdges(): FrozenEdge[] {
    return Array.from(this.edges.values());
  }

  /**
   * Get edges for a specific node (both incoming and outgoing)
   */
  getEdgesForNode(docId: string): FrozenEdge[] {
    const result: FrozenEdge[] = [];
    for (const edge of this.edges.values()) {
      if (edge.source === docId || edge.target === docId) {
        result.push(edge);
      }
    }
    return result;
  }

  /**
   * Get network statistics
   */
  getNetworkStats(): FrozenNetworkStats {
    let totalInDegree = 0;
    let totalOutDegree = 0;
    let totalFrozenScore = 0;
    let maxInDegree = 0;
    let maxOutDegree = 0;
    let maxFrozenScore = 0;

    for (const node of this.nodes.values()) {
      totalInDegree += node.inDegree;
      totalOutDegree += node.outDegree;
      totalFrozenScore += node.frozenScore;

      if (node.inDegree > maxInDegree) {
        maxInDegree = node.inDegree;
      }
      if (node.outDegree > maxOutDegree) {
        maxOutDegree = node.outDegree;
      }
      if (node.frozenScore > maxFrozenScore) {
        maxFrozenScore = node.frozenScore;
      }
    }

    const nodeCount = this.nodes.size;

    return {
      nodeCount,
      edgeCount: this.edges.size,
      avgInDegree: nodeCount > 0 ? totalInDegree / nodeCount : 0,
      avgOutDegree: nodeCount > 0 ? totalOutDegree / nodeCount : 0,
      maxInDegree,
      maxOutDegree,
      clusterCount: this.clusters.size,
      avgFrozenScore: nodeCount > 0 ? totalFrozenScore / nodeCount : 0,
      maxFrozenScore
    };
  }

  /**
   * Find central nodes (high frozen score)
   */
  findCentralNodes(limit: number = 10): FrozenNode[] {
    return Array.from(this.nodes.values())
      .sort((a, b) => b.frozenScore - a.frozenScore)
      .slice(0, limit);
  }

  /**
   * Find nodes by department
   */
  getNodesByDept(dept: string): FrozenNode[] {
    return Array.from(this.nodes.values()).filter(n => n.dept === dept);
  }

  /**
   * Get all unique departments
   */
  getDepartments(): string[] {
    const depts = new Set<string>();
    for (const node of this.nodes.values()) {
      depts.add(node.dept);
    }
    return Array.from(depts);
  }

  /**
   * Get nodes in a cluster
   */
  getNodesInCluster(clusterId: string): FrozenNode[] {
    const nodeIds = this.clusters.get(clusterId) || [];
    return nodeIds.map(id => this.nodes.get(id)).filter((n): n is FrozenNode => n !== undefined);
  }

  /**
   * Get all clusters
   */
  getClusters(): Map<string, string[]> {
    return this.clusters;
  }

  /**
   * Generate data for ECharts visualization
   */
  generateEChartsData(): { nodes: any[]; edges: any[] } {
    const echartsNodes: any[] = [];
    const echartsEdges: any[] = [];

    // Color palette for clusters
    const clusterColors = [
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

    // Assign colors to nodes based on cluster
    let colorIndex = 0;
    const clusterColorMap = new Map<string, string>();

    for (const [clusterId] of this.clusters) {
      clusterColorMap.set(clusterId, clusterColors[colorIndex % clusterColors.length]);
      colorIndex++;
    }

    // Generate nodes
    for (const node of this.nodes.values()) {
      const clusterId = node.cluster || 'default';
      const color = clusterColorMap.get(clusterId) || '#999';

      // Size based on frozen score (min 5, max 50)
      const size = Math.max(5, Math.min(50, node.frozenScore * 10 + 10));

      echartsNodes.push({
        id: node.docId,
        name: node.docId,
        value: [node.x || 0, node.y || 0],
        dept: node.dept,
        timestamp: node.timestamp,
        frozenScore: node.frozenScore,
        inDegree: node.inDegree,
        outDegree: node.outDegree,
        cluster: clusterId,
        symbolSize: size,
        itemStyle: {
          color
        }
      });
    }

    // Generate edges
    for (const edge of this.edges.values()) {
      echartsEdges.push({
        source: edge.source,
        target: edge.target,
        similarity: edge.similarity,
        propagationType: edge.propagationType,
        lineStyle: {
          width: Math.max(1, edge.similarity * 5),
          color: edge.propagationType === 'template' ? '#5470c6' : '#91cc75',
          opacity: Math.max(0.3, edge.similarity)
        }
      });
    }

    return { nodes: echartsNodes, edges: echartsEdges };
  }

  /**
   * Load from propagation chain builder
   */
  loadFromPropagationChain(
    nodes: Map<string, PropagationNode>,
    edges: Map<string, PropagationEdge>,
    clusters: PropagationCluster[]
  ): void {
    // Clear existing data
    this.nodes.clear();
    this.edges.clear();
    this.clusters.clear();

    // Add nodes
    for (const [docId, node] of nodes) {
      this.addNode({
        docId: node.docId,
        dept: node.dept,
        timestamp: node.timestamp,
        frozenScore: node.frozenScore,
        inDegree: node.inDegree,
        outDegree: node.outDegree
      });
    }

    // Add edges
    for (const [key, edge] of edges) {
      const [source, target] = key.split('->');
      this.addEdge({
        source,
        target,
        similarity: edge.similarity,
        propagationType: edge.propagationType
      });
    }

    // Add clusters
    for (const cluster of clusters) {
      this.setCluster(cluster.clusterId, cluster.nodes);
    }
  }
}

/**
 * Create FrozenErrorNetwork from documents and similar pairs
 */
export function createFrozenErrorNetwork(
  documents: Map<string, { dept: string; timestamp: number; docId: string; fingerprint: string }>,
  similarPairs: Array<{ sourceId: string; targetId: string; similarity: number }>
): FrozenErrorNetwork {
  const network = new FrozenErrorNetwork();

  // Add nodes
  for (const [docId, doc] of documents) {
    network.addNode({
      docId: doc.docId,
      dept: doc.dept,
      timestamp: doc.timestamp,
      frozenScore: 0,
      inDegree: 0,
      outDegree: 0
    });
  }

  // Add edges and calculate degrees
  for (const pair of similarPairs) {
    network.addEdge({
      source: pair.sourceId,
      target: pair.targetId,
      similarity: pair.similarity,
      propagationType: pair.similarity > 0.95 ? 'template' : 'copy'
    });
  }

  return network;
}
