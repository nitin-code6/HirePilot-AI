"""
Lightweight additive schema sync.

`Base.metadata.create_all` creates missing tables but never alters existing ones,
so a database created by an older version of the models crashes on INSERT once a
new column is added (e.g. approval_requests.execution_status). This module adds
any missing columns (and their indexes) so existing databases upgrade in place.

Only additive, non-destructive changes are made: columns are never dropped,
renamed or retyped. New NOT NULL columns without a server default are added as
nullable, because SQLite cannot add a NOT NULL column to a populated table.
"""
import logging
from typing import List

from sqlalchemy import inspect, text
from sqlalchemy.engine import Engine
from sqlalchemy.schema import CreateIndex

logger = logging.getLogger(__name__)


def _column_ddl(engine: Engine, column) -> str:
    col_type = column.type.compile(dialect=engine.dialect)
    ddl = f'"{column.name}" {col_type}'
    default = column.default
    if default is not None and getattr(default, "is_scalar", False):
        value = default.arg
        if isinstance(value, bool):
            ddl += f" DEFAULT {1 if value else 0}"
        elif isinstance(value, (int, float)):
            ddl += f" DEFAULT {value}"
        elif isinstance(value, str):
            escaped = value.replace("'", "''")
            ddl += f" DEFAULT '{escaped}'"
    return ddl


def sync_schema(engine: Engine, metadata) -> List[str]:
    """Create missing tables, then add missing columns/indexes. Returns applied changes."""
    metadata.create_all(bind=engine)
    applied: List[str] = []
    inspector = inspect(engine)

    with engine.begin() as conn:
        for table in metadata.sorted_tables:
            existing_cols = {c["name"] for c in inspector.get_columns(table.name)}
            added = set()
            for column in table.columns:
                if column.name in existing_cols:
                    continue
                stmt = f'ALTER TABLE "{table.name}" ADD COLUMN {_column_ddl(engine, column)}'
                conn.execute(text(stmt))
                added.add(column.name)
                applied.append(f"{table.name}.{column.name}")

            if not added:
                continue
            existing_idx = {i["name"] for i in inspector.get_indexes(table.name)}
            for index in table.indexes:
                if index.name in existing_idx:
                    continue
                if any(c.name in added for c in index.columns):
                    conn.execute(CreateIndex(index))
                    applied.append(f"index {index.name}")

    if applied:
        logger.info("Schema sync applied: %s", ", ".join(applied))
    return applied
