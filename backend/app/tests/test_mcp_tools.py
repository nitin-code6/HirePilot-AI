import unittest
from app.mcp.tools import MCPToolsRegistry

class TestMCPToolsDirect(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        # These tools read the app database; bring its schema up to date first, like server startup does
        import app.models.models  # noqa: F401
        from app.database.schema_sync import sync_schema
        from app.database.session import Base, engine
        sync_schema(engine, Base.metadata)

    def test_list_jobs(self):
        jobs = MCPToolsRegistry.list_jobs()
        self.assertIsInstance(jobs, list)

    def test_available_slots(self):
        slots = MCPToolsRegistry.get_available_slots()
        self.assertTrue(len(slots) > 0)
        self.assertIn("start", slots[0])

    def test_draft_email(self):
        draft = MCPToolsRegistry.draft_email("test@example.com", "Test User", "Backend Dev")
        self.assertEqual(draft["recipient_email"], "test@example.com")
        self.assertIn("Interview Invitation", draft["subject"])

if __name__ == "__main__":
    unittest.main()
