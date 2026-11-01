"""Step 1: fetch the open corpora and rule sets into cache/raw/.

Every source and its license is listed in DATA_LICENSES.md. Revisions are
pinned so a rebuild sees the same bytes. Files already present are skipped.

    python -m ylm.download            # everything
    python -m ylm.download fineweb2   # one source
"""
from __future__ import annotations

import io
import shutil
import sys
import tarfile
import urllib.request
from pathlib import Path

from .paths import RAW

# Plain HTTPS "resolve" URLs: the Xet transfer in huggingface_hub stalls on some networks.
HF_SOURCES = {
    "fineweb2": ("datasets/HuggingFaceFW/fineweb-2", "af9c13333eb981300149d5ca60a8e9d659b276b9", [
        "data/bod_Tibt/train/000_00000.parquet",
        "data/bod_Tibt/test/000_00000.parquet",
    ]),
    "stt": ("datasets/openpecha/stt-training-data", "3ba40234a0cbc22a574ea1ee6eb1013db7a2333c", [
        "data/train-00000-of-00002.parquet",
        "data/train-00001-of-00002.parquet",
        "data/validation-00000-of-00001.parquet",
    ]),
}

GITHUB_SOURCES = {
    "esukhia-corpora": ("Esukhia/Corpora", "ef60ced6be4203d91d695f8ee10a539751d70ab8"),
    "modern-botok": ("Divergent-Discourses/modern-botok", "3b5e4d0729feb39d0a654d1bcf584da237fb8b79"),
    "hunspell-bo": ("eroux/hunspell-bo", "1e36af890cde1dcdf14e19e8d7cd7546967895b9"),
    "tibetan-spellchecker": ("tibetan-nlp/tibetan-spellchecker", "04cc5f6e3a14cc72cebbb12db21a3eeecde9fdb2"),
    "tispell": ("Lyric0620/TiSpell", "58f7fe0ac3c7e32694a35a753d7dcf9df5fdbe1f"),
}


def _get(url: str, target: Path) -> None:
    target.parent.mkdir(parents=True, exist_ok=True)
    partial = target.with_suffix(target.suffix + ".part")
    with urllib.request.urlopen(url, timeout=300) as response, open(partial, "wb") as out:
        shutil.copyfileobj(response, out, length=1 << 20)
    partial.replace(target)


def fetch_hf(name: str) -> None:
    repo, revision, files = HF_SOURCES[name]
    for f in files:
        target = RAW / name / f
        if not target.exists():
            print(f"[{name}] {f}", flush=True)
            _get(f"https://huggingface.co/{repo}/resolve/{revision}/{f}", target)


def fetch_github(name: str) -> None:
    repo, revision = GITHUB_SOURCES[name]
    dest = RAW / name
    if dest.exists() and any(dest.iterdir()):
        return
    url = f"https://codeload.github.com/{repo}/tar.gz/{revision}"
    print(f"[{name}] {url}", flush=True)
    data = urllib.request.urlopen(url, timeout=300).read()
    dest.mkdir(parents=True, exist_ok=True)
    with tarfile.open(fileobj=io.BytesIO(data), mode="r:gz") as tar:
        for member in tar.getmembers():
            parts = Path(member.name).parts[1:]  # drop "<repo>-<sha>/"
            if not parts or member.issym() or member.islnk() or ".." in parts:
                continue
            member.name = str(Path(*parts))
            tar.extract(member, dest, filter="data")


def main(names: list[str]) -> None:
    for name in names or [*HF_SOURCES, *GITHUB_SOURCES]:
        (fetch_hf if name in HF_SOURCES else fetch_github)(name)


if __name__ == "__main__":
    main(sys.argv[1:])
