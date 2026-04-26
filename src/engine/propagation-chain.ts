import { FingerprintResult } from './simhash-engine';
import { SimilarPair } from './similarity-matcher';

export interface PropagationNode {
  docId: string;
  dept: string;
  timestamp: number;
  frozenScore: number;
  inDegree: number;
  outDegree: number;
}

export interface PropagationEdge {
  source: string;
  target: string;
  similarity: number;
  propagationType: 'template' | 'copy';
}

export interface PropagationPath {
  path: string[];
  totalSimilarity: number;
  length: number;
}

export interface PropagationCluster {
  clusterId: string;
  nodes: string[];
  rootNodes: string[];
  propagationType: 'template' | 'copy' | 'mixed';
}

/**
 * Propagation Chain Builder
 * Builds a DAG from similarity pairs based on timestamps
 * Detects propagation paths, direction, and clusters
 */
export class PropagationChainBuilder {
  private nodes: Map<string, PropagationNode> = new Map();
  private edges: Map<string, PropagationEdge> = new Map();
  private adjacencyList: Map<string, Set<string>> = new Map();
  private reverseAdjacencyList: Map<string, Set<string>> = new Map();
  private detectedCycles: string[][] = [];

  constructor() {}

  /**
   * 检测传播链中的循环引用
   * 使用 DFS 检测图中是否存在环
   */
  detectCycles(): { hasCycle: boolean; cycleNodes: string[][] } {
    this.detectedCycles = [];
    const visited = new Set<string>();
    const recursionStack = new Set<string>();
    const nodeList = Array.from(this.nodes.keys());

    // DFS 检测环
    const dfs = (nodeId: string, path: string[]): boolean => {
      visited.add(nodeId);
      recursionStack.add(nodeId);

      const neighbors = this.adjacencyList.get(nodeId) || new Set();
      for (const neighbor of neighbors) {
        if (!visited.has(neighbor)) {
          if (dfs(neighbor, [...path, neighbor])) {
            return true;
          }
        } else if (recursionStack.has(neighbor)) {
          // 发现环 - 提取环节点
          const cycleStart = path.indexOf(neighbor);
          if (cycleStart !== -1) {
            this.detectedCycles.push([...path.slice(cycleStart), neighbor]);
          } else {
            this.detectedCycles.push([...path, neighbor]);
          }
        }
      }

      recursionStack.delete(nodeId);
      return false;
    };

    // 对所有节点执行 DFS
    for (const nodeId of nodeList) {
      if (!visited.has(nodeId)) {
        dfs(nodeId, [nodeId]);
      }
    }

    // 去重环
    const uniqueCycles = this.detectedCycles.map(cycle => [...new Set(cycle)]);

    return {
      hasCycle: uniqueCycles.length > 0,
      cycleNodes: uniqueCycles
    };
  }

  /**
   * 获取检测到的循环引用
   */
  getDetectedCycles(): string[][] {
    return [...this.detectedCycles];
  }

  /**
   * 移除循环引用边，保留最高相似度的边
   */
  removeCycleEdges(): number {
    const cycleInfo = this.detectCycles();
    if (!cycleInfo.hasCycle) {
      return 0;
    }

    let removedCount = 0;
    for (const cycle of cycleInfo.cycleNodes) {
      // 在环中移除最后一条边（形成环的那条）
      for (let i = 0; i < cycle.length - 1; i++) {
        const from = cycle[i];
        const to = cycle[i + 1];
        const edgeKey = `${from}->${to}`;

        if (this.edges.has(edgeKey)) {
          this.edges.delete(edgeKey);
          this.adjacencyList.get(from)?.delete(to);
          this.reverseAdjacencyList.get(to)?.delete(from);
          removedCount++;
        }
      }
    }

    // 重新计算度数
    this.recalculateDegrees();
    return removedCount;
  }

  /**
   * 重新计算节点度数
   */
  private recalculateDegrees(): void {
    // 重置度数
    for (const node of this.nodes.values()) {
      node.inDegree = 0;
      node.outDegree = 0;
    }

    // 重新计算出度
    for (const [source, targets] of this.adjacencyList) {
      const node = this.nodes.get(source);
      if (node) {
        node.outDegree = targets.size;
      }
    }

    // 重新计算入度
    for (const [target, sources] of this.reverseAdjacencyList) {
      const node = this.nodes.get(target);
      if (node) {
        node.inDegree = sources.size;
      }
    }
  }

  /**
   * Build DAG from similarity pairs
   * Edge direction: earlier timestamp -> later timestamp
   */
  buildDAG(
    documents: Map<string, { dept: string; timestamp: number }>,
    similarPairs: SimilarPair[]
  ): { hasCycle: boolean; cycleCount: number } {
    // Initialize nodes from documents
    for (const [docId, doc] of documents) {
      this.nodes.set(docId, {
        docId,
        dept: doc.dept,
        timestamp: doc.timestamp,
        frozenScore: 0,
        inDegree: 0,
        outDegree: 0
      });
      this.adjacencyList.set(docId, new Set());
      this.reverseAdjacencyList.set(docId, new Set());
    }

    // Add edges from similar pairs
    for (const pair of similarPairs) {
      const sourceDoc = documents.get(pair.sourceId);
      const targetDoc = documents.get(pair.targetId);

      if (!sourceDoc || !targetDoc) {
        continue;
      }

      // Direction: earlier timestamp -> later timestamp
      let source: string;
      let target: string;

      if (sourceDoc.timestamp <= targetDoc.timestamp) {
        source = pair.sourceId;
        target = pair.targetId;
      } else {
        source = pair.targetId;
        target = pair.sourceId;
      }

      // Skip self-loops
      if (source === target) {
        continue;
      }

      // Create edge key
      const edgeKey = `${source}->${target}`;

      // Only add edge if it doesn't exist, or update if higher similarity
      if (!this.edges.has(edgeKey) || this.edges.get(edgeKey)!.similarity < pair.similarity) {
        const propagationType = this.classifyPropagation(source, target, pair.similarity);

        this.edges.set(edgeKey, {
          source,
          target,
          similarity: pair.similarity,
          propagationType
        });

        this.adjacencyList.get(source)!.add(target);
        this.reverseAdjacencyList.get(target)!.add(source);
      }
    }

    // Calculate degrees
    for (const [source, targets] of this.adjacencyList) {
      const sourceNode = this.nodes.get(source)!;
      sourceNode.outDegree = targets.size;
    }

    for (const [target, sources] of this.reverseAdjacencyList) {
      const targetNode = this.nodes.get(target)!;
      targetNode.inDegree = sources.size;
    }

    // Calculate frozen scores
    this.calculateFrozenScores();

    // 检测循环引用
    const cycleInfo = this.detectCycles();

    return {
      hasCycle: cycleInfo.hasCycle,
      cycleCount: cycleInfo.cycleNodes.length
    };
  }

  /**
   * Classify propagation type based on similarity and structural hints
   */
  private classifyPropagation(
    source: string,
    target: string,
    similarity: number
  ): 'template' | 'copy' {
    // High similarity (>0.95) suggests template propagation
    if (similarity > 0.95) {
      return 'template';
    }
    // Medium-high similarity suggests copy
    return 'copy';
  }

  /**
   * Calculate frozen score for each node
   * Higher score = more "frozen" (propagated widely)
   */
  private calculateFrozenScores(): void {
    // Frozen score based on in-degree (how many docs copied from this)
    // and out-degree (how many docs this doc copied from)
    for (const [docId, node] of this.nodes) {
      const inEdges = Array.from(this.reverseAdjacencyList.get(docId) || []);
      const outEdges = Array.from(this.adjacencyList.get(docId) || []);

      // Score: in-degree weighted by total incoming similarity
      let score = 0;
      for (const source of inEdges) {
        const edge = this.edges.get(`${source}->${docId}`);
        if (edge) {
          score += edge.similarity;
        }
      }

      // Bonus for being a propagation center (high in, low out = source)
      if (node.inDegree > node.outDegree && node.inDegree > 0) {
        score *= 1.5;
      }

      node.frozenScore = score;
    }
  }

  /**
   * Find all propagation paths from source to target
   */
  findPropagationPaths(sourceId: string, targetId: string): PropagationPath[] {
    const paths: PropagationPath[] = [];
    const visited = new Set<string>();
    const currentPath: string[] = [];

    const dfs = (current: string, target: string, path: string[], minSimilarity: number): void => {
      if (current === target) {
        paths.push({
          path: [...path],
          totalSimilarity: minSimilarity,
          length: path.length
        });
        return;
      }

      const neighbors = this.adjacencyList.get(current) || new Set();
      for (const neighbor of neighbors) {
        if (!visited.has(neighbor)) {
          visited.add(neighbor);
          const edge = this.edges.get(`${current}->${neighbor}`);
          const edgeSimilarity = edge?.similarity || 1;
          dfs(neighbor, target, [...path, neighbor], Math.min(minSimilarity, edgeSimilarity));
          visited.delete(neighbor);
        }
      }
    };

    visited.add(sourceId);
    dfs(sourceId, targetId, [sourceId], 1);

    return paths;
  }

  /**
   * Detect propagation direction
   * Returns: 'bidirectional', 'source_to_target', 'target_to_source', or 'none'
   */
  detectPropagationDirection(docId1: string, docId2: string): string {
    const node1 = this.nodes.get(docId1);
    const node2 = this.nodes.get(docId2);

    if (!node1 || !node2) {
      return 'none';
    }

    const edge1to2 = this.edges.has(`${docId1}->${docId2}`);
    const edge2to1 = this.edges.has(`${docId2}->${docId1}`);

    if (edge1to2 && edge2to1) {
      return 'bidirectional';
    }
    if (edge1to2) {
      return 'source_to_target';
    }
    if (edge2to1) {
      return 'target_to_source';
    }
    return 'none';
  }

  /**
   * Identify propagation clusters using a simple connected components approach
   */
  identifyPropagationClusters(): PropagationCluster[] {
    const visited = new Set<string>();
    const clusters: PropagationCluster[] = [];

    for (const [docId] of this.nodes) {
      if (visited.has(docId)) {
        continue;
      }

      // BFS to find connected component
      const clusterNodes: string[] = [];
      const queue: string[] = [docId];
      const rootNodes: string[] = [];

      while (queue.length > 0) {
        const current = queue.shift()!;
        if (visited.has(current)) {
          continue;
        }

        visited.add(current);
        clusterNodes.push(current);

        // If node has no incoming edges (or only from outside cluster), it's a root
        const inNeighbors = Array.from(this.reverseAdjacencyList.get(current) || []);
        const hasInternalIncoming = inNeighbors.some(n => clusterNodes.includes(n));
        if (!hasInternalIncoming && inNeighbors.length > 0) {
          rootNodes.push(current);
        }

        // Add outgoing neighbors
        const outNeighbors = this.adjacencyList.get(current) || new Set();
        for (const neighbor of outNeighbors) {
          if (!visited.has(neighbor)) {
            queue.push(neighbor);
          }
        }
      }

      if (clusterNodes.length > 0) {
        // Classify cluster type
        let propagationType: 'template' | 'copy' | 'mixed' = 'copy';
        let hasTemplate = false;
        let hasCopy = false;

        for (const node of clusterNodes) {
          const outNeighbors = this.adjacencyList.get(node) || new Set();
          for (const neighbor of outNeighbors) {
            const edge = this.edges.get(`${node}->${neighbor}`);
            if (edge?.propagationType === 'template') {
              hasTemplate = true;
            }
            if (edge?.propagationType === 'copy') {
              hasCopy = true;
            }
          }
        }

        if (hasTemplate && hasCopy) {
          propagationType = 'mixed';
        } else if (hasTemplate) {
          propagationType = 'template';
        }

        clusters.push({
          clusterId: `cluster_${clusters.length + 1}`,
          nodes: clusterNodes,
          rootNodes: rootNodes.length > 0 ? rootNodes : [clusterNodes[0]],
          propagationType
        });
      }
    }

    return clusters;
  }

  /**
   * Get all nodes
   */
  getNodes(): Map<string, PropagationNode> {
    return this.nodes;
  }

  /**
   * Get all edges
   */
  getEdges(): Map<string, PropagationEdge> {
    return this.edges;
  }

  /**
   * Get adjacency list (for visualization)
   */
  getAdjacencyList(): Map<string, string[]> {
    const result = new Map<string, string[]>();
    for (const [node, neighbors] of this.adjacencyList) {
      result.set(node, Array.from(neighbors));
    }
    return result;
  }

  /**
   * Get network statistics
   */
  getNetworkStats(): {
    nodeCount: number;
    edgeCount: number;
    avgInDegree: number;
    avgOutDegree: number;
    maxInDegree: number;
    maxOutDegree: number;
    clusterCount: number;
  } {
    let totalInDegree = 0;
    let totalOutDegree = 0;
    let maxInDegree = 0;
    let maxOutDegree = 0;

    for (const node of this.nodes.values()) {
      totalInDegree += node.inDegree;
      totalOutDegree += node.outDegree;
      if (node.inDegree > maxInDegree) {
        maxInDegree = node.inDegree;
      }
      if (node.outDegree > maxOutDegree) {
        maxOutDegree = node.outDegree;
      }
    }

    const nodeCount = this.nodes.size;
    const clusters = this.identifyPropagationClusters();

    return {
      nodeCount,
      edgeCount: this.edges.size,
      avgInDegree: nodeCount > 0 ? totalInDegree / nodeCount : 0,
      avgOutDegree: nodeCount > 0 ? totalOutDegree / nodeCount : 0,
      maxInDegree,
      maxOutDegree,
      clusterCount: clusters.length
    };
  }

  /**
   * Find central nodes (high propagation influence)
   */
  findCentralNodes(limit: number = 10): PropagationNode[] {
    return Array.from(this.nodes.values())
      .sort((a, b) => b.frozenScore - a.frozenScore)
      .slice(0, limit);
  }

  /**
   * Get propagation tree for a specific source
   */
  getPropagationTree(sourceId: string): Map<string, string[]> {
    const tree = new Map<string, string[]>();
    const visited = new Set<string>();

    const bfs = (startId: string): void => {
      const queue: string[] = [startId];
      visited.add(startId);

      while (queue.length > 0) {
        const current = queue.shift()!;
        const children: string[] = [];

        const neighbors = this.adjacencyList.get(current) || new Set();
        for (const neighbor of neighbors) {
          children.push(neighbor);
          if (!visited.has(neighbor)) {
            visited.add(neighbor);
            queue.push(neighbor);
          }
        }

        tree.set(current, children);
      }
    };

    bfs(sourceId);

    // Also show nodes that weren't reachable (disconnected)
    for (const [nodeId] of this.nodes) {
      if (!visited.has(nodeId) && nodeId !== sourceId) {
        tree.set(nodeId, []);
      }
    }

    return tree;
  }
}

/**
 * Build propagation chain from documents and similarity pairs
 */
export function buildPropagationChain(
  documents: Map<string, { dept: string; timestamp: number }>,
  similarPairs: SimilarPair[],
  options?: { maxDepth?: number; minSimilarity?: number }
): { builder: PropagationChainBuilder; cycleInfo: { hasCycle: boolean; cycleCount: number } } {
  const builder = new PropagationChainBuilder();
  const cycleInfo = builder.buildDAG(documents, similarPairs);
  return { builder, cycleInfo };
}
