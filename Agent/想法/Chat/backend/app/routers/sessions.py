import json
from typing import Any

from fastapi import APIRouter, HTTPException, Query

from ..db import execute, load_json, new_id, now, query, row_to_dict
from ..schemas import MessageCreate, SessionCreate, SessionRename
from ..services.llm import (
    LLMError,
    chat,
    count_tokens,
    find_provider_for_model,
    parse_token_label,
)

router = APIRouter(prefix="/api/sessions", tags=["sessions"])

NEW_SESSION_TITLE = "新会话"
# 模型元信息缺失时的上下文窗口占位值（与模型管理页的 1M 占位保持一致）
FALLBACK_CONTEXT_WINDOW = 1_000_000


def _session_or_404(session_id: str) -> dict:
    rows = query("SELECT * FROM sessions WHERE id = ?", (session_id,))
    if not rows:
        raise HTTPException(status_code=404, detail="会话不存在")
    return row_to_dict(rows[0])


def _workspace(workspace_id: str) -> dict:
    rows = query("SELECT * FROM workspaces WHERE id = ?", (workspace_id,))
    if not rows:
        raise HTTPException(status_code=404, detail="工作区不存在")
    return row_to_dict(rows[0])


def _message_public(row: dict) -> dict:
    usage = load_json(row.get("usage") or "{}", {})
    return {
        "id": row["id"],
        "sessionId": row["session_id"],
        "role": row["role"],
        "content": row["content"],
        "round": row["round"],
        "tokens": row["tokens"],
        "trajectory": load_json(row["trajectory"], []),
        # 只有助手消息带用量；历史消息（旧库）为空对象，前端据此隐藏用量徽标
        "usage": usage if isinstance(usage, dict) and usage else None,
        "createdAt": row["created_at"],
    }


def _settings_map() -> dict[str, str]:
    return {row["key"]: row["value"] for row in query("SELECT key, value FROM settings")}


def _int_value(source: dict, *keys: str) -> int:
    """按顺序取第一个可用的数字字段，缺失返回 0。"""
    for key in keys:
        value = source.get(key)
        if isinstance(value, bool) or not isinstance(value, (int, float)):
            continue
        return int(value)
    return 0


def _session_stats(messages: list[dict]) -> dict:
    """汇总会话级用量。

    - 轮次（rounds）：消息里出现过的轮次数量
    - 步数（steps）：成功的模型调用次数（一条助手消息算一步，暂无工具调用）
    - 缓存命中率：缓存读取 Token / 输入总量
    """
    usages = [m["usage"] for m in messages if isinstance(m.get("usage"), dict) and m["usage"]]
    prompt_tokens = sum(_int_value(usage, "promptTokens") for usage in usages)
    completion_tokens = sum(_int_value(usage, "completionTokens") for usage in usages)
    cached_tokens = sum(_int_value(usage, "cachedTokens") for usage in usages)
    cache_write_tokens = sum(_int_value(usage, "cacheWriteTokens") for usage in usages)
    total_tokens = sum(_int_value(usage, "totalTokens") for usage in usages)
    duration_ms = sum(_int_value(usage, "durationMs") for usage in usages)
    ttft_samples = [
        _int_value(usage, "ttftMs") for usage in usages if _int_value(usage, "ttftMs") > 0
    ]
    assistant_count = len([m for m in messages if m["role"] == "assistant"])
    return {
        "rounds": len({m["round"] for m in messages}),
        "steps": len(usages) or assistant_count,
        "promptTokens": prompt_tokens,
        "completionTokens": completion_tokens,
        "cachedTokens": cached_tokens,
        "cacheWriteTokens": cache_write_tokens,
        "totalTokens": total_tokens or sum(m["tokens"] for m in messages),
        "cacheHitRate": round(cached_tokens / prompt_tokens, 4) if prompt_tokens else 0,
        "durationMs": duration_ms,
        "tps": round(completion_tokens / (duration_ms / 1000), 1) if duration_ms else 0,
        "ttftMs": round(sum(ttft_samples) / len(ttft_samples)) if ttft_samples else 0,
    }


def _context_window_tokens(model: str) -> int:
    """读取当前模型的上下文窗口（Token 数）；读不到时用 1M 占位。"""
    if not model:
        return FALLBACK_CONTEXT_WINDOW
    provider = find_provider_for_model(model)
    if provider:
        for config in load_json(provider.get("model_configs") or "[]", []):
            if isinstance(config, dict) and config.get("name") == model:
                tokens = parse_token_label(str(config.get("context_window") or ""))
                if tokens:
                    return tokens
    return FALLBACK_CONTEXT_WINDOW


def _context_stats(messages: list[dict], settings: dict[str, str]) -> dict:
    """上下文占用：已用量 + 窗口大小 + 组成（系统提示词 / 工具定义 / 对话消息）。

    已用量优先取最近一次请求的真实输入 Token；没有真实用量时按字符估算。
    本期没有工具定义，工具部分恒为 0（后续接入工具后从这里回填）。
    """
    system_tokens = count_tokens(settings.get("systemPrompt", ""))
    tool_tokens = 0
    last_usage = next(
        (m["usage"] for m in reversed(messages) if isinstance(m.get("usage"), dict) and m["usage"]),
        None,
    )
    if last_usage:
        used_tokens = _int_value(last_usage, "promptTokens")
    else:
        used_tokens = system_tokens + sum(count_tokens(m["content"]) for m in messages)
    window_tokens = _context_window_tokens(settings.get("model", "").strip())
    return {
        "usedTokens": used_tokens,
        "windowTokens": window_tokens,
        "ratio": round(used_tokens / window_tokens, 4) if window_tokens else 0,
        "systemTokens": system_tokens,
        "toolTokens": tool_tokens,
        "messageTokens": max(0, used_tokens - system_tokens - tool_tokens),
    }


def _session_detail(session: dict) -> dict:
    messages = query(
        "SELECT * FROM messages WHERE session_id = ? ORDER BY created_at ASC, rowid ASC",
        (session["id"],),
    )
    message_list = [_message_public(row_to_dict(row)) for row in messages]
    stats = _session_stats(message_list)
    context = _context_stats(message_list, _settings_map())
    workspace = _workspace(session["workspace_id"])
    return {
        "id": session["id"],
        "workspaceId": session["workspace_id"],
        "workspaceName": workspace["name"],
        "workspacePath": workspace["path"],
        "title": session["title"],
        "isNew": bool(session["is_new"]),
        "createdAt": session["created_at"],
        "updatedAt": session["updated_at"],
        "rounds": stats["rounds"],
        "totalTokens": stats["totalTokens"],
        "stats": stats,
        "context": context,
        "messages": message_list,
    }


def _session_public(row: dict) -> dict:
    last = query(
        "SELECT content FROM messages WHERE session_id = ? ORDER BY created_at DESC LIMIT 1",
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


@router.get("/search")
def search_sessions(q: str = Query(default="")) -> list[dict]:
    """按会话标题搜索，并返回所属工作区名称。"""
    keyword = q.strip()
    if not keyword:
        return []
    rows = query(
        "SELECT s.*, w.name AS workspace_name FROM sessions s "
        "JOIN workspaces w ON w.id = s.workspace_id "
        "WHERE s.title LIKE ? ORDER BY s.updated_at DESC LIMIT 50",
        (f"%{keyword}%",),
    )
    return [
        {
            **_session_public(row_to_dict(row)),
            "workspaceName": row["workspace_name"],
        }
        for row in rows
    ]


@router.post("", status_code=201)
def create_session(payload: SessionCreate) -> dict:
    """在指定工作区创建新会话（同一工作区只保留一个新会话）。"""
    _workspace(payload.workspace_id)
    existing = query(
        "SELECT * FROM sessions WHERE workspace_id = ? AND is_new = 1 ORDER BY created_at DESC LIMIT 1",
        (payload.workspace_id,),
    )
    if existing:
        return {"created": False, "session": _session_detail(row_to_dict(existing[0]))}
    session_id = new_id("ss")
    timestamp = now()
    execute(
        "INSERT INTO sessions (id, workspace_id, title, is_new, created_at, updated_at) "
        "VALUES (?, ?, ?, 1, ?, ?)",
        (session_id, payload.workspace_id, NEW_SESSION_TITLE, timestamp, timestamp),
    )
    return {"created": True, "session": _session_detail(_session_or_404(session_id))}


@router.get("/{session_id}")
def get_session(session_id: str) -> dict:
    return _session_detail(_session_or_404(session_id))


@router.patch("/{session_id}")
def rename_session(session_id: str, payload: SessionRename) -> dict:
    """重命名会话（新会话未产生消息前不允许修改）。"""
    session = _session_or_404(session_id)
    if session["is_new"]:
        raise HTTPException(status_code=400, detail="新会话标题不可修改")
    execute(
        "UPDATE sessions SET title = ?, updated_at = ? WHERE id = ?",
        (payload.title.strip(), now(), session_id),
    )
    return _session_detail(_session_or_404(session_id))


@router.delete("/{session_id}")
def delete_session(session_id: str) -> dict:
    """删除会话及其全部消息。"""
    _session_or_404(session_id)
    execute("DELETE FROM messages WHERE session_id = ?", (session_id,))
    execute("DELETE FROM sessions WHERE id = ?", (session_id,))
    return {"ok": True}


@router.get("/{session_id}/messages")
def list_messages(session_id: str) -> list[dict]:
    _session_or_404(session_id)
    rows = query(
        "SELECT * FROM messages WHERE session_id = ? ORDER BY created_at ASC, rowid ASC",
        (session_id,),
    )
    return [_message_public(row_to_dict(row)) for row in rows]


@router.post("/{session_id}/messages", status_code=201)
def send_message(session_id: str, payload: MessageCreate) -> dict:
    """发送消息：真实调用模型接口，成功后落库用户消息与助手回复。"""
    session = _session_or_404(session_id)
    content = payload.content.strip()
    if not content:
        raise HTTPException(status_code=422, detail="消息内容不能为空")
    settings = _settings_map()
    model = settings.get("model", "").strip()
    if not model:
        raise HTTPException(status_code=400, detail="请先在设置中选择当前使用的模型")
    provider = find_provider_for_model(model)
    if not provider:
        raise HTTPException(
            status_code=400,
            detail=f"未找到模型 {model} 对应的提供商，请先在设置中添加模型供应商",
        )

    rounds = query("SELECT MAX(round) AS r FROM messages WHERE session_id = ?", (session_id,))
    round_no = (rounds[0]["r"] or 0) + 1

    previous = query(
        "SELECT role, content FROM messages WHERE session_id = ? ORDER BY created_at ASC, rowid ASC",
        (session_id,),
    )
    history = [
        {"role": row["role"], "content": row["content"]}
        for row in previous
        if row["role"] in {"user", "assistant"}
    ]
    history.append({"role": "user", "content": content})

    try:
        reply = chat(
            provider,
            model,
            history,
            settings.get("systemPrompt", ""),
            float(settings.get("temperature", "0.7")),
            int(settings.get("maxTokens", "4096")),
        )
    except LLMError as error:
        raise HTTPException(status_code=502, detail=error.message) from error

    prompt_tokens = int(reply.get("prompt_tokens") or 0) or count_tokens(content)
    completion_tokens = int(reply.get("completion_tokens") or 0) or count_tokens(
        reply.get("content", "")
    )
    user_tokens = count_tokens(content)
    timestamp = now()

    # 本轮用量明细：缓存命中/写入、耗时与输出速度，供消息下方的「用量」浮层展示
    duration_ms = int(reply.get("duration_ms") or 0)
    cached_tokens = int(reply.get("cached_tokens") or 0)
    cache_write_tokens = int(reply.get("cache_write_tokens") or 0)
    usage = {
        "promptTokens": prompt_tokens,
        "completionTokens": completion_tokens,
        "cachedTokens": cached_tokens,
        "cacheWriteTokens": cache_write_tokens,
        "uncachedInputTokens": max(0, prompt_tokens - cached_tokens),
        "totalTokens": prompt_tokens + completion_tokens,
        "cacheHitRate": round(cached_tokens / prompt_tokens, 4) if prompt_tokens else 0,
        "durationMs": duration_ms,
        # 非流式请求无法测到首 Token 时间，先固定为 0（前端显示「—」）
        "ttftMs": 0,
        "tps": round(completion_tokens / (duration_ms / 1000), 1) if duration_ms else 0,
        "model": model,
        "provider": provider["display_name"],
        "providerKey": provider["provider_key"],
    }

    execute(
        "INSERT INTO messages (id, session_id, role, content, round, tokens, trajectory, created_at) "
        "VALUES (?, ?, 'user', ?, ?, ?, '[]', ?)",
        (new_id("msg"), session_id, content, round_no, user_tokens, timestamp),
    )

    trajectory = [
        {
            "type": "analysis",
            "title": "准备对话上下文",
            "detail": f"历史消息 {len(history) - 1} 条，模型 {model}",
            "status": "done",
        },
        {
            "type": "tool",
            "title": f"调用 {provider['display_name']}",
            "detail": f"{provider['protocol']} → {reply.get('endpoint', '')}",
            "status": "done",
        },
        {
            "type": "answer",
            "title": "生成回复",
            "detail": f"输入 {prompt_tokens} Token · 输出 {completion_tokens} Token",
            "status": "done",
        },
    ]

    execute(
        "INSERT INTO messages (id, session_id, role, content, round, tokens, trajectory, usage, created_at) "
        "VALUES (?, ?, 'assistant', ?, ?, ?, ?, ?, ?)",
        (
            new_id("msg"),
            session_id,
            reply["content"],
            round_no,
            prompt_tokens + completion_tokens,
            json.dumps(trajectory, ensure_ascii=False),
            json.dumps(usage, ensure_ascii=False),
            now(),
        ),
    )

    title = session["title"]
    is_new = session["is_new"]
    if is_new:
        first_line = content.splitlines()[0]
        title = first_line[:24] + ("…" if len(first_line) > 24 else "")
        is_new = 0
    execute(
        "UPDATE sessions SET title = ?, is_new = ?, updated_at = ? WHERE id = ?",
        (title, is_new, now(), session_id),
    )
    return _session_detail(_session_or_404(session_id))
