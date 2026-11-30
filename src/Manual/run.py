# server.py (run.py)
import asyncio
import json
import os
import tempfile
import time
from aiohttp import web

# Original functions
from stt_whisper import transcribe
from llm_client import DifyClient

# Dify settings (keep existing flow)
llm = DifyClient(
    api_key=os.environ["DIFY_API_KEY"],
    base_url=os.getenv("DIFY_BASE_URL", "http://localhost/v1"),
)

# Server settings
HOST = "127.0.0.1"
PORT = 8765

ws_clients = set()


async def _broadcast(payload: dict):
    if not ws_clients:
        return
    message = json.dumps(payload, ensure_ascii=False)
    dead = []
    for ws in ws_clients:
        try:
            await ws.send_str(message)
        except Exception:
            dead.append(ws)
    for ws in dead:
        ws_clients.discard(ws)


async def ws_handler(request):
    ws = web.WebSocketResponse()
    await ws.prepare(request)
    ws_clients.add(ws)

    try:
        async for _ in ws:
            pass
    finally:
        ws_clients.discard(ws)

    return ws


async def stt_handler(request):
    temp_path = None
    try:
        reader = await request.multipart()
        field = await reader.next()
        if field is None or field.name != "audio":
            return web.json_response({"error": "audio field is required"}, status=400)

        filename = field.filename or f"audio_{int(time.time())}.webm"
        _, ext = os.path.splitext(filename)
        suffix = ext if ext else ".webm"

        fd, temp_path = tempfile.mkstemp(prefix="stt_", suffix=suffix)
        with os.fdopen(fd, "wb") as f:
            while True:
                chunk = await field.read_chunk()
                if not chunk:
                    break
                f.write(chunk)

        text = await asyncio.to_thread(transcribe, temp_path)
        reply = await asyncio.to_thread(llm.chat, text)

        await _broadcast({"type": "stt", "text": text})
        await _broadcast({"type": "speak", "text": reply})

        return web.json_response({"text": text, "reply": reply})
    except Exception as e:
        await _broadcast({"type": "error", "message": str(e)})
        return web.json_response({"error": "stt_failed"}, status=500)
    finally:
        if temp_path and os.path.exists(temp_path):
            try:
                os.remove(temp_path)
            except OSError:
                pass


@web.middleware
async def cors_middleware(request, handler):
    if request.method == "OPTIONS":
        resp = web.Response(status=204)
    else:
        resp = await handler(request)
    resp.headers["Access-Control-Allow-Origin"] = "*"
    resp.headers["Access-Control-Allow-Methods"] = "POST, GET, OPTIONS"
    resp.headers["Access-Control-Allow-Headers"] = "*"
    return resp


def create_app():
    app = web.Application(middlewares=[cors_middleware])
    app.router.add_get("/", ws_handler)
    app.router.add_post("/stt", stt_handler)
    app.router.add_options("/stt", lambda _: web.Response(status=204))
    return app


if __name__ == "__main__":
    app = create_app()
    web.run_app(app, host=HOST, port=PORT)
