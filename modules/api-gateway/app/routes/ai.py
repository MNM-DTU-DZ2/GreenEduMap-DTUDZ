import json

import httpx
from fastapi import APIRouter, Request
from fastapi.responses import JSONResponse


router = APIRouter(prefix="/api/v1/ai", tags=["AI"])

AI_SERVICE_URL = "http://ai-service:8006"


@router.get("/chat/health")
async def chat_health():
    async with httpx.AsyncClient(timeout=5.0) as client:
        try:
            response = await client.get(f"{AI_SERVICE_URL}/health")
            return JSONResponse(response.json(), status_code=response.status_code)
        except httpx.RequestError:
            return JSONResponse(
                {"status": "unavailable", "gemini_configured": False},
                status_code=503,
            )


@router.post("/chat")
async def chat(request: Request):
    try:
        body = json.loads((await request.body()).decode("utf-8"))
    except (UnicodeDecodeError, json.JSONDecodeError):
        return JSONResponse(
            {"detail": "Invalid JSON body"},
            status_code=400,
        )
    async with httpx.AsyncClient(timeout=45.0) as client:
        try:
            response = await client.post(
                f"{AI_SERVICE_URL}/api/v1/ai/chat",
                json=body,
            )
            content_type = response.headers.get("content-type", "")
            if "application/json" in content_type:
                return JSONResponse(response.json(), status_code=response.status_code)
            return JSONResponse(
                {"detail": "AI service returned an invalid response"},
                status_code=response.status_code,
            )
        except httpx.RequestError:
            return JSONResponse(
                {"detail": "AI service unavailable"},
                status_code=503,
            )
