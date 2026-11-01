"""Where the pipeline reads and writes. Override the cache with YLM_CACHE."""
import os
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
CACHE = Path(os.environ.get("YLM_CACHE", ROOT / "cache"))
RAW = CACHE / "raw"          # untouched downloads
CORPUS = CACHE / "corpus"    # normalized, deduplicated, split text
MODEL = CACHE / "model"      # built model files (what ships)
BENCH = CACHE / "bench"      # test sets and benchmark outputs
REPO = ROOT.parent.parent
