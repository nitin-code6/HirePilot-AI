# HirePilot AI — Your AI Co-Pilot for Smarter Hiring

HirePilot AI is an enterprise-grade AI-powered recruitment management platform designed for modern HR teams. It pairs an autonomous multi-agent recruitment architecture (LangGraph + MCP SDK) with a full-featured React 18/Vite frontend and FastAPI backend.

## Architecture Highlights
- **Supervisor-Led Multi-Agent System**: A LangGraph supervisor routes HR requests to Job, Resume Screening, Candidate, Interview, Communication, and Analytics agents. With `GROQ_API_KEY` set, a Groq LLM classifies each request; without it (or if the call fails), deterministic keyword rules are used. Each response reports `routing_method` (`llm` or `keyword`).
- **Model Context Protocol (MCP)**: Standards-compliant MCP server exposing recruitment tools.
- **Human-in-the-Loop (HITL)**: Enforced approval gates for job publication, email dispatch, interview scheduling, and pipeline status changes.
- **Explainable Screening Engine**: Deterministic candidate qualification matching with skill gap analysis.
- **Enterprise SaaS Dashboard**: Navy & Indigo design system built with Tailwind CSS, Lucide icons, and Recharts.

## Quick Start (Windows)
1. Install backend dependencies: `pip install -r backend/requirements.txt` (LangGraph needs `langchain-core>=0.2.40`; with an older version the supervisor still works but runs its nodes without the graph runtime).
2. Install frontend dependencies: `cd frontend && npm install`.
3. Optionally copy `.env.example` to `.env` and set `GROQ_API_KEY` to enable LLM routing.
4. Run `start_hirepilot.bat`, then open http://localhost:5173 (demo login: `admin@hirepilot.ai` / `admin123`).

The backend upgrades older SQLite/Postgres databases in place at startup by adding any columns introduced in newer model versions.

## Checks
- Backend unit tests: `cd backend && python -m pytest -q`
- Frontend type-check and build: `cd frontend && npm run build`
- End-to-end (service level): `python scripts/validate_e2e.py`
- End-to-end (HTTP, backend must be running): `python scripts/verify_5_scenarios.py`

See `docs/` for complete architectural, API, and deployment documentation.
