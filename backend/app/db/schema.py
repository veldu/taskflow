"""Migraciones versionadas (Alembic) y copias de seguridad de la base de datos local."""
import logging
import sqlite3
from contextlib import closing
from datetime import datetime
from pathlib import Path
from typing import Optional

from alembic import command
from alembic.config import Config
from alembic.runtime.migration import MigrationContext
from alembic.script import ScriptDirectory
from sqlalchemy import create_engine

logger = logging.getLogger(__name__)

MIGRATIONS_DIR = Path(__file__).resolve().parent / "migrations"
MAX_BACKUPS = 10


def _alembic_config() -> Config:
    config = Config()
    config.set_main_option("script_location", str(MIGRATIONS_DIR))
    return config


def create_backup(database_path: Path) -> Path:
    """Copia consistente aunque la base de datos esté en uso. Conserva las `MAX_BACKUPS` últimas."""
    backup_dir = database_path.parent / "backups"
    backup_dir.mkdir(exist_ok=True)
    backup_path = backup_dir / f"taskflow-{datetime.now():%Y%m%d-%H%M%S-%f}.db"

    with closing(sqlite3.connect(database_path)) as source, closing(sqlite3.connect(backup_path)) as target:
        source.backup(target)

    for old_backup in sorted(backup_dir.glob("taskflow-*.db"))[:-MAX_BACKUPS]:
        old_backup.unlink()
    logger.info("Copia de seguridad creada: %s", backup_path)
    return backup_path


def _has_backup_from_today(database_path: Path) -> bool:
    return any((database_path.parent / "backups").glob(f"taskflow-{datetime.now():%Y%m%d}-*.db"))


def upgrade_database(database_path: Path) -> Optional[Path]:
    """Lleva la base de datos a la última versión. Copia antes de migrar y una vez al día."""
    has_data = database_path.exists() and database_path.stat().st_size > 0
    config = _alembic_config()
    engine = create_engine(f"sqlite:///{database_path}")
    backup_path = None
    try:
        with engine.begin() as connection:
            current = MigrationContext.configure(connection).get_current_revision()
        is_outdated = current != ScriptDirectory.from_config(config).get_current_head()

        if has_data and (is_outdated or not _has_backup_from_today(database_path)):
            backup_path = create_backup(database_path)
        if is_outdated:
            with engine.begin() as connection:
                config.attributes["connection"] = connection
                command.upgrade(config, "head")
    finally:
        engine.dispose()
    return backup_path
