from typing import List

from pydantic import BaseModel

from app.schemas.workspace_creation import WorkspaceCreationBlueprint


class WorkspaceTemplate(BaseModel):
    id: str
    name: str
    description: str
    blueprint: WorkspaceCreationBlueprint


class WorkspaceTemplateRead(BaseModel):
    id: str
    name: str
    description: str
    widget_types: List[str]
