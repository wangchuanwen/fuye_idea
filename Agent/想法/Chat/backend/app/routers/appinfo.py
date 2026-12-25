import time
import uuid

from fastapi import APIRouter

from ..config import APP_NAME, APP_VERSION, LATEST_VERSION, UPDATE_NOTES
from ..services.native_folder_dialog import available as native_picker_available

router = APIRouter(prefix="/api/app", tags=["app"])

_downloads: dict[str, dict] = {}


def _compare(version: str) -> bool:
    def parts(value: str) -> list[int]:
        return [int(p) for p in value.split(".") if p.isdigit()]

    return parts(LATEST_VERSION) > parts(version)


@router.get("/info")
def app_info() -> dict:
    """返回应用名称、当前版本与宿主能力（原生目录选择器是否可用）。"""
    return {
        "name": APP_NAME,
        "version": APP_VERSION,
        "supportsNativePicker": native_picker_available(),
    }


@router.get("/update")
def check_update() -> dict:
    """检查版本更新（演示版本信息）。"""
    has_update = _compare(APP_VERSION)
    return {
        "hasUpdate": has_update,
        "currentVersion": APP_VERSION,
        "latestVersion": LATEST_VERSION if has_update else APP_VERSION,
        "notes": UPDATE_NOTES if has_update else "暂无新版本",
        "packageSize": "86.4 MB" if has_update else "",
    }


@router.post("/download")
def start_download() -> dict:
    """创建一个模拟下载任务。"""
    task_id = uuid.uuid4().hex[:10]
    _downloads[task_id] = {"id": task_id, "started": time.time()}
    return {"taskId": task_id}


@router.get("/download/{task_id}")
def download_progress(task_id: str) -> dict:
    """查询模拟下载任务进度。"""
    task = _downloads.get(task_id)
    if not task:
        return {"taskId": task_id, "progress": 0, "status": "unknown"}
    elapsed = time.time() - task["started"]
    progress = min(100, int(elapsed / 5 * 100))
    return {
        "taskId": task_id,
        "progress": progress,
        "status": "done" if progress >= 100 else "downloading",
        "speed": "0 MB/s" if progress >= 100 else f"{max(1, progress // 8)}.2 MB/s",
    }
