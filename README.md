# 弈学 · 中国象棋

纯前端的中国象棋单页应用：与 AI 对弈、学习讲解、盘中推演。无需后端，构建产物即静态站点。

![桌面端](docs/screenshots/desktop.png)
![移动端](docs/screenshots/mobile.png)

## 功能

- **完整规则**：蹩马腿、塞象眼、炮架、飞将、将死/困毙、三次重复、长将判负（用 Perft 44/1920/79666/3290240 校验，见下文）。
- **人机对弈**：5 档难度（入门/简单/普通/困难/大师）。低难度会在根节点前 topK 个候选着法上按 softmax 温度采样（入门温度最高，困难/大师温度为 0 即总走最优着法），单步时间上限优先于深度上限。
- **学习模式**：
  - 局面评分条与文字结论；
  - 「提示」给出最佳着法（棋盘箭头）与中文理由（吃子/将军/威胁/避让/位置改善）；
  - 教练每步点评（妙手/好棋/一般/疑问手/漏着），记录列表带评级圆点，终局汇总复盘；
  - 教练推荐着法用琥珀色标注在棋盘上。
- **盘中推演**：任意局面进入，双方自由试走、多分支、可回退；可「回到对局」或「采用变化」。
- **悔棋**：对局中撤销「你 + AI」两步，推演中单步回退。
- **其他**：中文/坐标记谱切换、棋谱复制、自动存档与刷新恢复、深浅主题、合成音效、移动端布局。

## 环境要求

- Node.js `^20.19.0 || >=22.12.0`（Vite 8 的最低要求；CI 使用 Node 22）
- pnpm 11（仓库声明 `packageManager: pnpm@11.22.0`）

## 快速开始

```bash
pnpm install
pnpm dev         # 开发服务器
pnpm typecheck   # vue-tsc 类型检查（不产出文件）
pnpm test        # Vitest 单元测试
pnpm build       # 类型检查 + 生产构建
pnpm lint        # ESLint（flat config）
pnpm format      # Prettier 格式化
```

## 支持的浏览器

构建目标为 Vite 8 默认的 `baseline-widely-available`：Chrome/Edge 111+、Firefox 114+、Safari/iOS 16.4+。
引擎运行在 module Web Worker 中，需要浏览器支持 ES module worker（上述版本均支持）。

## 存档与设置

数据只保存在浏览器 localStorage，不会上传：

- `yixue.game.v1`：对局树、当前局面、难度、模式等（`version: 1`，版本不匹配时忽略旧存档）
- `yixue.settings.v1`：界面设置（主题、音效、教学模式、记谱方式）

清空站点数据即可恢复初始状态。

## 引擎 Worker 协议与优先级

主线程 `EngineClient`（`src/workers/engineClient.ts`）与引擎 Worker（`src/workers/engine.worker.ts`）通过 postMessage 通信：

- 请求：`{ type: "search", requestId, position, config }`
- 响应：`{ type: "info" | "result" | "error", requestId, result | message }`

任务优先级：`3` AI 走子、`2` 提示、`1` 教练点评、`0` 评估条；高优先级先执行，同优先级 FIFO。
同一时刻只运行一个搜索：运行中的搜索不会被打断，被取消或已过期（requestId 不匹配）的结果会被丢弃；
教练/评估类结果有缓存（最多 200 条）。

## Perft 校验

`tests/perft.spec.ts` 从初始局面统计每个深度的合法走法序列（叶子节点）数量：

| 深度 | 节点数    |
| ---- | --------- |
| 1    | 44        |
| 2    | 1,920     |
| 3    | 79,666    |
| 4    | 3,290,240 |

这些数字是走法生成与规则实现的基准：任何规则改动都必须让它们保持不变。

## 部署

构建产物是纯静态文件（`dist/`），无后端依赖，以下平台都可直接部署：

### Vercel

导入仓库即可；`vercel.json` 已声明 Vite 框架、构建命令与输出目录（`pnpm build` → `dist`）。

### Cloudflare Pages

连接仓库后设置：构建命令 `pnpm build`，输出目录 `dist`。也可以本地构建后运行
`pnpm deploy:cf`（即 `wrangler pages deploy dist`，需先 `pnpm dlx wrangler login` 或设置
`CLOUDFLARE_API_TOKEN`）；`wrangler.toml` 已声明项目名与输出目录。

### GitHub Pages

推送到 `main` 后由 `.github/workflows/deploy-pages.yml` 自动构建并发布；首次使用需在仓库
Settings → Pages → Source 选择 “GitHub Actions”。

`.github/workflows/ci.yml` 在 Pull Request 以及非 `main` 分支的 push 上运行
typecheck、test 与 build。

资源使用相对路径（`base: "./"`），所以同一份构建在域名根路径和 GitHub Pages 的子路径
`/<repo>/` 下都能正常加载。

## 项目结构

```
src/
  core/        纯 TS 核心：局面、着法、规则、记谱、评估、搜索、理由生成、Worker 协议
  workers/     引擎 Web Worker 与主线程调度客户端（优先级队列）
  stores/      棋树状态（对局 + 推演）、悔棋、持久化
  components/  棋盘、面板、对话框与 shadcn-vue UI 组件
  composables/ 引擎桥接、音效
  lib/         工具函数（cn、评级）
tests/         Vitest 单元测试（规则、Perft、记谱、搜索、棋树、调度、棋盘）
docs/          界面截图
```

## AI 设计

Negamax + Alpha-Beta + 迭代加深，置换表（Zobrist）、MVV-LVA/杀手/历史着法排序、静态搜索与时间控制。评估包含子力、位置表、过河兵、机动性与将安全。搜索会把真实对局历史注入重复检测，并按规则处理长将（将军方判负）。
