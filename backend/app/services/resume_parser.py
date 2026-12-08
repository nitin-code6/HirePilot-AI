import os
import hashlib
import re
import zipfile
from typing import Dict, Any, Optional
from xml.etree import ElementTree

import pypdf


class ResumeExtractionError(ValueError):
    """The uploaded file could not be turned into resume text."""


SUPPORTED_EXTENSIONS = (".pdf", ".docx", ".txt")

_WORD_NS = "{http://schemas.openxmlformats.org/wordprocessingml/2006/main}"


class ResumeParserService:
    @staticmethod
    def calculate_sha256(file_bytes: bytes) -> str:
        return hashlib.sha256(file_bytes).hexdigest()

    @staticmethod
    def _docx_text_stdlib(file_path: str) -> str:
        """Read paragraph text from a .docx (a zip of XML parts) using only the standard library."""
        with zipfile.ZipFile(file_path) as zf:
            xml_bytes = zf.read("word/document.xml")
        root = ElementTree.fromstring(xml_bytes)
        paragraphs = []
        for para in root.iter(f"{_WORD_NS}p"):
            parts = []
            for node in para.iter():
                if node.tag == f"{_WORD_NS}t" and node.text:
                    parts.append(node.text)
                elif node.tag == f"{_WORD_NS}tab":
                    parts.append("\t")
                elif node.tag in (f"{_WORD_NS}br", f"{_WORD_NS}cr"):
                    parts.append("\n")
            paragraphs.append("".join(parts))
        return "\n".join(paragraphs)

    @staticmethod
    def extract_text(file_path: str) -> str:
        """
        Extract plain text from a PDF, DOCX or TXT resume.

        Raises ResumeExtractionError when the file cannot be read. Binary content is
        never decoded as text (doing so produced garbage candidate names).
        """
        ext = os.path.splitext(file_path)[1].lower()
        text = ""
        if ext == ".pdf":
            try:
                reader = pypdf.PdfReader(file_path)
                text = "\n".join((page.extract_text() or "") for page in reader.pages)
            except Exception as exc:
                raise ResumeExtractionError(f"Could not read PDF: {exc}") from exc
        elif ext == ".docx":
            try:
                try:
                    import docx  # python-docx, preferred when installed
                    document = docx.Document(file_path)
                    text = "\n".join(p.text for p in document.paragraphs)
                except ImportError:
                    text = ResumeParserService._docx_text_stdlib(file_path)
            except Exception as exc:
                raise ResumeExtractionError(f"Could not read DOCX: {exc}") from exc
        elif ext == ".txt":
            with open(file_path, "r", encoding="utf-8", errors="ignore") as f:
                text = f.read()
        else:
            raise ResumeExtractionError(
                f"Unsupported file type '{ext}'. Upload a PDF, DOCX or TXT resume "
                "(legacy .doc files must be saved as .docx first)."
            )

        text = text.replace("\x00", "").strip()
        if not text:
            raise ResumeExtractionError(
                "No readable text found in this file. Scanned or image-only resumes are not supported."
            )
        return text

    @staticmethod
    def parse_information(raw_text: str) -> Dict[str, Any]:
        """
        Extract email, phone, candidate name, skills, and experience indicators.
        Email/phone are None when not found, so callers never merge unrelated
        resumes under a shared placeholder address.
        """
        # Email
        email_match = re.search(r'[\w\.-]+@[\w\.-]+\.\w+', raw_text)
        email: Optional[str] = email_match.group(0).lower() if email_match else None

        # Phone
        phone_match = re.search(r'(\+?\d{1,3}[-.\s]?)?\(?\d{3}\)?[-.\s]?\d{3}[-.\s]?\d{4}', raw_text)
        phone: Optional[str] = phone_match.group(0) if phone_match else None

        # Experience years
        exp_match = re.search(r'(\d+)\+?\s*(?:years?|yrs?)(?:\s+of)?\s+experience', raw_text, re.IGNORECASE)
        experience_years = float(exp_match.group(1)) if exp_match else 2.0

        # Skill dictionary for deterministic identification
        skill_catalog = [
            "Python", "FastAPI", "Django", "Flask", "PostgreSQL", "MySQL", "MongoDB", "Redis",
            "Docker", "Kubernetes", "AWS", "Azure", "GCP", "React", "TypeScript", "JavaScript",
            "Node.js", "GraphQL", "REST", "Git", "CI/CD", "Linux", "SQLAlchemy", "LangChain",
            "LangGraph", "Machine Learning", "PyTorch", "TensorFlow", "Tailwind CSS", "Microservices"
        ]

        found_skills = []
        for skill in skill_catalog:
            pattern = rf'\b{re.escape(skill)}\b'
            if re.search(pattern, raw_text, re.IGNORECASE):
                found_skills.append(skill)

        # First line or header heuristics for candidate name
        lines = [line.strip() for line in raw_text.split("\n") if line.strip()]
        candidate_name = lines[0] if lines else "Applicant"
        if len(candidate_name) > 60 or "@" in candidate_name or not re.search(r"[A-Za-z]", candidate_name):
            candidate_name = "Candidate"

        return {
            "full_name": candidate_name,
            "email": email,
            "phone": phone,
            "experience_years": experience_years,
            "skills": found_skills
        }
