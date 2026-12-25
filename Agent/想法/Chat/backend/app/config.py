"""全局配置：目录、版本号与更新文案。

工作区目录放在用户目录下（与桌面应用一致，用户可在资源管理器里直接看到文件），
不再放在项目源码目录里，避免重装/更新应用时误删用户文件。
"""

import os
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent.parent
DATA_DIR = BASE_DIR / "data"
DB_PATH = DATA_DIR / "app.db"

APP_NAME = "快捷"
APP_VERSION = "0.1.0"
LATEST_VERSION = "0.2.0"
UPDATE_NOTES = "1. 新增工作台与自动化任务\n2. 优化会话轨迹展示\n3. 修复若干已知问题"

# 默认工作区的文件夹名（固定不变）与展示名（可被用户重命名）
DEFAULT_WORKSPACE_FOLDER = "fast-default-workspace"
DEFAULT_WORKSPACE_NAME = "默认工作区"

# 未分组工作区的文件夹名与展示名
UNGROUPED_WORKSPACE_FOLDER = "ungrouped"
UNGROUPED_WORKSPACE_NAME = "未分组"


def _resolve_app_home() -> Path:
    """确定应用数据根目录：优先环境变量，其次「文档/快捷」，最后回退用户主目录。"""
    override = os.environ.get("KUAI_HOME", "").strip()
    if override:
        return Path(override).expanduser()
    documents = Path.home() / "Documents"
    base = documents if documents.exists() else Path.home()
    return base / APP_NAME


# 形如 C:\Users\<user>\Documents\快捷
APP_HOME = _resolve_app_home()
# 工作区目录：C:\Users\<user>\Documents\快捷\workspaces
WORKSPACE_ROOT = APP_HOME / "workspaces"

# 兼容旧版本：迁移前的工作区目录在项目内 backend/data/workspaces
LEGACY_WORKSPACE_ROOT = DATA_DIR / "workspaces"

DATA_DIR.mkdir(parents=True, exist_ok=True)
WORKSPACE_ROOT.mkdir(parents=True, exist_ok=True)
