# Implementation status, v0.6.3 (2026-12-10)

Engine `0.6.3` · rules `phase-world-5.2` (unchanged) · prompts `genesis-prompt-1` (default), `genesis-prompt-2` · action schema `genesis-action-schema-1` · parser `genesis-parser-1` · adapters `ollama-chat-1`, `gemini-generatecontent-1` · typed schemas `genesis-gemini-wire-2`, `genesis-ollama-typed-1`.

- **Evidence:** [`evidence/v0.6.3/`](../../evidence/v0.6.3/README.md) (free local Ollama run), [`evidence/v0.6.2/`](../../evidence/v0.6.2/README.md) (live Gemini runs), [`evidence/v0.6.1/`](../../evidence/v0.6.1/README.md) (mocks)
- **Decisions:** [ADR-009](../ADR-009-gemini-adapter.md), [ADR-008](../ADR-008-model-controller-boundary.md)
- **Previous status:** [v0.6.2](IMPLEMENTATION_STATUS-v0.6.2.md) and earlier in [history](./)

## What changed in v0.6.3

| Change | Why |
|---|---|
| **Typed schema for Ollama** (`wire_schema: genesis-ollama-typed-1`), the same per-kind generator as Gemini wire-2 | The loose v0.6.0 schema gives constrained decoders no parameter keys to emit. A constrained Ollama mock reproduces the empty-params failure; the typed schema fixes it, offline and in the local run below. |
| **Prompt 2** (`prompt_version: genesis-prompt-2`): one added rule, to read your own inventory, energy and `last_result` and not repeat a rejected action | In live Gemini run 2, the model kept choosing a workflow it could not afford. The rule uses only what the observation already shows. Prompt 1 is byte-identical to before, and every existing config hash is unchanged. |
| **Repair suspension**: after an agent's last two repairs both failed, further repairs for that agent are not sent; the decision is a labelled fallback | In live Gemini run 1, failed repairs spent 4 of 10 requests. |
| **`tools/model_smoke.py`** (formerly `gemini_smoke.py`, which remains as a wrapper) also runs local Ollama profiles; a live Ollama run on a loopback address uses a loopback-only transport | A free, private route for model studies |
| **`config/ollama-smoke.disabled.json`**: `qwen3:4b`, thinking off, typed schema, prompt 2, 120 s per request | Uses models already installed on the owner's laptop; no download |

## Free local run (qwen3:4b, owner's laptop, 2026-12-10)

Seed 101, `workshop-1`, a01 model-backed, 40 ticks, runtime commit `df1d604`. It cost nothing and sent no data anywhere: the model ran in the local Ollama server over loopback.

| Measure | Value |
|---|---|
| Requests | 11 (8 primaries, 3 repairs), all `stop`; 66 s wall time; median latency 4.6 s, maximum 11.7 s (the first, while the model loaded) |
| Parameters present | Yes, in every parsed answer (`gather` with a site, `move` with x/y): the typed schema works under Ollama's constrained decoding |
| Parse failures | 3 primaries had an `explanation` longer than 200 characters (the typed schema cannot state lengths for Gemini, so it does not for Ollama either). All 3 repairs succeeded. |
| Decisions of a01 | 8 model proposals · 32 offline-policy turns · 0 fallbacks |
| Engine verdicts | 6 accepted, 2 rejected ("site is out of reach", "movement must be one adjacent tile") |
| Tokens (input / output) | 23,513 / 686 |
| Reconciliation, re-execution | Ledger reconciled; 8 of 8 decisions re-executed |

**Reading it honestly:** the 4B local model produced valid actions but mostly walked, sometimes to the same tile, and never made a standing choice. That's plumbing evidence and a first impression of a small model, not a measure of competence.

## Verification

| Check | Result |
|---|---|
| Model-layer tests (`test_v060`–`test_v063`) | 89 passed |
| `python -m pytest -q` | **254 passed** on runtime commit `df1d604` (248 earlier + 6 new in `tests/test_v063.py`) |
| Existing hashes | Prompt-1 instructions hash equals v0.6.0's; v0.6.0 Ollama and v0.6.1 Gemini config hashes recompute exactly (tests) |

## Known limitations and next steps

- **Explanation length**: a future typed schema version could add `maxLength`, which Ollama's grammar supports, or drop the optional explanation field, saving repairs.
- **Researchers cannot propose programs** under typed schemas (`propose_artifact` is excluded).
- **The first model study** (a model as one fixed condition on M5c paired worlds) can now run free and locally, limited only by laptop time.
