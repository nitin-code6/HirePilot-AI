from app.database.session import engine, Base
from app.database.schema_sync import sync_schema
from app.models import *

def init_db():
    sync_schema(engine, Base.metadata)
    print("Database tables initialized successfully via SQLAlchemy.")

if __name__ == "__main__":
    init_db()
