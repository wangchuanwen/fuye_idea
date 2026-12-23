from fastapi import APIRouter

from ..db import execute, query
from ..schemas import SettingsUpdate

router = APIRouter(prefix="/api/settings", tags=["settings"])

DEFAULTS = {
    "theme": "light",
    "model": "deepseek-chat",
    "temperature": "0.7",
    "maxTokens": "4096",
    "systemPrompt": "你是一个乐于助人的智能助手。",
    "nickname": "开发者",
}


def _read() -> dict:
    rows = query("SELECT key, value FROM settings")
    data = {row["key"]: row["value"] for row in rows}
    return {
        "theme": data.get("theme", DEFAULTS["theme"]),
        "model": data.get("model", DEFAULTS["model"]),
        "temperature": float(data.get("temperature", DEFAULTS["temperature"])),
        "maxTokens": int(data.get("maxTokens", DEFAULTS["maxTokens"])),
        "systemPrompt": data.get("systemPrompt", DEFAULTS["systemPrompt"]),
        "nickname": data.get("nickname", DEFAULTS["nickname"]),
    }


@router.get("")
def get_settings() -> dict:
    """读取全局设置。"""
    return _read()


@router.put("")
def update_settings(payload: SettingsUpdate) -> dict:
    """更新全局设置并返回最新值。"""
    updates: list[tuple[str, str]] = []
    if payload.theme is not None:
        updates.append(("theme", payload.theme))
    if payload.model is not None:
        updates.append(("model", payload.model))
    if payload.temperature is not None:
        updates.append(("temperature", str(payload.temperature)))
    if payload.maxTokens is not None:
        updates.append(("maxTokens", str(payload.maxTokens)))
    if payload.systemPrompt is not None:
        updates.append(("systemPrompt", payload.systemPrompt))
    if payload.nickname is not None:
        updates.append(("nickname", payload.nickname))
    for key, value in updates:
        execute("INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)", (key, value))
    return _read()
