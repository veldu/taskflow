from datetime import datetime, timezone


def utcnow() -> datetime:
    """Hora UTC sin zona: el formato con el que se guardan todas las fechas en SQLite."""
    return datetime.now(timezone.utc).replace(tzinfo=None)
