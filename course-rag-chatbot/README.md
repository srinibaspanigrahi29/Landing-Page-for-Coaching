# Course RAG Chatbot

This folder contains a grounded RAG chatbot for the Nexa Impact Solutions course landing page.

## Project structure

```text
course-rag-chatbot/
├── course_docs/
│   ├── overview.md
│   ├── syllabus.md
│   └── pricing_faq.md
├── backend/
│   ├── ingest.py
│   ├── main.py
│   └── requirements.txt
├── frontend/
│   ├── index.html
│   ├── chat-widget.css
│   └── chat-widget.js
├── .env.example
├── .gitignore
└── README.md
```

## Stack

- **FastAPI** for the private chat API.
- **BAAI/bge-small-en-v1.5** with local Sentence Transformers embeddings.
- **ChromaDB** with a local persistent `vector_store/` folder.
- **Gemini 2.5 Flash Lite** for grounded answer generation.
- **Vanilla JavaScript/CSS** for a framework-free widget.

Gemini API keys stay in server environment variables.

## Local setup

### 1. Create the environment file

From `course-rag-chatbot/`:

```powershell
Copy-Item .env.example .env
```

Set:

```env
GEMINI_API_KEY=your_real_api_key
ALLOWED_ORIGIN=http://127.0.0.1:5500
REGISTRATION_URL=https://docs.google.com/forms/d/e/1FAIpQLSez2R20EgicuLKALHSDa_K7mE_9OAM-jPCQocmvPM0-yhrLIg/viewform?usp=publish-editor
SIMILARITY_THRESHOLD=0.35
```

Never commit `.env`.

### 2. Install dependencies

Use Python 3.11 or 3.12:

```powershell
py -3.12 -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install --upgrade pip
python -m pip install -r backend\requirements.txt
```

### 3. Add or update course content

Edit:

- `course_docs/overview.md`
- `course_docs/syllabus.md`
- `course_docs/pricing_faq.md`

Only add details that have been approved for public use.

### 4. Build the vector store

Run ingestion separately from the live chat server:

```powershell
python backend\ingest.py
```

This rebuilds the local collection and persists it in `vector_store/`.

### 5. Start FastAPI

```powershell
python -m uvicorn backend.main:app --reload --host 127.0.0.1 --port 8000
```

Test:

- Health: `http://127.0.0.1:8000/api/health`
- API docs: `http://127.0.0.1:8000/docs`

### 6. Start the widget locally

In the repository root:

```powershell
py -m http.server 5500
```

Open:

- `http://127.0.0.1:5500/index.html`
- or `http://127.0.0.1:5500/course-rag-chatbot/frontend/index.html`

## How grounding works

1. The visitor submits a question.
2. FastAPI validates and sanitizes it.
3. The question receives a local BGE embedding.
4. ChromaDB retrieves the top three course chunks.
5. The backend compares cosine similarity against `SIMILARITY_THRESHOLD`.
6. If relevance is low, no Gemini request is made and a fallback is returned.
7. Otherwise, Gemini receives only the retrieved course context and the visitor question.
8. The Gemini response is displayed as sanitized Markdown in the widget.

## Security

- CORS allows only `ALLOWED_ORIGIN`.
- Chat messages are limited to 500 characters.
- HTML and control characters are removed.
- The backend limits 15 requests per IP per minute in memory.
- Gemini is skipped for weak retrieval matches.
- The API key is never sent to the browser.

The in-memory rate limit resets after restart and is per process. Add an edge/WAF limit for multi-instance production.

## Production deployment

Deploy FastAPI to Render or Railway, not as Netlify static JavaScript.

1. Push the repository to GitHub.
2. Create a Python web service.
3. Set the build directory to `course-rag-chatbot/backend`.
4. Install dependencies:

   ```sh
   pip install -r requirements.txt
   ```

5. Start the server:

   ```sh
   python -m uvicorn main:app --host 0.0.0.0 --port $PORT
   ```

6. Add these hosting environment variables:

   ```text
   GEMINI_API_KEY=<secret>
   ALLOWED_ORIGIN=https://nexaimpactsolutionscoaching.netlify.app
   REGISTRATION_URL=<your-real-registration-url>
   SIMILARITY_THRESHOLD=0.35
   ```

7. Mount persistent storage for `vector_store/`, or include/rebuild the index during deployment. An ephemeral filesystem can lose ChromaDB between deployments or restarts.
8. Run `python ingest.py` once after the first deploy and whenever approved course documents change.
9. Update the widget configuration in `index.html`:

   ```javascript
   apiEndpoint: "https://your-chat-api.example/api/chat"
   ```

10. Deploy the landing page through Netlify.
11. Test `/api/health`, chat requests, CORS, weak-match fallback, rate limits, mobile layout, and the live registration link.

Gemini free quotas and hosting limits can change. Monitor the provider dashboard and do not represent the setup as permanently free.
