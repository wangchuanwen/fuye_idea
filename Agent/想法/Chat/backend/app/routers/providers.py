"""模型提供商相关接口：列表、创建、编辑、删除、验证与模型获取。"""

import json
import re

from fastapi import APIRouter, HTTPException

from ..db import execute, load_json, new_id, now, query, row_to_dict
from ..schemas import FetchModelsRequest, ModelConfig, ProviderCreate, ProviderUpdate
from ..services.llm import LLMError, build_provider, list_models
from ..services.providers import BUILTIN_CATALOG, PROTOCOLS, find_builtin

router = APIRouter(prefix="/api/providers", tags=["providers"])

# Provider ID 仅允许小写字母开头，包含小写字母、数字与连字符
KEY_PATTERN = re.compile(r"^[a-z][a-z0-9-]{1,40}$")
PROTOCOL_VALUES = {item["value"] for item in PROTOCOLS}


def _mask_key(key: str) -> str:
    """返回脱敏后的 API 密钥，用于前端展示（绝不返回明文）。"""
    if not key:
        return ""
    if len(key) <= 8:
        return "••••••••"
    return f"{key[:6]}…{key[-4:]}"


def _provider_public(row: dict) -> dict:
    """将 providers 表记录转换为前端使用的结构（不含明文密钥）。"""
    return {
        "id": row["id"],
        "kind": row["kind"],
        "providerKey": row["provider_key"],
        "displayName": row["display_name"],
        "protocol": row["protocol"],
        "apiBase": row["api_base"],
        "envHint": row["env_hint"],
        "hasApiKey": bool(row["api_key"]),
        "apiKeyMask": _mask_key(row["api_key"]),
        "models": load_json(row["models"], []),
        "modelConfigs": load_json(row["model_configs"], []),
        "verified": bool(row.get("verified", 0)),
        "createdAt": row["created_at"],
    }


def _current_model() -> str:
    """读取当前使用的模型名称。"""
    rows = query("SELECT value FROM settings WHERE key = 'model'")
    return rows[0]["value"] if rows else ""


def _provider_rows() -> list[dict]:
    """按创建时间返回所有提供商原始记录。"""
    return [row_to_dict(row) for row in query("SELECT * FROM providers ORDER BY created_at ASC")]


def _provider_row(provider_id: str) -> dict:
    """按 ID 获取提供商原始记录，不存在时抛 404。"""
    rows = query("SELECT * FROM providers WHERE id = ?", (provider_id,))
    if not rows:
        raise HTTPException(status_code=404, detail="提供商不存在")
    return row_to_dict(rows[0])


def _normalized_models(models: list[str]) -> list[str]:
    """模型名称去重并去掉空白项。"""
    result: list[str] = []
    for item in models:
        name = item.strip()
        if name and name not in result:
            result.append(name)
    return result


def _normalized_configs(models: list[str], configs: list[ModelConfig]) -> list[dict]:
    """过滤出属于所选模型且不重复的模型配置。"""
    result: list[dict] = []
    seen: set[str] = set()
    for config in configs:
        if config.name in models and config.name not in seen:
            seen.add(config.name)
            result.append(config.model_dump())
    return result


def _mark_verified(provider_id: str, verified: bool) -> None:
    """更新提供商的可用性验证状态（绿色圆点来源）。"""
    execute("UPDATE providers SET verified = ? WHERE id = ?", (int(verified), provider_id))


def _verify_provider(row: dict) -> dict:
    """真实请求一次 /models 来验证提供商是否可用，并记录结果。"""
    try:
        models = list_models(row)
    except LLMError as error:
        _mark_verified(row["id"], False)
        return {"verified": False, "error": error.message, "modelCount": 0}
    _mark_verified(row["id"], True)
    return {"verified": True, "error": "", "modelCount": len(models)}


def _ensure_current_model_valid() -> None:
    """当前模型被删除后，自动回退到仍存在的第一个模型。"""
    current = _current_model()
    for row in _provider_rows():
        if current in load_json(row["models"], []):
            return
    remaining: list[str] = []
    for row in _provider_rows():
        remaining.extend(load_json(row["models"], []))
    execute(
        "INSERT OR REPLACE INTO settings (key, value) VALUES ('model', ?)",
        (remaining[0] if remaining else "",),
    )


@router.get("/catalog")
def provider_catalog() -> dict:
    """返回内置提供商目录与支持的 API 协议。"""
    return {
        "providers": [
            {
                "key": item["key"],
                "name": item["name"],
                "env": item["env"],
                "protocol": item["protocol"],
                "models": item["models"],
            }
            for item in BUILTIN_CATALOG
        ],
        "protocols": PROTOCOLS,
    }


@router.get("")
def list_providers() -> list[dict]:
    """获取已添加的模型提供商列表。"""
    return [_provider_public(row) for row in _provider_rows()]


@router.post("", status_code=201)
def create_provider(payload: ProviderCreate) -> dict:
    """添加模型供应商（内置目录或自定义 API）。"""
    if payload.kind not in {"builtin", "custom"}:
        raise HTTPException(status_code=422, detail="未知的提供商类型")

    if payload.kind == "builtin":
        entry = find_builtin(payload.provider_key)
        if not entry:
            raise HTTPException(status_code=404, detail="未找到该内置提供商")
        existing = query(
            "SELECT id FROM providers WHERE kind = 'builtin' AND provider_key = ?",
            (payload.provider_key,),
        )
        if existing:
            raise HTTPException(status_code=409, detail=f"{entry['name']} 已添加")
        models = _normalized_models(payload.models) or entry["models"]
        display_name = entry["name"]
        protocol = entry["protocol"]
        api_base = ""
        env_hint = entry["env"]
        provider_key = entry["key"]
    else:
        provider_key = payload.provider_key.strip()
        if not KEY_PATTERN.match(provider_key):
            raise HTTPException(
                status_code=422,
                detail="Provider ID 需以小写字母开头，仅包含小写字母、数字和连字符",
            )
        existing = query("SELECT id FROM providers WHERE provider_key = ?", (provider_key,))
        if existing:
            raise HTTPException(status_code=409, detail=f"Provider ID {provider_key} 已存在")
        display_name = payload.display_name.strip()
        if not display_name:
            raise HTTPException(status_code=422, detail="请填写显示名称")
        if payload.api_protocol not in PROTOCOL_VALUES:
            raise HTTPException(status_code=422, detail="API 协议不支持")
        api_base = payload.api_base.strip()
        if not api_base:
            raise HTTPException(status_code=422, detail="请填写 API 地址")
        models = _normalized_models(payload.models)
        protocol = payload.api_protocol
        env_hint = ""

    configs = _normalized_configs(models, payload.model_configs)
    provider_id = new_id("prv")
    execute(
        "INSERT INTO providers (id, kind, provider_key, display_name, protocol, api_base, "
        "api_key, env_hint, models, model_configs, verified, created_at) "
        "VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?)",
        (
            provider_id,
            payload.kind,
            provider_key,
            display_name,
            protocol,
            api_base,
            payload.api_key.strip(),
            env_hint,
            json.dumps(models, ensure_ascii=False),
            json.dumps(configs, ensure_ascii=False),
            now(),
        ),
    )

    if not _current_model() and models:
        execute("INSERT OR REPLACE INTO settings (key, value) VALUES ('model', ?)", (models[0],))

    return _provider_public(_provider_row(provider_id))


@router.patch("/{provider_id}")
def update_provider(provider_id: str, payload: ProviderUpdate) -> dict:
    """编辑提供商：自定义可修改 ID/协议/地址，另支持密钥、模型与模型配置。"""
    row = _provider_row(provider_id)
    models = load_json(row["models"], [])

    # 内置提供商的连接信息来自内置目录，不允许修改
    if row["kind"] == "builtin" and (
        payload.provider_key is not None
        or payload.api_protocol is not None
        or payload.api_base is not None
    ):
        raise HTTPException(status_code=422, detail="内置提供商不支持修改 Provider ID / 协议 / 地址")

    if payload.provider_key is not None:
        provider_key = payload.provider_key.strip()
        if not KEY_PATTERN.match(provider_key):
            raise HTTPException(
                status_code=422,
                detail="Provider ID 需以小写字母开头，仅包含小写字母、数字和连字符",
            )
        duplicate = query(
            "SELECT id FROM providers WHERE provider_key = ? AND id != ?",
            (provider_key, provider_id),
        )
        if duplicate:
            raise HTTPException(status_code=409, detail=f"Provider ID {provider_key} 已存在")
        execute(
            "UPDATE providers SET provider_key = ? WHERE id = ?", (provider_key, provider_id)
        )

    if payload.api_protocol is not None:
        if payload.api_protocol not in PROTOCOL_VALUES:
            raise HTTPException(status_code=422, detail="API 协议不支持")
        execute(
            "UPDATE providers SET protocol = ? WHERE id = ?",
            (payload.api_protocol, provider_id),
        )

    if payload.api_base is not None:
        api_base = payload.api_base.strip()
        if not api_base:
            raise HTTPException(status_code=422, detail="请填写 API 地址")
        execute("UPDATE providers SET api_base = ? WHERE id = ?", (api_base, provider_id))

    if payload.display_name is not None:
        name = payload.display_name.strip()
        if not name:
            raise HTTPException(status_code=422, detail="显示名称不能为空")
        execute("UPDATE providers SET display_name = ? WHERE id = ?", (name, provider_id))
    if payload.api_key is not None:
        execute(
            "UPDATE providers SET api_key = ? WHERE id = ?",
            (payload.api_key.strip(), provider_id),
        )
    if payload.models is not None:
        models = _normalized_models(payload.models)
        execute(
            "UPDATE providers SET models = ? WHERE id = ?",
            (json.dumps(models, ensure_ascii=False), provider_id),
        )
    if payload.model_configs is not None:
        configs = _normalized_configs(models, payload.model_configs)
        execute(
            "UPDATE providers SET model_configs = ? WHERE id = ?",
            (json.dumps(configs, ensure_ascii=False), provider_id),
        )
    # 配置变更后需要重新验证可用性
    _mark_verified(provider_id, False)
    _ensure_current_model_valid()
    return _provider_public(_provider_row(provider_id))


@router.post("/{provider_id}/verify")
def verify_provider(provider_id: str) -> dict:
    """通过真实请求验证提供商密钥与接口是否可用。"""
    row = _provider_row(provider_id)
    return _verify_provider(row)


@router.post("/{provider_id}/refresh-models")
def refresh_provider_models(provider_id: str) -> dict:
    """使用已保存的密钥实时获取该提供商的可用模型列表。"""
    row = _provider_row(provider_id)
    try:
        models = list_models(row)
    except LLMError as error:
        _mark_verified(provider_id, False)
        raise HTTPException(status_code=502, detail=error.message) from error
    if not models:
        raise HTTPException(status_code=502, detail="模型服务未返回任何可用模型")
    _mark_verified(provider_id, True)
    return {"models": models}


@router.delete("/{provider_id}")
def delete_provider(provider_id: str) -> dict:
    """删除提供商，并在需要时重置当前模型。"""
    row = _provider_row(provider_id)
    execute("DELETE FROM providers WHERE id = ?", (provider_id,))
    _ensure_current_model_valid()
    return {"ok": True, "deleted": row["display_name"]}


@router.post("/fetch-models")
def fetch_models(payload: FetchModelsRequest) -> dict:
    """使用表单中未保存的密钥/地址实时获取可用模型（添加流程使用）。"""
    if payload.kind == "builtin":
        entry = find_builtin(payload.provider_key)
        if not entry:
            raise HTTPException(status_code=404, detail="未找到该内置提供商")
        provider = build_provider(
            "builtin",
            entry["key"],
            entry["protocol"],
            "",
            payload.api_key,
            entry["env"],
        )
    else:
        if payload.api_protocol not in PROTOCOL_VALUES:
            raise HTTPException(status_code=422, detail="API 协议不支持")
        provider = build_provider(
            "custom",
            payload.provider_key,
            payload.api_protocol,
            payload.api_base,
            payload.api_key,
            "",
        )

    try:
        models = list_models(provider)
    except LLMError as error:
        raise HTTPException(status_code=502, detail=error.message) from error
    if not models:
        raise HTTPException(status_code=502, detail="模型服务未返回任何可用模型")
    return {"models": models}
