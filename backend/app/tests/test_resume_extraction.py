import zipfile
from unittest.mock import patch

import pytest

from app.services.resume_parser import ResumeExtractionError, ResumeParserService

DOCX_XML = (
    '<?xml version="1.0" encoding="UTF-8"?>'
    '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>'
    "<w:p><w:r><w:t>Priya Sharma</w:t></w:r></w:p>"
    "<w:p><w:r><w:t>priya@example.com</w:t></w:r><w:r><w:tab/><w:t>5 years experience</w:t></w:r></w:p>"
    "<w:p><w:r><w:t>Python, FastAPI, Docker</w:t></w:r></w:p>"
    "</w:body></w:document>"
)


def _make_docx(path):
    with zipfile.ZipFile(path, "w") as zf:
        zf.writestr("[Content_Types].xml", "<Types/>")
        zf.writestr("word/document.xml", DOCX_XML)


def test_docx_text_without_python_docx(tmp_path):
    path = tmp_path / "resume.docx"
    _make_docx(path)
    real_import = __import__

    def fake_import(name, *args, **kwargs):
        if name == "docx":
            raise ImportError("python-docx not installed")
        return real_import(name, *args, **kwargs)

    with patch("builtins.__import__", side_effect=fake_import):
        text = ResumeParserService.extract_text(str(path))

    assert text.splitlines()[0] == "Priya Sharma"
    assert "PK" not in text
    parsed = ResumeParserService.parse_information(text)
    assert parsed["full_name"] == "Priya Sharma"
    assert parsed["email"] == "priya@example.com"
    assert parsed["experience_years"] == 5.0
    assert {"Python", "FastAPI", "Docker"} <= set(parsed["skills"])


def test_corrupt_docx_is_rejected_not_decoded(tmp_path):
    path = tmp_path / "broken.docx"
    path.write_bytes(b"PK\x03\x04 not really a zip \x00\x01\x02")
    with pytest.raises(ResumeExtractionError):
        ResumeParserService.extract_text(str(path))


def test_legacy_doc_and_empty_files_rejected(tmp_path):
    doc = tmp_path / "old.doc"
    doc.write_bytes(b"\xd0\xcf\x11\xe0 binary")
    with pytest.raises(ResumeExtractionError, match=".docx"):
        ResumeParserService.extract_text(str(doc))

    empty = tmp_path / "empty.txt"
    empty.write_text("   \n  ")
    with pytest.raises(ResumeExtractionError, match="No readable text"):
        ResumeParserService.extract_text(str(empty))


def test_missing_email_is_none_not_shared_placeholder():
    parsed = ResumeParserService.parse_information("Sam Rivera\nPython developer")
    assert parsed["email"] is None
    assert parsed["phone"] is None
