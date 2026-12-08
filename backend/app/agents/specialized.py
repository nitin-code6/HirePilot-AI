import re
from typing import Dict, Any, List
from app.mcp.client import mcp_client
from app.database.session import SessionLocal
from app.models.models import Job, Candidate, Application, Resume, ScreeningReport
from app.models.enums import ApplicationStage, JobStatus
from app.services.skill_normalizer import SkillNormalizer

class SpecializedAgents:
    """
    Independent specialized agents that invoke MCP tools via the MCP client integration
    and execute domain reasoning on database entities.
    """

    # --- SCENARIO 1: JOB MANAGEMENT AGENT ---
    @staticmethod
    def job_agent(user_message: str) -> Dict[str, Any]:
        """
        Dynamically extracts job title, experience years, and skills from user prompt
        or handles listing, closing, and updating jobs via MCP tools.
        Returns structured data for rich UI job cards.
        """
        msg = user_message
        msg_lower = msg.lower()

        if any(w in msg_lower for w in ["create", "opening", "new job", "hire", "recruit"]):
            # Extract Title
            title = "Backend Developer"
            if "senior" in msg_lower:
                title = "Senior " + title
            elif "lead" in msg_lower:
                title = "Lead " + title

            # Detect specific role names
            role_match = re.search(r'(?:for\s+(?:a|an)?\s*)([A-Za-z\s]+?)(?:\s+with|\s+requiring|\s+who|\s+and|\.|$)', msg, re.IGNORECASE)
            if role_match:
                extracted_role = role_match.group(1).strip()
                if len(extracted_role) > 2 and len(extracted_role) < 50:
                    title = extracted_role.title()

            # Extract Experience
            exp_match = re.search(r'(\d+)\+?\s*(?:years?|yrs?)', msg_lower)
            exp_years = int(exp_match.group(1)) if exp_match else 2

            # Extract Skills
            detected_skills = []
            skill_keywords = ["Python", "FastAPI", "PostgreSQL", "Docker", "Kubernetes", "Redis", "React", "TypeScript", "AWS", "SQL"]
            for sk in skill_keywords:
                if re.search(rf'\b{re.escape(sk)}\b', msg, re.IGNORECASE):
                    detected_skills.append(sk)
            
            if not detected_skills:
                detected_skills = ["Python", "FastAPI", "PostgreSQL"]

            skills_normalized = SkillNormalizer.normalize_list(detected_skills)

            # Invoke MCP Tool via MCP Client
            res = mcp_client.call_tool_sync("create_job", {
                "title": title,
                "description": f"We are hiring a skilled {title} ({exp_years}+ years experience) proficient in {', '.join(skills_normalized)}.",
                "department": "Engineering",
                "requirements": skills_normalized,
                "location": "Remote"
            })

            job_id = res.get("job_id")
            if res.get("status") == "existing" and res.get("job_status") == "published":
                existing_jobs = mcp_client.call_tool_sync("list_jobs") or []
                card = next((j for j in existing_jobs if j.get("id") == job_id), None)
                return {
                    "reply": f"**{res.get('title', title)}** is already published, so no new requisition "
                             f"or approval is needed.",
                    "response_type": "jobs" if card else "text",
                    "structured_data": {"jobs": [card]} if card else None,
                    "requires_approval": False
                }

            created_job_data = {
                "id": job_id,
                "title": title,
                "department": "Engineering",
                "location": "Remote",
                "min_experience_years": exp_years,
                "requirements": skills_normalized,
                "status": "draft",
                "salary_range": "Competitive",
                "applications_count": 0
            }

            return {
                "reply": f"Requisition prepared for **{title}**.\n\n"
                         f"Please review the requisition card below and approve publication.",
                "response_type": "jobs",
                "structured_data": {"jobs": [created_job_data]},
                "requires_approval": True,
                "approval_payload": {
                    "action_type": "publish_job",
                    "title": f"Publish Job: {title}",
                    "description": f"Publish '{title}' requisition (ID: {job_id}) to external talent channels.",
                    "payload": {"job_id": job_id, "title": title}
                }
            }
        else:
            jobs = mcp_client.call_tool_sync("list_jobs")
            if not jobs or not isinstance(jobs, list):
                return {
                    "reply": "No active job openings found in database.",
                    "response_type": "text",
                    "requires_approval": False
                }
            return {
                "reply": f"You have **{len(jobs)}** {'job' if len(jobs) == 1 else 'jobs'} on the go right now:",
                "response_type": "jobs",
                "structured_data": {"jobs": jobs[:6]},
                "requires_approval": False
            }

    # --- SCENARIO 2: RESUME SCREENING AGENT ---
    @staticmethod
    def resume_screening_agent(user_message: str) -> Dict[str, Any]:
        """
        Retrieves matching candidates for a requested position,
        evaluates qualifications, ranks applicants by match score,
        and provides structured candidate cards.
        """
        with SessionLocal() as db:
            jobs = db.query(Job).all()
            target_job = None
            for j in jobs:
                if any(w in user_message.lower() for w in j.title.lower().split()):
                    target_job = j
                    break
            if not target_job and jobs:
                target_job = jobs[0]

            if not target_job:
                return {
                    "reply": "No job requisition found to evaluate candidates against.",
                    "response_type": "text",
                    "requires_approval": False
                }

            candidates = db.query(Candidate).all()
            if not candidates:
                return {
                    "reply": f"No candidate resumes found for **{target_job.title}**.",
                    "response_type": "text",
                    "requires_approval": False
                }

            ranked = []
            for cand in candidates:
                job_reqs = [r.lower() for r in (target_job.requirements or [])]
                cand_skills = [s.lower() for s in (cand.skills or [])]
                matches = [r for r in job_reqs if any(r in cs or cs in r for cs in cand_skills)]
                missing = [r for r in job_reqs if r not in matches]
                
                score = round((len(matches) / max(len(job_reqs), 1)) * 80.0 + (min(cand.experience_years / max(target_job.min_experience_years, 1), 1.0)) * 20.0, 1)
                ranked.append({
                    "id": cand.id,
                    "full_name": cand.full_name,
                    "email": cand.email,
                    "title": cand.current_title or "Engineer",
                    "applied_job": target_job.title,
                    "skills": cand.skills or [],
                    "experience_years": cand.experience_years or 0.0,
                    "match_score": score,
                    "stage": "screened"
                })

            ranked.sort(key=lambda x: x["match_score"], reverse=True)

            return {
                "reply": f"Screened and ranked candidate qualifications for **{target_job.title}**:",
                "response_type": "candidates",
                "structured_data": {"candidates": ranked[:4], "job_title": target_job.title},
                "requires_approval": False
            }

    # --- SCENARIO 3: CANDIDATE MANAGEMENT AGENT ---
    @staticmethod
    def candidate_agent(user_message: str) -> Dict[str, Any]:
        """
        Retrieves shortlisted or all candidates from database via MCP client.
        """
        cands = mcp_client.call_tool_sync("list_candidates")
        if not cands or not isinstance(cands, list):
            return {
                "reply": "No candidate profiles found in database.",
                "response_type": "text",
                "requires_approval": False
            }

        msg_lower = user_message.lower()
        if "shortlist" in msg_lower:
            shortlisted_stages = {"shortlisted", "interview_scheduled", "offer_extended", "hired"}
            display_cands = [c for c in cands if c.get("stage") in shortlisted_stages]
            if not display_cands:
                return {
                    "reply": "No candidates are shortlisted yet. Screen resumes against a job, then "
                             "shortlist the strongest matches.",
                    "response_type": "text",
                    "requires_approval": False
                }
            title_text = (f"Here's who made your shortlist ({len(display_cands)}):" if len(display_cands) != 1 else "Here's who made your shortlist:")
        else:
            display_cands = cands[:5]
            title_text = "Here are some of the people in your candidate pool:"

        return {
            "reply": title_text,
            "response_type": "candidates",
            "structured_data": {"candidates": display_cands},
            "requires_approval": False
        }

    # --- SCENARIO 4: INTERVIEW AGENT ---
    @staticmethod
    def interview_agent(user_message: str) -> Dict[str, Any]:
        """
        Retrieves candidate and interview slots, prepares interview proposals,
        and requests HR approval before scheduling.
        """
        slots = mcp_client.call_tool_sync("get_available_slots")
        with SessionLocal() as db:
            cands = db.query(Candidate).limit(3).all()
            cand_names = [c.full_name for c in cands] if cands else ["Alex Chen", "Maya Patel"]

        interview_proposals = [
            {
                "id": "slot_1",
                "title": f"Technical Round with {cand_names[0]}",
                "candidate_name": cand_names[0],
                "scheduled_start": slots[0]["start"],
                "meeting_link": "https://meet.google.com/hpr-slot-1",
                "status": "pending_approval",
                "slot_display": slots[0]["display"]
            }
        ]

        return {
            "reply": f"Good news: there's a free slot for **{cand_names[0]}**. Here's what I'd suggest:",
            "response_type": "interviews",
            "structured_data": {"interviews": interview_proposals},
            "requires_approval": True,
            "approval_payload": {
                "action_type": "schedule_interview",
                "title": f"Schedule Technical Round: {cand_names[0]}",
                "description": f"Schedule 60-minute Technical Architecture interview with {cand_names[0]} at {slots[0]['display']}.",
                "payload": {
                    "candidate_name": cand_names[0],
                    "slot": slots[0]["start"],
                    "meeting_title": f"Technical Interview — {cand_names[0]}",
                    "meeting_link": "https://meet.google.com/hpr-slot-1"
                }
            }
        }

    # --- SCENARIO 5: COMMUNICATION AGENT ---
    @staticmethod
    def communication_agent(user_message: str) -> Dict[str, Any]:
        """
        Retrieves candidate details, drafts email invitations,
        and creates approval request before dispatch.
        """
        with SessionLocal() as db:
            cand = db.query(Candidate).first()
            name = cand.full_name if cand else "Alex Chen"
            email = cand.email if cand else "alex.chen@example.com"
            job = db.query(Job).first()
            job_title = job.title if job else "Senior Backend Engineer"

        draft = mcp_client.call_tool_sync("draft_email", {
            "recipient_email": email,
            "candidate_name": name,
            "job_title": job_title,
            "template_type": "interview_invite"
        })

        email_payload = {
            "recipient_email": draft["recipient_email"],
            "candidate_name": name,
            "subject": draft["subject"],
            "body": draft["body"],
            "status": "pending_review"
        }

        return {
            "reply": f"Drafted personalized interview invitation for **{name}**. Review details and approve sending below:",
            "response_type": "approval",
            "structured_data": {"email_draft": email_payload},
            "requires_approval": True,
            "approval_payload": {
                "action_type": "send_email",
                "title": f"Send Interview Invitation: {name}",
                "description": f"Dispatch technical interview email to {name} ({email}).",
                "payload": draft
            }
        }

    # --- SCENARIO 6: ANALYTICS AGENT ---
    @staticmethod
    def analytics_agent(user_message: str) -> Dict[str, Any]:
        """
        Fetches recruitment funnel, active jobs, and conversion metrics via MCP client.
        """
        stats = mcp_client.call_tool_sync("get_hiring_statistics")
        return {
            "reply": f"### Recruitment Analytics Summary\n\n"
                     f"- **Active Job Openings**: {stats.get('active_jobs', 0)}\n"
                     f"- **Total Talent Pool**: {stats.get('total_candidates', 0)} candidates\n"
                     f"- **Shortlisted Applicants**: {stats.get('shortlisted_candidates', 0)}\n"
                     f"- **Interviews Scheduled**: {stats.get('interviews_scheduled', 0)}\n\n"
                     f"Visit the **Analytics** tab for interactive funnel graphs.",
            "response_type": "text",
            "structured_data": {"statistics": stats},
            "requires_approval": False
        }
