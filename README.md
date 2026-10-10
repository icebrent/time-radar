# Time Radar

一个本地优先的时间事件雷达。它把未来一年内的手动事件与 Google Calendar ICS 事件映射为“等待时间”和“持续时间”，并提供日、周两种时间轴视图。

## 本地运行

```bash
npm install
npm run dev
```

运行特征测试、TypeScript 严格检查和生产构建：

```bash
npm test
npm run typecheck
npm run build
```

项目使用 Node.js 24.x 和 npm 11.x。`npm run build` 会先执行与 `npm run typecheck` 相同的 TypeScript 严格检查，再生成 `dist/`。

## 架构

- `src/pages/`：雷达与设置页面。
- `src/components/`：布局、时间轴、快速添加、表单和反馈组件。
- `src/domain/`：手动事件校验与创建规则。
- `src/hooks/`：应用数据 Provider、CRUD 与同步编排。
- `src/services/`：版本化本地存储、迁移、导入和导出。
- `src/integrations/`：Google Calendar ICS 客户端集成。
- `api/`：独立的 Vercel ICS 服务端代理。

页面外壳、数据 Provider、UI 组件与存储边界和 Item Radar 使用相同的分层方式；时间轴和事件模型仍由 Time Radar 自己维护。

## 网站图标

`public/time-radar.svg` 是现有时钟图标的设计源文件。`public/favicon.png`（192×192）和 `public/favicon.ico`（包含 16×16、32×32、48×48）由该 SVG 生成；修改图标设计时应同步重新生成这两个文件。

favicon 统一在 `index.html` 中声明，使用固定公开路径 `/favicon.png` 和 `/favicon.ico`，由 Vite 原样复制到 `dist/`。这些格式用于提高浏览器和图标抓取工具的兼容性，不保证 Vercel 控制台 Project Avatar 自动更新。

## 本地数据与迁移

数据保存在当前浏览器的 `localStorage` 中，当前键为 `time-radar:data:v1`。首次加载会自动迁移旧键：

- `timeflow-manual-events`
- `timeflow-google-events`
- `timeflow-ics-url`

设置页可以导出、导入或清空全部本地数据。导入只接受当前 `schemaVersion: 1` 格式。

## ICS 代理

前端通过同源 `/api/ics` 读取日历。代理只接受无凭据、无自定义端口的 HTTPS `calendar.google.com` 地址，并限制重定向、请求时长和响应大小。

普通 `vite` 开发服务器不模拟 Vercel Functions；需要本地验证真实 ICS 同步时请使用 Vercel 的本地开发环境，或创建 Preview Deployment。其他本地页面和手动事件功能可直接使用 `npm run dev`。
