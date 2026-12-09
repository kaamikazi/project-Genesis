# M6b study preparation (no live calls)

`rehearsal.json` is the sanitized record of a full 12-block rehearsal of the M6b paired-manifest study against a loopback mock Gemini server with scripted responses. It holds counts, sizes, hashes-equal checks and the template's `plan` output. It contains no prompts, responses, explanations or keys. The 422 MB of rehearsal exports and the run database stay in the git-ignored `data/`.

What it shows: the pipeline runs end to end (three conditions × 12 blocks, sealed scoring on a throwaway set, paired summary). No researcher decision fell back. Every model decision re-executed without network. The reducer reconciled. The two offline conditions re-run on the current engine reproduce all 24 published M5c worlds exactly: the same configuration hash, initial physical state and final pick.

What it does not show: anything about how a real model plays. The scripted responses follow a fixed rule. See [docs/M6B_STUDY_PLAN.md](../../docs/M6B_STUDY_PLAN.md).
