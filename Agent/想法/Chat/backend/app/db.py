"""SQLite 数据层：连接管理、建表、字段迁移与默认数据初始化。"""

import json
import shutil
import sqlite3
import threading
import time
import uuid
from pathlib import Path
from typing import Any, Optional

from .config import (
    DB_PATH,
    DEFAULT_WORKSPACE_FOLDER,
    DEFAULT_WORKSPACE_NAME,
    LEGACY_WORKSPACE_ROOT,
    UNGROUPED_WORKSPACE_FOLDER,
    UNGROUPED_WORKSPACE_NAME,
    WORKSPACE_ROOT,
)

_lock = threading.Lock()
_conn: Optional[sqlite3.Connection] = None

SCHEMA = """
CREATE TABLE IF NOT EXISTS workspaces (
    id TEXT PRIMARY KEY,
    -- 对齐 DSH：不同目录允许同名标题，唯一性只由 path 承担
    name TEXT NOT NULL,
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
    -- 单条助手消息的详细用量（JSON）：缓存命中/写入、耗时、TPS、模型与提供商
    usage TEXT NOT NULL DEFAULT '{}',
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
    _migrate_duplicate_titles()
    _migrate_workspaces()
    _ensure_workspace(
        workspace_id="ws_default",
        name=DEFAULT_WORKSPACE_NAME,
        folder=DEFAULT_WORKSPACE_FOLDER,
        is_default=True,
        is_ungrouped=False,
    )
    _ensure_workspace(
        workspace_id="ws_ungrouped",
        name=UNGROUPED_WORKSPACE_NAME,
        folder=UNGROUPED_WORKSPACE_FOLDER,
        is_default=False,
        is_ungrouped=True,
    )
    _migrate_providers()
    _migrate_messages()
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


def _migrate_messages() -> None:
    """为旧数据库补齐 messages.usage 列（单条助手消息的详细 Token 用量）。"""
    columns = {row["name"] for row in query("PRAGMA table_info(messages)")}
    if "usage" not in columns:
        execute("ALTER TABLE messages ADD COLUMN usage TEXT NOT NULL DEFAULT '{}'")


def _move_path(src: Path, dst: Path) -> None:
    """移动目录/文件；跨盘移动失败时退化为「复制后删除」，且失败不阻断启动。"""
    if dst.exists():
        return
    try:
        shutil.move(str(src), str(dst))
        return
    except OSError:
        pass
    try:
        if src.is_dir():
            shutil.copytree(src, dst, dirs_exist_ok=True)
        else:
            shutil.copy2(src, dst)
        if src.is_dir():
            shutil.rmtree(src, ignore_errors=True)
        else:
            src.unlink(missing_ok=True)
    except OSError:
        pass


def _migrate_duplicate_titles() -> None:
    """去掉 workspaces.name 的 UNIQUE 约束（旧库需要重建表）。

    DSH 的语义是「不同规范化路径可以共用同一标题」，唯一性只看 path；
    旧版本把 name 设成 UNIQUE，会在这里一次性迁移掉。
    """
    rows = query("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'workspaces'")
    if not rows:
        return
    schema_sql = (rows[0]["sql"] or "").upper()
    if "UNIQUE" not in schema_sql:
        return
    with _lock:
        conn = get_conn()
        conn.executescript(
            """
            ALTER TABLE workspaces RENAME TO workspaces_legacy;
            CREATE TABLE workspaces (
                id TEXT PRIMARY KEY,
                name TEXT NOT NULL,
                path TEXT NOT NULL,
                is_default INTEGER NOT NULL DEFAULT 0,
                is_ungrouped INTEGER NOT NULL DEFAULT 0,
                created_at REAL NOT NULL
            );
            INSERT INTO workspaces (id, name, path, is_default, is_ungrouped, created_at)
                SELECT id, name, path, is_default, is_ungrouped, created_at FROM workspaces_legacy;
            DROP TABLE workspaces_legacy;
            """
        )
        conn.commit()


def _is_under(path: Path, root: Path) -> bool:
    """判断路径是否位于指定根目录下（不存在的路径也能判断）。"""
    try:
        path.resolve().relative_to(root.resolve())
        return True
    except (ValueError, OSError):
        return False


def _migrate_workspaces() -> None:
    """迁移旧版托管目录，并对齐默认工作区命名。

    用户在界面里关联的本地目录（真实路径）保持原样，绝不被改写到应用目录。
    """
    if LEGACY_WORKSPACE_ROOT.exists() and LEGACY_WORKSPACE_ROOT.resolve() != WORKSPACE_ROOT.resolve():
        for item in list(LEGACY_WORKSPACE_ROOT.iterdir()):
            _move_path(item, WORKSPACE_ROOT / item.name)
        try:
            LEGACY_WORKSPACE_ROOT.rmdir()
        except OSError:
            pass

    for row in query("SELECT id, name, path, is_default FROM workspaces"):
        is_default = bool(row["is_default"])
        old_path = Path(row["path"])

        if is_default:
            folder = DEFAULT_WORKSPACE_FOLDER
            if old_path.name != folder:
                _move_path(WORKSPACE_ROOT / old_path.name, WORKSPACE_ROOT / folder)
            target = WORKSPACE_ROOT / folder
            # 名称可被用户修改；仅把上一版误写成文件夹名的默认工作区恢复成展示名
            name = DEFAULT_WORKSPACE_NAME if row["name"] == folder else row["name"]
            if str(target) != row["path"] or name != row["name"]:
                execute(
                    "UPDATE workspaces SET path = ?, name = ? WHERE id = ?",
                    (str(target), name, row["id"]),
                )
            continue

        # 系统工作区与旧版托管目录需要收敛到用户目录；外部关联目录保持原路径
        if _is_under(old_path, LEGACY_WORKSPACE_ROOT) and not _is_under(old_path, WORKSPACE_ROOT):
            _move_path(old_path, WORKSPACE_ROOT / old_path.name)
            target = WORKSPACE_ROOT / old_path.name
            if str(target) != row["path"]:
                execute("UPDATE workspaces SET path = ? WHERE id = ?", (str(target), row["id"]))


def _ensure_workspace(
    workspace_id: str,
    name: str,
    folder: str,
    is_default: bool,
    is_ungrouped: bool,
) -> None:
    """确保系统工作区（默认/未分组）存在并创建对应目录。"""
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
    demo = WORKSPACE_ROOT / DEFAULT_WORKSPACE_FOLDER
    demo.mkdir(parents=True, exist_ok=True)
    files = {
        "README.md": f"# {DEFAULT_WORKSPACE_NAME}\n\n这是默认工作区的目录，右侧文件区可浏览其中内容。\n",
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
