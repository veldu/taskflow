from collections.abc import AsyncGenerator

from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine

from app.core.config import get_database_url, is_sql_echo_enabled

# TASKFLOW_SQL_ECHO=1 imprime las consultas SQL.
engine = create_async_engine(get_database_url(), echo=is_sql_echo_enabled())
async_session = async_sessionmaker(engine, expire_on_commit=False)


async def get_session() -> AsyncGenerator[AsyncSession, None]:
    """Sesión por petición, inyectada en los endpoints con Depends()."""
    async with async_session() as session:
        yield session
