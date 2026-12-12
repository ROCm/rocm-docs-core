from __future__ import annotations

from pathlib import Path
from unittest.mock import Mock

import pytest

from .sphinx_fixtures import build_sphinx


def test_theme_fetches_metadata_once_per_build(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    srcdir = tmp_path / "source"
    srcdir.mkdir()
    (srcdir / "conf.py").write_text(
        'extensions = ["rocm_docs.theme"]\n'
        'html_theme = "rocm_docs_theme"\n'
        'html_context = {"projects": {"rocm": "https://example.com/rocm"}}\n',
        encoding="utf-8",
    )
    (srcdir / "index.rst").write_text(
        "Home\n====\n\n.. toctree::\n\n   second\n", encoding="utf-8"
    )
    (srcdir / "second.rst").write_text("Second\n======\n", encoding="utf-8")

    responses = {
        "latest_version.txt": "ROCm: 7.0.2",
        "release_candidate.txt": "7.1.0",
        "google_site_verification.txt": "test-verification",
        "rocm_toolkits.txt": "Toolkit: https://example.com/toolkit",
    }
    get = Mock(
        side_effect=lambda url, **_: Mock(
            status_code=200, text=responses[url.rsplit("/", 1)[-1]]
        )
    )
    monkeypatch.setattr("rocm_docs.theme.requests.get", get)
    monkeypatch.setattr("sphinx.util.logging.setup", Mock())

    outdir = tmp_path / "html"
    build_sphinx(srcdir, outdir)

    for page in ("index.html", "second.html"):
        html = (outdir / page).read_text(encoding="utf-8")
        assert "https://example.com/rocm" in html
        assert "https://example.com/toolkit" in html
    assert sorted(
        call.args[0].rsplit("/", 1)[-1] for call in get.call_args_list
    ) == sorted(responses)
