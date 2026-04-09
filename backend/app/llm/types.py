from enum import Enum
from typing import List, Optional

from pydantic import BaseModel, Field


class LLMModelRole(str, Enum):
    SPOTLIGHT = "spotlight"
    CREATE = "create"


class LLMMessage(BaseModel):
    role: str
    content: str


class LLMUsage(BaseModel):
    prompt_tokens: int = 0
    completion_tokens: int = 0
    total_tokens: int = 0


class LLMGenerationOptions(BaseModel):
    max_tokens: int = 512
    temperature: float = 0.1


class LLMRequest(BaseModel):
    messages: List[LLMMessage]
    model_name: str
    options: LLMGenerationOptions = Field(default_factory=LLMGenerationOptions)


class LLMResult(BaseModel):
    text: str
    finish_reason: str = "stop"
    usage: LLMUsage = Field(default_factory=LLMUsage)


class LLMStreamChunk(BaseModel):
    delta: str
    done: bool = False
    result: Optional[LLMResult] = None

