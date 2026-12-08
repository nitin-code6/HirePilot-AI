"""
Built-in knowledge the job writer uses when no AI model is configured: what common roles
need, what level a title implies, and how many years of experience each level means.
"""
import re
from typing import Any, Dict, List

LEVEL_WORDS = [
    ("intern", ["intern", "internship", "trainee"]),
    ("lead", ["lead", "principal", "staff", "head", "architect"]),
    ("senior", ["senior", "sr", "sr.", "iii"]),
    ("junior", ["junior", "jr", "jr.", "associate", "entry", "graduate", "fresher", "i"]),
]

LEVEL_YEARS = {"intern": 0, "junior": 1, "mid": 3, "senior": 5, "lead": 8}

ROLES: List[Dict[str, Any]] = [
    {
        "keys": ["full stack", "fullstack", "full-stack"],
        "department": "Engineering",
        "must_have": ["Python", "React", "TypeScript", "REST APIs", "SQL"],
        "nice_to_have": ["FastAPI", "Docker", "AWS"],
        "does": [
            "Build features end to end, from the database to the screen",
            "Design clean APIs and friendly user interfaces",
            "Review code and help teammates ship with confidence",
            "Talk to users and turn their feedback into improvements",
        ],
    },
    {
        "keys": ["backend", "back end", "back-end", "api", "python developer", "server"],
        "department": "Engineering",
        "must_have": ["Python", "FastAPI", "PostgreSQL", "REST APIs", "Git"],
        "nice_to_have": ["Docker", "AWS", "Redis"],
        "does": [
            "Design and build reliable APIs and services",
            "Keep our data models fast, safe and simple",
            "Write tests and keep the codebase healthy",
            "Work with frontend and product to ship features users love",
        ],
    },
    {
        "keys": ["frontend", "front end", "front-end", "react", "ui developer", "web developer"],
        "department": "Engineering",
        "must_have": ["React", "TypeScript", "HTML & CSS", "Accessibility basics"],
        "nice_to_have": ["Tailwind CSS", "Testing Library", "Design systems"],
        "does": [
            "Build fast, accessible and friendly screens",
            "Turn designs into polished, reusable components",
            "Work closely with design and backend teammates",
            "Care about the small details that make software feel good",
        ],
    },
    {
        "keys": ["machine learning", "ml ", "ml engineer", "ai engineer", "llm", "deep learning", "ai/ml"],
        "department": "AI",
        "must_have": ["Python", "Machine learning", "LLMs", "Data handling", "Git"],
        "nice_to_have": ["LangGraph", "PyTorch", "Vector databases"],
        "does": [
            "Build and improve AI features that customers use every day",
            "Evaluate models and prompts with clear, honest measurements",
            "Turn experiments into reliable production services",
            "Share what you learn with the rest of the team",
        ],
    },
    {
        "keys": ["data scientist", "data analyst", "analytics", "data engineer", "bi "],
        "department": "Data",
        "must_have": ["SQL", "Python", "Data analysis", "Dashboards"],
        "nice_to_have": ["dbt", "Airflow", "Statistics"],
        "does": [
            "Turn raw data into clear answers the team can act on",
            "Build and maintain dashboards and data pipelines",
            "Help teams measure what matters",
            "Explain findings in plain language",
        ],
    },
    {
        "keys": ["devops", "sre", "site reliability", "cloud", "platform", "infrastructure"],
        "department": "Engineering",
        "must_have": ["AWS", "Docker", "Linux", "CI/CD", "Monitoring"],
        "nice_to_have": ["Kubernetes", "Terraform", "Python"],
        "does": [
            "Keep our systems fast, safe and always on",
            "Automate builds, tests and releases",
            "Improve monitoring so problems are caught early",
            "Help developers ship with less friction",
        ],
    },
    {
        "keys": ["android", "ios", "mobile", "flutter", "react native"],
        "department": "Engineering",
        "must_have": ["Mobile app development", "REST APIs", "Git", "App store releases"],
        "nice_to_have": ["React Native", "Kotlin", "Swift"],
        "does": [
            "Build smooth, reliable mobile apps",
            "Work with designers on simple, delightful flows",
            "Keep the app fast and crash-free",
            "Ship regular updates to the app stores",
        ],
    },
    {
        "keys": ["qa", "quality", "test engineer", "tester", "sdet", "automation"],
        "department": "Engineering",
        "must_have": ["Test planning", "Automated testing", "Bug reporting", "API testing"],
        "nice_to_have": ["Playwright", "Python", "CI/CD"],
        "does": [
            "Make sure every release works the way users expect",
            "Write and maintain automated tests",
            "Find, explain and help fix bugs",
            "Improve how the team tests and releases",
        ],
    },
    {
        "keys": ["designer", "ux", "ui/ux", "product design", "visual design"],
        "department": "Design",
        "must_have": ["Figma", "User research", "Interaction design", "Prototyping"],
        "nice_to_have": ["Design systems", "Accessibility", "Illustration"],
        "does": [
            "Design simple, friendly experiences for our customers",
            "Talk to users and test ideas early",
            "Build and grow our design system",
            "Work hand in hand with engineers to ship polished work",
        ],
    },
    {
        "keys": ["product manager", "product owner", "pm "],
        "department": "Product",
        "must_have": ["Product discovery", "Roadmapping", "Clear writing", "Working with engineers"],
        "nice_to_have": ["SQL", "AI products", "B2B SaaS"],
        "does": [
            "Understand our customers and their problems deeply",
            "Decide what to build next, and why",
            "Write clear plans that teams can act on",
            "Measure results and keep improving",
        ],
    },
    {
        "keys": ["hr", "recruiter", "talent", "people"],
        "department": "People",
        "must_have": ["Recruiting", "Interviewing", "Communication", "HR basics"],
        "nice_to_have": ["Employer branding", "HR tools", "Onboarding"],
        "does": [
            "Find and welcome great people to Lumora Labs",
            "Run a kind, quick and fair hiring process",
            "Look after onboarding and the people experience",
            "Keep our policies simple and fair",
        ],
    },
    {
        "keys": ["sales", "account executive", "business development", "bdr", "sdr"],
        "department": "Sales",
        "must_have": ["B2B sales", "Communication", "CRM", "Negotiation"],
        "nice_to_have": ["SaaS sales", "Demos", "Hindi or a regional language"],
        "does": [
            "Help small businesses discover how we can help them",
            "Run friendly demos and follow-ups",
            "Build long-term relationships with customers",
            "Share customer feedback with the product team",
        ],
    },
    {
        "keys": ["marketing", "content", "growth", "seo", "social media"],
        "department": "Marketing",
        "must_have": ["Content writing", "Digital marketing", "Analytics", "Communication"],
        "nice_to_have": ["SEO", "Social media", "Design tools"],
        "does": [
            "Tell the Lumora Labs story clearly and warmly",
            "Plan and run campaigns that reach the right people",
            "Measure what works and do more of it",
            "Work with sales and product on launches",
        ],
    },
]

GENERIC_ROLE = {
    "department": "General",
    "must_have": ["Clear communication", "Problem solving", "Teamwork"],
    "nice_to_have": ["Startup experience"],
    "does": [
        "Own important work from start to finish",
        "Work closely with a small, friendly team",
        "Keep learning and help others learn",
    ],
}


def detect_level(title: str) -> str:
    words = re.findall(r"[a-z.]+", (title or "").lower())
    for level, keys in LEVEL_WORDS:
        if any(k in words for k in keys):
            return level
    return "mid"


def match_role(title: str) -> Dict[str, Any]:
    text = f" {(title or '').lower()} "
    for role in ROLES:
        if any(k in text for k in role["keys"]):
            return role
    return GENERIC_ROLE


def clean_title(role: str) -> str:
    """'backend developer' -> 'Backend Developer' (keeps short acronyms like QA, UI, ML upper-case)."""
    words = []
    for w in re.split(r"\s+", (role or "").strip()):
        if not w:
            continue
        words.append(w.upper() if len(w) <= 3 and w.lower() in {"qa", "ui", "ux", "ml", "ai", "hr", "sre", "bi", "pm"}
                     else w[:1].upper() + w[1:])
    return " ".join(words)[:120]
