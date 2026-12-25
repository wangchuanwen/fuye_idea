"""FastAPI 应用入口：注册路由、CORS，并在构建产物存在时托管前端页面。"""

from pathlib import Path

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles

from .config import BASE_DIR
from .db import init_db
from .routers import appinfo, files, fs, providers, sessions, settings, workspaces

app = FastAPI(title="Fast Agent Backend", version="0.1.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:5173", "http://127.0.0.1:5173"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

init_db()

app.include_router(workspaces.router)
app.include_router(sessions.router)
app.include_router(files.router)
app.include_router(fs.router)
app.include_router(settings.router)
app.include_router(appinfo.router)
app.include_router(providers.router)


@app.get("/api/health")
def health() -> dict:
    return {"status": "ok"}


dist = BASE_DIR.parent / "fronted" / "dist"
if dist.exists():
    app.mount("/", StaticFiles(directory=str(dist), html=True), name="static")
