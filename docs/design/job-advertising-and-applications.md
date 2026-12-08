# Design: advertise jobs everywhere, let candidates apply with a resume

Status: draft for review, nothing built yet
Date: 2026-12-08

## 1. The problem

Today HirePilot is recruiter-only:

- "Publish job" only flips `jobs.status` to `published`. No one outside the app ever sees the job.
- Resumes reach the system only when a recruiter uploads them on the Screen a resume page.

We want two things:

1. **Advertise**: one click (plus approval) puts a job on our own careers page and on outside job sites.
2. **Apply**: candidates open a public page, fill a short form, upload a resume, and land in HirePilot automatically screened.

## 2. The big idea: one public job page is the hub

Every channel points back to a single public job page on our side:
`/careers/<job-slug>?src=<channel>`

- Candidates always apply on our page, so we get the resume file, the parsing and the screening.
- The `src` tag tells us which site each applicant came from (for "where do good candidates come from?").
- If a site is turned off or an integration breaks, the job page still works.

```
Recruiter ──Publish──▶ Approval ──OK──▶ Careers page (live)
                                         ▲    ▲     ▲      ▲
                         Google for Jobs ┘    │     │      └ Share links (LinkedIn post, WhatsApp, X)
                           Job feed (XML) ────┘     └ Job board APIs (LinkedIn, Indeed, Naukri…)
                                                              │
Candidate ──clicks ad──▶ Job page ──Apply form + resume──▶ Candidate + Application + AI screening
```

## 3. Advertising jobs

### 3.1 Channels, from easiest to hardest

| Tier | Channel | How it works | Needs |
|---|---|---|---|
| A, automatic and free | Our careers page | `/careers` and `/careers/<slug>` pages | Nothing |
| A | Google for Jobs | `JobPosting` structured data (JSON-LD) on the job page; Google picks it up | Public URL |
| A | Aggregators (Indeed organic, Adzuna, Jooble, Talent.com…) | Standard XML job feed at `/careers/feed.xml` that they crawl | Register the feed once |
| B, share links | LinkedIn post, X, WhatsApp, Telegram, email | Pre-filled share URLs plus "copy link"; the recruiter posts by hand | Nothing |
| C, API posting | LinkedIn Jobs, Indeed, Naukri, Glassdoor… | One adapter per site, posting through its API | A partner account or paid plan per site |

Tier C is the only place real integrations live. Most boards need partner approval or a paid contract, so we build an **adapter interface** with a `mock` adapter for development and add real sites one at a time.

### 3.2 Publish flow

1. The recruiter opens a job and clicks **Share this job**.
2. A panel shows:
   - the ad text (the AI Jobs helper can write it, plus a short version for social posts),
   - channel checkboxes (tier A always on, B and C optional),
   - a preview of the public page.
3. Clicking **Publish** creates **one** approval: `publish_job` with `{ job_id, channels: [...] }`. This is the existing approval type with a new field.
4. On **Approve**:
   - `jobs.status = published`, and the careers page and feed include the job straight away.
   - One `job_postings` row is created per tier-C channel, and its adapter is called. Each row records `live`, `failed` or `pending`, plus the outside link.
5. The Jobs page shows a chip per channel: ✓ LinkedIn, ⚠ Indeed (retry), and so on.
6. **Close job** takes the job off the careers page and feed and calls `close` on every tier-C adapter.

### 3.3 Adapter interface (backend)

```python
class JobBoardAdapter(Protocol):
    channel: str                                  # "linkedin", "indeed", "mock"
    def publish(self, job: Job, ad: JobAd) -> PostingResult: ...   # external_id, url
    def update(self, posting: JobPosting, job: Job, ad: JobAd) -> PostingResult: ...
    def close(self, posting: JobPosting) -> None: ...
```

Adapters live in `backend/app/services/job_boards/`, are switched on by config (API keys in `.env`), and run through MCP tools so the agents can use them too.

## 4. Candidates applying

### 4.1 Public pages (no login)

| Page | What it shows |
|---|---|
| `/careers` | Open jobs, with search and location/department filters |
| `/careers/<slug>` | Job details plus an **Apply** button |
| `/careers/<slug>/apply` | Short form (below) |
| `/careers/thanks` | "Thanks, we've got it. Here's what happens next." |

Apply form fields: full name*, email*, phone, LinkedIn URL, resume file* (PDF, DOCX or TXT, at most 10 MB), a short note, and a consent tick box* ("You can store my details for this hiring process").

### 4.2 What happens when someone applies

1. `POST /api/v1/public/jobs/<slug>/apply` (multipart, no auth) is rate-limited by IP and email, with an optional CAPTCHA.
2. Validate the job is published, then check the file type by its contents (not just its name) and its size.
3. Save the file under a random name outside the web root, then parse it with the existing `resume_parser`.
4. **Find or create the Candidate by email.** Form fields win over parsed values. Skills, experience and title come from the parse.
5. **Application already exists for this job?** Replace the resume and say "we've updated your application". No duplicates.
6. Otherwise create an `Application` with `stage = applied` and `source = <src>`.
7. Run the existing **screening** automatically, which stores the match score and report.
8. Notify recruiters. Applicants are ranked, and the top `interview_target` get a suggested interview invite that waits for approval (see decision 6). Nobody is shortlisted or rejected automatically.
9. Send the candidate the fixed-template confirmation email automatically (see decision 5).

### 4.3 Privacy and safety

- Public endpoints get their own router with no recruiter data in any response.
- Consent time is stored on the application. Resumes are deleted N months after the job closes (configurable).
- Personal data stays out of logs, there's a virus-scan hook before parsing, and files are never served publicly.

## 5. Data changes

| Table | Change |
|---|---|
| `jobs` | + `slug` (unique), `ad_text`, `ad_short`, `apply_deadline` (nullable) |
| `job_postings` (new) | `id, job_id, channel, status, external_id, external_url, error, posted_at, closed_at` |
| `applications` | + `source` (e.g. `careers`, `linkedin`, `indeed`, `referral`, `manual`), `consent_at`, `cover_note` |
| `approval_requests` | none; `publish_job` payload gains `channels` |

All are additive, so the existing schema sync at startup handles them.

## 6. Recruiter screens

- **Jobs → job details**: new "Share this job" panel (ad text, channels, preview, copy link, per-channel status).
- **Approvals**: the publish card lists the chosen channels.
- **Candidates**: a source badge ("via LinkedIn") and a **New** badge for applications nobody has opened yet.
- **Home**: a "New applications" tile.
- **Insights**: "Where candidates come from" (applications and average match score by source).

## 7. Build in phases

| Phase | Scope | Outside accounts needed |
|---|---|---|
| 1 | Careers pages, apply form, auto-screening, source tracking, share links, Google for Jobs JSON-LD, XML feed | None |
| 2 | `job_postings` table, adapter framework, mock adapter, per-channel status, one real board | One board's partner/API access |
| 3 | "Easy apply" inbound from boards (webhooks/email), candidate status page (magic link: see status, withdraw, delete my data) | Board webhooks |

## 8. Decisions (agreed 2026-12-08)

| # | Topic | Decision |
|---|---|---|
| 1 | Who uses it | **One company** for now: one careers page and one brand. Nothing in the design blocks multiple companies later. |
| 2 | Advertising depth | **Demo level.** Careers page, Google/XML feed, share links and a **mock job-board adapter** that shows "Posted to LinkedIn ✓" without really posting. Real boards plug into the same adapter interface later. |
| 3 | Apply form | **Quick apply**: name, email, phone, resume, consent, optional note to the hiring team. |
| 4 | Candidate status page | **No.** Candidates only get a confirmation email. |
| 5 | Confirmation email | **Sent automatically** from a fixed template (no AI text). Every other email still needs approval. |
| 6 | Interview target | When posting a job the recruiter sets **how many people to interview** (`jobs.interview_target`). After screening, the AI ranks applicants and suggests the top N with drafted interview invites, sent only after approval. Nobody is rejected automatically. |
| 7 | Low-applicant check | **The recruiter chooses the check day** when approving the job (`review_after_days`, suggested 7, editable later). On that day, if good matches (score ≥ 60 %) are fewer than **3 × interview_target**, the AI reviews the job description (too many requirements, experience too high, no salary, unclear title, too long), suggests a rewrite and more channels, and after approval re-advertises. |
| 8 | Closing a job | **Optional deadline** set when posting, plus a **smart close**: when good matches reach **5 × interview_target**, the AI suggests closing. After approval the job is taken down everywhere. |
| 9 | Branding | Configurable company settings (name, tagline, logo). The demo company is the fictional **"Lumora Labs"**, tagline "Small team, big ideas", with **"Powered by HirePilot"** in the careers footer. |

### Resulting data additions

- `jobs`: `interview_target` (int, default 5), `review_after_days` (int, chosen by the recruiter, suggested 7), `apply_deadline` (nullable), `slug`, `ad_text`, `ad_short`, `last_health_check_at`
- `approval_requests.action_type`: new values `revise_job_ad` (rewrite plus re-advertise) and `close_job` (smart close)
- `company_settings` (new, single row) or a config file: `name`, `tagline`, `logo_url`, `about`

### Background checks (daily job)

For every published job:

1. Deadline passed → close it. No approval needed, because the recruiter chose the date.
2. Live for at least `review_after_days` and good matches < 3 × target → create a `revise_job_ad` approval. After a rewrite is approved, the recruiter picks the next check day again.
3. Good matches ≥ 5 × target → create a `close_job` approval (once).

## 9. Interview rounds and emails (agreed 2026-12-08)

| # | Topic | Decision |
|---|---|---|
| 10 | Email delivery | **Real delivery** via SMTP using a project Gmail account and app password, which the owner puts in `.env`. Fix today's behaviour where a failed SMTP send silently falls back to "mock" and still reports success: failures must be logged as `failed` and shown in the UI. |
| 11 | Who decides | The **interviewer** submits the outcome (Selected / Not selected, rating 1–5, notes) through a link in their email. |
| 12 | Final check | The interviewer's decision **drafts** the candidate email, which waits on Approvals for the recruiter's one-click final check. |
| 13 | Rounds | **Multiple rounds per job**, default `Technical → HR`. Passing a non-final round sends "you're through to the next round"; passing the final round sends the congratulations. |
| 14 | Interviewer assignment | **Per job, one interviewer per round**, picked from a **Team** list (users with the `interviewer` role: name, email). It can be swapped for a single interview. |

### Emails

| Trigger | To candidate | To interviewer | Needs approval |
|---|---|---|---|
| Application received | Fixed confirmation | none | No (decision 5) |
| Interview booked | Invite: round, date/time, link, interviewer name, `.ics` attachment | Briefing: candidate, role, match score, resume summary, link, feedback-form link, `.ics` | Yes |
| Rescheduled / cancelled | Updated details or apology (+ updated `.ics`) | Same | Yes |
| Passed a non-final round | "You're through to the next round" | none | Yes |
| Passed the final round | 🎉 Congratulations + next steps | Outcome note | Yes |
| Not selected (any round) | Kind, respectful regret | Outcome note | Yes |

All candidate emails use one warm, branded HTML template (Lumora Labs header, "Powered by HirePilot" footer) with a plain-text fallback.

### Interviewer feedback link

- The interviewer briefing email contains `/feedback/<token>`, a **signed, single-use, expiring** token tied to one interview. Interviewers don't need a HirePilot login.
- The form fields are decision (Selected / Not selected), rating 1–5, strengths, concerns and notes. It reuses the existing `InterviewFeedback` table, adding a `decision` column.
- On submit:
  - The interview is marked `completed`.
  - **Selected, and not the final round:** the next round's interview is proposed with that round's interviewer, and a "next round" email is drafted.
  - **Selected, final round:** the application moves to `offer_extended` and a congratulations email is drafted.
  - **Not selected:** the application moves to `rejected` and a regret email is drafted.
  - All drafts go to Approvals.
- A reminder is sent if feedback is still missing 24 hours after the interview ends.

### Data additions

- `job_rounds` (new): `id, job_id, order, name, interviewer_id, duration_minutes`
- `interviews`: + `round_id`, `feedback_token_hash`, `feedback_token_expires_at`
- `interview_feedbacks`: + `decision` (`selected` / `not_selected`)
- `email_logs.status`: real values `sent` / `failed` / `mock_sent`. `mock_sent` is used only when no SMTP account is configured.
- `approval_requests.action_type`: + `send_outcome_email` (or reuse `send_email` with `template` in the payload)

## 10. Role-only job creation and human checkpoints (agreed 2026-12-08)

| # | Topic | Decision |
|---|---|---|
| 15 | Creating a job | The recruiter types **only the role** (e.g. "Backend Developer") and the interview target. The AI drafts everything else from the **company profile**: description, must-have and nice-to-have skills, experience level, salary range (from salary bands), location, short social post, suggested rounds and interviewers from the Team list. The recruiter reviews and edits before anything is published. |

**Company profile** (extends `company_settings`): `name, tagline, logo_url, about, culture, benefits[], salary_bands{level: range}, location_policy, tech_stack[], default_rounds[]`. The Lumora Labs demo profile is seeded.

### The six human checkpoints

1. Review and approve the AI-drafted job and ad (before anything is public)
2. Approve the AI's job-description rewrite after a weak check on the day you chose
3. Approve an early "plenty of matches" close (a deadline close is automatic)
4. Approve the shortlist, time slots and interview invites
5. The interviewer's Selected / Not selected decision
6. The final check on the congratulations or regret email

The only email sent without a checkpoint is the fixed-template "we got your application" confirmation.

## 11. Users (agreed 2026-12-08), kept simple

| # | Who | Access | Does |
|---|---|---|---|
| 16 | **Recruiter** | Login (the only logged-in role) | Everything inside HirePilot: types roles, approves every checkpoint, manages the company profile and Team list |
| 17 | **Interviewer** | Private email link, no login | Reads the briefing, submits Selected / Not selected with feedback |
| 18 | **Candidate** | Public careers page, no login | Browses jobs, applies with a resume, receives emails |

The existing `admin` / `hr_manager` / `recruiter` roles collapse into one recruiter experience in the UI, and the login page offers a single demo account. Interviewers stay in the Team list (name and email) only so they can be assigned to rounds; they never log in.

## 12. Agentic core (goal: a genuinely agentic AI system), agreed 2026-12-08

The main goal of the project is to be **agentic**: agents that plan, use tools, act on events, and remember, with humans in the loop.

1. **Real agent loop.** LangGraph tool-calling loop (think → call tool → observe → repeat), max steps per run. The LLM chooses tools; no hard-coded keyword paths.
2. **Approval-gated tools.** Every side-effect tool (`publish_job`, `send_email`, `book_interview`, `close_job`, `revise_job_ad`) creates an approval and **pauses the run**; the run resumes when the approval is decided. Agents cannot bypass the six human checkpoints.
3. **Specialist agents with least-privilege toolsets**:
   - Job writer: `get_company_profile`, `get_salary_band`, `list_team`, `save_job_draft`
   - Advertiser: `publish_job`⏸, `get_job_stats`, `diagnose_job_ad`, `revise_job_ad`⏸, `close_job`⏸
   - Screener: `parse_resume`, `score_resume`, `rank_applicants`, `explain_score`
   - Scheduler: `get_availability`, `propose_slots`, `book_interview`⏸
   - Communicator: `draft_email`, `send_email`⏸
   - Supervisor: routes chat requests and events to specialists
4. **Event triggers (autonomy).** An event bus plus scheduler wakes agents without a prompt: `application_received` → Screener; `check_day_reached`, `deadline_passed` → Advertiser; `feedback_submitted` → Communicator + Scheduler; `approval_decided` → resume the paused run.
5. **Memory.** A per-job case file (`agent_memory`) records actions, outcomes and lessons (e.g. "rewrite added salary: 4 → 11 applications") and is fed into later runs.
6. **Observability.** `agent_runs` and `agent_steps` tables (trigger, agent, thought summary, tool, input, output, duration, status), plus an **Agent activity** trace view in the UI.
7. **Guardrails and evaluation.** Step and time limits, per-agent tool allow-lists, prompt-injection-safe handling of resume text (treated as data), a deterministic fallback when no LLM key is configured, and a small eval set (resume ↔ job pairs, expected ranking; job-ad quality checklist).

### AI provider (agreed 2026-12-08)

- Agents run on **Groq** (Llama 3.3 70B, tool calling, free tier). The owner puts `GROQ_API_KEY` in `.env`.
- The LLM client sits behind a small provider interface (`LLM_PROVIDER=groq`), so another provider (e.g. the Claude API) can be added later without touching agent code.
- With no key configured, agents run in the deterministic fallback mode.

## 13. UI principles: easy for non-technical people (agreed 2026-12-08)

Every screen (recruiter dashboard, careers page, apply form, interviewer feedback form) follows these rules:

1. **Plain words only.** "Jobs", "People who applied", "Waiting for your OK". Never "requisition", "pipeline", "LLM", "agent run", "payload".
2. **One obvious next step per screen,** shown as a single main button ("Post this job", "Looks good, send it").
3. **Guided, not blank.** New jobs start from one question ("What role are you hiring for?"). Empty screens explain what to do next.
4. **AI explains itself in a sentence.** "I picked these 5 because they know Python and FastAPI and have 3+ years' experience." Agent activity reads like a short diary, not logs.
5. **Approvals are simple cards.** What will happen, who it affects, and a preview, with three buttons: **Looks good**, **Change it**, **Don't do this**.
6. **Nothing scary or irreversible without a clear warning,** and undo where possible.
7. **Easy on the eyes.**
   - Use the warm palette (stone, pine green, coral) and generous spacing.
   - Body text is at least 15–16px, with WCAG AA contrast.
   - No walls of tables; prefer cards.
8. **Friendly errors** say what happened and what to do ("That file couldn't be read. Try a PDF or Word file.").
9. **Works on a phone**, especially the careers page, apply form and interviewer feedback form.
10. **Accessible.** Keyboard reachable, visible focus, labels on every field.
