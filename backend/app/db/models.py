import uuid
from datetime import datetime
from typing import Optional, List, Dict, Any
from sqlmodel import SQLModel, Field, Relationship
from sqlalchemy import Column, JSON

# --- WORKSPACE ---
class Workspace(SQLModel, table=True):
    # Generamos UUIDs por defecto como strings
    id: str = Field(default_factory=lambda: str(uuid.uuid4()), primary_key=True)
    name: str = Field(index=True)
    description: Optional[str] = None
    created_at: datetime = Field(default_factory=datetime.utcnow)
    updated_at: datetime = Field(default_factory=datetime.utcnow)
    
    # Columna Documental: Metadatos globales del lienzo
    metadata_config: Dict[str, Any] = Field(default_factory=dict, sa_column=Column(JSON))
    
    # Relación uno-a-muchos con Widgets
    widgets: List["Widget"] = Relationship(back_populates="workspace")


# --- WIDGET ---
class Widget(SQLModel, table=True):
    id: str = Field(default_factory=lambda: str(uuid.uuid4()), primary_key=True)
    workspace_id: str = Field(foreign_key="workspace.id", index=True)
    type: str = Field(index=True) # ej: "kanban", "notes"
    name: str = Field(default="Nuevo Widget")
    
    # Columnas Documentales (JSON)
    # layout: {x, y, w, h, zIndex}
    layout: Dict[str, Any] = Field(default_factory=dict, sa_column=Column(JSON))
    # config: {title, color_theme, columns...}
    config: Dict[str, Any] = Field(default_factory=dict, sa_column=Column(JSON))
    
    # Relación inversa
    workspace: Optional[Workspace] = Relationship(back_populates="widgets")