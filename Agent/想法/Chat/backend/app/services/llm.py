"""模型调用服务：按协议请求厂商接口，解析回复、Token 用量与模型元信息。"""

import os
import time
from typing import Any

import httpx

from ..db import load_json, query, row_to_dict

TIMEOUT = httpx.Timeout(60.0, connect=10.0)

BUILTIN_BASES = {
    "openai": "https://api.openai.com/v1",
    "anthropic": "https://api.anthropic.com/v1",
    "kimi": "https://api.moonshot.cn/v1",
    "deepseek": "https://api.deepseek.com/v1",
    "google-gemini": "https://generativelanguage.googleapis.com/v1beta",
    "amazon-bedrock": "",
}


class LLMError(Exception):
    def __init__(self, message: str) -> None:
        super().__init__(message)
        self.message = message


def count_tokens(text: str) -> int:
    """粗略估算文本 Token 数（中文按字、其他按 4 字符）。"""
    if not text:
        return 0
    chinese = sum(1 for ch in text if "\u4e00" <= ch <= "\u9fff")
    others = len(text) - chinese
    return max(1, chinese + (others + 3) // 4)


def _providers() -> list[dict]:
    return [row_to_dict(row) for row in query("SELECT * FROM providers ORDER BY created_at ASC")]


def find_provider_for_model(model: str) -> dict | None:
    """根据模型名称找到对应的提供商记录。"""
    for provider in _providers():
        if model in load_json(provider["models"], []):
            return provider
    return None


def _api_key(provider: dict) -> str:
    """读取提供商保存的密钥，未保存时回退到约定的环境变量。"""
    key = (provider.get("api_key") or "").strip()
    if key:
        return key
    env_hint = provider.get("env_hint") or ""
    if env_hint:
        return os.environ.get(env_hint, "").strip()
    return ""


def build_provider(
    kind: str,
    provider_key: str,
    protocol: str,
    api_base: str,
    api_key: str,
    env_hint: str,
) -> dict:
    """构造一个临时的提供商配置（添加/编辑表单验证用）。"""
    return {
        "kind": kind,
        "provider_key": provider_key,
        "protocol": protocol,
        "api_base": api_base,
        "api_key": api_key,
        "env_hint": env_hint,
        "display_name": provider_key,
    }


def _base_url(provider: dict) -> str:
    """解析提供商的实际 API Base URL。"""
    base = (provider.get("api_base") or "").strip()
    if not base:
        base = BUILTIN_BASES.get(provider.get("provider_key", ""), "")
    if not base:
        raise LLMError("该提供商暂不支持此操作，请配置 API 地址")
    return base.rstrip("/")


def _require_key(provider: dict) -> str:
    """获取密钥，缺失时抛出带提示的 LLMError。"""
    key = _api_key(provider)
    if not key:
        env = provider.get("env_hint") or ""
        hint = f"，或配置环境变量 {env}" if env else ""
        raise LLMError(f"未检测到 API 密钥，请在设置中填写{hint}")
    return key


def _error_detail(response: httpx.Response) -> str:
    text = response.text.strip()
    try:
        data = response.json()
        if isinstance(data, dict):
            error = data.get("error")
            if isinstance(error, dict) and error.get("message"):
                return str(error["message"])[:300]
            if isinstance(data.get("message"), str):
                return data["message"][:300]
    except ValueError:
        pass
    return text[:300] or f"HTTP {response.status_code}"


def _post(url: str, headers: dict, payload: dict) -> tuple[dict, int]:
    """发送 JSON POST 请求，返回（响应数据, 实测耗时毫秒）。"""
    started = time.perf_counter()
    try:
        with httpx.Client(timeout=TIMEOUT) as client:
            response = client.post(url, headers=headers, json=payload)
    except httpx.HTTPError as error:
        raise LLMError(f"请求模型服务失败：{error}") from error
    duration_ms = int((time.perf_counter() - started) * 1000)
    if response.status_code >= 400:
        raise LLMError(f"模型服务返回错误（{response.status_code}）：{_error_detail(response)}")
    try:
        return response.json(), duration_ms
    except ValueError as error:
        raise LLMError("模型服务返回了非 JSON 响应") from error


def _get(url: str, headers: dict, params: dict | None = None) -> dict:
    """发送 GET 请求并统一处理 HTTP 错误。"""
    try:
        with httpx.Client(timeout=TIMEOUT) as client:
            response = client.get(url, headers=headers, params=params)
    except httpx.HTTPError as error:
        raise LLMError(f"请求模型服务失败：{error}") from error
    if response.status_code >= 400:
        raise LLMError(f"模型服务返回错误（{response.status_code}）：{_error_detail(response)}")
    try:
        return response.json()
    except ValueError as error:
        raise LLMError("模型服务返回了非 JSON 响应") from error


def _int_field(source: Any, *keys: str) -> int:
    """按顺序取第一个合法的整数字段，缺失或类型不符返回 0。"""
    if not isinstance(source, dict):
        return 0
    for key in keys:
        value = source.get(key)
        if isinstance(value, bool) or not isinstance(value, (int, float)):
            continue
        return int(value)
    return 0


def _cached_input_tokens(usage: dict) -> int:
    """读取 OpenAI 系响应里的缓存命中 Token。

    兼容两种常见写法：`prompt_tokens_details.cached_tokens`
    （OpenAI / 部分兼容实现）与 DeepSeek 的顶层 `prompt_cache_hit_tokens`。
    """
    details = usage.get("prompt_tokens_details") or usage.get("input_tokens_details") or {}
    return _int_field(usage, "prompt_cache_hit_tokens") or _int_field(details, "cached_tokens")


def _chat_result(
    content: str,
    prompt_tokens: int,
    completion_tokens: int,
    cached_tokens: int,
    cache_write_tokens: int,
    endpoint: str,
    duration_ms: int,
) -> dict[str, Any]:
    """统一整理各协议的回复与用量。

    `prompt_tokens` 约定为**输入总量**（含缓存命中部分），这样上层可以直接用
    `prompt_tokens - cached_tokens` 得到未缓存输入，不必再按协议分支。
    """
    return {
        "content": content,
        "prompt_tokens": prompt_tokens,
        "completion_tokens": completion_tokens,
        "cached_tokens": cached_tokens,
        "cache_write_tokens": cache_write_tokens,
        "total_tokens": prompt_tokens + completion_tokens,
        "endpoint": endpoint,
        "duration_ms": duration_ms,
    }


def chat(
    provider: dict,
    model: str,
    history: list[dict],
    system_prompt: str,
    temperature: float,
    max_tokens: int,
) -> dict[str, Any]:
    """按协议调用模型聊天接口，返回回复内容与 Token 用量。"""
    protocol = provider.get("protocol") or "openai-chat"
    key = _require_key(provider)
    base = _base_url(provider)
    endpoint = base

    if protocol in {"openai-chat", "openai-responses"}:
        headers = {"Authorization": f"Bearer {key}", "Content-Type": "application/json"}
        if protocol == "openai-chat":
            endpoint = f"{base}/chat/completions"
            payload: dict[str, Any] = {
                "model": model,
                "messages": ([{"role": "system", "content": system_prompt}] if system_prompt else [])
                + history,
                "temperature": temperature,
                "max_tokens": max_tokens,
            }
            data, duration_ms = _post(endpoint, headers, payload)
            try:
                content = data["choices"][0]["message"]["content"] or ""
            except (KeyError, IndexError, TypeError) as error:
                raise LLMError("模型服务响应格式异常，未找到回复内容") from error
            usage = data.get("usage") or {}
            return _chat_result(
                content=content,
                prompt_tokens=_int_field(usage, "prompt_tokens", "input_tokens"),
                completion_tokens=_int_field(usage, "completion_tokens", "output_tokens"),
                cached_tokens=_cached_input_tokens(usage),
                cache_write_tokens=0,
                endpoint=endpoint,
                duration_ms=duration_ms,
            )

        endpoint = f"{base}/responses"
        payload = {
            "model": model,
            "input": history,
            "instructions": system_prompt or None,
            "temperature": temperature,
            "max_output_tokens": max_tokens,
        }
        data, duration_ms = _post(endpoint, headers, payload)
        content = data.get("output_text")
        if not content:
            parts: list[str] = []
            for item in data.get("output") or []:
                if not isinstance(item, dict):
                    continue
                for block in item.get("content") or []:
                    if isinstance(block, dict) and isinstance(block.get("text"), str):
                        parts.append(block["text"])
            content = "".join(parts)
        if not content:
            raise LLMError("模型服务响应格式异常，未找到回复内容")
        usage = data.get("usage") or {}
        return _chat_result(
            content=content,
            prompt_tokens=_int_field(usage, "input_tokens", "prompt_tokens"),
            completion_tokens=_int_field(usage, "output_tokens", "completion_tokens"),
            cached_tokens=_cached_input_tokens(usage),
            cache_write_tokens=0,
            endpoint=endpoint,
            duration_ms=duration_ms,
        )

    if protocol == "anthropic-messages":
        endpoint = f"{base}/messages"
        headers = {
            "x-api-key": key,
            "anthropic-version": "2023-06-01",
            "Content-Type": "application/json",
        }
        payload = {
            "model": model,
            "max_tokens": max_tokens,
            "temperature": temperature,
            "messages": [
                {"role": item["role"], "content": item["content"]}
                for item in history
                if item["role"] in {"user", "assistant"}
            ],
        }
        if system_prompt:
            payload["system"] = system_prompt
        data, duration_ms = _post(endpoint, headers, payload)
        try:
            segments = data.get("content") or []
            content = "".join(
                str(seg.get("text", "")) for seg in segments if isinstance(seg, dict)
            )
        except (AttributeError, TypeError) as error:
            raise LLMError("模型服务响应格式异常，未找到回复内容") from error
        if not content:
            raise LLMError("模型服务响应格式异常，未找到回复内容")
        usage = data.get("usage") or {}
        # Anthropic 的 input_tokens **不含**缓存读写，需要相加才是完整输入量
        cache_read = _int_field(usage, "cache_read_input_tokens")
        cache_write = _int_field(usage, "cache_creation_input_tokens")
        return _chat_result(
            content=content,
            prompt_tokens=_int_field(usage, "input_tokens") + cache_read + cache_write,
            completion_tokens=_int_field(usage, "output_tokens"),
            cached_tokens=cache_read,
            cache_write_tokens=cache_write,
            endpoint=endpoint,
            duration_ms=duration_ms,
        )

    if protocol == "gemini-generate":
        endpoint = f"{base}/models/{model}:generateContent"
        headers = {"Content-Type": "application/json"}
        payload = {
            "contents": [
                {
                    "role": "model" if item["role"] == "assistant" else "user",
                    "parts": [{"text": item["content"]}],
                }
                for item in history
            ],
            "generationConfig": {
                "temperature": temperature,
                "maxOutputTokens": max_tokens,
            },
        }
        if system_prompt:
            payload["systemInstruction"] = {"parts": [{"text": system_prompt}]}
        data, duration_ms = _post_with_params(endpoint, headers, payload, {"key": key})
        try:
            candidates = data.get("candidates") or []
            parts = candidates[0]["content"]["parts"]
            content = "".join(str(part.get("text", "")) for part in parts if isinstance(part, dict))
        except (KeyError, IndexError, TypeError) as error:
            raise LLMError("模型服务响应格式异常，未找到回复内容") from error
        if not content:
            raise LLMError("模型服务响应格式异常，未找到回复内容")
        usage = data.get("usageMetadata") or {}
        return _chat_result(
            content=content,
            prompt_tokens=_int_field(usage, "promptTokenCount"),
            completion_tokens=_int_field(usage, "candidatesTokenCount"),
            cached_tokens=_int_field(usage, "cachedContentTokenCount"),
            cache_write_tokens=0,
            endpoint=endpoint,
            duration_ms=duration_ms,
        )

    raise LLMError(f"暂不支持协议 {protocol} 的真实调用")


def _post_with_params(
    url: str, headers: dict, payload: dict, params: dict[str, str]
) -> tuple[dict, int]:
    """带查询参数的 POST 请求（Gemini 使用），返回（响应数据, 实测耗时毫秒）。"""
    started = time.perf_counter()
    try:
        with httpx.Client(timeout=TIMEOUT) as client:
            response = client.post(url, headers=headers, json=payload, params=params)
    except httpx.HTTPError as error:
        raise LLMError(f"请求模型服务失败：{error}") from error
    duration_ms = int((time.perf_counter() - started) * 1000)
    if response.status_code >= 400:
        raise LLMError(f"模型服务返回错误（{response.status_code}）：{_error_detail(response)}")
    try:
        return response.json(), duration_ms
    except ValueError as error:
        raise LLMError("模型服务返回了非 JSON 响应") from error


def _format_tokens(value: Any) -> str | None:
    """把数值格式化为 128K / 1M 形式。"""
    if isinstance(value, bool) or not isinstance(value, (int, float)):
        return None
    number = int(value)
    if number <= 0:
        return None
    if number >= 1_000_000:
        text = f"{number / 1_000_000:.1f}".rstrip("0").rstrip(".")
        return f"{text}M"
    if number >= 1000:
        return f"{round(number / 1000)}K"
    return str(number)


def parse_token_label(label: str) -> int:
    """把 "1M" / "128K" / "1,000,000" 这类标签解析成 Token 数；无法解析返回 0。"""
    text = (label or "").strip().upper().replace(",", "").replace(" ", "")
    if not text:
        return 0
    multiplier = 1
    if text.endswith("K"):
        multiplier = 1_000
        text = text[:-1]
    elif text.endswith("M"):
        multiplier = 1_000_000
        text = text[:-1]
    elif text.endswith("B"):
        multiplier = 1_000_000_000
        text = text[:-1]
    try:
        number = float(text)
    except ValueError:
        return 0
    return int(number * multiplier) if number > 0 else 0


def _model_meta(item: dict) -> dict:
    """从模型条目中解析上下文窗口与最大输出。"""
    context = (
        item.get("context_length")
        or item.get("context_window")
        or item.get("input_token_limit")
        or item.get("max_context_length")
        or item.get("inputTokenLimit")
    )
    max_output = (
        item.get("max_completion_tokens")
        or item.get("max_output_tokens")
        or item.get("output_token_limit")
        or item.get("outputTokenLimit")
    )
    top_provider = item.get("top_provider")
    if not max_output and isinstance(top_provider, dict):
        max_output = top_provider.get("max_completion_tokens")
    return {
        "contextWindow": _format_tokens(context),
        "maxOutput": _format_tokens(max_output),
    }


def _model_entries(items: list) -> list[dict]:
    """对模型列表去重并补齐元信息，保持厂商原始顺序。"""
    result: list[dict] = []
    seen: set[str] = set()
    for item in items:
        if not isinstance(item, dict):
            continue
        model_id = item.get("id")
        if not model_id:
            model_id = str(item.get("name") or "").replace("models/", "")
        model_id = str(model_id or "").strip()
        if not model_id or model_id in seen:
            continue
        seen.add(model_id)
        entry = {"id": model_id, **_model_meta(item)}
        result.append(entry)
    return result


def list_models(provider: dict) -> list[dict]:
    """按协议请求厂商模型列表，保留原始顺序并解析元信息。"""
    protocol = provider.get("protocol") or "openai-chat"
    key = _require_key(provider)
    base = _base_url(provider)

    if protocol in {"openai-chat", "openai-responses"}:
        data = _get(
            f"{base}/models",
            {"Authorization": f"Bearer {key}", "Content-Type": "application/json"},
        )
        items = data.get("data") if isinstance(data, dict) else None
        if not isinstance(items, list):
            raise LLMError("模型服务返回格式异常，未找到模型列表")
        return _model_entries(items)

    if protocol == "anthropic-messages":
        data = _get(
            f"{base}/models",
            {
                "x-api-key": key,
                "anthropic-version": "2023-06-01",
                "Content-Type": "application/json",
            },
        )
        items = data.get("data") if isinstance(data, dict) else None
        if not isinstance(items, list):
            raise LLMError("模型服务返回格式异常，未找到模型列表")
        return _model_entries(items)

    if protocol == "gemini-generate":
        data = _get(f"{base}/models", {"Content-Type": "application/json"}, {"key": key})
        items = data.get("models") if isinstance(data, dict) else None
        if not isinstance(items, list):
            raise LLMError("模型服务返回格式异常，未找到模型列表")
        filtered = [
            item
            for item in items
            if isinstance(item, dict)
            and "generateContent" in (item.get("supportedGenerationMethods") or [])
        ]
        return _model_entries(filtered)

    raise LLMError(f"暂不支持为协议 {protocol} 获取模型列表")
