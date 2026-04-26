# medical-record-copy-propagation-detector

病历复制传播轨迹检测系统

## 项目简介

用 SimHash 文本相似度检测跨文档复制传播轨迹，构建「冰冻错误网」可视化，识别模板病历扩散模式。

## 核心功能

- **多格式文档加载器**：支持 txt/json/csv 格式病历文档
- **SimHash 指纹引擎**：基于 n-gram + 中文分词计算文档指纹
- **相似度匹配器**：两两比对计算相似度矩阵
- **传播链构建引擎**：基于时间序构建有向无环图（DAG）
- **冰冻错误网可视化**：ECharts 力导向图 + 桑基图
- **HTML 报告生成器**：综合分析报告
- **CSV 导出功能**：相似对/传播链/统计数据导出

## 技术栈

- Node.js / TypeScript
- natural + nodejieba（中文分词 + SimHash）
- ECharts（可视化）
- Jest（测试）

## 快速开始

### 安装依赖

```bash
npm install
```

### 运行分析

```bash
npm start -- --input ./data --output ./output
```

### 查看帮助

```bash
npm start -- --help
```

## 项目结构

```
medical-record-copy-propagation-detector/
├── src/
│   ├── cli.ts           # CLI 入口
│   ├── index.ts         # 主程序入口
│   ├── engine/          # 核心引擎
│   │   ├── document-loader.ts
│   │   ├── simhash-engine.ts
│   │   ├── similarity-matcher.ts
│   │   ├── propagation-chain.ts
│   │   └── frozen-error-network.ts
│   ├── report/          # 报告生成
│   │   ├── frozen-network-visualizer.ts
│   │   ├── html-reporter.ts
│   │   └── csv-exporter.ts
│   └── utils/           # 工具函数
├── tests/               # 测试文件
├── data/                # 测试数据
└── output/              # 输出目录
```

## 参数说明

| 参数 | 说明 | 默认值 |
|------|------|--------|
| --input | 输入目录 | 必填 |
| --output | 输出目录 | ./output |
| --threshold | 相似度阈值 | 0.85 |
| --format | 输入格式 (json/txt/csv/all) | all |

## 输出示例

- `report.html` - 综合分析报告
- `similar_pairs.csv` - 相似文档对明细
- `propagation_chains.csv` - 传播链数据
- `network_stats.csv` - 网络统计

## 适用场景

- 病案室：发现模板病历扩散模式
- 质控办：识别不规范复制行为
- 医务科：追溯病历传播源头
- 信息科：检测病历异常相似度

## 相关文档

- [安装指南](INSTALL.md) - 详细安装说明
- [使用说明](USAGE.md) - 完整参数说明
- [使用示例](EXAMPLES.md) - 实际案例分析
- [故障排查](TROUBLESHOOTING.md) - 常见问题解决
- [API文档](docs/) - 代码 API 文档（需运行 `npm run docs` 生成）

---

## 支持作者

如果您觉得这个项目对您有帮助，欢迎打赏支持！
Wechat:gdgdmp
![Buy Me a Coffee](buymeacoffee.png)

**Buy me a coffee (crypto)**

| 币种 | 地址 |
|------|------|
| BTC | `bc1qc0f5tv577z7yt59tw8sqaq3tey98xehy32frzd` |
| ETH / USDT | `0x3b7b6c47491e4778157f0756102f134d05070704` |
| SOL | `6Xuk373zc6x6XWcAAuqvbWW92zabJdCmN3CSwpsVM6sd` |
