import os
import re
import subprocess
import sys
from pathlib import Path

from fastapi import APIRouter, HTTPException, Query

from ..config import WORKSPACE_ROOT
from ..db import execute, new_id, now, query, row_to_dict
from ..schemas import WorkspaceCreate, WorkspaceRename
from ..services.native_folder_dialog import available as native_picker_available

router = APIRouter(prefix="/api/workspaces", tags=["workspaces"])

# 原生选择器的等待上限：超过即终止子进程（屏幕上不会留下孤儿对话框）
_NATIVE_PICK_TIMEOUT = 900

_UNC_HINT = (
    "暂不支持网络路径（\\\\server\\share），请先映射为本地驱动器（如 Z:）后再添加。"
)


def _safe_folder(name: str) -> str:
    cleaned = re.sub(r"[\\/:*?\"<>|\s]+", "_", name).strip("._")
    return cleaned or "workspace"


def _workspace_or_404(workspace_id: str) -> dict:
    rows = query("SELECT * FROM workspaces WHERE id = ?", (workspace_id,))
    if not rows:
        raise HTTPException(status_code=404, detail="工作区不存在")
    return row_to_dict(rows[0])


def _folder_created_at(path: str) -> float:
    """读取工作区文件夹的创建时间（Unix 秒）；目录不存在时返回 0。"""
    try:
        stat = os.stat(path)
    except OSError:
        return 0.0
    # Windows 上 ctime 即创建时间；部分平台提供 st_birthtime
    return float(getattr(stat, "st_birthtime", stat.st_ctime))


def _to_public(row: dict) -> dict:
    count = query("SELECT COUNT(*) AS c FROM sessions WHERE workspace_id = ?", (row["id"],))[0]["c"]
    return {
        "id": row["id"],
        "name": row["name"],
        "path": row["path"],
        "isDefault": bool(row["is_default"]),
        "isUngrouped": bool(row["is_ungrouped"]),
        "createdAt": row["created_at"],
        "folderCreatedAt": _folder_created_at(row["path"]),
        "sessionCount": count,
    }


@router.get("")
def list_workspaces() -> list[dict]:
    """列出工作区：默认工作区固定在前，其余按登记时间倒序（新添加的更靠前）。"""
    rows = query(
        "SELECT * FROM workspaces ORDER BY is_default DESC, is_ungrouped ASC, created_at DESC"
    )
    workspaces = [_to_public(row_to_dict(row)) for row in rows]
    return [
        ws
        for ws in workspaces
        if not ws["isUngrouped"] or ws["sessionCount"] > 0
    ]


def _is_fully_qualified(raw: str) -> bool:
    """校验「完全限定路径」（对齐 DSH）：Windows 上不接受 `C:foo` 这种盘符相对路径。"""
    if not raw:
        return False
    path = Path(raw)
    if not path.is_absolute():
        return False
    if os.name == "nt":
        drive, rest = os.path.splitdrive(raw)
        if not drive:
            return False
        if not rest.startswith(("\\", "/")):
            return False
    return True


def _same_path(a: str, b: str) -> bool:
    """比较两个已规范化的路径是否同一目录（Windows 大小写不敏感）。"""
    return os.path.normcase(a) == os.path.normcase(b)


def _find_by_path(path: str) -> dict | None:
    """按规范化路径查已有工作区；命中说明该目录已被登记。"""
    for row in query("SELECT id, path FROM workspaces"):
        if _same_path(row["path"], path):
            return _workspace_or_404(row["id"])
    return None


def _associate_workspace(raw_path: str, name: str | None) -> dict:
    """把宿主机上已存在的目录登记为工作区（对齐 DSH）。

    - 只做 `realpath` 规范化与「确实是目录」校验，不复制、不扫描、不读取内容；
    - 同一规范化路径重复登记时，直接复用已有工作区且不改标题；
    - 不同路径允许同名标题（标题不唯一）。
    """
    if not _is_fully_qualified(raw_path):
        raise HTTPException(status_code=422, detail="工作区路径必须是绝对路径")
    try:
        path = Path(raw_path).resolve(strict=True)
    except OSError as exc:
        raise HTTPException(status_code=404, detail="文件夹不存在或无法访问") from exc
    if not path.is_dir():
        raise HTTPException(status_code=422, detail="所选路径不是文件夹")

    existing = _find_by_path(str(path))
    if existing is not None:
        return _to_public(existing)

    display = (name or path.name).strip() or path.name
    workspace_id = new_id("ws")
    execute(
        "INSERT INTO workspaces (id, name, path, is_default, is_ungrouped, created_at) "
        "VALUES (?, ?, ?, 0, 0, ?)",
        (workspace_id, display, str(path), now()),
    )
    return _to_public(_workspace_or_404(workspace_id))


@router.post("/pick-native")
def pick_workspace_folder_native() -> dict:
    """弹出 Windows 原生「选择文件夹」（IFileOpenDialog），只返回绝对路径。

    - 用户取消 / 超时：`{"path": None}`，不视为错误；
    - 环境不支持：501；选择器启动或异常退出：500；
    - 网络路径（UNC）明确拒绝，出路是映射为本地驱动器。
    """
    if not native_picker_available():
        raise HTTPException(
            status_code=501, detail="当前环境不支持系统对话框，请在上方选择文件夹"
        )

    script = Path(__file__).resolve().parents[1] / "services" / "native_folder_dialog.py"
    try:
        result = subprocess.run(
            [sys.executable, str(script)],
            capture_output=True,
            text=True,
            encoding="utf-8",
            timeout=_NATIVE_PICK_TIMEOUT,
            creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0),
        )
    except subprocess.TimeoutExpired:
        # run 已终止子进程；对应用户长时间无操作，按取消处理
        return {"path": None}
    except OSError as exc:
        raise HTTPException(
            status_code=500, detail="无法打开系统对话框，请在上方选择文件夹"
        ) from exc

    if result.returncode == 1:
        return {"path": None}
    if result.returncode != 0:
        print(f"native picker failed: {(result.stderr or '').strip()[:200]}", file=sys.stderr)
        raise HTTPException(
            status_code=500, detail="系统对话框异常退出，请在上方选择文件夹"
        )

    picked = (result.stdout or "").strip()
    if not picked:
        return {"path": None}
    if picked.startswith("\\\\") or picked.startswith("//"):
        raise HTTPException(status_code=422, detail=_UNC_HINT)
    try:
        path = Path(picked).expanduser().resolve(strict=True)
    except (OSError, RuntimeError) as exc:
        raise HTTPException(status_code=404, detail="文件夹不存在或无法访问") from exc
    if not path.is_dir():
        raise HTTPException(status_code=422, detail="所选路径不是文件夹")
    return {"path": str(path)}


@router.post("", status_code=201)
def create_workspace(payload: WorkspaceCreate) -> dict:
    """登记工作区。

    - 传 `path`：把宿主机上已存在的目录关联为工作区（不复制、不扫描、不读文件）；
    - 只传 `folder`：在工作区根目录下新建一个由应用托管的空目录（兼容/测试用）。
    """
    if payload.path:
        return _associate_workspace(payload.path, payload.name)

    folder_raw = (payload.folder or payload.name or "").strip()
    if not folder_raw:
        raise HTTPException(status_code=422, detail="请选择或输入工作区文件夹")
    folder = _safe_folder(folder_raw)
    path = WORKSPACE_ROOT / folder
    # 文件夹是工作区身份：同一文件夹只能对应一个工作区
    if query("SELECT id FROM workspaces WHERE path = ?", (str(path),)):
        raise HTTPException(status_code=409, detail=f"已存在名为“{folder}”的工作区")

    name = (payload.name or folder_raw).strip() or folder_raw
    if query("SELECT id FROM workspaces WHERE name = ?", (name,)):
        raise HTTPException(status_code=409, detail=f"已存在名为“{name}”的工作区")

    path.mkdir(parents=True, exist_ok=True)
    (path / "README.md").write_text(
        f"# {name}\n\n该目录由工作区自动创建，可在右侧文件区浏览。\n", encoding="utf-8"
    )
    workspace_id = new_id("ws")
    execute(
        "INSERT INTO workspaces (id, name, path, is_default, is_ungrouped, created_at) "
        "VALUES (?, ?, ?, 0, 0, ?)",
        (workspace_id, name, str(path), now()),
    )
    return _to_public(_workspace_or_404(workspace_id))


@router.patch("/{workspace_id}")
def rename_workspace(workspace_id: str, payload: WorkspaceRename) -> dict:
    """重命名工作区（只改展示名，不改文件夹；默认工作区与未分组不可重命名）。"""
    workspace = _workspace_or_404(workspace_id)
    if workspace["is_ungrouped"]:
        raise HTTPException(status_code=400, detail="未分组不支持重命名")
    if workspace["is_default"]:
        raise HTTPException(status_code=400, detail="默认工作区不支持重命名")
    name = payload.name.strip()
    exists = query("SELECT id FROM workspaces WHERE name = ? AND id != ?", (name, workspace_id))
    if exists:
        raise HTTPException(status_code=409, detail=f"已存在名为“{name}”的工作区")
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
