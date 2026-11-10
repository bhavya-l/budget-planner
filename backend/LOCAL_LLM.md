# Shared local generation with Ollama

The backend's `app.llm.OllamaClient` supplies text and structured generation for
category reviews, notification wording, what-if explanations, and other features.
Feature modules own prompts, Pydantic response schemas, evidence checks, and user
approval. The client owns transport, deadlines, and output parsing. It uses the
existing `httpx` dependency; no Ollama SDK is required.

## Run on each developer's machine

Install [Ollama](https://docs.ollama.com/quickstart). On macOS with Homebrew:

```sh
brew install ollama
ollama serve
```

Keep that terminal running. Alternatively, `brew services start ollama` runs it
as a background service; use `brew services stop ollama` to stop it. Don't run
both service and foreground modes at the same time.

In another terminal:

```sh
ollama pull qwen2.5:1.5b
curl http://127.0.0.1:11434/api/tags
```

The initial model download is approximately 986 MB. It is a development baseline,
not an evaluated recommendation model. Generation speed and memory use depend on
hardware, context size, and other running applications. Teammates can select a
different installed model using `OLLAMA_MODEL`; evaluate feature quality again
when changing models.

The settings in `backend/.env.example` already match the defaults. Add overrides
to `backend/.env` if needed; don't overwrite an existing TypeSafe key. Restart
FastAPI after changing environment settings. Start FastAPI as documented in
`backend/README.md`. Ollama may be stopped without preventing FastAPI from starting
or the existing Jev classification feature from working.

Ollama runs on the **backend computer**, not the phone. Each teammate can run their
own installation. Keep Ollama on loopback; the mobile app calls feature-specific
FastAPI routes through the existing API connection. No generic public prompt
endpoint is added. This setup doesn't add authentication or shared production hosting.
Don't expose port 11434 through ngrok.

## Use from a feature

Inject the shared client with `Depends(get_llm)` in your FastAPI route, or pass
`request.app.state.llm` into a feature service. For example:

```python
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, ConfigDict, Field

from app.llm import GenerationError, OllamaClient, get_llm

router = APIRouter()

class SummaryInput(BaseModel):
    model_config = ConfigDict(extra="forbid")
    description: str = Field(min_length=1, max_length=500)

class SummaryOutput(BaseModel):
    model_config = ConfigDict(extra="forbid")
    summary: str = Field(min_length=1, max_length=300)

@router.post("/summary", response_model=SummaryOutput)
async def summarize(body: SummaryInput, llm: OllamaClient = Depends(get_llm)):
    try:
        return await llm.generate_structured(
            instructions="Summarize the supplied description in one sentence.",
            data=body.model_dump(),
            response_model=SummaryOutput,
        )
    except GenerationError as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc
```

This is an integration example, not an installed route. For prose only:

```python
text = await llm.generate_text(
    instructions="Explain the supplied comparison in one brief sentence.",
    data={"planned_cents": 10000, "spent_cents": 8000},
)
```

Both methods are async and accept JSON-serializable data. Structured generation
passes the Pydantic JSON schema to Ollama and strictly validates the returned JSON.
Malformed, incomplete, unavailable-model, and timeout responses raise
`GenerationError`. No automatic retries or fallback to a cloud model occur.
Calls do not store chat history, log prompts, or save generated recommendations.

## Feature responsibilities

- Bound the input to fit the configured context (default 8,192 tokens, including
  prompt and output). Don't send an unbounded transaction history. Ollama may
  truncate oversized input; this client does not implement model tokenization.
- Compute financial totals and proposed allocation effects in code. Validate
  evidence IDs and business constraints after schema validation. JSON schema
  compliance does not establish correctness or trustworthy confidence.
- Keep model proposals separate from accepted financial records. User approval
  and persistence belong to the feature.
- Explain any transfer of financial records from phone to backend. Local inference
  means the selected downloaded model runs on that backend machine.
- Provide loading, retry, and empty states. The existing frontend `api.ts` has a
  15-second deadline; new generation routes need a deliberately longer client
  deadline or a background job flow. Backend generation defaults to 120 seconds
  total, including cold model loading, and 1,024 output tokens. Existing
  classification timing is unchanged.
- Keep prompts and provider configuration server-side. Do not accept model host
  addresses from incoming requests. Ordinary async cancellation propagates to
  the HTTP request; cancellation on browser disconnect needs route-level handling.

## References

- [Ollama chat API](https://docs.ollama.com/api/chat)
- [Structured output](https://docs.ollama.com/capabilities/structured-outputs)
- [Qwen 2.5 1.5B model](https://ollama.com/library/qwen2.5:1.5b)
