# 使用示例与案例

## 案例 1：心内科模板病历扩散检测

### 背景

某三甲医院心内科主任怀疑存在模板病历过度使用问题，导致多位患者的病历高度相似。信息科收到需求，需要检测病历复制传播情况。

### 数据准备

收集心内科近 3 个月的出院病历：

```
data/
├── cardiology_001.json
├── cardiology_002.json
├── cardiology_003.json
└── ...
```

示例数据格式：

```json
{
  "id": "cardiology_20240115_001",
  "dept": "心内科",
  "timestamp": "2024-01-15T10:30:00Z",
  "content": "患者男性，58岁，因胸闷、胸痛3天入院。查体：神志清，步入病房...（后同病历正文）"
}
```

### 分析命令

```bash
mr CPD -i ./data/cardiology -o ./output/cardiology_report -t 0.85
```

### 预期输出

```
==========================================
  病历复制传播轨迹检测系统
  Medical Record Copy Propagation Detector
==========================================

当前配置:
  输入目录: ./data/cardiology
  输出目录: ./output/cardiology_report
  相似度阈值: 0.85
  输入格式: all
  并行度: 4

[█░░░░░] 步骤 1/5: 加载文档
  ✓ 已加载 120 份文档

[███░░░░] 步骤 2/5: 计算SimHash指纹
  ✓ 已计算 120 个指纹

[█████░░░] 步骤 3/5: 匹配相似文档对
  ✓ 发现 8 对相似文档

[███████░░] 步骤 4/5: 构建传播链和冰冻错误网
  ✓ 识别出 3 个传播群簇

[█████████] 步骤 5/5: 生成HTML和CSV报告
  ✓ HTML报告: ./output/cardiology_report/report.html
  ✓ CSV报告: ./output/cardiology_report/analysis_results.csv

==========================================
  分析完成！
==========================================
  文档总数: 120
  相似对数: 8
  输出目录: ./output/cardiology_report
==========================================
```

### 报告解读

打开 `report.html` 后，可以：

1. **查看冰冻错误网**：红色高亮节点为传播源头（模板病历）
2. **点击传播链**：追溯错误传播路径
3. **查看热力图**：了解科室内部的复制模式

---

## 案例 2：跨科室病历异常检测

### 背景

医务科希望检测是否存在跨科室的病历复制行为，例如将 A 科室的病历复制到 B 科室。

### 数据准备

```bash
data/
├── 内科/
│   ├── internal_001.json
│   └── ...
├── 外科/
│   ├── surgery_001.json
│   └── ...
└── 妇科/
    ├── gyne_001.json
    └── ...
```

### 分析命令

```bash
mr CPD -i ./data -o ./output/cross_dept --threshold 0.90
```

使用较高阈值 (0.90) 可以过滤掉正常相似的病历，聚焦于高度相似的异常复制。

### 热力图解读

科室传播热力图会显示：

- 行：源科室
- 列：目标科室
- 颜色深浅：传播强度

如果发现非业务相关科室之间存在高传播（如「内科→外科」），可能存在异常复制。

---

## 案例 3：增量分析

### 背景

医院每天产生大量新病历，需要定期检测，但不希望每次都重新分析全部历史数据。

### 首次全量分析

```bash
mr CPD -i ./data/daily_records -o ./output/weekly_report
```

### 增量分析（第二天）

假设新增了 5 份病历到 `./data/daily_records`：

```bash
mr CPD -i ./data/daily_records -o ./output/weekly_report --incremental
```

系统会：
1. 检测新增/修改的文档
2. 只计算新增文档的指纹
3. 增量更新相似度矩阵
4. 生成完整报告（包含历史数据）

### 增量分析输出

```
==========================================
  增量分析模式
==========================================

  文档总数: 405
  新增文档: 5
  修改文档: 0
  删除文档: 0
  相似对数: 12
  处理时间: 234ms
```

---

## 案例 4：生成执行摘要

### 背景

科室主任在晨会汇报时需要快速了解上周病历复制情况摘要。

### 命令

```bash
mr CPD -i ./data/weekly -o ./output --summary
```

### 摘要内容

生成的 `executive-summary.html` 包含：

- **关键指标卡片**：
  - 病历总数
  - 相似对数
  - 传播群簇数
  - 高风险文档数

- **Top 5 传播链**：最长的错误传播路径

- **高风险文档**：被复制次数最多的模板病历

- **科室分布**：各科室的病历数量和相似度分布

---

## 案例 5：使用配置文件

### 场景

某医院信息科需要定期运行相同配置的分析任务，希望将配置固化。

### 创建配置文件

`monthly_report_config.json`：

```json
{
  "inputDir": "/data/monthly/2024_01",
  "outputDir": "/reports/2024_01",
  "threshold": 0.85,
  "format": "json",
  "parallel": 8,
  "verbose": true
}
```

### 运行

```bash
mr CPD -c ./monthly_report_config.json
```

### 批量运行

可以结合脚本批量处理多个月份：

```bash
for month in 01 02 03; do
  mr CPD -i ./data/2024_$month -o ./reports/2024_$month -t 0.85
done
```

---

## 案例 6：排查病历复制源头

### 场景

质控办发现某份病历存在问题，希望追溯其传播路径。

### 命令

```bash
mr CPD -i ./data -o ./output --threshold 0.85
```

### 报告分析

1. 在 HTML 报告中搜索目标病历 ID
2. 查看该节点的「传播源头追溯」信息
3. 确认是否为模板病历（源头节点）

如果需要进一步分析特定文档对：

```bash
mr CPD -i ./data -o ./output --threshold 0.95
```

使用高阈值找出完全相同的文档。

---

## 案例 7：信息科日常巡检

### 场景

信息科每周对全院病历进行例行检查。

### 自动化脚本

`weekly_check.sh`：

```bash
#!/bin/bash

DATE=$(date +%Y%m%d)
OUTPUT_DIR="./reports/weekly/${DATE}"

echo "开始周巡检: ${DATE}"

mr CPD \
  -i /data/medical_records \
  -o "${OUTPUT_DIR}" \
  -t 0.85 \
  -p 16 \
  --summary

if [ $? -eq 0 ]; then
  echo "巡检完成，报告: ${OUTPUT_DIR}/executive-summary.html"
else
  echo "巡检失败，请检查日志"
  exit 1
fi
```

### Cron 定时任务

```bash
# 每周一早上 8 点运行
0 8 * * 1 /path/to/weekly_check.sh
```

---

## 案例 8：并发大规模数据处理

### 场景

需要对 1000+ 份病历进行快速分析。

### 命令

```bash
mr CPD -i ./data/large_batch -o ./output -p 32 --verbose
```

### 性能说明

- 文档数 < 200：串行处理
- 文档数 > 200：自动启用并行模式
- 并行度建议：CPU 核心数的 2 倍

### 进度监控

使用 `--verbose` 可以看到详细进度：

```
  ℹ 使用并行模式（并行度: 32）
  ℹ 已处理 500/1000 对...
  ℹ 已处理 1000/1000 对...
```

---

## 案例 9：检测复制片段

### 场景

发现两份病历高度相似，需要定位具体哪些段落被复制。

### 命令

```bash
mr CPD -i ./data -o ./output --threshold 0.90
```

### 报告分析

在 HTML 报告中查看「复制片段定位」章节：

- 黄色高亮：复制的段落
- 绿色：独有内容
- 显示复制率百分比

---

## 案例 10：特殊字符处理

### 背景

某些历史病历可能包含特殊字符或编码问题。

### 系统自动处理

系统会自动处理以下情况：

- **BOM 标记**：自动移除
- **控制字符**：自动清理
- **编码错误**：自动尝试多种编码

### 手动验证

如需验证处理结果：

```bash
mr CPD -i ./data -o ./output --verbose 2>&1 | grep -i warning
```