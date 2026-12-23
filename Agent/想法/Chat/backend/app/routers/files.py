from pathlib import Path

from fastapi import APIRouter, HTTPException, Query

from ..db import query, row_to_dict

router = APIRouter(prefix="/api/files", tags=["files"])

IGNORED = {".git", "node_modules", "__pycache__", ".venv", ".idea"}
MAX_DEPTH = 4
MAX_TEXT_SIZE = 200 * 1024


def _workspace_root(workspace_id: str) -> Path:
    rows = query("SELECT path FROM workspaces WHERE id = ?", (workspace_id,))
    if not rows:
        raise HTTPException(status_code=404, detail="工作区不存在")
    root = Path(row_to_dict(rows[0])["path"]).resolve()
    root.mkdir(parents=True, exist_ok=True)
    return root


def _resolve(root: Path, relative: str) -> Path:
    target = (root / relative).resolve()
    if target != root and root not in target.parents:
        raise HTTPException(status_code=400, detail="非法路径")
    return target


def _build_node(path: Path, root: Path, depth: int) -> dict:
    relative = path.relative_to(root).as_posix()
    if path.is_dir():
        children: list[dict] = []
        if depth < MAX_DEPTH:
            try:
                entries = sorted(
                    path.iterdir(), key=lambda p: (not p.is_dir(), p.name.lower())
                )
            except OSError:
                entries = []
            for entry in entries:
                if entry.name.startswith(".") or entry.name in IGNORED:
                    continue
                children.append(_build_node(entry, root, depth + 1))
        return {
            "name": path.name,
            "path": relative,
            "isDir": True,
            "size": 0,
            "children": children,
        }
    try:
        size = path.stat().st_size
    except OSError:
        size = 0
    return {"name": path.name, "path": relative, "isDir": False, "size": size, "children": []}


@router.get("")
def list_files(workspace_id: str = Query(...)) -> dict:
    """读取工作区目录树（限制层级并忽略隐藏目录）。"""
    root = _workspace_root(workspace_id)
    nodes = []
    for entry in sorted(root.iterdir(), key=lambda p: (not p.is_dir(), p.name.lower())):
        if entry.name.startswith(".") or entry.name in IGNORED:
            continue
        nodes.append(_build_node(entry, root, 1))
    return {"root": str(root), "nodes": nodes}


@router.get("/content")
def file_content(workspace_id: str = Query(...), path: str = Query(...)) -> dict:
    """读取文本文件内容，超大或二进制文件返回提示标记。"""
    root = _workspace_root(workspace_id)
    target = _resolve(root, path)
    if not target.exists() or not target.is_file():
        raise HTTPException(status_code=404, detail="文件不存在")
    if target.stat().st_size > MAX_TEXT_SIZE:
        return {"path": path, "content": "", "tooLarge": True}
    try:
        content = target.read_text(encoding="utf-8")
    except UnicodeDecodeError:
        return {"path": path, "content": "", "binary": True}
    return {"path": path, "content": content, "binary": False, "tooLarge": False}
