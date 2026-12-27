from __future__ import annotations

import re
import uuid
from pathlib import Path

import chromadb
from sentence_transformers import SentenceTransformer


BASE_DIR = Path(__file__).resolve().parent.parent
DOCS_DIR = BASE_DIR / "course_docs"
VECTOR_STORE_DIR = BASE_DIR / "vector_store"
MODEL_NAME = "BAAI/bge-small-en-v1.5"
COLLECTION_NAME = "course_docs"
MAX_TOKENS = 400
OVERLAP_TOKENS = 50


def markdown_sections(markdown: str) -> list[tuple[str, str]]:
    sections: list[tuple[str, str]] = []
    current_title = "Introduction"
    lines: list[str] = []

    for line in markdown.splitlines():
        heading = re.match(r"^(#{2,3})\s+(.+)$", line.strip())
        if heading:
            if lines:
                sections.append((current_title, "\n".join(lines).strip()))
            current_title = heading.group(2).strip()
            lines = []
        else:
            lines.append(line)

    if lines:
        sections.append((current_title, "\n".join(lines).strip()))
    return [(title, text) for title, text in sections if text.strip()]


def chunk_text(text: str, max_tokens: int = MAX_TOKENS, overlap: int = OVERLAP_TOKENS) -> list[str]:
    words = text.split()
    if len(words) <= max_tokens:
        return [text.strip()]

    chunks: list[str] = []
    start = 0
    while start < len(words):
        end = min(start + max_tokens, len(words))
        chunks.append(" ".join(words[start:end]).strip())
        if end == len(words):
            break
        start = max(0, end - overlap)
    return chunks


def category_for(filename: str) -> str:
    name = filename.lower()
    if "pricing" in name or "fee" in name:
        return "pricing_and_enrollment"
    if "syllabus" in name:
        return "curriculum"
    if "overview" in name:
        return "overview"
    return "course_information"


def main() -> None:
    markdown_files = sorted(DOCS_DIR.glob("*.md"))
    if not markdown_files:
        raise SystemExit(f"No Markdown files found in {DOCS_DIR}")

    model = SentenceTransformer(MODEL_NAME)
    client = chromadb.PersistentClient(path=str(VECTOR_STORE_DIR))
    collection = client.get_or_create_collection(
        name=COLLECTION_NAME,
        metadata={"hnsw:space": "cosine"},
    )

    # Rebuild cleanly so removed or renamed course sections do not remain searchable.
    existing_ids = collection.get(include=[]).get("ids", [])
    if existing_ids:
        collection.delete(ids=existing_ids)

    documents: list[str] = []
    embeddings: list[list[float]] = []
    ids: list[str] = []
    metadatas: list[dict[str, str]] = []

    for markdown_file in markdown_files:
        markdown = markdown_file.read_text(encoding="utf-8")
        category = category_for(markdown_file.name)

        for section_title, section_text in markdown_sections(markdown):
            for chunk_index, chunk in enumerate(chunk_text(section_text)):
                documents.append(chunk)
                metadatas.append(
                    {
                        "source_file": markdown_file.name,
                        "section_title": section_title,
                        "category": category,
                    }
                )
                chunk_id = f"{markdown_file.stem}-{uuid.uuid5(uuid.NAMESPACE_URL, f'{section_title}:{chunk_index}:{chunk}')}"
                ids.append(chunk_id)

    if documents:
        embeddings = model.encode(documents, normalize_embeddings=True).tolist()
        collection.upsert(
            ids=ids,
            documents=documents,
            embeddings=embeddings,
            metadatas=metadatas,
        )

    print(f"Ingestion complete: {len(documents)} chunks stored in {VECTOR_STORE_DIR}")


if __name__ == "__main__":
    main()
