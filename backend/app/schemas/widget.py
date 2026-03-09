from pydantic import BaseModel
from typing import Dict, Any

class WidgetLayoutUpdate(BaseModel):
    """
    Playload esperado la posición de una widget en el canvas.
    """
    layout: Dict[str, Any]