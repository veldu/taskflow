from sqlalchemy.ext.asyncio import create_async_engine, AsyncSession
from sqlalchemy.orm import sessionmaker
from sqlmodel import SQLModel

# Usamos el prefijo sqlite+aiosqlite para habilitar el driver asíncrono
# El archivo se llamará taskflow.db y se creará en la raíz del backend
DATABASE_URL = "sqlite+aiosqlite:///./taskflow.db"

# echo=True imprimirá las consultas SQL en la terminal para depurar.
engine = create_async_engine(DATABASE_URL, echo=True, future=True)

async def get_session() -> AsyncSession:
    """
    Generador de sesiones de base de datos asíncronas.
    Se inyectará en los endpoints de FastAPI mediante Depends().
    """
    async_session = sessionmaker(
        engine, class_=AsyncSession, expire_on_commit=False
    )
    async with async_session() as session:
        yield session