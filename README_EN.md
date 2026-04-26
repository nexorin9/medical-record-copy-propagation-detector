# medical-record-copy-propagation-detector

Medical Record Copy Propagation Trajectory Detection System

## Project Overview

Uses SimHash text similarity to detect cross-document copy propagation trajectories, builds "Frozen Error Network" visualization, and identifies template medical record diffusion patterns.

## Core Features

- **Multi-format Document Loader**: Supports txt/json/csv format medical record documents
- **SimHash Fingerprint Engine**: Calculates document fingerprints based on n-gram + Chinese word segmentation
- **Similarity Matcher**: Pairwise comparison to calculate similarity matrix
- **Propagation Chain Builder**: Constructs directed acyclic graph (DAG) based on time sequence
- **Frozen Error Network Visualization**: ECharts force-directed graph + Sankey diagram
- **HTML Report Generator**: Comprehensive analysis report
- **CSV Export**: Similar pairs/propagation chains/statistics export

## Tech Stack

- Node.js / TypeScript
- natural + nodejieba (Chinese word segmentation + SimHash)
- ECharts (Visualization)
- Jest (Testing)

## Quick Start

### Install Dependencies

```bash
npm install
```

### Run Analysis

```bash
npm start -- --input ./data --output ./output
```

### View Help

```bash
npm start -- --help
```

## Project Structure

```
medical-record-copy-propagation-detector/
├── src/
│   ├── cli.ts           # CLI entry point
│   ├── index.ts         # Main program entry
│   ├── engine/          # Core engine
│   │   ├── document-loader.ts
│   │   ├── simhash-engine.ts
│   │   ├── similarity-matcher.ts
│   │   ├── propagation-chain.ts
│   │   └── frozen-error-network.ts
│   ├── report/          # Report generation
│   │   ├── frozen-network-visualizer.ts
│   │   ├── html-reporter.ts
│   │   └── csv-exporter.ts
│   └── utils/           # Utilities
├── tests/               # Test files
├── data/                # Test data
└── output/              # Output directory
```

## Parameter Description

| Parameter | Description | Default |
|-----------|-------------|---------|
| --input | Input directory | Required |
| --output | Output directory | ./output |
| --threshold | Similarity threshold | 0.85 |
| --format | Input format (json/txt/csv/all) | all |

## Output Examples

- `report.html` - Comprehensive analysis report
- `similar_pairs.csv` - Similar document pair details
- `propagation_chains.csv` - Propagation chain data
- `network_stats.csv` - Network statistics

## Use Cases

- Medical Records Department: Discover template medical record diffusion patterns
- Quality Control Office: Identify non-standard copy behaviors
- Medical Affairs Department: Trace medical record propagation sources
- IT Department: Detect abnormal medical record similarity

## Related Documentation

- [Installation Guide](INSTALL.md) - Detailed installation instructions
- [Usage Guide](USAGE.md) - Complete parameter documentation
- [Examples](EXAMPLES.md) - Real case analysis
- [Troubleshooting](TROUBLESHOOTING.md) - Common problem solutions
- [API Documentation](docs/) - Code API documentation (requires `npm run docs` to generate)

---

## Support the Author

If you find this project helpful, feel free to buy me a coffee! ☕

![Buy Me a Coffee](buymeacoffee.png)

**Buy me a coffee (crypto)**

| Chain | Address |
|-------|---------|
| BTC | `bc1qc0f5tv577z7yt59tw8sqaq3tey98xehy32frzd` |
| ETH / USDT | `0x3b7b6c47491e4778157f0756102f134d05070704` |
| SOL | `6Xuk373zc6x6XWcAAuqvbWW92zabJdCmN3CSwpsVM6sd` |
