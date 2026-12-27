"""Downloads the dev split of FLEURS (CC BY 4.0) for the spoken languages Gestura covers.

The archives hold every split, but dev comes first, so the download stops after it.
"""

from __future__ import annotations

import argparse
import tarfile
import urllib.request
from pathlib import Path

from .evaluate_speech import FLEURS

URL = "https://storage.googleapis.com/xtreme_translations/FLEURS102/{}.tar.gz"


def fetch(code: str, target: Path) -> int:
    folder = target / code
    folder.mkdir(parents=True, exist_ok=True)
    count = 0
    with (
        urllib.request.urlopen(URL.format(code)) as response,
        tarfile.open(fileobj=response, mode="r|gz") as archive,
    ):
        for member in archive:
            if "/audio/test" in member.name:
                break
            source = archive.extractfile(member) if member.isfile() else None
            if source is not None:
                (folder / Path(member.name).name).write_bytes(source.read())
                count += 1
    return count


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("directory", type=Path)
    for code in FLEURS.values():
        print(code, fetch(code, parser.parse_args().directory), "files", flush=True)


if __name__ == "__main__":
    main()
