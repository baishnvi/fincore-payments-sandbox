"""FastAPI layer for FinCore risk analytics.

The calculation rules stay in ``fincore_calc``; this package only validates
HTTP input, exposes the rules, and explains the scores it returns.
"""

from .app import VERSION, create_app
from .settings import Settings

__all__ = ["Settings", "VERSION", "create_app"]
