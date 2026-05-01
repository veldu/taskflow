from pydantic import BaseModel
from typing import Optional, Dict, Any

class WidgetCreate(BaseModel):
    name: str
    type: str
    workspace_id: str
    page_id: Optional[str] = None
    # Notes widgets persist TipTap HTML in config.content with content_format='html'.
    config: Optional[Dict[str, Any]] = {}
    layout: Optional[Dict[str, Any]] = {}

class WidgetLayoutUpdate(BaseModel):
    """
    Playload esperado la posición de una widget en el canvas.
    """
    layout: Dict[str, Any]

class WidgetUpdateConfig(BaseModel):
    config: Dict[str, Any]


class WidgetRename(BaseModel):
    name: str
