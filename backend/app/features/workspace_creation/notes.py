from __future__ import annotations
from . import baseline as _baseline
from . import enrichment as _enrichment

globals().update({name: getattr(_baseline, name) for name in dir(_baseline) if not (name.startswith("__") and name.endswith("__"))})
globals().update({name: getattr(_enrichment, name) for name in dir(_enrichment) if not (name.startswith("__") and name.endswith("__"))})
