"""Command line: `python -m gestura serve | validate-packs DIR | export-schemas DIR`."""

from __future__ import annotations

import argparse
import json
import logging
import os
import socket
import sys
import threading
from pathlib import Path


def serve() -> None:
    import uvicorn

    from .api.app import create_app
    from .config import EngineConfig
    from .services import build_services

    logging.basicConfig(level=logging.INFO, stream=sys.stderr, format="%(levelname)s %(message)s")
    # Request lines would put language choices and phrase ids in the log.
    logging.getLogger("httpx").setLevel(logging.WARNING)

    app = create_app(build_services(EngineConfig.from_env()))
    listener = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
    listener.bind(("127.0.0.1", int(os.environ.get("GESTURA_ENGINE_PORT", "0"))))
    server = uvicorn.Server(
        uvicorn.Config(app, access_log=False, log_level="warning", ws_max_size=1 << 20)
    )
    threading.Thread(target=_stop_with_parent, args=(server,), daemon=True).start()
    print(json.dumps({"event": "listening", "port": listener.getsockname()[1]}), flush=True)
    server.run(sockets=[listener])


def _stop_with_parent(server: object) -> None:
    """The desktop app holds our stdin open. When it closes, the app has gone, so stop too."""
    if os.environ.get("GESTURA_EXIT_WITH_PARENT") != "1":
        return
    while sys.stdin.buffer.read(1024):
        pass
    server.should_exit = True  # type: ignore[attr-defined]


def validate_packs(directory: Path) -> int:
    from .languages.registry import LanguageRegistry

    registry = LanguageRegistry(directory, directory / ".none")
    for problem in registry.problems:
        print(f"FAIL  {problem.location}: {problem.message}")
    count = len(registry.all_spoken()) + len(registry.all_sign())
    print(f"{count} valid, {len(registry.problems)} invalid")
    return 1 if registry.problems or not count else 0


def main() -> int:
    parser = argparse.ArgumentParser(prog="gestura-engine")
    commands = parser.add_subparsers(dest="command", required=True)
    commands.add_parser("serve", help="start the local API")
    commands.add_parser("validate-packs", help="check a language-packs folder").add_argument(
        "directory", type=Path
    )
    commands.add_parser("export-schemas", help="write JSON Schemas").add_argument(
        "directory", type=Path
    )
    arguments = parser.parse_args()
    if arguments.command == "validate-packs":
        return validate_packs(arguments.directory)
    if arguments.command == "export-schemas":
        from .schemas import export

        export(arguments.directory)
        return 0
    serve()
    return 0


if __name__ == "__main__":
    sys.exit(main())
