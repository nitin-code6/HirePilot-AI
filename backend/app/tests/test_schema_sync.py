from sqlalchemy import Column, MetaData, String, Table, create_engine, inspect, text

from app.database.schema_sync import sync_schema


def test_sync_adds_missing_columns_to_existing_table():
    engine = create_engine("sqlite://")

    # Simulate a database created by an older version of the model
    old = MetaData()
    Table("approval_requests", old, Column("id", String(36), primary_key=True))
    old.create_all(engine)
    with engine.begin() as conn:
        conn.execute(text("INSERT INTO approval_requests (id) VALUES ('a1')"))

    # Current model gained new columns, one with a default and one indexed
    new = MetaData()
    Table(
        "approval_requests",
        new,
        Column("id", String(36), primary_key=True),
        Column("execution_status", String(50), default="pending"),
        Column("idempotency_key", String(120), index=True, nullable=True),
    )

    applied = sync_schema(engine, new)

    cols = {c["name"] for c in inspect(engine).get_columns("approval_requests")}
    assert {"execution_status", "idempotency_key"} <= cols
    assert "approval_requests.execution_status" in applied
    assert any(name.startswith("index ") for name in applied)

    with engine.begin() as conn:
        conn.execute(text("INSERT INTO approval_requests (id, idempotency_key) VALUES ('a2', 'k')"))
        status = conn.execute(text("SELECT execution_status FROM approval_requests WHERE id='a2'")).scalar()
    assert status == "pending"

    # Second run is a no-op
    assert sync_schema(engine, new) == []
