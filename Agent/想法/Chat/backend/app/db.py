"""SQLite 数据层：连接管理、建表、字段迁移与默认数据初始化。"""

import json
import sqlite3
import threading
import time
import uuid
from typing import Any, Optional

from .config import DB_PATH

_lock = threading.Lock()
_conn: Optional[sqlite3.Connection] = None

SCHEMA = """
CREATE TABLE IF NOT EXISTS workspaces (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL UNIQUE,
    path TEXT NOT NULL,
    is_default INTEGER NOT NULL DEFAULT 0,
    is_ungrouped INTEGER NOT NULL DEFAULT 0,
    created_at REAL NOT NULL
);
CREATE TABLE IF NOT EXISTS sessions (
    id TEXT PRIMARY KEY,
    workspace_id TEXT NOT NULL,
    title TEXT NOT NULL,
    is_new INTEGER NOT NULL DEFAULT 1,
    created_at REAL NOT NULL,
    updated_at REAL NOT NULL
);
CREATE TABLE IF NOT EXISTS messages (
    id TEXT PRIMARY KEY,
    session_id TEXT NOT NULL,
    role TEXT NOT NULL,
    content TEXT NOT NULL,
    round INTEGER NOT NULL,
    tokens INTEGER NOT NULL,
    trajectory TEXT NOT NULL DEFAULT '[]',
    created_at REAL NOT NULL
);
CREATE TABLE IF NOT EXISTS settings (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS providers (
    id TEXT PRIMARY KEY,
    kind TEXT NOT NULL,
    provider_key TEXT NOT NULL,
    display_name TEXT NOT NULL,
    protocol TEXT NOT NULL DEFAULT '',
    api_base TEXT NOT NULL DEFAULT '',
    api_key TEXT NOT NULL DEFAULT '',
    env_hint TEXT NOT NULL DEFAULT '',
    models TEXT NOT NULL DEFAULT '[]',
    model_configs TEXT NOT NULL DEFAULT '[]',
    verified INTEGER NOT NULL DEFAULT 0,
    created_at REAL NOT NULL
);
"""


def get_conn() -> sqlite3.Connection:
    """获取（惰性创建）SQLite 连接，启用 WAL 以提升并发读性能。"""
    global _conn
    if _conn is None:
        _conn = sqlite3.connect(DB_PATH, check_same_thread=False)
        _conn.row_factory = sqlite3.Row
        _conn.execute("PRAGMA journal_mode=WAL")
    return _conn


def query(sql: str, params: tuple = ()) -> list[sqlite3.Row]:
    """执行查询语句并返回全部行。"""
    with _lock:
        cur = get_conn().execute(sql, params)
        rows = cur.fetchall()
        cur.close()
        return rows


def execute(sql: str, params: tuple = ()) -> None:
    """执行写操作并提交事务。"""
    with _lock:
        conn = get_conn()
        conn.execute(sql, params)
        conn.commit()


def new_id(prefix: str) -> str:
    """生成带业务前缀的唯一 ID。"""
    return f"{prefix}_{uuid.uuid4().hex[:12]}"


def now() -> float:
    """返回当前 Unix 时间戳（秒）。"""
    return time.time()


def init_db() -> None:
    """初始化数据库表、默认工作区、默认设置与内置提供商。"""
    with _lock:
        conn = get_conn()
        conn.executescript(SCHEMA)
        conn.commit()
    _ensure_workspace(
        workspace_id="ws_default",
        name="默认工作区",
        folder="default",
        is_default=True,
        is_ungrouped=False,
    )
    _ensure_workspace(
        workspace_id="ws_ungrouped",
        name="未分组",
        folder="ungrouped",
        is_default=False,
        is_ungrouped=True,
    )
    _migrate_providers()
    _seed_settings()
    _seed_provider()
    _seed_workspace_files()


def _migrate_providers() -> None:
    """为旧数据库补齐 providers 表新增字段（模型配置、验证状态）。"""
    columns = {row["name"] for row in query("PRAGMA table_info(providers)")}
    if "model_configs" not in columns:
        execute("ALTER TABLE providers ADD COLUMN model_configs TEXT NOT NULL DEFAULT '[]'")
    if "verified" not in columns:
        execute("ALTER TABLE providers ADD COLUMN verified INTEGER NOT NULL DEFAULT 0")


def _ensure_workspace(
    workspace_id: str,
    name: str,
    folder: str,
    is_default: bool,
    is_ungrouped: bool,
) -> None:
    """确保系统工作区（默认/未分组）存在并创建对应目录。"""
    from .config import WORKSPACE_ROOT

    (WORKSPACE_ROOT / folder).mkdir(parents=True, exist_ok=True)
    row = query("SELECT id FROM workspaces WHERE id = ?", (workspace_id,))
    if row:
        return
    execute(
        "INSERT INTO workspaces (id, name, path, is_default, is_ungrouped, created_at) "
        "VALUES (?, ?, ?, ?, ?, ?)",
        (
            workspace_id,
            name,
            str(WORKSPACE_ROOT / folder),
            int(is_default),
            int(is_ungrouped),
            now(),
        ),
    )


def _seed_settings() -> None:
    """首次启动时写入默认设置。"""
    defaults = {
        "theme": "light",
        "model": "deepseek-chat",
        "temperature": "0.7",
        "maxTokens": "4096",
        "systemPrompt": "你是一个乐于助人的智能助手。",
        "nickname": "开发者",
    }
    row = query("SELECT value FROM settings WHERE key = 'model'")
    if row:
        return
    for key, value in defaults.items():
        execute("INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)", (key, value))


def _seed_provider() -> None:
    """首次启动时写入一个内置 DeepSeek 提供商占位条目。"""
    from .services.providers import find_builtin

    if query("SELECT id FROM providers LIMIT 1"):
        return
    entry = find_builtin("deepseek")
    if not entry:
        return
    execute(
        "INSERT INTO providers (id, kind, provider_key, display_name, protocol, api_base, "
        "api_key, env_hint, models, created_at) VALUES (?, ?, ?, ?, ?, '', '', ?, ?, ?)",
        (
            new_id("prv"),
            "builtin",
            entry["key"],
            entry["name"],
            entry["protocol"],
            entry["env"],
            json.dumps(entry["models"], ensure_ascii=False),
            now(),
        ),
    )


def _seed_workspace_files() -> None:
    """为默认工作区写入示例文件，便于文件区展示。"""
    from .config import WORKSPACE_ROOT

    demo = WORKSPACE_ROOT / "default"
    demo.mkdir(parents=True, exist_ok=True)
    files = {
        "README.md": "# 默认工作区\n\n这是默认工作区的目录，右侧文件区可浏览其中内容。\n",
        "notes": None,
    }
    for name, content in files.items():
        target = demo / name
        if target.exists():
            continue
        if content is None:
            target.mkdir(parents=True, exist_ok=True)
            (target / "todo.txt").write_text("1. 体验新建会话\n2. 查看消息轨迹\n", encoding="utf-8")
        else:
            target.write_text(content, encoding="utf-8")


def row_to_dict(row: sqlite3.Row) -> dict[str, Any]:
    """将 sqlite3.Row 转换为普通字典。"""
    return {key: row[key] for key in row.keys()}


def load_json(value: str, default: Any) -> Any:
    """安全解析数据库中的 JSON 文本，失败时返回默认值。"""
    try:
        return json.loads(value)
    except (TypeError, ValueError):
        return default
