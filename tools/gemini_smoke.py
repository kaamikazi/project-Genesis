"""Kept for the commands documented in v0.6.1/v0.6.2: tools/gemini_smoke.py is now tools/model_smoke.py."""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

from model_smoke import main  # noqa: E402

if __name__ == "__main__":
    raise SystemExit(main())
