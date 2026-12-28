from typing import List

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.database import get_session
from app.features.workspace_creation.builder import build_workspace_from_blueprint
from app.features.workspace_templates.catalog import TEMPLATES
from app.schemas.workspace import WorkspaceRead
from app.schemas.workspace_template import WorkspaceTemplateRead

router = APIRouter()


@router.get("/", response_model=List[WorkspaceTemplateRead])
async def list_workspace_templates():
    return [
        WorkspaceTemplateRead(
            id=template.id,
            name=template.name,
            description=template.description,
            widget_types=[module.module_type for module in template.blueprint.modules],
        )
        for template in TEMPLATES
    ]


@router.post("/{template_id}/workspaces", response_model=WorkspaceRead)
async def create_workspace_from_template(template_id: str, session: AsyncSession = Depends(get_session)):
    template = next((template for template in TEMPLATES if template.id == template_id), None)
    if template is None:
        raise HTTPException(status_code=404, detail="Template not found.")
    workspace = await build_workspace_from_blueprint(
        session, template.blueprint, metadata={"template_id": template.id}
    )
    await session.commit()
    return workspace
