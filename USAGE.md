# 详细使用说明

## 基本用法

### 命令格式

```bash
mr CPD [options]
```

或使用 npm 脚本：

```bash
npm start -- [options]
```

## 选项说明

### 输入输出选项

| 选项 | 说明 | 默认值 |
|------|------|--------|
| `-i, --input <directory>` | 输入目录（包含病历文档） | 必填 |
| `-o, --output <directory>` | 输出目录 | ./output |
| `-f, --format <format>` | 输入格式 (json/txt/csv/all) | all |

### 分析选项

| 选项 | 说明 | 默认值 |
|------|------|--------|
| `-t, --threshold <number>` | 相似度阈值（0-1之间） | 0.85 |
| `-p, --parallel <number>` | 并行度（1-32） | 4 |

### 配置选项

| 选项 | 说明 |
|------|------|
| `-c, --config <file>` | 指定配置文件路径（JSON格式） |
| `--verbose` | 显示详细日志 |

### 高级选项

| 选项 | 说明 |
|------|------|
| `--interactive` | 启动交互式配置向导 |
| `--incremental` | 启用增量分析模式 |
| `--clear-state` | 清除保存的增量分析状态 |
| `--pdf` | 同时生成 PDF 格式报告 |
| `--summary` | 生成执行摘要单页报告 |

## 使用示例

### 示例 1：基本分析

```bash
mr CPD -i ./data
```

使用默认参数分析 `./data` 目录下的所有文档。

### 示例 2：自定义阈值

```bash
mr CPD -i ./data -t 0.75
```

使用较低的相似度阈值（0.75），会检测出更多相似文档对。

### 示例 3：指定输入输出目录

```bash
mr CPD -i ./medical_records -o ./results
```

### 示例 4：只处理特定格式

```bash
mr CPD -i ./data -f json
```

只处理 JSON 格式的病历文件。

### 示例 5：并行处理

```bash
mr CPD -i ./data -p 8
```

使用 8 个并行线程处理文档（适合多核 CPU）。

### 示例 6：使用配置文件

首先创建配置文件 `config.json`：

```json
{
  "inputDir": "./data",
  "outputDir": "./output",
  "threshold": 0.85,
  "format": "all",
  "parallel": 4
}
```

然后运行：

```bash
mr CPD -c config.json
```

### 示例 7：增量分析

```bash
mr CPD -i ./data --incremental
```

只分析新增或修改的文档，提升大规模数据处理效率。

### 示例 8：生成 PDF 报告

```bash
mr CPD -i ./data --pdf
```

在 HTML 报告基础上额外生成 PDF 文件。

### 示例 9：生成执行摘要

```bash
mr CPD -i ./data --summary
```

生成精简的单页摘要报告，适合快速浏览和会议汇报。

### 示例 10：交互模式

```bash
mr CPD --interactive
```

通过问答方式逐步配置分析参数。

## 输入数据格式

### JSON 格式

```json
{
  "id": "cardiology_001",
  "dept": "心内科",
  "timestamp": "2024-01-15T10:30:00Z",
  "content": "患者男性，58岁，因胸闷、胸痛3天入院..."
}
```

### CSV 格式

```csv
id,dept,timestamp,content
cardiology_001,心内科,2024-01-15T10:30:00Z,患者男性，58岁，因胸闷、胸痛3天入院...
cardiology_002,心内科,2024-01-16T09:00:00Z,患者女性，62岁，因头晕乏力1周入院...
```

### TXT 格式

每行一个文档，格式为：`ID|科室|时间戳|内容`

```
cardiology_001|心内科|2024-01-15T10:30:00Z|患者男性，58岁，因胸闷、胸痛3天入院...
cardiology_002|心内科|2024-01-16T09:00:00Z|患者女性，62岁，因头晕乏力1周入院...
```

## 输出文件说明

### report.html

综合分析报告，包含：

- 统计摘要（文档总数、相似对数等）
- 冰冻错误网可视化（力导向图）
- 传播时间线
- 科室传播热力图
- 传播源头追溯
- 复制片段定位
- 相似文档对明细表

### analysis_results.csv

包含以下工作表：

- Similar_Pairs：相似文档对明细
- Propagation_Chains：传播链数据
- Network_Stats：网络统计指标

### executive-summary.html

执行摘要单页，包含：

- 关键指标卡片
- Top 传播链
- 高风险文档
- 科室统计

### report.pdf

PDF 格式的综合报告（需要安装 puppeteer）。

## 相似度阈值选择指南

| 阈值范围 | 适用场景 |
|----------|----------|
| 0.95-1.0 | 精确匹配，检测完全相同的文档 |
| 0.85-0.95 | 标准设置，平衡灵敏度和准确性 |
| 0.75-0.85 | 宽松设置，检测更多相似文档 |
| 0.60-0.75 | 非常宽松，可能包含较多误报 |

建议从默认值 0.85 开始，根据实际结果调整。

## 退出码

| 退出码 | 说明 |
|--------|------|
| 0 | 分析成功完成 |
| 1 | 分析失败（错误原因会显示在错误信息中） |