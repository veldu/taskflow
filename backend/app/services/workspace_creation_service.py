from app.features import workspace_creation

__all__ = [name for name in dir(workspace_creation) if not name.startswith("__")]

globals().update({name: getattr(workspace_creation, name) for name in __all__})

