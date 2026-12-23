import os
import re
import subprocess
import sys
from pathlib import Path

from fastapi import APIRouter, HTTPException, Query

from ..config import WORKSPACE_ROOT
from ..db import execute, new_id, now, query, row_to_dict
from ..schemas import WorkspaceCreate, WorkspaceRename

router = APIRouter(prefix="/api/workspaces", tags=["workspaces"])


def _safe_folder(name: str) -> str:
    cleaned = re.sub(r"[\\/:*?\"<>|\s]+", "_", name).strip("._")
    return cleaned or "workspace"


def _workspace_or_404(workspace_id: str) -> dict:
    rows = query("SELECT * FROM workspaces WHERE id = ?", (workspace_id,))
    if not rows:
        raise HTTPException(status_code=404, detail="工作区不存在")
    return row_to_dict(rows[0])


def _to_public(row: dict) -> dict:
    count = query("SELECT COUNT(*) AS c FROM sessions WHERE workspace_id = ?", (row["id"],))[0]["c"]
    return {
        "id": row["id"],
        "name": row["name"],
        "path": row["path"],
        "isDefault": bool(row["is_default"]),
        "isUngrouped": bool(row["is_ungrouped"]),
        "createdAt": row["created_at"],
        "sessionCount": count,
    }


@router.get("")
def list_workspaces() -> list[dict]:
    """列出工作区，默认工作区固定在前，未分组按需展示。"""
    rows = query(
        "SELECT * FROM workspaces ORDER BY is_default DESC, is_ungrouped ASC, created_at ASC"
    )
    workspaces = [_to_public(row_to_dict(row)) for row in rows]
    return [
        ws
        for ws in workspaces
        if not ws["isUngrouped"] or ws["sessionCount"] > 0
    ]


@router.post("", status_code=201)
def create_workspace(payload: WorkspaceCreate) -> dict:
    """创建工作区并生成后端托管目录。"""
    name = payload.name.strip()
    if not name:
        raise HTTPException(status_code=422, detail="工作区名称不能为空")
    exists = query("SELECT id FROM workspaces WHERE name = ?", (name,))
    if exists:
        raise HTTPException(status_code=409, detail=f"工作区{name}已存在")
    workspace_id = new_id("ws")
    folder = _safe_folder(name)
    path = WORKSPACE_ROOT / folder
    suffix = 1
    while path.exists() and query("SELECT id FROM workspaces WHERE path = ?", (str(path),)):
        suffix += 1
        path = WORKSPACE_ROOT / f"{folder}_{suffix}"
    path.mkdir(parents=True, exist_ok=True)
    (path / "README.md").write_text(
        f"# {name}\n\n该目录由工作区自动创建，可在右侧文件区浏览。\n", encoding="utf-8"
    )
    execute(
        "INSERT INTO workspaces (id, name, path, is_default, is_ungrouped, created_at) "
        "VALUES (?, ?, ?, 0, 0, ?)",
        (workspace_id, name, str(path), now()),
    )
    return _to_public(_workspace_or_404(workspace_id))


@router.patch("/{workspace_id}")
def rename_workspace(workspace_id: str, payload: WorkspaceRename) -> dict:
    """重命名工作区（未分组不可重命名）。"""
    workspace = _workspace_or_404(workspace_id)
    if workspace["is_ungrouped"]:
        raise HTTPException(status_code=400, detail="未分组不支持重命名")
    name = payload.name.strip()
    exists = query("SELECT id FROM workspaces WHERE name = ? AND id != ?", (name, workspace_id))
    if exists:
        raise HTTPException(status_code=409, detail=f"工作区{name}已存在")
    execute("UPDATE workspaces SET name = ? WHERE id = ?", (name, workspace_id))
    return _to_public(_workspace_or_404(workspace_id))


@router.delete("/{workspace_id}")
def delete_workspace(workspace_id: str, keep_sessions: bool = Query(default=False)) -> dict:
    """删除工作区，可选择保留会话到未分组或一并删除。"""
    workspace = _workspace_or_404(workspace_id)
    if workspace["is_default"]:
        raise HTTPException(status_code=400, detail="默认工作区不能删除")
    if workspace["is_ungrouped"]:
        raise HTTPException(status_code=400, detail="未分组不能删除")
    sessions = query("SELECT id FROM sessions WHERE workspace_id = ?", (workspace_id,))
    if keep_sessions:
        execute(
            "UPDATE sessions SET workspace_id = 'ws_ungrouped' WHERE workspace_id = ?",
            (workspace_id,),
        )
    else:
        for session in sessions:
            execute("DELETE FROM messages WHERE session_id = ?", (session["id"],))
        execute("DELETE FROM sessions WHERE workspace_id = ?", (workspace_id,))
    execute("DELETE FROM workspaces WHERE id = ?", (workspace_id,))
    return {
        "ok": True,
        "sessionsKept": bool(keep_sessions),
        "folderPath": workspace["path"],
    }


@router.post("/{workspace_id}/reveal")
def reveal_workspace(workspace_id: str) -> dict:
    """在系统文件管理器中打开工作区目录。"""
    workspace = _workspace_or_404(workspace_id)
    path = workspace["path"]
    try:
        if sys.platform.startswith("win"):
            os.startfile(path)  # type: ignore[attr-defined]
        elif sys.platform == "darwin":
            subprocess.Popen(["open", path])
        else:
            subprocess.Popen(["xdg-open", path])
        return {"ok": True, "path": path}
    except OSError:
        return {"ok": False, "path": path}


@router.get("/{workspace_id}/sessions")
def list_workspace_sessions(workspace_id: str) -> list[dict]:
    _workspace_or_404(workspace_id)
    rows = query(
        "SELECT * FROM sessions WHERE workspace_id = ? ORDER BY updated_at DESC",
        (workspace_id,),
    )
    return [_session_public(row_to_dict(row)) for row in rows]


def _session_public(row: dict) -> dict:
    last = query(
        "SELECT content, created_at FROM messages WHERE session_id = ? ORDER BY created_at DESC LIMIT 1",
        (row["id"],),
    )
    return {
        "id": row["id"],
        "workspaceId": row["workspace_id"],
        "title": row["title"],
        "isNew": bool(row["is_new"]),
        "createdAt": row["created_at"],
        "updatedAt": row["updated_at"],
        "preview": (last[0]["content"][:60] if last else ""),
    }
