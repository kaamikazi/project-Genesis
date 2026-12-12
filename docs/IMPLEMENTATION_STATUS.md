# Implementation status, v0.6.5 (2026-12-12)

Engine `0.6.5` · rules `phase-world-5.2` (unchanged) · prompts `genesis-prompt-1` (default), `-2`, `-3` · typed schemas as in v0.6.4.

- **Evidence:** [`evidence/v0.6.5/`](../evidence/v0.6.5/README.md) (two free local runs: qwen3:4b and qwen3:8b)
- **Previous status:** [v0.6.4](history/IMPLEMENTATION_STATUS-v0.6.4.md) and earlier in [history](history/)

## What changed

**Prompt 3** (`genesis-prompt-3`) keeps prompt 2's resource rule and adds the world rules behind most rejections in the v0.6.4 local runs. Each is a rule the engine already enforces, stated with fields the model can see:
- moves go exactly one tile;
- gathering needs a site within distance 1;
- storage, library, transfers and messages reach 2 tiles;
- you can only test your own proposed workflow or one in your `known`;
- `use_artifact` needs a workflow in your `known`;
- proposals are limited by `rules.search_budget`.

Prompts 1 and 2 are byte-identical to before. The local template now uses prompt 3.

## Free local runs on prompt 3 (owner's laptop; seed 101, `workshop-1`, a00 researcher + a01 producer, 40 ticks; nothing left the machine)

| | Run 5: `qwen3:4b` | Run 6: `qwen3:8b` |
|---|---|---|
| Requests · format errors · repairs | 14 · 0 · 0 | 16 · 0 · 0 |
| Model decisions | 13 proposals (all `move`) · 1 fallback | 16 proposals · 7 standing-choice executions |
| Engine verdicts on model actions | 9 accepted, 4 rejected (all moves of more than one tile) | 16 accepted, 7 rejected (all "insufficient energy/ore for batch") |
| What the agents did | Both only walked. a01's tick-25 request exceeded the 120 s deadline and became "outcome unknown"; by design it was never resent, and a01 used its offline policy for the rest of the run. | a01 chose standing production and kept producing; a00 moved and ran one `test_artifact`. |
| Median / max latency | 17 s / 121 s | 49 s / 103 s (largely on CPU) |
| Re-execution · ledger reconciled | 13/13 · yes | 23/23 · yes |

**Reading it honestly:**
- Prompt 3 alone did not change the 4B model's play: it still walked, sometimes illegally.
- The 8B model made no movement mistakes and settled into a sensible producer routine. Its errors were economic (producing without enough energy or ore), which is closer to the real task.
- Neither researcher proposed a program, so the typed program path is still proven only offline.
- Two 40-tick runs are an engineering comparison, not a measurement of model ability.

## Verification

| Check | Result |
|---|---|
| `python -m pytest -q` | **263 passed** on runtime commit `e7f55b0` (261 earlier + 2 new in `tests/test_v065.py`) |

## Next

- For local runs, use longer deadlines (an "outcome unknown" is correct but costly for a local server) and `qwen3:8b`.
- Researchers never propose. They may need the program language and their search credits made more prominent in the prompt, or a fixture-free check of whether the model can produce a typed program when asked directly.
- Then the local pilot study.
