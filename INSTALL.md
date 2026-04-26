# 安装指南

## 环境要求

- **Node.js**: 16.0.0 或更高版本
- **npm**: 8.0.0 或更高版本（通常随 Node.js 一起安装）

## Windows 环境

### 使用 npm 安装（推荐）

```bash
# 克隆或下载项目后，进入项目目录
cd medical-record-copy-propagation-detector

# 安装依赖
npm install
```

### 验证安装

```bash
# 检查 Node.js 版本
node --version

# 检查 npm 版本
npm --version

# 验证 CLI 可用性
npm start -- --help
```

## macOS / Linux 环境

```bash
# 克隆或下载项目后，进入项目目录
cd medical-record-copy-propagation-detector

# 安装依赖
npm install

# 验证 CLI 可用性
npm start -- --help
```

## 依赖说明

### 核心依赖

| 依赖 | 版本 | 说明 |
|------|------|------|
| commander | ^10.0.0 | CLI 参数解析 |
| natural | ^6.0.0 | 自然语言处理（SimHash） |
| nodejieba | ^2.6.0 | 中文分词 |
| echarts | ^5.4.0 | 数据可视化 |

### 开发依赖

| 依赖 | 版本 | 说明 |
|------|------|------|
| typescript | ^5.0.0 | TypeScript 编译器 |
| @types/node | ^20.0.0 | Node.js 类型定义 |
| jest | ^29.0.0 | 单元测试框架 |

## 可选依赖

### PDF 导出功能

如需启用 PDF 导出功能，需要安装 Puppeteer：

```bash
npm install puppeteer
```

注意：Puppeteer 会下载 Chromium，约占用 150MB 磁盘空间。

## 目录结构

安装完成后，项目目录结构如下：

```
medical-record-copy-propagation-detector/
├── node_modules/          # npm 依赖包
├── src/                   # TypeScript 源代码
├── dist/                  # 编译输出目录（构建后生成）
├── data/                  # 测试数据目录
├── output/                # 分析结果输出目录
├── package.json           # 项目配置
├── package-lock.json      # 依赖锁定文件
├── tsconfig.json          # TypeScript 配置
└── README.md              # 项目说明
```

## 常见问题

### 问题：nodejieba 安装失败

**原因**：nodejieba 是原生模块，需要编译。

**解决方案**：

1. Windows 用户需要安装 Visual Studio Build Tools：
   ```
   https://visualstudio.microsoft.com/downloads/
   ```

2. 或者使用管理员权限的 PowerShell：
   ```powershell
   Set-ExecutionPolicy -ExecutionPolicy RemoteSigned -Scope CurrentUser
   npm install --global windows-build-tools
   npm install
   ```

### 问题：Permission denied

**原因**：Linux/macOS 下可能没有写入权限。

**解决方案**：
```bash
sudo npm install
```

### 问题：npm install 非常慢

**解决方案**：使用淘宝镜像
```bash
npm install --registry=https://registry.npmmirror.com
```

## 下一步

- 查看 [USAGE.md](USAGE.md) 了解详细使用方法
- 查看 [EXAMPLES.md](EXAMPLES.md) 查看使用示例
- 查看 [TROUBLESHOOTING.md](TROUBLESHOOTING.md) 解决常见问题