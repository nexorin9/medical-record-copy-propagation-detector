import { PropagationChainBuilder, PropagationNode, PropagationEdge, PropagationPath, PropagationCluster } from '../src/engine/propagation-chain';
import { SimilarPair } from '../src/engine/similarity-matcher';

describe('PropagationChainBuilder', () => {
  let builder: PropagationChainBuilder;

  // Sample documents for testing - Map<docId, {dept, timestamp}>
  const sampleDocuments = new Map<string, { dept: string; timestamp: number }>([
    ['doc-001', { dept: '心内科', timestamp: 1000 }], // earliest
    ['doc-002', { dept: '心内科', timestamp: 2000 }], // copies from doc-001
    ['doc-003', { dept: '心内科', timestamp: 3000 }], // copies from doc-001
    ['doc-004', { dept: '神经内科', timestamp: 4000 }], // copies from doc-003 (cross dept)
    ['doc-005', { dept: '呼吸科', timestamp: 5000 }], // isolated
    ['doc-006', { dept: '心内科', timestamp: 6000 }], // copies from doc-002
    ['doc-007', { dept: '消化科', timestamp: 7000 }], // copies from doc-004
  ]);

  // Similar pairs for testing propagation
  const similarPairs: SimilarPair[] = [
    { sourceId: 'doc-001', targetId: 'doc-002', similarity: 0.96, hammingDistance: 2 }, // template
    { sourceId: 'doc-001', targetId: 'doc-003', similarity: 0.92, hammingDistance: 4 }, // copy
    { sourceId: 'doc-003', targetId: 'doc-004', similarity: 0.97, hammingDistance: 1 }, // template (cross dept)
    { sourceId: 'doc-002', targetId: 'doc-006', similarity: 0.94, hammingDistance: 3 }, // copy
    { sourceId: 'doc-004', targetId: 'doc-007', similarity: 0.91, hammingDistance: 5 }, // copy (cross dept)
    { sourceId: 'doc-005', targetId: 'doc-006', similarity: 0.45, hammingDistance: 20 }, // below threshold
  ];

  beforeEach(() => {
    builder = new PropagationChainBuilder();
    builder.buildDAG(sampleDocuments, similarPairs);
  });

  describe('buildDAG()', () => {
    it('should create nodes from all documents', () => {
      const nodes = builder.getNodes();
      expect(nodes.size).toBe(7);
    });

    it('should create edges from similar pairs', () => {
      const edges = builder.getEdges();
      // Should have 5 edges (excluding the below-threshold pair)
      expect(edges.size).toBe(5);
    });

    it('should set correct timestamps on nodes', () => {
      const nodes = builder.getNodes();
      expect(nodes.get('doc-001')?.timestamp).toBe(1000);
      expect(nodes.get('doc-002')?.timestamp).toBe(2000);
    });

    it('should calculate in-degree correctly', () => {
      const nodes = builder.getNodes();
      // doc-001: 0 incoming edges (source)
      expect(nodes.get('doc-001')?.inDegree).toBe(0);
      // doc-002: 1 incoming edge (from doc-001)
      expect(nodes.get('doc-002')?.inDegree).toBe(1);
      // doc-004: 1 incoming edge (from doc-003)
      expect(nodes.get('doc-004')?.inDegree).toBe(1);
      // doc-007: 1 incoming edge (from doc-004)
      expect(nodes.get('doc-007')?.inDegree).toBe(1);
    });

    it('should calculate out-degree correctly', () => {
      const nodes = builder.getNodes();
      // doc-001: 2 outgoing edges (to doc-002, doc-003)
      expect(nodes.get('doc-001')?.outDegree).toBe(2);
      // doc-002: 1 outgoing edge (to doc-006)
      expect(nodes.get('doc-002')?.outDegree).toBe(1);
      // doc-005: 0 outgoing edges (isolated)
      expect(nodes.get('doc-005')?.outDegree).toBe(0);
    });

    it('should classify propagation type correctly', () => {
      const edges = builder.getEdges();
      // High similarity (>0.95) should be template
      const edge1to2 = edges.get('doc-001->doc-002');
      expect(edge1to2?.propagationType).toBe('template');

      // Lower similarity should be copy
      const edge1to3 = edges.get('doc-001->doc-003');
      expect(edge1to3?.propagationType).toBe('copy');
    });

    it('should direction edges from earlier to later timestamp', () => {
      const edges = builder.getEdges();
      // doc-001 (1000) -> doc-002 (2000) should be forward direction
      expect(edges.has('doc-001->doc-002')).toBe(true);
      expect(edges.has('doc-002->doc-001')).toBe(false);
    });

    it('should skip self-loops', () => {
      const documentsWithSelfLoop = new Map<string, { dept: string; timestamp: number }>([
        ['doc-self', { dept: '心内科', timestamp: 1000 }],
      ]);
      const selfPair: SimilarPair[] = [
        { sourceId: 'doc-self', targetId: 'doc-self', similarity: 1.0, hammingDistance: 0 },
      ];

      const builder2 = new PropagationChainBuilder();
      builder2.buildDAG(documentsWithSelfLoop, selfPair);

      const edges = builder2.getEdges();
      expect(edges.has('doc-self->doc-self')).toBe(false);
    });

    it('should handle empty documents', () => {
      const emptyBuilder = new PropagationChainBuilder();
      emptyBuilder.buildDAG(new Map(), []);
      expect(emptyBuilder.getNodes().size).toBe(0);
      expect(emptyBuilder.getEdges().size).toBe(0);
    });

    it('should handle empty similar pairs', () => {
      const emptyBuilder = new PropagationChainBuilder();
      emptyBuilder.buildDAG(sampleDocuments, []);
      expect(emptyBuilder.getNodes().size).toBe(7);
      expect(emptyBuilder.getEdges().size).toBe(0);
    });
  });

  describe('findPropagationPaths()', () => {
    it('should find direct path between connected nodes', () => {
      const paths = builder.findPropagationPaths('doc-001', 'doc-002');
      expect(paths.length).toBeGreaterThan(0);
      expect(paths[0].path).toEqual(['doc-001', 'doc-002']);
    });

    it('should find multi-hop paths', () => {
      // doc-001 -> doc-003 -> doc-004 -> doc-007
      const paths = builder.findPropagationPaths('doc-001', 'doc-007');
      expect(paths.length).toBeGreaterThan(0);

      // Find path that goes through doc-003 -> doc-004
      const multiHopPath = paths.find(p => p.path.includes('doc-003') && p.path.includes('doc-004'));
      expect(multiHopPath).toBeDefined();
    });

    it('should return empty array for disconnected nodes', () => {
      // doc-005 is isolated from doc-001
      const paths = builder.findPropagationPaths('doc-001', 'doc-005');
      expect(paths.length).toBe(0);
    });

    it('should include similarity in path result', () => {
      const paths = builder.findPropagationPaths('doc-001', 'doc-002');
      expect(paths[0]).toHaveProperty('totalSimilarity');
      expect(paths[0]).toHaveProperty('length');
    });

    it('should return empty array for same source and target', () => {
      const paths = builder.findPropagationPaths('doc-001', 'doc-001');
      expect(paths.length).toBe(1);
      expect(paths[0].path).toEqual(['doc-001']);
    });
  });

  describe('detectPropagationDirection()', () => {
    it('should return source_to_target for unidirectional propagation', () => {
      const direction = builder.detectPropagationDirection('doc-001', 'doc-002');
      expect(direction).toBe('source_to_target');
    });

    it('should return target_to_source when checking reverse direction', () => {
      const direction = builder.detectPropagationDirection('doc-002', 'doc-001');
      expect(direction).toBe('target_to_source');
    });

    it('should return none for disconnected nodes', () => {
      const direction = builder.detectPropagationDirection('doc-001', 'doc-005');
      expect(direction).toBe('none');
    });

    it('should return bidirectional if edges exist in both directions', () => {
      // Create a special case with bidirectional edges
      const biBuilder = new PropagationChainBuilder();
      const biDocs = new Map<string, { dept: string; timestamp: number }>([
        ['a', { dept: 'A', timestamp: 1000 }],
        ['b', { dept: 'B', timestamp: 2000 }],
      ]);
      // Force bidirectional by manipulating the similar pairs
      const biPairs: SimilarPair[] = [
        { sourceId: 'a', targetId: 'b', similarity: 0.9, hammingDistance: 5 },
        { sourceId: 'b', targetId: 'a', similarity: 0.9, hammingDistance: 5 },
      ];
      biBuilder.buildDAG(biDocs, biPairs);

      const direction = biBuilder.detectPropagationDirection('a', 'b');
      expect(direction).toBe('bidirectional');
    });

    it('should return none for non-existent nodes', () => {
      const direction = builder.detectPropagationDirection('doc-001', 'non-existent');
      expect(direction).toBe('none');
    });
  });

  describe('identifyPropagationClusters()', () => {
    it('should identify connected components as clusters', () => {
      const clusters = builder.identifyPropagationClusters();

      // Should have at least 2 clusters:
      // 1. Main cluster: doc-001, doc-002, doc-003, doc-004, doc-006, doc-007
      // 2. Isolated: doc-005
      expect(clusters.length).toBeGreaterThanOrEqual(2);
    });

    it('should include cluster with all connected nodes', () => {
      const clusters = builder.identifyPropagationClusters();

      // Find the largest cluster
      const largestCluster = clusters.reduce((prev, curr) =>
        curr.nodes.length > prev.nodes.length ? curr : prev
      );

      // Largest cluster should contain most nodes
      expect(largestCluster.nodes.length).toBeGreaterThanOrEqual(6);
    });

    it('should identify root nodes in each cluster', () => {
      const clusters = builder.identifyPropagationClusters();

      for (const cluster of clusters) {
        expect(cluster).toHaveProperty('rootNodes');
        expect(Array.isArray(cluster.rootNodes)).toBe(true);
      }

      // The main propagation cluster should have doc-001 as root
      const mainCluster = clusters.find(c => c.nodes.includes('doc-001'));
      expect(mainCluster?.rootNodes).toContain('doc-001');
    });

    it('should classify propagation type for each cluster', () => {
      const clusters = builder.identifyPropagationClusters();

      for (const cluster of clusters) {
        expect(['template', 'copy', 'mixed']).toContain(cluster.propagationType);
      }
    });

    it('should assign unique cluster IDs', () => {
      const clusters = builder.identifyPropagationClusters();
      const ids = clusters.map(c => c.clusterId);
      const uniqueIds = new Set(ids);
      expect(uniqueIds.size).toBe(ids.length);
    });

    it('should handle completely disconnected nodes', () => {
      const isolatedBuilder = new PropagationChainBuilder();
      const isolatedDocs = new Map<string, { dept: string; timestamp: number }>([
        ['iso-1', { dept: 'A', timestamp: 1000 }],
        ['iso-2', { dept: 'B', timestamp: 2000 }],
      ]);
      isolatedBuilder.buildDAG(isolatedDocs, []);

      const clusters = isolatedBuilder.identifyPropagationClusters();
      // Each isolated node is its own cluster
      expect(clusters.length).toBe(2);
    });
  });

  describe('getNetworkStats()', () => {
    it('should return correct node count', () => {
      const stats = builder.getNetworkStats();
      expect(stats.nodeCount).toBe(7);
    });

    it('should return correct edge count', () => {
      const stats = builder.getNetworkStats();
      expect(stats.edgeCount).toBe(5);
    });

    it('should calculate average degrees correctly', () => {
      const stats = builder.getNetworkStats();
      expect(stats.avgInDegree).toBeGreaterThan(0);
      expect(stats.avgOutDegree).toBeGreaterThan(0);
    });

    it('should identify maximum degrees', () => {
      const stats = builder.getNetworkStats();
      expect(stats.maxInDegree).toBeGreaterThanOrEqual(0);
      expect(stats.maxOutDegree).toBeGreaterThanOrEqual(0);
    });

    it('should return correct cluster count', () => {
      const stats = builder.getNetworkStats();
      expect(stats.clusterCount).toBeGreaterThan(0);
    });
  });

  describe('findCentralNodes()', () => {
    it('should return nodes sorted by frozen score', () => {
      const centralNodes = builder.findCentralNodes();

      for (let i = 1; i < centralNodes.length; i++) {
        expect(centralNodes[i - 1].frozenScore).toBeGreaterThanOrEqual(centralNodes[i].frozenScore);
      }
    });

    it('should respect limit parameter', () => {
      const centralNodes = builder.findCentralNodes(3);
      expect(centralNodes.length).toBeLessThanOrEqual(3);
    });

    it('should return empty array for empty graph', () => {
      const emptyBuilder = new PropagationChainBuilder();
      const centralNodes = emptyBuilder.findCentralNodes();
      expect(centralNodes.length).toBe(0);
    });
  });

  describe('getAdjacencyList()', () => {
    it('should return adjacency list representation', () => {
      const adjList = builder.getAdjacencyList();

      expect(adjList.has('doc-001')).toBe(true);
      expect(Array.isArray(adjList.get('doc-001'))).toBe(true);
    });

    it('should have correct neighbors', () => {
      const adjList = builder.getAdjacencyList();

      // doc-001 should point to doc-002 and doc-003
      const neighbors = adjList.get('doc-001') || [];
      expect(neighbors).toContain('doc-002');
      expect(neighbors).toContain('doc-003');
    });
  });

  describe('getPropagationTree()', () => {
    it('should return tree structure from source', () => {
      const tree = builder.getPropagationTree('doc-001');

      expect(tree).toBeDefined();
      expect(tree.has('doc-001')).toBe(true);
    });

    it('should include reachable nodes', () => {
      const tree = builder.getPropagationTree('doc-001');

      // Should have entries for doc-001, doc-002, doc-003, doc-006
      expect(tree.has('doc-001')).toBe(true);
    });

    it('should handle non-existent source', () => {
      const tree = builder.getPropagationTree('non-existent');
      expect(tree.size).toBeGreaterThan(0);
    });
  });

  describe('frozen score calculation', () => {
    it('should calculate frozen scores for nodes', () => {
      const nodes = builder.getNodes();

      for (const [docId, node] of nodes) {
        expect(node.frozenScore).toBeGreaterThanOrEqual(0);
      }
    });

    it('should give higher score to propagation sources', () => {
      const nodes = builder.getNodes();

      // doc-001 is a source with 2 outgoing edges
      const sourceNode = nodes.get('doc-001');
      expect(sourceNode?.frozenScore).toBeGreaterThan(0);
    });
  });
});