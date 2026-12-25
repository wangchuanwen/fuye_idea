"""接口请求/响应数据结构定义（Pydantic 模型）。"""

from typing import Optional

from pydantic import BaseModel, Field


class WorkspaceCreate(BaseModel):
    """登记工作区请求体。

    - path：宿主机上已存在的绝对路径（关联本地目录，不复制、不读取内容）；
    - folder/name：不传 path 时用于创建由应用托管的空目录（兼容与测试用）。
    """

    path: Optional[str] = Field(default=None, max_length=1024)
    folder: Optional[str] = Field(default=None, max_length=60)
    name: Optional[str] = Field(default=None, max_length=60)
    use_picker: bool = False


class WorkspaceRename(BaseModel):
    """重命名工作区请求体。"""

    name: str = Field(min_length=1, max_length=60)


class SessionCreate(BaseModel):
    """创建会话请求体。"""

    workspace_id: str


class SessionRename(BaseModel):
    """重命名会话请求体。"""

    title: str = Field(min_length=1, max_length=80)


class MessageCreate(BaseModel):
    """发送消息请求体。"""

    content: str = Field(min_length=1, max_length=20000)


class SettingsUpdate(BaseModel):
    """更新全局设置请求体，未传字段表示保持不变。"""

    theme: Optional[str] = None
    model: Optional[str] = None
    temperature: Optional[float] = None
    maxTokens: Optional[int] = None
    systemPrompt: Optional[str] = None
    nickname: Optional[str] = None


class ReasoningTier(BaseModel):
    """模型推理等级的一个档位配置。"""

    level: str = "low"
    api_value: str = ""


class ModelConfig(BaseModel):
    """单个模型的元信息配置（模型名称、窗口、输出、输入类型、推理档位）。"""

    name: str
    display_name: str = ""
    context_window: str = ""
    max_output: str = ""
    input_text: bool = True
    input_image: bool = True
    reasoning_enabled: bool = False
    reasoning_tiers: list[ReasoningTier] = Field(default_factory=list)


class ProviderCreate(BaseModel):
    """新建模型提供商请求体。"""

    kind: str = "builtin"
    provider_key: str = ""
    display_name: str = ""
    api_protocol: str = "openai-chat"
    api_base: str = ""
    api_key: str = ""
    models: list[str] = Field(default_factory=list)
    model_configs: list[ModelConfig] = Field(default_factory=list)


class ProviderUpdate(BaseModel):
    """编辑模型提供商请求体，未传字段表示保持不变。"""

    provider_key: Optional[str] = None
    display_name: Optional[str] = None
    api_protocol: Optional[str] = None
    api_base: Optional[str] = None
    api_key: Optional[str] = None
    models: Optional[list[str]] = None
    model_configs: Optional[list[ModelConfig]] = None


class FetchModelsRequest(BaseModel):
    """使用表单参数实时获取可用模型列表的请求体。"""

    kind: str = "builtin"
    provider_key: str = ""
    api_protocol: str = "openai-chat"
    api_base: str = ""
    api_key: str = ""
