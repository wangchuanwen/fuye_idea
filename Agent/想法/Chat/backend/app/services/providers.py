BUILTIN_CATALOG: list[dict] = [
    {
        "key": "openai",
        "name": "OpenAI",
        "env": "OPENAI_API_KEY",
        "protocol": "openai-chat",
        "models": ["gpt-4o", "gpt-4o-mini", "gpt-4.1", "o3-mini"],
    },
    {
        "key": "anthropic",
        "name": "Anthropic",
        "env": "ANTHROPIC_API_KEY",
        "protocol": "anthropic-messages",
        "models": ["claude-sonnet-4-20250514", "claude-3-7-sonnet-latest", "claude-3-5-haiku-latest"],
    },
    {
        "key": "kimi",
        "name": "Kimi (Moonshot)",
        "env": "MOONSHOT_API_KEY",
        "protocol": "openai-chat",
        "models": ["kimi-k2-0711-preview", "moonshot-v1-128k", "moonshot-v1-32k"],
    },
    {
        "key": "deepseek",
        "name": "DeepSeek",
        "env": "DEEPSEEK_API_KEY",
        "protocol": "openai-chat",
        "models": ["deepseek-chat", "deepseek-reasoner"],
    },
    {
        "key": "google-gemini",
        "name": "Google Gemini",
        "env": "GEMINI_API_KEY",
        "protocol": "gemini-generate",
        "models": ["gemini-2.5-pro", "gemini-2.5-flash"],
    },
    {
        "key": "amazon-bedrock",
        "name": "Amazon Bedrock",
        "env": "AWS_BEARER_TOKEN_BEDROCK",
        "protocol": "openai-chat",
        "models": [
            "anthropic.claude-3-5-sonnet-20241022-v2:0",
            "amazon.nova-pro-v1:0",
            "amazon.nova-lite-v1:0",
        ],
    },
]

PROTOCOLS = [
    {"value": "openai-chat", "label": "OpenAI Chat Completions"},
    {"value": "openai-responses", "label": "OpenAI Responses"},
    {"value": "anthropic-messages", "label": "Anthropic Messages"},
    {"value": "gemini-generate", "label": "Gemini GenerateContent"},
]

CUSTOM_DEFAULT_MODELS: dict[str, list[str]] = {
    "openai-chat": ["gpt-4o", "gpt-4o-mini", "gpt-4.1-mini"],
    "openai-responses": ["gpt-4.1", "o4-mini"],
    "anthropic-messages": ["claude-sonnet-4-20250514", "claude-3-5-haiku-latest"],
    "gemini-generate": ["gemini-2.5-pro", "gemini-2.5-flash"],
}


def find_builtin(key: str) -> dict | None:
    for item in BUILTIN_CATALOG:
        if item["key"] == key:
            return item
    return None
