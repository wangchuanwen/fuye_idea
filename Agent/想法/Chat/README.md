# DeepSeek Agent 基础架构

一个轻量的 Agent 基础架构（PC Web 优先），包含工作空间、会话、文件浏览、模型供应商与设置等能力。
真实调用模型 API（OpenAI Chat / Responses、Anthropic、Gemini 协议），不返回 mock 回复。

相关文档：

- `proj_md/prd/chat.md`：产品想法与范围
- `proj_md/prd/layout.md`：页面布局说明
- `proj_md/prd/technical.md`：技术选型
- `proj_md/prd/功能介绍.md`：功能概述
- `proj_md/feature.md`：功能清单与平台规划
- `proj_md/record.md`： **未完成功能 / 模拟功能清单（请优先阅读）**

---

## 1. 技术栈

| 层 | 技术 |
| --- | --- |
| 前端 | React 18 + TypeScript + Vite + CSS Modules（`xx.module.css`） |
| 后端 | Python 3.12 + FastAPI + SQLite（标准库 sqlite3） |
| 网络 | httpx（调用厂商模型接口） |
| 包管理 | 前端 npm（本机 E: 盘不支持 pnpm 符号链接，保留 `.npmrc` 兼容配置）；后端 `.venv` |

---

## 2. 目录结构

```
Chat/
├─ fronted/                     # 前端项目（注意目录名为 fronted）
│  ├─ index.html                # 页面入口，默认浅色主题
│  ├─ vite.config.ts            # Vite 配置，/api 代理到 127.0.0.1:8000
│  ├─ tsconfig.json             # TypeScript 配置（strict）
│  ├─ package.json              # 依赖与脚本（dev / build / preview）
│  ├─ .npmrc                    # pnpm/npm 兼容配置
│  └─ src/
│     ├─ main.tsx               # React 入口，挂载 AppProvider 与 App
│     ├─ App.tsx                # 应用骨架：TopBar + 左栏 + RightView + 全局弹框
│     ├─ vite-env.d.ts          # Vite 类型声明（CSS Modules 等）
│     ├─ api/
│     │  ├─ client.ts           # 统一 fetch 封装 + 全部后端接口函数
│     │  ├─ desktop.ts          # 桌面外壳窗口桥（window.quickDesktop）检测与契约
│     │  └─ types.ts            # 前后端共享数据结构的 TS 类型
│     ├─ state/
│     │  └─ AppContext.tsx      # 全局状态：工作区、会话、设置、视图、toast、操作方法
│     ├─ components/
│     │  ├─ RightView.tsx       # 右侧区域：聊天 / 工作台 / 自动化 / 文件区切换
│     │  ├─ SessionView.tsx     # 会话区：标题、轮次、Token、消息列表、输入框
│     │  ├─ common/
│     │  │  ├─ Icon.tsx         # 内置 SVG 图标集合
│     │  │  ├─ Modal.tsx        # 通用弹框（遮罩、滚动锁定、Esc/点击外部关闭）
│     │  │  ├─ Toast.tsx        # 全局 toast 容器
│     │  │  └─ Markdown.tsx     # 轻量 Markdown 渲染（标题/列表/代码/粗体）
│     │  ├─ layout/
│     │  │  ├─ TopBar.tsx       # 顶栏：展开收起、应用菜单、（仅桌面端）窗口按钮
│     │  │  ├─ LeftSidebar.tsx  # 左栏容器（固定区/功能区/工作区/用户区）
│     │  │  ├─ SidebarFixed.tsx # Logo、新会话按钮
│     │  │  ├─ SidebarFunction.tsx # 工作台 / 自动化任务 / 更多
│     │  │  ├─ WorkPanel.tsx    # 工作区列表、搜索、添加工作区（直接选文件夹）、弹框编排
│     │  │  ├─ WorkspaceGroup.tsx # 单个工作区与其会话、右键菜单、悬停信息浮层
│     │  │  └─ UserPanel.tsx    # 用户头像、昵称、设置入口
│     │  ├─ session/
│     │  │  ├─ Composer.tsx     # 消息输入框（右下角模型选择器 + 发送，Enter 发送 / Shift+Enter 换行）
│     │  │  └─ MessageItem.tsx  # 单条消息：时间、Token、轨迹展开
│     │  ├─ files/
│     │  │  ├─ FilesView.tsx    # 文件区容器，加载目录树/预览
│     │  │  ├─ FileTree.tsx     # 递归目录树
│     │  │  └─ FilePreview.tsx  # 文本文件预览
│     │  ├─ workbench/WorkbenchView.tsx # 工作台概览
│     │  ├─ automation/AutomationView.tsx # 自动化任务占位页
│     │  └─ dialogs/
│     │     ├─ AboutDialog.tsx        # 关于弹框
│     │     ├─ UpdateDialog.tsx       # 检查更新/下载进度（演示）
│     │     ├─ SettingsDialog.tsx     # 设置弹框（通用 / 模型）
│     │     ├─ ModelSettingsPanel.tsx # 模型列表、当前模型、验证绿点
│     │     ├─ ProviderCard.tsx       # 提供商卡片（非编辑/编辑态）
│     │     ├─ AddProviderDialog.tsx  # 添加模型供应商（第三方 / 自定义）
│     │     ├─ ModelConfigEditor.tsx  # 模型配置编辑（窗口/输出/输入/推理）
│     │     ├─ ModelSelection.tsx     # 可用模型勾选（搜索、全选、确认）
│     │     ├─ DeleteWorkspaceDialog.tsx # 删除工作区三级确认
│     │     ├─ RenameDialog.tsx       # 重命名通用弹框（支持输入时重名校验）
│     │     └─ ConfirmDialog.tsx      # 通用确认弹框
│     └─ styles/
│        ├─ global.css          # 主题变量、重置样式、滚动条
│        └─ xxx.module.css      # 每个组件自己的样式（避免串扰）
│
├─ backend/                     # 后端项目
│  ├─ requirements.txt          # fastapi / uvicorn / httpx
│  ├─ .venv/                    # Python 虚拟环境（不提交）
│  ├─ data/                     # 运行时数据（不提交）
│  │  └─ app.db                 # SQLite 数据库
│  └─ app/
│     ├─ main.py                # FastAPI 应用、CORS、路由注册、静态页面托管
│     ├─ config.py              # 路径、版本号、更新日志等常量
│     ├─ db.py                  # SQLite 连接、建表、迁移、默认数据
│     ├─ schemas.py             # Pydantic 请求/响应模型
│     ├─ routers/
│     │  ├─ workspaces.py       # 工作区 CRUD、会话列表、在文件夹显示
│     │  ├─ sessions.py         # 会话 CRUD、消息发送（真实模型调用）
│     │  ├─ files.py            # 目录树与文件内容读取
│     │  ├─ settings.py         # 全局设置读写
│     │  ├─ appinfo.py          # 应用信息、检查更新、模拟下载
│     │  └─ providers.py        # 提供商 CRUD、验证、拉取可用模型
│     └─ services/
│        ├─ llm.py              # 各协议模型调用、模型列表与元信息解析
│        └─ providers.py        # 内置提供商目录与协议定义
│
├─ Chat 图片资源                # 第三方模型供应商.png / 模型信息.png 等设计参考
└─ *.md                         # 产品、技术、功能、记录文档
```

---

## 3. 运行方式

### 3.1 环境要求

- Node.js 18+（当前使用 Node 26）
- Python 3.12（当前 3.12.7）
- 可选：厂商 API 密钥（内置提供商可回退到环境变量，如 `DEEPSEEK_API_KEY`）

### 3.2 启动后端

```powershell
cd "E:\Mac\fuye_idea\Agent\想法\Chat\backend"
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
.\.venv\Scripts\python.exe -m uvicorn app.main:app --host 127.0.0.1 --port 8000 --reload
```

- 接口地址：`http://127.0.0.1:8000/api/...`
- 首次启动会自动创建 `data/app.db`、默认工作区、示例文件与内置 DeepSeek 提供商。
- 工作区目录不再放在项目内，而是托管在用户目录：`<用户目录>/Documents/快捷/workspaces`（无 `Documents` 时回退用户主目录），默认工作区文件夹为 `fast-default-workspace`；旧版本 `backend/data/workspaces` 会在启动时自动迁移。
- 默认工作区展示名固定「默认工作区」、文件夹固定 `fast-default-workspace`，由系统首次启动创建，不支持重命名与删除。
- 重命名工作区时输入框下实时红字提示重名，并禁用确定。
- 用户新建的工作区走「名称 ↔ 文件夹」映射：`POST /api/workspaces` 传 `folder`（文件夹名，创建后不变）与 `name`（展示名，缺省等于 folder，可重命名）；重名文件夹/名称返回 409，前端 toast「已存在名为“xxx”的工作区」。
- 「添加工作区」打开**应用内目录浏览器**（对齐 DSH 的 browse 交互：面包屑 + 路径直接输入 + 前缀过滤 + 隐藏项开关 + 新建文件夹），后端只列举目录层级，选中后只把**绝对路径**登记为工作区（不复制、不上传、不扫描、不读文件）：后端做 `realpath` 规范化并校验是目录，写一条记录即可。
- 同一目录重复登记直接复用（不报错、不改标题）；不同目录允许同名标题；新工作区排在默认工作区之后、按登记时间倒序；删除工作区不会删除原目录。
- 重命名与添加规则不同：添加允许同名（唯一性只看路径），重命名不允许重名（输入框下红字 + 禁用确定，后端 409 兜底）。
- 已移除旧的原生「选择文件夹」弹框（PowerShell + `FolderBrowserDialog` / tkinter 兜底）：高 DPI 缩放下那种子进程没有 DPI 感知，会被位图拉伸发虚。
- 主入口固定为应用内目录浏览器；Windows 上页脚另有次要入口「用系统对话框选择」，调用 `POST /api/workspaces/pick-native`：后端在子进程中打开现代 `IFileOpenDialog`，并先声明 per-monitor-v2 DPI 感知（这是清晰度的来源），所以缩放屏上不再发虚。任何失败（501/500/超时）都只提示并留在浏览器面板，主路径不受影响。
- 网络路径（UNC `\\server\share`）**明确不支持**：原生入口与路径输入框都会直接提示「请先映射为本地驱动器（如 Z:）后再添加」，不发起挂起请求（避免 SMB 超时导致的长时间等待）。映射后的盘符会出现在根列表中，可正常添加。
- 鼠标悬停工作区行会展示名称、文件夹目录与文件夹创建时间（`GET /api/workspaces` 返回 `folderCreatedAt`）。
- 可用环境变量 `KUAI_HOME` 覆盖上述应用目录（测试或多实例时使用）。

### 3.3 启动前端

```powershell
cd "E:\Mac\fuye_idea\Agent\想法\Chat\fronted"
npm install
npm run dev
```

- 访问：`http://127.0.0.1:5173`
- Vite 已把 `/api` 代理到后端 8000 端口。
- 若磁盘支持符号链接，也可使用 `pnpm install && pnpm dev`。

### 3.4 生产构建

```powershell
cd "E:\Mac\fuye_idea\Agent\想法\Chat\fronted"
npm run build
```

构建产物在 `fronted/dist`。后端启动时若检测到该目录，会直接把前端页面托管在
`http://127.0.0.1:8000/`（所以只启动后端也能访问完整页面）。

### 3.5 模型密钥配置

- 在「设置 → 模型设置 → 添加模型供应商」中填写密钥并保存；密钥仅保存在本地 SQLite。
- 内置提供商未填写密钥时，会回退到环境变量：

| 内置提供商 | 环境变量 |
| --- | --- |
| OpenAI | `OPENAI_API_KEY` |
| Anthropic | `ANTHROPIC_API_KEY` |
| Kimi | `MOONSHOT_API_KEY` |
| DeepSeek | `DEEPSEEK_API_KEY` |
| Gemini | `GEMINI_API_KEY` |
| Bedrock | `AWS_BEARER_TOKEN_BEDROCK`（协议暂未接入） |

---

## 4. 主要 API

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| GET | `/api/health` | 健康检查 |
| GET/POST | `/api/workspaces` | 工作区列表 / 创建 |
| POST | `/api/workspaces/pick-native` | Windows 原生 `IFileOpenDialog` 选择文件夹（DPI 感知；不支持 UNC） |
| GET | `/api/fs/list?path=` | 列举宿主机一层子目录（应用内目录浏览器；`path` 省略返回盘符/常用入口） |
| POST | `/api/fs/mkdir` | 在指定目录下新建子目录 |
| PATCH/DELETE | `/api/workspaces/{id}` | 重命名 / 删除（可选择保留会话） |
| GET | `/api/workspaces/{id}/sessions` | 工作区下的会话 |
| POST | `/api/sessions` | 新建会话（同工作区去重） |
| GET/PATCH/DELETE | `/api/sessions/{id}` | 会话详情 / 重命名 / 删除 |
| POST | `/api/sessions/{id}/messages` | 发送消息（真实模型调用） |
| GET | `/api/sessions/search?q=` | 按标题搜索会话 |
| GET | `/api/files` | 工作区目录树 |
| GET | `/api/files/content` | 读取文件内容 |
| GET/PUT | `/api/settings` | 全局设置 |
| GET | `/api/providers` | 提供商列表（含验证状态、脱敏密钥） |
| GET | `/api/providers/catalog` | 内置提供商目录与协议 |
| POST | `/api/providers` | 添加提供商 |
| PATCH/DELETE | `/api/providers/{id}` | 编辑 / 删除提供商 |
| POST | `/api/providers/{id}/verify` | 真实请求验证可用性（绿色圆点） |
| POST | `/api/providers/{id}/refresh-models` | 用已保存密钥拉取可用模型 |
| POST | `/api/providers/fetch-models` | 用表单密钥拉取可用模型（添加流程） |
| GET | `/api/app/info` | 应用信息 |
| GET | `/api/app/update` | 检查更新（演示） |

---

## 5. 注释约定（3.1）

- 后端：每个模块/函数写中文 docstring；数据库字段、协议映射、密钥处理等关键变量/代码段就近注释。
- 前端：对外组件、状态操作、接口封装使用 JSDoc/块注释；复杂状态流转（如模型验证、编辑草稿、推理档位）写行内注释。
- 新增文件请同步补充本 README 的目录说明；未完成/模拟逻辑记录到 `proj_md/record.md`。

---

## 6. 已知限制

见 `proj_md/record.md`，重点包括：

- 检查更新/下载为演示实现；
- 模型卡片中的推理强度、输入类型、最大输出尚未写入真实请求；
- Bedrock 协议、自动化任务、移动端尚未实现；
- API 密钥明文存储、后端无鉴权，仅适合本机使用。
