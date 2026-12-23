from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent.parent
DATA_DIR = BASE_DIR / "data"
DB_PATH = DATA_DIR / "app.db"
WORKSPACE_ROOT = DATA_DIR / "workspaces"

APP_NAME = "DeepSeek Agent"
APP_VERSION = "0.1.0"
LATEST_VERSION = "0.2.0"
UPDATE_NOTES = "1. 新增工作台与自动化任务\n2. 优化会话轨迹展示\n3. 修复若干已知问题"

DATA_DIR.mkdir(parents=True, exist_ok=True)
WORKSPACE_ROOT.mkdir(parents=True, exist_ok=True)
