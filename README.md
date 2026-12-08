# 弈学 · 中国象棋

纯前端的中国象棋单页应用：与 AI 对弈、学习讲解、盘中推演。无需后端，构建产物即静态站点。

![桌面端](docs/screenshots/desktop.png)
![移动端](docs/screenshots/mobile.png)

## 功能

- **完整规则**：蹩马腿、塞象眼、炮架、飞将、将死/困毙、三次重复、长将判负（经 Perft 44/1920/79666 校验）。
- **人机对弈**：5 档难度（入门/简单/普通/困难/大师）。低难度以「候选着法 + softmax 温度」拟人化，时间上限为权威约束。
- **学习模式**：
  - 局面评分条与文字结论；
  - 「提示」给出最佳着法（棋盘箭头）与中文理由（吃子/将军/威胁/避让/位置改善）；
  - 教练每步点评（妙手/好棋/一般/疑问手/漏着），记录列表带评级圆点，终局汇总复盘；
  - 教练推荐着法用琥珀色标注在棋盘上。
- **盘中推演**：任意局面进入，双方自由试走、多分支、可回退；可「回到对局」或「采用变化」。
- **悔棋**：对局中撤销「你 + AI」两步，推演中单步回退。
- **其他**：中文/坐标记谱切换、棋谱复制、自动存档与刷新恢复、深浅主题、合成音效、移动端布局。

## 技术栈

Vue 3 · Vite · TypeScript · Tailwind CSS 4 · shadcn-vue (reka-ui) · Pinia · Web Worker AI · Vitest

## 快速开始

```bash
pnpm install
pnpm dev        # 开发服务器
pnpm test       # 单元测试
pnpm build      # 类型检查 + 生产构建
```

## 部署

构建产物是纯静态文件（`dist/`），无后端依赖，以下平台都可直接部署：

### Vercel

导入仓库即可；`vercel.json` 已声明 Vite 框架、构建命令与输出目录（`pnpm build` → `dist`）。

### Cloudflare Pages

连接仓库后设置：构建命令 `pnpm build`，输出目录 `dist`。仓库内的 `wrangler.toml` 也可用于
`pnpm dlx wrangler pages deploy` 手动发布。

### GitHub Pages

推送到 `main` 后由 `.github/workflows/deploy-pages.yml` 自动构建并发布；首次使用需在仓库
Settings → Pages → Source 选择 “GitHub Actions”。

资源使用相对路径（`base: "./"`），所以同一份构建在域名根路径和 GitHub Pages 的子路径
`/<repo>/` 下都能正常加载。

## 项目结构

```
src/
  core/        纯 TS 核心：局面、着法、规则、记谱、评估、搜索、理由生成
  workers/     引擎 Web Worker 与主线程调度客户端
  stores/      棋树状态（对局 + 推演）、悔棋、持久化
  components/  棋盘、面板、对话框与 shadcn-vue UI 组件
  composables/ 引擎桥接、音效
tests/         Vitest 单元测试（规则、Perft、记谱、搜索、棋树、调度、棋盘）
docs/          界面截图
```

## AI 设计

Negamax + Alpha-Beta + 迭代加深，置换表（Zobrist）、MVV-LVA/杀手/历史着法排序、静态搜索与时间控制。评估包含子力、位置表、过河兵、机动性与将安全。搜索会把真实对局历史注入重复检测，并按规则处理长将（将军方判负）。
