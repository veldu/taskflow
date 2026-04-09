from __future__ import annotations
from . import workspace_creation_draft as _draft

globals().update({name: getattr(_draft, name) for name in dir(_draft) if not (name.startswith("__") and name.endswith("__"))})
