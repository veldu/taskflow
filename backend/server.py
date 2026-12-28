"""Arranque del backend dentro de la app instalada (en desarrollo se usa `uvicorn main:app`)."""
import os
import sys
import threading

import uvicorn

from main import app


def _stop_when_parent_exits(server: uvicorn.Server) -> None:
    # Electron mantiene abierto stdin: si se cierra o falla, el backend no queda huérfano.
    sys.stdin.buffer.read()
    server.should_exit = True


def run() -> None:
    server = uvicorn.Server(uvicorn.Config(app, host="127.0.0.1", port=int(os.environ["TASKFLOW_PORT"])))
    threading.Thread(target=_stop_when_parent_exits, args=(server,), daemon=True).start()
    server.run()


if __name__ == "__main__":
    run()
