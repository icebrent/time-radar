# Time Radar

Time Radar 用日、周两种时间轴展示未来一年内的事件。你可以查看距离一件事还有多久、它会持续几天，也可以把手动添加的事件和 Google Calendar 日程放在一起看。

手动记录无需账号或服务器。日历同步需要[同源 ICS 代理](#部署与-ics-代理)。事件和订阅设置保存在当前浏览器，更换设备前请先[导出备份](#数据存储隐私与迁移)。

## 安装与运行

使用 Node.js 24.x 和 npm 11.x，在仓库根目录执行以下命令。

```bash
npm ci
npm run dev
```

打开终端显示的地址，添加一个手动事件并切换日、周视图。普通 Vite 开发服务器不提供日历代理。

### 构建与验证

```bash
npm test
npm run typecheck
npm run build
```

`npm run build` 会先执行与 `npm run typecheck` 相同的 TypeScript 严格检查，再生成 `dist/`。

## 技术架构

- `src/pages/`：雷达与设置页面。
- `src/components/`：布局、时间轴、快速添加、表单和反馈组件。
- `src/domain/`：手动事件校验与创建规则。
- `src/hooks/`：应用数据 Provider、CRUD 与同步编排。
- `src/services/`：版本化本地存储、迁移、导入和导出。
- `src/integrations/`：Google Calendar ICS 客户端集成。
- `api/`：独立的 Vercel ICS 服务端代理。

时间轴和事件模型由本项目独立维护，开发与构建不依赖其他 Radar 项目。

## 设置页布局

设置页遵循 `common-spec/radar-series/RADAR_SERIES.md` 的 Garden Radar 宽度参考：居中，最大外宽 `700px`，包含页面左右 padding（`border-box`），可用空间不足时自动收缩。

| 场景（安全区为 0） | 页面外宽 | 左右 padding | 卡片外宽 |
| --- | ---: | ---: | ---: |
| 宽屏桌面 | 700px | 各 32px | 636px |
| 390px 手机 | 390px | 各 16px | 358px |
| 320px 手机 | 320px | 各 13px | 294px |

视口至少 `700px` 时启用桌面导航栏，设置页可用空间扣除 `92px` rail 与左侧安全区；例如 `700px` 窗口下页面外宽为 `608px`、卡片外宽为 `544px`。手机宽度不超过 `340px` 时使用 `13px` padding，其余手机为 `16px`。左右安全区大于对应 padding 时使用安全区值；卡片内部仍需扣除自己的边框与 padding。

## 标题字体

界面保持简体中文；ICS 和手动事件标题统一按日文显示，使用 `lang="ja"` 和日文字体栈，覆盖首页列表、时间轴提示、设置列表、标题输入框及删除确认中的事件名称。标题不做语言识别或翻译，原始数据保持不变。

优先使用设备上已有的 Noto Sans JP、Hiragino Sans、Yu Gothic 或 Meiryo，不额外下载网页字体；实际字体取决于设备可用字体。偶尔输入的中文标题也会采用日文字形。

## 网站图标

`public/time-radar.svg` 是现有时钟图标的设计源文件。`public/favicon.png`（192×192）和 `public/favicon.ico`（包含 16×16、32×32、48×48）由该 SVG 生成；修改图标设计时应同步重新生成这两个文件。

favicon 统一在 `index.html` 中声明，使用固定公开路径 `/favicon.png` 和 `/favicon.ico`，由 Vite 原样复制到 `dist/`。这些格式用于提高浏览器和图标抓取工具的兼容性，不保证 Vercel 控制台 Project Avatar 自动更新。

## 数据存储、隐私与迁移

数据保存在当前浏览器的 `localStorage` 中，当前键为 `time-radar:data:v1`。首次加载会自动迁移旧键：

- `timeflow-manual-events`
- `timeflow-google-events`
- `timeflow-ics-url`

设置页提供迁移码、备份文件导出与导入，以及清空全部本地数据。

点击“导出备份”会同时下载 `.json.gz` 文件并显示迁移码；恢复区域支持粘贴迁移码后“检查并恢复”，或直接选择备份文件。

- 按 `common-spec/backup/BACKUP_FORMAT_V1.md` 使用 `B1T.<payload>`：标准 JSON 封装 → UTF-8 → Gzip → 无填充 Base64URL。
- 封装包含 `format: AULOS_BACKUP`、`version: 1`、`app: time-radar`、`schemaVersion: 1`、UTC `exportedAt` 和完整业务 `data`（ICS 设置、手动事件、日历快照）。
- 备份文件为同一封装的 Gzip 二进制，扩展名 `.json.gz`。导入按内容识别 Gzip 文件或保存迁移码的文本文件。
- 只接受当前 B1 / schemaVersion 1 备份；不兼容旧原始 JSON 或其他应用备份。本地旧键迁移逻辑与备份协议独立。
- 优先使用原生 CompressionStream / DecompressionStream；缺少 API 时使用 fflate 后备。两条路径均验证 CRC32 和原始长度。
- 迁移码最多 7,000,000 字符，解压 JSON 最多 5 MiB；文件读取和流式解压期间执行容量限制。
- 备份没有加密，可能含私人日历地址，请勿公开分享。

导入会先读取并验证封装和业务数据，展示备份时间、事件数量与 ICS 设置摘要，再通过 Dialog 确认覆盖。所有数据修改均在 `localStorage` 写入成功后更新界面；存储失败会保留原数据和未保存输入，并提供重试提示。读取失败或当前数据损坏时不会自动覆盖原始内容，需要在设置中显式导入备份恢复或确认清空。

首页区分首次使用、空数据和同步失败；尚未完成同步或同步失败时，已有日历快照会明确标注为未确认最新状态。相同 ICS 地址可以重新加载，切换地址时不会沿用其他日历的快照。

Dialog 和快速添加 Sheet 支持键盘焦点约束、取消及焦点恢复。Sheet 会随可见视口高度调整以适应手机键盘；Toast 在悬停、键盘聚焦或页面隐藏时暂停自动关闭计时。浮层进入与退出动画遵守 reduced-motion 设置。

`npm test` 包含领域特征测试及 React/jsdom 工作流回归测试，覆盖存储失败、导入确认、同步重试、过期请求隔离、嵌套浮层焦点和 Toast 计时。

## 部署与 ICS 代理

手动事件和时间轴可以使用静态构建产物。若要同步日历，部署时还需提供仓库 `api/` 下的同源代理。仅发布 `dist/` 不包含该服务。

前端向同源 `POST /api/ics` 发送 JSON 请求体，字段 `url` 保存订阅地址。旧版 GET 请求会返回 405，更新时请一起部署前端和代理，并刷新已打开的页面。运行 `npm test -- tests/ics.test.js` 可用模拟响应单独检查代理。

- 代理仅接受 HTTPS 的 `calendar.google.com` 地址，不允许嵌入账号、密码或自定义端口。最多跟随 3 次重定向，每次重新校验目标。上游请求超时为 10 秒，响应上限为 2 MiB。
- 订阅地址可用于读取私人日程。请求路径不含该地址，代理不回传上游错误详情，响应禁止缓存。代理仍能读取地址和日历内容，请只使用可信部署，不要记录请求体和响应正文。
- 旧版查询参数可能已进入访问日志。升级不会删除旧日志。若地址曾泄露，请在 Google Calendar 中重置私人地址，再更新本机设置和备份。

雷达按设备本地日期展示事件占用的自然日。跨日定时事件在当天零点之后结束时，时间轴包含结束当天。零点结束的跨日定时事件和全天事件均以排他结束日的前一天作为最后一天。已有日历快照会在下次成功同步后更新。

普通 `vite` 开发服务器不模拟 Vercel Functions；需要本地验证真实 ICS 同步时请使用 Vercel 的本地开发环境，或创建 Preview Deployment。其他本地页面和手动事件功能可直接使用 `npm run dev`。

## 许可证

本项目原创代码采用 [MIT License](LICENSE)。图标组件使用 [Lucide](public/lucide-license.txt)，其他第三方依赖沿用各自的许可。用户日历内容不属于项目授权范围。
