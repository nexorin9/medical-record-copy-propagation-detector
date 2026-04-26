import { FrozenErrorNetwork } from '../engine/frozen-error-network';
import { PropagationCluster } from '../engine/propagation-chain';

export interface SimilarPairCSV {
  sourceId: string;
  targetId: string;
  similarity: number;
  propagationType: string;
  sourceDept: string;
  targetDept: string;
}

export interface PropagationChainCSV {
  chainId: string;
  path: string;
  length: number;
  avgSimilarity: number;
}

export interface NetworkStatsCSV {
  metric: string;
  value: string;
}

export interface ClusterSummaryCSV {
  clusterId: string;
  nodeCount: number;
  nodeIds: string;
  rootNodes: string;
  propagationType: string;
}

/**
 * CSV Exporter
 * Exports analysis results to CSV format
 */
export class CsvExporter {
  private network: FrozenErrorNetwork;

  constructor(network: FrozenErrorNetwork) {
    this.network = network;
  }

  /**
   * Escape CSV field (handle commas, quotes, newlines)
   */
  private escapeField(value: string | number): string {
    const str = String(value);
    if (str.includes(',') || str.includes('"') || str.includes('\n')) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  }

  /**
   * Export similar pairs to CSV string
   */
  exportSimilarPairs(): string {
    const edges = this.network.getEdges();
    const header = 'source_id,target_id,similarity,propagation_type,source_dept,target_dept';
    const rows: string[] = [];

    for (const edge of edges.values()) {
      const sourceNode = this.network.getNode(edge.source);
      const targetNode = this.network.getNode(edge.target);

      rows.push(
        [
          this.escapeField(edge.source),
          this.escapeField(edge.target),
          this.escapeField(edge.similarity.toFixed(4)),
          this.escapeField(edge.propagationType),
          this.escapeField(sourceNode?.dept || ''),
          this.escapeField(targetNode?.dept || '')
        ].join(',')
      );
    }

    return [header, ...rows].join('\n');
  }

  /**
   * Export propagation chains to CSV string
   */
  exportPropagationChains(chains: Array<{ path: string[]; totalSimilarity: number }> = []): string {
    // If no chains provided, generate from network
    if (chains.length === 0) {
      // Build chains from edges
      const nodes = this.network.getNodes();
      const edges = this.network.getEdges();

      // Find root nodes (nodes with no incoming edges)
      const rootNodes = Array.from(nodes.values()).filter(n => n.inDegree === 0);
      const visited = new Set<string>();

      rootNodes.forEach(root => {
        const queue: string[] = [root.docId];
        while (queue.length > 0) {
          const current = queue.shift()!;
          if (visited.has(current)) {
            continue;
          }
          visited.add(current);

          const outEdges = Array.from(edges.values()).filter(e => e.source === current);
          outEdges.forEach(edge => {
            chains.push({
              path: [current, edge.target],
              totalSimilarity: edge.similarity
            });
            queue.push(edge.target);
          });
        }
      });
    }

    const header = 'chain_id,path,length,avg_similarity';
    const rows: string[] = [];

    chains.forEach((chain, idx) => {
      rows.push(
        [
          this.escapeField(`chain_${idx + 1}`),
          this.escapeField(chain.path.join(' -> ')),
          this.escapeField(chain.path.length),
          this.escapeField(chain.totalSimilarity.toFixed(4))
        ].join(',')
      );
    });

    return [header, ...rows].join('\n');
  }

  /**
   * Export network statistics to CSV string
   */
  exportNetworkStats(): string {
    const stats = this.network.getNetworkStats();

    const header = 'metric,value';
    const rows = [
      ['node_count', stats.nodeCount],
      ['edge_count', stats.edgeCount],
      ['cluster_count', stats.clusterCount],
      ['avg_in_degree', stats.avgInDegree.toFixed(4)],
      ['avg_out_degree', stats.avgOutDegree.toFixed(4)],
      ['max_in_degree', stats.maxInDegree],
      ['max_out_degree', stats.maxOutDegree],
      ['avg_frozen_score', stats.avgFrozenScore.toFixed(4)],
      ['max_frozen_score', stats.maxFrozenScore.toFixed(4)]
    ];

    const rowsStr = rows.map(row => [this.escapeField(row[0]), this.escapeField(row[1])].join(','));

    return [header, ...rowsStr].join('\n');
  }

  /**
   * Export cluster summary to CSV string
   */
  exportClusterSummary(clusters?: PropagationCluster[]): string {
    // If no clusters provided, use network clusters
    if (!clusters || clusters.length === 0) {
      const networkClusters = this.network.getClusters();
      clusters = Array.from(networkClusters.entries()).map(([clusterId, nodeIds]) => ({
        clusterId,
        nodes: nodeIds,
        rootNodes: nodeIds.slice(0, 1),
        propagationType: 'copy' as const
      }));
    }

    const header = 'cluster_id,node_count,node_ids,root_nodes,propagation_type';
    const rows: string[] = [];

    clusters.forEach(cluster => {
      const nodes = cluster.nodes
        .map(id => this.network.getNode(id))
        .filter((n): n is NonNullable<typeof n> => n !== undefined);
      const edges = nodes.flatMap(n => this.network.getEdgesForNode(n.docId));
      const avgSim =
        edges.length > 0 ? edges.reduce((sum, e) => sum + e.similarity, 0) / edges.length : 0;

      rows.push(
        [
          this.escapeField(cluster.clusterId),
          this.escapeField(cluster.nodes.length),
          this.escapeField(cluster.nodes.join('; ')),
          this.escapeField(cluster.rootNodes.join('; ')),
          this.escapeField(cluster.propagationType)
        ].join(',')
      );
    });

    return [header, ...rows].join('\n');
  }

  /**
   * Export all reports to multiple CSV files
   */
  async exportAll(
    basePath: string,
    chains?: Array<{ path: string[]; totalSimilarity: number }>,
    clusters?: PropagationCluster[]
  ): Promise<{
    similarPairsPath: string;
    propagationChainsPath: string;
    networkStatsPath: string;
    clusterSummaryPath: string;
  }> {
    const fs = require('fs').promises;

    // Ensure directory exists
    const dir = basePath.replace(/[/\\][^/\\]*$/, '');
    if (dir) {
      await fs.mkdir(dir, { recursive: true });
    }

    // Export similar pairs
    const similarPairsPath = basePath.replace(/\.csv$/, '_similar_pairs.csv');
    await fs.writeFile(similarPairsPath, this.exportSimilarPairs(), 'utf-8');

    // Export propagation chains
    const propagationChainsPath = basePath.replace(/\.csv$/, '_propagation_chains.csv');
    await fs.writeFile(propagationChainsPath, this.exportPropagationChains(chains || []), 'utf-8');

    // Export network stats
    const networkStatsPath = basePath.replace(/\.csv$/, '_network_stats.csv');
    await fs.writeFile(networkStatsPath, this.exportNetworkStats(), 'utf-8');

    // Export cluster summary
    const clusterSummaryPath = basePath.replace(/\.csv$/, '_cluster_summary.csv');
    await fs.writeFile(clusterSummaryPath, this.exportClusterSummary(clusters), 'utf-8');

    return {
      similarPairsPath,
      propagationChainsPath,
      networkStatsPath,
      clusterSummaryPath
    };
  }

  /**
   * Export to single combined CSV
   */
  async exportCombined(outputPath: string): Promise<void> {
    const fs = require('fs').promises;

    const sections: string[] = [];

    // Add section headers
    sections.push('=== SIMILAR PAIRS ===');
    sections.push(this.exportSimilarPairs());

    sections.push('\n=== PROPAGATION CHAINS ===');
    sections.push(this.exportPropagationChains());

    sections.push('\n=== NETWORK STATS ===');
    sections.push(this.exportNetworkStats());

    sections.push('\n=== CLUSTER SUMMARY ===');
    sections.push(this.exportClusterSummary());

    await fs.writeFile(outputPath, sections.join('\n'), 'utf-8');
  }
}

/**
 * Create CSV exporter from network
 */
export function createCsvExporter(network: FrozenErrorNetwork): CsvExporter {
  return new CsvExporter(network);
}

/**
 * Quick export helper
 */
export async function exportToCSV(network: FrozenErrorNetwork, outputPath: string): Promise<void> {
  const exporter = new CsvExporter(network);
  await exporter.exportCombined(outputPath);
}
