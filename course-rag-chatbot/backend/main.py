from __future__ import annotations

import html
import os
import re
import time
from collections import deque
from pathlib import Path
from typing import Deque

import chromadb
from dotenv import load_dotenv
from fastapi import FastAPI, HTTPException, Request
from fastapi.middleware.cors import CORSMiddleware
from google import genai
from pydantic import BaseModel, Field
from sentence_transformers import SentenceTransformer


BASE_DIR = Path(__file__).resolve().parent.parent
load_dotenv(BASE_DIR / ".env")

ALLOWED_ORIGIN = os.getenv("ALLOWED_ORIGIN", "")
REGISTRATION_URL = os.getenv("REGISTRATION_URL", "")
GEMINI_API_KEY = os.getenv("GEMINI_API_KEY", "")
SIMILARITY_THRESHOLD = float(os.getenv("SIMILARITY_THRESHOLD", "0.35"))
VECTOR_STORE_DIR = BASE_DIR / "vector_store"
MODEL_NAME = "BAAI/bge-small-en-v1.5"
COLLECTION_NAME = "course_docs"
TOP_K = 3
MAX_MESSAGE_LENGTH = 500
RATE_LIMIT_WINDOW_SECONDS = 60
RATE_LIMIT_MAX_REQUESTS = 15


class ChatRequest(BaseModel):
    message: str = Field(min_length=1, max_length=MAX_MESSAGE_LENGTH)


class ChatResponse(BaseModel):
    answer: str
    fallback: bool = False


app = FastAPI(title="Course RAG Chat API", version="1.0.0")

if ALLOWED_ORIGIN:
    app.add_middleware(
        CORSMiddleware,
        allow_origins=[ALLOWED_ORIGIN],
        allow_credentials=False,
        allow_methods=["POST", "OPTIONS"],
        allow_headers=["Content-Type"],
    )

embedding_model = SentenceTransformer(MODEL_NAME)
vector_client = chromadb.PersistentClient(path=str(VECTOR_STORE_DIR))
try:
    collection = vector_client.get_collection(COLLECTION_NAME)
except Exception:
    collection = None

gemini_client = genai.Client(api_key=GEMINI_API_KEY) if GEMINI_API_KEY else None
rate_buckets: dict[str, Deque[float]] = {}


def sanitize_message(value: str) -> str:
    value = re.sub(r"[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]", "", value)
    value = html.unescape(value)
    value = re.sub(r"<[^>]*>", "", value)
    return " ".join(value.strip().split())


def is_rate_limited(ip: str) -> bool:
    now = time.monotonic()
    timestamps = rate_buckets.setdefault(ip, deque())
    while timestamps and now - timestamps[0] > RATE_LIMIT_WINDOW_SECONDS:
        timestamps.popleft()
    if len(timestamps) >= RATE_LIMIT_MAX_REQUESTS:
        return True
    timestamps.append(now)
    return False


def registration_link() -> str:
    if REGISTRATION_URL:
        return REGISTRATION_URL
    return "the course registration page"


def fallback_answer() -> str:
    link = registration_link()
    if link.startswith(("http://", "https://")):
        return (
            "I don’t have that exact detail in the course documents. "
            f"For the latest information, please [register or contact the course team]({link})."
        )
    return (
        "I don’t have that exact detail in the course documents. "
        "Please use the course registration or contact page for the latest information."
    )


@app.get("/api/health")
async def health() -> dict[str, bool]:
    return {
        "ok": True,
        "vector_store_ready": collection is not None,
        "gemini_configured": gemini_client is not None,
    }


@app.post("/api/chat", response_model=ChatResponse)
async def chat(payload: ChatRequest, request: Request) -> ChatResponse:
    client_ip = request.headers.get("x-forwarded-for", "").split(",")[0].strip()
    if not client_ip:
        client_ip = request.client.host if request.client else "unknown"

    if is_rate_limited(client_ip):
        raise HTTPException(
            status_code=429,
            detail="Too many requests. Please wait a minute and try again.",
        )

    message = sanitize_message(payload.message)
    if not message:
        raise HTTPException(status_code=400, detail="Please enter a valid course question.")

    if collection is None:
        return ChatResponse(answer=fallback_answer(), fallback=True)

    query_embedding = embedding_model.encode(
        [message],
        normalize_embeddings=True,
    ).tolist()[0]

    results = collection.query(
        query_embeddings=[query_embedding],
        n_results=TOP_K,
        include=["documents", "metadatas", "distances"],
    )
    documents = results.get("documents", [[]])[0]
    metadatas = results.get("metadatas", [[]])[0]
    distances = results.get("distances", [[]])[0]

    if not documents or not distances:
        return ChatResponse(answer=fallback_answer(), fallback=True)

    best_similarity = 1.0 - float(distances[0])
    if best_similarity < SIMILARITY_THRESHOLD:
        return ChatResponse(answer=fallback_answer(), fallback=True)

    context_parts = []
    for document, metadata in zip(documents, metadatas):
        source = metadata.get("source_file", "course document")
        section = metadata.get("section_title", "")
        context_parts.append(f"[Source: {source} | Section: {section}]\n{document}")

    context = "\n\n".join(context_parts)
    link = registration_link()
    system_prompt = f"""You are the course assistant for Nexa Impact Solutions.

Answer exclusively from the retrieved course context below. Never invent fees, dates,
refund terms, schedules, or other details that are not present in the context.

If the exact answer is missing, politely say that it is not in the course documents
and provide this registration or contact link: {link}

Keep the answer under 120 words unless listing the syllabus modules. Be friendly,
conversion-oriented, and include a clear call to action for pricing, dates, or enrollment.

Retrieved course context:
{context}
"""

    if gemini_client is None:
        return ChatResponse(answer=fallback_answer(), fallback=True)

    try:
        response = gemini_client.models.generate_content(
            model="gemini-2.5-flash-lite",
            contents=f"{system_prompt}\n\nVisitor question: {message}",
        )
        answer = (response.text or "").strip()
        if not answer:
            return ChatResponse(answer=fallback_answer(), fallback=True)
        return ChatResponse(answer=answer, fallback=False)
    except Exception as error:
        print(f"Gemini generation failed: {error}")
        raise HTTPException(
            status_code=502,
            detail="The chat service is temporarily unavailable. Please try again.",
        )
