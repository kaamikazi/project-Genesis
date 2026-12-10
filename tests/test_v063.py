"""v0.6.3: typed schema for Ollama, versioned prompt 2 (resource rule), suspension of repairs that keep failing.
All offline: in-process fixtures only."""
import gzip
import hashlib
import json
from pathlib import Path

import pytest
from pydantic import ValidationError

from genesis.model import adapter, gemini
from genesis.model.fixtures import FixtureResponder, GeminiFixtureResponder, gemini_in_process_transport, in_process_transport
from genesis.model.profile import AdapterConfig, Ceilings, ModelProfile, config_hash
from genesis.model.prompt import INSTRUCTIONS, build_messages, instructions
from genesis.model.recorded import reexecute
from genesis.models import Scenario
from genesis.storage import Store
from genesis.world import LocalObservations, new_world

ROOT = Path(__file__).resolve().parent.parent
BIG = Ceilings(requests=500, input_tokens=10**8, output_tokens=10**7, controller_time_ms=10**8)


def ollama_profile(**adapter_kw):
    return ModelProfile(mode="fixture", agents=["a01"], adapter=AdapterConfig(model="qwen3:4b", **adapter_kw), run_budget=BIG, agent_budget=BIG, lease_grace_ms=0)


def run(tmp_path, profile, responder, ticks=30, name="r.sqlite", gemini_wire=False):
    store = Store(tmp_path / name)
    rid = store.create(Scenario(seed=101, task="workshop-1", ore_per_site=900), model_profile=profile)
    store.model_transports[rid] = gemini_in_process_transport(responder) if gemini_wire else in_process_transport(responder)
    for _ in range(ticks):
        store.step(rid)
    return store, rid


def test_prompt_1_and_existing_hashes_are_unchanged():
    assert hashlib.sha256(INSTRUCTIONS.encode()).hexdigest() == json.loads((ROOT / "evidence/v0.6.0/contract.json").read_text())["instructions_sha256"]
    export = json.loads(gzip.decompress((ROOT / "evidence/v0.6.0/integration/integration-export.json.gz").read_bytes()))
    stored = export["model_profile"]
    old = ModelProfile.model_validate(stored.get("profile", stored) if "profile" in stored else {k: v for k, v in stored.items() if k != "config_hash"})
    assert config_hash(old) == export["model_ledger"][0]["identity"]["config_hash"]
    explicit = old.model_copy(update={"adapter": old.adapter.model_copy(update={"prompt_version": "genesis-prompt-2"})})
    assert config_hash(explicit) != config_hash(old)


def test_prompt_2_adds_only_the_resource_rule_and_enters_the_identity(tmp_path):
    p1, p2 = instructions("genesis-prompt-1"), instructions("genesis-prompt-2")
    assert "(genesis-prompt-2)" in p2 and "read your own inventory, energy and last_result" in p2 and "last_result" not in p1
    assert p2.replace("(genesis-prompt-2)", "(genesis-prompt-1)").replace(p2[p2.index("\nBefore choosing"):p2.index("needed.") + 7], "") == p1
    with pytest.raises(ValueError):
        instructions("genesis-prompt-9")
    store, rid = run(tmp_path, ollama_profile(prompt_version="genesis-prompt-2"), FixtureResponder())
    rows = store.model_calls(rid)
    assert rows and all(r["identity"]["prompt_version"] == "genesis-prompt-2" for r in rows)
    assert "read your own inventory" in rows[0]["prompt"] and reexecute(store, rid)["all_matched"]


def test_ollama_typed_schema_fixes_empty_params_under_constrained_decoding(tmp_path):
    obs = LocalObservations().build(new_world(Scenario(seed=101, task="workshop-1", ore_per_site=900)), "a01")
    messages, _ = build_messages(obs, 16000)
    body = json.loads(adapter.build_request(messages, AdapterConfig(model="m", wire_schema="genesis-ollama-typed-1").model_dump())[1])
    assert body["format"] == gemini.wire_schema("genesis-gemini-wire-2")
    loose, _ = run(tmp_path, ollama_profile(), FixtureResponder(constrain=True), name="loose.sqlite")
    errors = [r["parse_error"] for r in loose.model_calls(_) if r.get("parse_error")]
    assert errors and all("needs parameters" in e for e in errors)             # the v0.6.1 Gemini failure, reproduced for Ollama
    typed, rid = run(tmp_path, ollama_profile(wire_schema="genesis-ollama-typed-1"), FixtureResponder(constrain=True), name="typed.sqlite")
    rows = typed.model_calls(rid)
    assert not any(r.get("parse_error") for r in rows) and any(r["parsed"]["params"] for r in rows if r.get("parsed"))
    assert reexecute(typed, rid)["all_matched"]


def test_wire_schema_must_match_the_provider():
    with pytest.raises(ValidationError, match="does not apply"):
        AdapterConfig(model="m", wire_schema="genesis-gemini-wire-2")
    with pytest.raises(ValidationError, match="does not apply"):
        AdapterConfig(provider="gemini", model="m", wire_schema="genesis-ollama-typed-1")


def test_repairs_are_suspended_after_two_consecutive_failures(tmp_path):
    every = {i: "invalid-json" for i in range(1, 200)}
    responder = FixtureResponder(script=every)
    store, rid = run(tmp_path, ollama_profile(), responder, ticks=40)
    rows = store.model_calls(rid)
    repairs = [r for r in rows if r["role"] == "repair"]
    assert len(repairs) == 2 and all(r["parse_error"] for r in repairs)
    primaries = [r for r in rows if r["role"] == "primary"]
    assert responder.calls == len(primaries) + 2 and len(primaries) > 3
    reasons = [(d.get("model") or {}).get("reason", "") for e in store.export(rid)["ticks"] for d in e["record"]["decisions"] if d["action"]["agent"] == "a01"]
    assert any("repair suspended" in r for r in reasons)
    assert reexecute(store, rid)["all_matched"]


def test_a_successful_repair_keeps_repairs_available(tmp_path):
    responder = FixtureResponder(script={1: "invalid-json", 3: "invalid-json", 5: "invalid-json"})
    store, rid = run(tmp_path, ollama_profile(), responder, ticks=20)
    repairs = [r for r in store.model_calls(rid) if r["role"] == "repair"]
    assert len(repairs) == 3 and not any(r["parse_error"] for r in repairs)
