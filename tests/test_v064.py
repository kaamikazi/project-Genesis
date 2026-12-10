"""v0.6.4: typed workshop-1 programs (propose_artifact) and an explanation length limit for Ollama.
Offline only: schema checks, a sampler over the schema, and an in-process constrained fixture."""
import hashlib
import json
import random

import pytest

from genesis import workshop as ws
from genesis.model import gemini
from genesis.model.fixtures import FixtureResponder, fixture_policy, in_process_transport
from genesis.model.profile import AdapterConfig, Ceilings, ModelProfile
from genesis.model.recorded import reexecute
from genesis.model.schema import parse_proposal
from genesis.models import Scenario
from genesis.storage import Store

BIG = Ceilings(requests=500, input_tokens=10**8, output_tokens=10**7, controller_time_ms=10**8)
ALLOWED = {"type", "properties", "required", "additionalProperties", "enum", "description", "items", "maxItems", "minimum", "maximum",
           "anyOf", "$ref", "$defs", "maxLength"}


def resolve(node, root):
    while "$ref" in node:
        node = root["$defs"][node["$ref"].split("/")[-1]]
    return node


def conforms(value, node, root) -> bool:
    """A minimal validator for the schema subset GENESIS sends."""
    node = resolve(node, root)
    if "anyOf" in node:
        return any(conforms(value, b, root) for b in node["anyOf"])
    t = node.get("type")
    types = t if isinstance(t, list) else [t] if t else []
    ok_type = {"object": isinstance(value, dict), "string": isinstance(value, str), "null": value is None, "boolean": isinstance(value, bool),
               "integer": isinstance(value, int) and not isinstance(value, bool), "array": isinstance(value, list)}
    if types and not any(ok_type[x] for x in types):
        return False
    if "enum" in node and value not in node["enum"]:
        return False
    if isinstance(value, int) and not isinstance(value, bool) and not (node.get("minimum", value) <= value <= node.get("maximum", value)):
        return False
    if isinstance(value, str) and len(value) > node.get("maxLength", len(value)):
        return False
    if isinstance(value, list):
        return len(value) <= node.get("maxItems", len(value)) and all(conforms(v, node.get("items", {}), root) for v in value)
    if isinstance(value, dict):
        props = node.get("properties", {})
        if not set(node.get("required", [])) <= set(value):
            return False
        if node.get("additionalProperties") is False and not set(value) <= set(props):
            return False
        return all(conforms(v, props[k], root) for k, v in value.items() if k in props)
    return True


def sample(node, root, rng):
    node = resolve(node, root)
    if "anyOf" in node:
        return sample(rng.choice(node["anyOf"]), root, rng)
    if "enum" in node:
        return rng.choice(node["enum"])
    t = node.get("type")
    if t == "integer":
        return rng.randint(node.get("minimum", 0), node.get("maximum", 5))
    if t == "string":
        return "".join(rng.choice("0123456789abcdef") for _ in range(64))
    if t == "object":
        return {k: sample(v, root, rng) for k, v in node.get("properties", {}).items() if k in node.get("required", [])}
    raise AssertionError(f"unexpected schema node {node}")


def walk(node):
    assert set(node) <= ALLOWED, set(node) - ALLOWED
    for sub in list((node.get("properties") or {}).values()) + list(node.get("anyOf") or []) + list((node.get("$defs") or {}).values()):
        walk(sub)
    if isinstance(node.get("items"), dict):
        walk(node["items"])


def test_typed_schemas_use_the_documented_subset_and_old_versions_are_unchanged():
    old = hashlib.sha256(json.dumps(gemini.wire_schema("genesis-gemini-wire-2"), sort_keys=True).encode()).hexdigest()
    assert old.startswith("26537baec64b")                                   # v0.6.2/v0.6.3 wire-2, byte-identical
    assert gemini.wire_schema("genesis-ollama-typed-1") == gemini.wire_schema("genesis-gemini-wire-2")
    for v in ("genesis-gemini-wire-3", "genesis-ollama-typed-2"):
        s = gemini.wire_schema(v)
        walk(s)
        assert gemini.excluded_kinds(v) == [] and any(b["properties"]["kind"]["enum"] == ["propose_artifact"] for b in s["anyOf"])
        assert len(json.dumps(s)) < 25000
    assert "maxLength" not in json.dumps(gemini.wire_schema("genesis-gemini-wire-3"))         # not in Gemini's documented subset
    expl = [b["properties"]["explanation"] for b in gemini.wire_schema("genesis-ollama-typed-2")["anyOf"]]
    assert all(e["maxLength"] == 200 for e in expl)


def test_every_program_the_schema_admits_passes_the_engine_validator():
    root = {"$defs": gemini.program_defs()}
    schema = gemini.program_schema()
    rng = random.Random(64)
    kinds = set()
    for _ in range(400):
        program = sample(schema, root, rng)
        ws.validate(program)                                                   # raises InvalidWorkflow otherwise
        kinds.add(ws.kind_of(program))
    assert kinds == {"workflow", "component"}
    assert conforms(ws.BASELINE, schema, root)
    deep = {**ws.BASELINE, "batch": {"op": "if_lt", "measure": "ore", "threshold": 4, "then": {"op": "const", "value": 1},
                                     "else": {"op": "if_lt", "measure": "phase", "threshold": 6, "then": {"op": "const", "value": 2},
                                              "else": {"op": "if_lt", "measure": "energy", "threshold": 20,
                                                       "then": {"op": "const", "value": 3}, "else": {"op": "const", "value": 4}}}}}
    ws.validate(deep)
    assert not conforms(deep, schema, root)                                    # depth 3 is beyond the typed schema (documented)
    assert not conforms({**ws.BASELINE, "batch": {"op": "const", "value": 9}}, schema, root)   # field ranges are typed


def researcher_policy(obs):
    """Fixture: the researcher proposes a thresholded variant of the baseline; everyone else follows the fixture rule."""
    if obs["self"].get("role") == "researcher" and not obs["self"].get("known"):
        program = {**ws.BASELINE, "batch": {"op": "if_lt", "measure": "ore", "threshold": 4, "then": {"op": "const", "value": 1},
                                            "else": {"op": "const", "value": 2}}}
        return {"kind": "propose_artifact", "params": {"program": program, "parent": None, "operator": "model"},
                "explanation": "x" * 150}
    return fixture_policy(obs)


def test_a_model_backed_researcher_can_propose_a_program_end_to_end(tmp_path):
    responder = FixtureResponder(policy=researcher_policy, constrain=True)
    profile = ModelProfile(mode="fixture", agents=["a00"], adapter=AdapterConfig(model="qwen3:4b", wire_schema="genesis-ollama-typed-2",
                                                                                prompt_version="genesis-prompt-2"),
                           run_budget=BIG, agent_budget=BIG, lease_grace_ms=0)
    store = Store(tmp_path / "r.sqlite")
    rid = store.create(Scenario(seed=101, task="workshop-1", ore_per_site=900), model_profile=profile)
    store.model_transports[rid] = in_process_transport(responder)
    store.step(rid)
    export = store.export(rid)
    record = export["ticks"][0]["record"]
    decision = next(d for d in record["decisions"] if d["action"]["agent"] == "a00")
    rejected = {e["id"] for e in record["events"] if e.get("type") == "action_rejected"}
    assert decision["controller"] == "model-proposal" and decision["action"]["kind"] == "propose_artifact"
    assert decision["action"]["id"] not in rejected
    assert any(a.get("creator") == "a00" for a in store.load(rid)["artifacts"].values())
    assert reexecute(store, rid)["all_matched"]
    body = responder.requests[0]
    assert conforms(json.loads(store.model_calls(rid)[0]["response"]), body["format"], body["format"])


def test_wire3_is_refused_for_nothing_and_wire1_still_refused_live():
    with pytest.raises(Exception):
        AdapterConfig(model="m", wire_schema="genesis-gemini-wire-3")                       # provider mismatch
    AdapterConfig(provider="gemini", model="m", wire_schema="genesis-gemini-wire-3")
    parse_proposal(json.dumps({"kind": "propose_artifact", "params": {"program": ws.BASELINE, "parent": None}}), 4096)


def test_context_window_is_sent_and_cut_prompts_never_become_decisions(tmp_path):
    from genesis.model import adapter
    from genesis.model.prompt import build_messages
    from genesis.world import LocalObservations, new_world
    obs = LocalObservations().build(new_world(Scenario(seed=101, task="workshop-1", ore_per_site=900)), "a01")
    messages, _ = build_messages(obs, 16000)
    body = json.loads(adapter.build_request(messages, AdapterConfig(model="m", context_tokens=12288).model_dump())[1])
    assert body["options"]["num_ctx"] == 12288
    assert "num_ctx" not in json.loads(adapter.build_request(messages, AdapterConfig(model="m").model_dump())[1])["options"]
    responder = FixtureResponder(script={1: "context-cut"})
    profile = ModelProfile(mode="fixture", agents=["a01"], adapter=AdapterConfig(model="m"), run_budget=BIG, agent_budget=BIG, lease_grace_ms=0)
    store = Store(tmp_path / "c.sqlite")
    rid = store.create(Scenario(seed=101, task="workshop-1", ore_per_site=900), model_profile=profile)
    store.model_transports[rid] = in_process_transport(responder)
    for _ in range(6):
        store.step(rid)
    first = store.model_calls(rid)[0]
    assert first["parsed"] is None and first["parse_error"].startswith("prompt truncated") and first["usage"]["context_truncated"]
    assert responder.calls == 2                                              # no repair after a cut prompt; next decision at tick 5
    decision = next(d for d in store.export(rid)["ticks"][0]["record"]["decisions"] if d["action"]["agent"] == "a01")
    assert decision["controller"] == "fallback" and "truncated" in decision["model"]["reason"]
    assert reexecute(store, rid)["all_matched"]


def test_old_ollama_runs_cut_by_the_server_are_detected_from_their_counts():
    from genesis.model.adapter import context_truncation
    assert context_truncation(2050, 31, 15223, None)                       # the first local run, ticks 10-35
    assert context_truncation(1707, 33, 6050, None) is None                # ticks 0 and 5 were intact
    assert context_truncation(3356, 59, 10576, None) is None
    assert context_truncation(8000, 190, 24000, 8192)


def test_parameter_free_kinds_are_explicitly_empty_in_v064_schemas():
    for v in ("genesis-gemini-wire-3", "genesis-ollama-typed-2"):
        for b in gemini.wire_schema(v)["anyOf"]:
            kind = b["properties"]["kind"]["enum"][0]
            params = b["properties"]["params"]
            if not (PARAMS_OF(kind)):
                assert params == {"type": "object", "additionalProperties": False, "required": [], "properties": {}}, (v, kind)
    # released schemas unchanged: parameter-free kinds are a bare object there
    consume = next(b for b in gemini.wire_schema("genesis-gemini-wire-2")["anyOf"] if b["properties"]["kind"]["enum"] == ["consume"])
    assert consume["properties"]["params"] == {"type": "object"}


def PARAMS_OF(kind):
    from genesis.engine import OPTIONAL_PARAMS, PARAMS
    return PARAMS[kind] | OPTIONAL_PARAMS.get(kind, set())
