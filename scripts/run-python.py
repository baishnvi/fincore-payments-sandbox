"""Cross-platform launcher for commands inside services/analytics."""

from __future__ import annotations

import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
ANALYTICS_DIR = ROOT / "services" / "analytics"
VENV_CANDIDATES = (
    ANALYTICS_DIR / ".venv" / "Scripts" / "python.exe",
    ANALYTICS_DIR / ".venv" / "bin" / "python",
)


def resolve_python() -> str:
    for candidate in VENV_CANDIDATES:
        if candidate.is_file():
            return str(candidate)
    return sys.executable


def main() -> int:
    if len(sys.argv) < 2:
        raise SystemExit("Usage: python scripts/run-python.py <args...>")
    command = [resolve_python(), *sys.argv[1:]]
    return subprocess.call(command, cwd=ANALYTICS_DIR)


if __name__ == "__main__":
    raise SystemExit(main())
