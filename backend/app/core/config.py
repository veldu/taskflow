import os
from pathlib import Path

BACKEND_DIR = Path(__file__).resolve().parents[2]


def get_data_dir() -> Path:
    """Carpeta de la base de datos y sus copias. La app instalada define `TASKFLOW_DATA_DIR`."""
    configured = os.getenv("TASKFLOW_DATA_DIR", "").strip()
    data_dir = Path(configured).expanduser() if configured else BACKEND_DIR
    data_dir.mkdir(parents=True, exist_ok=True)
    return data_dir


def get_database_url() -> str:
    return f"sqlite+aiosqlite:///{get_data_dir() / 'taskflow.db'}"


def is_sql_echo_enabled() -> bool:
    return os.getenv("TASKFLOW_SQL_ECHO", "").strip() == "1"
