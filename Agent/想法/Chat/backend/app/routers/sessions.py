import json
from typing import Any

from fastapi import APIRouter, HTTPException, Query

from ..db import execute, load_json, new_id, now, query, row_to_dict
from ..schemas import MessageCreate, SessionCreate, SessionRename
from ..services.llm import LLMError, chat, count_tokens, find_provider_for_model

router = APIRouter(prefix="/api/sessions", tags=["sessions"])

NEW_SESSION_TITLE = "新会话"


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
    return {
        "id": row["id"],
        "sessionId": row["session_id"],
        "role": row["role"],
        "content": row["content"],
        "round": row["round"],
        "tokens": row["tokens"],
        "trajectory": load_json(row["trajectory"], []),
        "createdAt": row["created_at"],
    }


def _session_detail(session: dict) -> dict:
    messages = query(
        "SELECT * FROM messages WHERE session_id = ? ORDER BY created_at ASC, rowid ASC",
        (session["id"],),
    )
    message_list = [_message_public(row_to_dict(row)) for row in messages]
    total_tokens = sum(m["tokens"] for m in message_list)
    rounds = sorted({m["round"] for m in message_list})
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
        "rounds": len(rounds),
        "totalTokens": total_tokens,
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
    settings = {row["key"]: row["value"] for row in query("SELECT key, value FROM settings")}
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
        "INSERT INTO messages (id, session_id, role, content, round, tokens, trajectory, created_at) "
        "VALUES (?, ?, 'assistant', ?, ?, ?, ?, ?)",
        (
            new_id("msg"),
            session_id,
            reply["content"],
            round_no,
            prompt_tokens + completion_tokens,
            json.dumps(trajectory, ensure_ascii=False),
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
