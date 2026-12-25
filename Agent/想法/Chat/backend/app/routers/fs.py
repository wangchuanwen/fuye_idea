"""宿主机目录浏览接口：为应用内「选择工作区目录」对话框提供列目录与新建目录能力。

只列举目录层级、不读取任何文件内容；选中的路径仍由 workspaces 路由负责登记，
保证「只登记路径、不复制、不上传、不扫描」的既有约束不变。
"""

import os
import string
import sys
from pathlib import Path

from fastapi import APIRouter, HTTPException, Query
from pydantic import BaseModel

router = APIRouter(prefix="/api/fs", tags=["fs"])

# 与 Windows 资源管理器一致的文件夹名称非法字符
_INVALID_NAME_CHARS = set('\\/:*?"<>|')
# Windows 隐藏属性位（FILE_ATTRIBUTE_HIDDEN）
_HIDDEN_ATTRIBUTE = 0x2


class MkdirPayload(BaseModel):
    parent: str
    name: str


def _windows_drives() -> list[str]:
    """枚举当前存在的盘符；优先用 GetLogicalDrives（无磁盘 IO），失败时逐个探测。"""
    try:
        import ctypes

        mask = ctypes.windll.kernel32.GetLogicalDrives()  # type: ignore[attr-defined]
    except (AttributeError, OSError):
        mask = 0
    drives = [
        f"{letter}:\\"
        for index, letter in enumerate(string.ascii_uppercase)
        if mask >> index & 1
    ]
    if drives:
        return drives
    return [f"{letter}:\\" for letter in string.ascii_uppercase if os.path.exists(f"{letter}:\\")]


def _roots() -> dict:
    """根层级：Windows 返回盘符列表，macOS / Linux 返回常用入口目录。"""
    if os.name == "nt":
        entries = [
            {"name": drive, "path": drive, "hidden": False, "locked": False}
            for drive in _windows_drives()
        ]
        return {"path": "", "parent": None, "entries": entries}

    candidates = [str(Path.home()), "/"]
    if sys.platform == "darwin":
        candidates.append("/Volumes")
    entries: list[dict] = []
    for candidate in candidates:
        try:
            resolved = Path(candidate).expanduser()
            if not resolved.is_dir():
                continue
        except OSError:
            continue
        entries.append(
            {
                "name": str(resolved),
                "path": str(resolved),
                "hidden": False,
                "locked": False,
            }
        )
    return {"path": "", "parent": None, "entries": entries}


def _resolve_directory(raw: str) -> Path:
    """把用户给的路径解析成真实目录；失败时按既有语义返回 404 / 422。"""
    try:
        target = Path(raw).expanduser().resolve(strict=True)
    except (OSError, RuntimeError) as exc:
        raise HTTPException(status_code=404, detail="文件夹不存在或无法访问") from exc
    if not target.is_dir():
        raise HTTPException(status_code=422, detail="所选路径不是文件夹")
    return target


def _parent_of(target: Path) -> str | None:
    """上一级目录；盘符根 / POSIX 根返回 None（表示回到根列表）。"""
    try:
        parent = target.parent
    except OSError:
        return None
    if parent == target:
        return None
    return str(parent)


def _directory_entry(entry: os.DirEntry) -> dict:
    """单个子目录的描述；属性不可读（如系统保护目录）时标记为不可进入。"""
    try:
        attributes = getattr(entry.stat(follow_symlinks=True), "st_file_attributes", 0)
        hidden = entry.name.startswith(".") or bool(attributes & _HIDDEN_ATTRIBUTE)
        return {"name": entry.name, "path": entry.path, "hidden": hidden, "locked": False}
    except OSError:
        return {
            "name": entry.name,
            "path": entry.path,
            "hidden": entry.name.startswith("."),
            "locked": True,
        }


@router.get("/list")
def list_directory(path: str | None = Query(default=None)) -> dict:
    """列举一层子目录（不递归、不读文件内容）。

    - `path` 为空：返回根层级（Windows 盘符 / POSIX 常用入口）；
    - `path` 存在：返回该目录的直接子目录、上一级路径与去环后的真实路径。
    """
    if not path:
        return _roots()

    target = _resolve_directory(path)
    entries: list[dict] = []
    try:
        with os.scandir(target) as iterator:
            for entry in iterator:
                try:
                    if not entry.is_dir(follow_symlinks=True):
                        continue
                except OSError:
                    # 损坏的符号链接 / 不可访问项：直接跳过，不让整页失败
                    continue
                entries.append(_directory_entry(entry))
    except PermissionError as exc:
        raise HTTPException(status_code=403, detail="该文件夹无权访问") from exc
    except OSError as exc:
        raise HTTPException(status_code=404, detail="文件夹不存在或无法访问") from exc

    entries.sort(key=lambda item: item["name"].lower())
    return {"path": str(target), "parent": _parent_of(target), "entries": entries}


@router.post("/mkdir", status_code=201)
def make_directory(payload: MkdirPayload) -> dict:
    """在指定目录下新建一层子目录，返回新目录的绝对路径。"""
    parent = _resolve_directory(payload.parent)
    name = payload.name.strip()
    if not name:
        raise HTTPException(status_code=422, detail="请填写文件夹名称")
    if name in {".", ".."} or any(char in _INVALID_NAME_CHARS for char in name):
        raise HTTPException(
            status_code=422,
            detail='文件夹名称不能包含 \\ / : * ? " < > | 或路径分隔符',
        )

    target = parent / name
    if target.exists():
        raise HTTPException(status_code=409, detail=f"已存在名为“{name}”的文件夹")
    try:
        target.mkdir()
    except PermissionError as exc:
        raise HTTPException(status_code=403, detail="该文件夹无权写入") from exc
    except OSError as exc:
        raise HTTPException(status_code=400, detail="无法创建该文件夹") from exc
    return {"path": str(target)}
