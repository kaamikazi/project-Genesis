"""M6b paired-manifest model study (prepared offline; not run live).

One model-backed condition beside the two M5c reference search policies, on the M5c world manifest's evaluation blocks.
Every condition uses the frozen M5c base settings, fixed admission (validation-24) and the shared selection-panel final
selection, so the final picks are comparable. Only the researchers are model-backed; producers keep the deterministic
baseline in every condition.

What "model-backed" means here (ADR-008, unchanged): the event-driven scheduler asks the model at most once per
`min_interval` ticks per researcher. Between deliberations the researcher repeats a standing model choice, or uses the
condition's declared offline underlay policy. So the model condition is a HYBRID of model decisions and the underlay,
and every decision is labelled with its true source; the report counts them by mode. It is never pooled with the
offline conditions.

The sealed final cases for this study are drawn at protocol freeze (tools/m6b_study.py), never here.
"""
from __future__ import annotations

import gzip
import json
import time
from collections import Counter
from pathlib import Path

from .experiments import VERSIONS, Recorder
from .experiments5c import BASE, block_scenario, world_summary
from .models import JSON, Scenario, digest
from .reducer import Window, reduce_export
from .storage import Store

MODEL_CONDITION = "model/fixed"
UNDERLAY_POLICY = "first-improvement"     # the offline policy a model-backed researcher uses between deliberations
CONDITIONS = (
    ("first-improvement/fixed", {"search_policy": "first-improvement", "validation_policy": "fixed"}),
    ("beam/fixed", {"search_policy": "beam", "validation_policy": "fixed"}),
    (MODEL_CONDITION, {"search_policy": UNDERLAY_POLICY, "validation_policy": "fixed"}),
)
UNDERLAY_TWIN = "first-improvement/fixed"  # the offline condition whose world configuration the model condition shares


def researcher_ids(config: Scenario) -> list[str]:
    """The ids researchers get when every agent survives its cohort (world.new_world and engine._arrive without overlap):
    researchers sit at indices 0 and ceil(population / 2); cohort k's successor of index i is a{population*k + i}.
    Only an upper bound for planning: a death shifts later ids, so model profiles designate by role ("role:researcher")."""
    if config.controller != "search" or config.lifecycle != "cohorts" or config.cohort_overlap:
        raise ValueError("researcher ids are derived for the M5c cohort design only (search controller, cohorts, no overlap)")
    split = (config.population + 1) // 2
    return [f"a{config.population * k + i:02d}" for k in range(config.cohort_count) for i in (0, split)]


def wall_bound(config: Scenario, min_interval: int, repair_limit: int, max_calls_per_tick: int) -> JSON:
    """Worst-case requests in one model world from the scheduler rules alone: each researcher deliberates at most once
    per `min_interval` ticks of its cohort life, each deliberation may add `repair_limit` repairs, and the run allows at
    most `max_calls_per_tick` primary calls per tick."""
    researchers = researcher_ids(config)
    per_cohort = len(researchers) // config.cohort_count
    life = config.cohort_ticks
    per_agent_primary = -(-life // min_interval)
    primary = min(len(researchers) * per_agent_primary, config.max_ticks * max_calls_per_tick)
    return {"researchers": researchers, "researchers_active_at_once": per_cohort, "primary_calls_max": primary,
            "requests_max": primary * (1 + repair_limit), "per_agent_requests_max": per_agent_primary * (1 + repair_limit)}


def model_summary(store: Store, run_id: str, export: JSON, red: JSON) -> JSON:
    """Sanitized: counts, usage and reconciliation only; no prompt, response or key."""
    from .model.budget import totals
    from .model.recorded import reexecute
    from .model.profile import designated as designated_in
    profile = store.model_profile(run_id)
    designated = set(designated_in(profile, export["state"]))
    decisions = []
    for e in export["ticks"]:
        rejected = {ev["id"] for ev in e["record"]["events"] if ev.get("type") == "action_rejected" and ev.get("id")}
        for d in e["record"]["decisions"]:
            if d["action"]["agent"] in designated:
                decisions.append({"mode": d["controller"], "kind": d["action"]["kind"], "accepted": d["action"]["id"] not in rejected,
                                  "reason": (d.get("model") or {}).get("reason")})
    rows = store.model_calls(run_id)
    made = [d for d in decisions if d["mode"] in ("model-proposal", "model-intent-execution")]
    t = totals(rows)
    re = reexecute(store, run_id)
    input_bytes = sorted(int(r["input_bytes"]) for r in rows if r.get("input_bytes"))
    return {"profile_hash": digest(profile.model_dump()), "designated": sorted(designated),
            "decisions_by_mode": dict(Counter(d["mode"] for d in decisions)),
            "model_action_kinds": dict(Counter(d["kind"] for d in made)),
            "model_actions": {"accepted": sum(d["accepted"] for d in made), "rejected": sum(not d["accepted"] for d in made)},
            "fallback_reasons": dict(Counter(d["reason"] for d in decisions if d["mode"] == "fallback")),
            "requests": {"total_rows": len(rows), "by_status": dict(Counter(r["status"] for r in rows)),
                         "by_agent": dict(Counter(r["agent"] for r in rows)),
                         "repairs": sum(1 for r in rows if r["role"] == "repair"), "parse_errors": sum(1 for r in rows if r.get("parse_error")),
                         "quota_halts": sum(1 for r in rows if (r.get("usage") or {}).get("halt") == "quota")},
            "input_bytes": {"count": len(input_bytes), "max": input_bytes[-1] if input_bytes else None,
                            "median": input_bytes[len(input_bytes) // 2] if input_bytes else None, "sum": sum(input_bytes)},
            "usage": {"committed": t["committed"], "pending": t["pending"], "uncertain": t["uncertain"], "charged": t["charged"]},
            "reducer_model_reconciled": red.get("model", {}).get("reconciled"),
            "reexecution": {k: re[k] for k in ("checked", "matched", "mismatch_count", "all_matched") if k in re},
            "degraded": bool(t["uncertain"]["requests"]) or any(d["mode"] == "fallback" for d in decisions)}


def run_world(store: Store, out: Path, block: JSON, condition: str, config: Scenario, keep_export: bool,
              profile=None, transport=None, deadline: float | None = None) -> JSON:
    item: JSON = {"block": block["block"], "seed": int(block["block"][1:]), "condition": condition, "hidden_combo": block["hidden_combo"],
                  "config": config.model_dump(), "config_hash": digest(config.model_dump()), "status": "started"}
    if profile is not None:
        item["model_profile_hash"] = digest(profile.model_dump())
    start = time.perf_counter()
    try:
        rid = store.create(config, model_profile=profile)
        item["run_id"] = rid
        if transport is not None:
            store.model_transports[rid] = transport
        for _ in range(config.max_ticks):
            if deadline is not None and time.time() > deadline:
                raise TimeoutError("study wall-clock deadline reached inside a world")
            store.step(rid)
        final = store.load(rid)
        if digest(final) != digest(store.replay(rid, final["tick"])):
            raise ValueError("replay mismatch")
        export = store.export(rid)
        red = reduce_export(export, [Window(k * config.cohort_ticks, (k + 1) * config.cohort_ticks, f"cohort-{k}") for k in range(config.cohort_count)])
        if not red["reconciliation"]["holdings_match_final_state"] or not red["reconciliation"]["statuses_match_final_state"]:
            raise ValueError(f'reducer reconciliation failed: {red["reconciliation"]}')
        item["summary"] = world_summary(export, red)
        item["initial_physical_hash"] = digest({k: export["initial"][k] for k in ("terrain", "sites", "settlements", "agents", "initial_totals")})
        if profile is not None:
            item["model"] = model_summary(store, rid, export, red)
            researchers = {a["id"] for a in export["state"]["agents"].values() if a["role"] == "researcher"}
            outsiders = sorted({d["action"]["agent"] for e in export["ticks"] for d in e["record"]["decisions"] if d.get("model")} - researchers)
            if outsiders:
                raise ValueError(f"model-labelled decisions by non-researchers {outsiders}")
        tag = condition.replace("/", "-")
        if keep_export:
            # model worlds: the export holds decisions and labels, never prompts or responses (those stay in the SQLite ledger)
            raw = json.dumps(export, separators=(",", ":")).encode("utf-8")
            (out / f"{block['block']}-{tag}.json.gz").write_bytes(gzip.compress(raw, 9))
            (out / f"{block['block']}-{tag}.reducer.json.gz").write_bytes(gzip.compress(json.dumps(red, separators=(",", ":")).encode("utf-8"), 9))
            item["export"] = {"file": f"{block['block']}-{tag}.json.gz", "reducer": f"{block['block']}-{tag}.reducer.json.gz"}
            stored = sum((out / item["export"][k]).stat().st_size for k in ("file", "reducer"))
        else:
            stored = len(gzip.compress(json.dumps(export, separators=(",", ":")).encode("utf-8"), 6))   # size estimate only
        item.update(status="completed", wall_seconds=round(time.perf_counter() - start, 2), stored_bytes=stored)
    except Exception as exc:  # noqa: BLE001 -- recorded, never hidden
        item.update(status="failed", failure=f"{type(exc).__name__}: {exc}", wall_seconds=round(time.perf_counter() - start, 2))
    return item


def run_study(blocks: list[JSON], output: str, label: str, profile_for, transport_for=None, keep_exports: bool = True,
              conditions: tuple = CONDITIONS, request_ceiling: int | None = None, deadline: float | None = None) -> JSON:
    """`profile_for(config)` returns the model profile for a model world; `transport_for(run)` an optional transport.
    `request_ceiling` caps requests across the whole study: a model world starts only if its per-world request ceiling
    still fits, so no world is cut short by the study cap (it is skipped and recorded instead). Already completed worlds
    in an existing report are kept and not re-run; a failed or started world is never resumed."""
    out = Path(output)
    store = Store(out / "study.sqlite")
    path = out / "study.json"
    previous = json.loads(path.read_text(encoding="utf-8")) if path.exists() else None
    rec = Recorder(out, "study.json", previous or {"protocol": "m6b", "label": label, "versions": VERSIONS, "base": BASE,
                                                   "conditions": {n: c for n, c in conditions}, "model_condition": MODEL_CONDITION,
                                                   "underlay_policy": UNDERLAY_POLICY, "blocks": [b["block"] for b in blocks], "worlds": []})
    done = {(w["block"], w["condition"]) for w in rec.report["worlds"]}
    for block in blocks:
        for name, overrides in conditions:
            if (block["block"], name) in done:
                continue
            config = block_scenario(block, overrides)
            profile = profile_for(config) if name == MODEL_CONDITION else None
            if profile is not None and request_ceiling is not None:
                used = sum(w.get("model", {}).get("requests", {}).get("total_rows", 0) for w in rec.report["worlds"])
                if used + profile.run_budget.requests > request_ceiling:
                    rec.report["worlds"].append({"block": block["block"], "condition": name, "status": "not-started",
                                                 "reason": f"study request ceiling {request_ceiling}: {used} used, world needs up to {profile.run_budget.requests}"})
                    rec.save()
                    continue
            transport = transport_for(config) if (profile is not None and transport_for) else None
            rec.report["worlds"].append(run_world(store, out, block, name, config, keep_exports, profile, transport, deadline))
            rec.save()
        rows = [w for w in rec.report["worlds"] if w["block"] == block["block"] and w.get("initial_physical_hash")]
        rec.report.setdefault("parity", [])
        rec.report["parity"] = [p for p in rec.report["parity"] if p["block"] != block["block"]] + [
            {"block": block["block"], "matched_initial_physical_state": len({w["initial_physical_hash"] for w in rows}) == 1}]
        rec.save()
    return rec.report
