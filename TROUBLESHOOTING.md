# 故障排查指南

## 常见问题

### 1. 安装失败

#### 问题：npm install 报错 `nodejieba` 编译失败

**错误信息**：
```
gyp ERR! configure error
gyp ERR! stack Error: Not found to use
```

**解决方案**：

1. Windows 用户安装 Visual Studio Build Tools：
   ```
   https://visualstudio.microsoft.com/downloads/
   # 下载 "Build Tools for Visual Studio 2022"
   ```

2. 或者使用 npm 安装 windows-build-tools：
   ```bash
   npm install --global windows-build-tools
   npm install
   ```

3. 备选方案：使用已编译的 nodejieba 版本
   ```bash
   npm install nodejieba --build-from-source=false
   ```

---

### 2. 运行报错

#### 问题：运行时报错 `Cannot find module 'xxx'`

**解决方案**：

1. 确保已运行 `npm install`
2. 确保在项目根目录运行命令
3. 检查 node_modules 是否完整：
   ```bash
   rm -rf node_modules package-lock.json
   npm install
   ```

---

#### 问题：运行时报错 `EACCES: permission denied`

**错误信息**：
```
Error: EACCES: permission denied
```

**解决方案**：

Linux/macOS 下可能需要修复 npm 权限：

```bash
# 方法 1：使用 sudo（不推荐）
sudo npm install

# 方法 2：配置 npm 权限
mkdir ~/.npm-global
npm config set prefix '~/.npm-global'
echo 'export PATH=~/.npm-global/bin:$PATH' >> ~/.bashrc
source ~/.bashrc
npm install
```

---

### 3. 分析结果异常

#### 问题：未检测到任何相似文档对

**可能原因**：

1. 相似度阈值设置过高
2. 文档数量太少
3. 文档内容确实不相似

**解决方案**：

1. 降低阈值重试：
   ```bash
   mr CPD -i ./data -t 0.75
   ```

2. 确认文档格式正确：
   ```bash
   mr CPD -i ./data --verbose
   ```

3. 检查文档内容是否为有效文本

---

#### 问题：检测到的相似对过多

**可能原因**：

相似度阈值设置过低。

**解决方案**：

提高阈值：
```bash
mr CPD -i ./data -t 0.95
```

---

#### 问题：报告为空或不完整

**可能原因**：

1. 文档加载失败
2. 输出目录无写入权限

**解决方案**：

1. 检查输入目录是否存在且有内容：
   ```bash
   ls -la ./data
   ```

2. 检查输出目录权限：
   ```bash
   mkdir -p ./output
   chmod 755 ./output
   ```

3. 使用绝对路径：
   ```bash
   mr CPD -i /full/path/to/data -o /full/path/to/output
   ```

---

### 4. 性能问题

#### 问题：处理大量文档（1000+）非常慢

**解决方案**：

1. 启用并行处理：
   ```bash
   mr CPD -i ./data -p 16
   ```

2. 使用增量分析：
   ```bash
   mr CPD -i ./data --incremental
   ```

3. 确保有足够的内存

---

#### 问题：内存占用过高

**可能原因**：

文档过大或数量过多。

**解决方案**：

1. 分批处理数据：
   ```bash
   # 分别处理
   mr CPD -i ./data/batch1 -o ./output/batch1
   mr CPD -i ./data/batch2 -o ./output/batch2
   ```

2. 使用流式读取（系统自动启用）

---

### 5. 编码问题

#### 问题：中文显示乱码

**可能原因**：

文件编码不是 UTF-8。

**解决方案**：

1. 转换文件编码：
   ```bash
   # Linux/macOS
   find ./data -name "*.txt" -exec iconv -f GBK -t UTF-8 {} -o {} \;

   # Windows PowerShell
   Get-ChildItem ./data -Filter *.txt | ForEach-Object {
     $content = Get-Content $_.FullName -Raw -Encoding Default
     Set-Content $_.FullName -Value $content -Encoding UTF8
   }
   ```

2. 系统会自动尝试多种编码（UTF-8 → Latin1 → ASCII → UTF16LE）

---

#### 问题：BOM 字符导致问题

**说明**：

BOM (Byte Order Mark) 是 UTF-8 文件开头的特殊字符。

**解决方案**：

系统会自动移除 BOM。如需手动处理：

```bash
# 移除所有文件的 BOM
find ./data -name "*.json" -exec sed -i '1s/^\xEF\xBB\xBF//' {} \;
```

---

### 6. PDF 导出问题

#### 问题：PDF 导出失败

**错误信息**：
```
PDF生成失败: Error: Failed to launch Chrome!
```

**解决方案**：

1. 安装 Puppeteer 依赖：
   ```bash
   npm install puppeteer
   ```

2. 如 Puppeteer 无法工作，使用 HTML 报告替代：
   ```bash
   # HTML 报告可以直接在浏览器打印为 PDF
   ```

3. 或者使用外部工具转换：
   ```bash
   # wkhtmltopdf（需要单独安装）
   wkhtmltopdf report.html report.pdf
   ```

---

### 7. CLI 使用问题

#### 问题：命令不存在

**错误信息**：
```
command not found: mr
```

**解决方案**：

1. 使用 npm 脚本：
   ```bash
   npm start -- -i ./data
   ```

2. 或使用 npx：
   ```bash
   npx mr-cpd -i ./data
   ```

3. 全局安装（如需要）：
   ```bash
   npm link
   # 然后可以直接使用 mr CPD 命令
   ```

---

#### 问题：参数格式错误

**错误信息**：
```
[错误] 相似度阈值必须在 0 到 1 之间
```

**解决方案**：

确保阈值参数是 0-1 之间的小数：

```bash
# 正确
mr CPD -i ./data -t 0.85

# 错误
mr CPD -i ./data -t 85      # 错误：超过 1
mr CPD -i ./data -t 0.85.5  # 错误：格式不对
```

---

### 8. 数据格式问题

#### 问题：JSON 文件解析失败

**可能原因**：

JSON 格式不正确。

**解决方案**：

验证 JSON 格式：

```bash
# Linux/macOS
cat file.json | python3 -m json.tool > /dev/null && echo "Valid JSON"

# Node.js
node -e "JSON.parse(require('fs').readFileSync('file.json'))"
```

常见错误：

1. 多余逗号：
   ```json
   // 错误
   {"id": "001",}

   // 正确
   {"id": "001"}
   ```

2. 单引号而非双引号：
   ```json
   // 错误
   {'id': '001'}

   // 正确
   {"id": "001"}
   ```

---

#### 问题：CSV 文件解析失败

**可能原因**：

1. CSV 列数不一致
2. 缺少表头
3. 特殊字符未转义

**解决方案**：

确保 CSV 格式：
- 第一行必须是表头
- 每行列数必须一致
- 内容中的逗号需要用引号包裹

---

### 9. 增量分析问题

#### 问题：增量分析结果不正确

**可能原因**：

1. 之前未运行过全量分析
2. 状态文件被删除或损坏

**解决方案**：

清除状态重新分析：

```bash
mr CPD -i ./data -o ./output --clear-state
mr CPD -i ./data -o ./output --incremental
```

---

### 10. 其他问题

#### 问题：程序无响应

**解决方案**：

1. 按 Ctrl+C 终止
2. 检查是否陷入死循环
3. 增加 verbose 日志排查

---

#### 问题：如何获取更详细的日志？

**解决方案**：

```bash
mr CPD -i ./data -o ./output --verbose
```

---

## 错误代码说明

| 错误代码 | 说明 |
|----------|------|
| `FILE_NOT_FOUND` | 文件不存在 |
| `EMPTY_FILE` | 空文件 |
| `INVALID_JSON` | JSON 格式错误 |
| `INVALID_CSV` | CSV 格式错误 |
| `LARGE_FILE` | 文件过大 |
| `ENCODING_ERROR` | 编码错误 |
| `UNREADABLE_FILE` | 文件无法读取 |

---

## 获取帮助

如果以上指南无法解决您的问题：

1. 查看详细错误日志：
   ```bash
   mr CPD -i ./data -o ./output --verbose 2>&1 | tee debug.log
   ```

2. 检查系统环境：
   ```bash
   node --version
   npm --version
   ```

3. 确认依赖安装：
   ```bash
   npm ls
   ```