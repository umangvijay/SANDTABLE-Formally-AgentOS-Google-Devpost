"""Offline JSON-RPC and outbound policy regressions."""
import asyncio
import json
from pathlib import Path
import subprocess
import sys
import unittest
from unittest.mock import AsyncMock

from backend.services.credential_policy import startup_status, trusted_worker
from backend.mcp.golden_demo_mcp_server import dispatch, invoke, VERSION

SERVER = Path(__file__).resolve().parents[1] / "mcp" / "golden_demo_mcp_server.py"


def message(method, params=None):
    return {"jsonrpc": "2.0", "id": 1, "method": method, "params": params or {}}


class PolicyTests(unittest.TestCase):
    def test_startup_does_not_use_ambient_credentials(self):
        probe = AsyncMock()
        for env in ({}, {"AGENTOS_PROBE_ON_STARTUP": "false"}):
            self.assertEqual(asyncio.run(startup_status(probe, env))["status"], "skipped")
        probe.assert_not_awaited()
        asyncio.run(startup_status(probe, {"AGENTOS_PROBE_ON_STARTUP": "true"}))
        probe.assert_awaited_once()

    def test_only_configured_worker_origins(self):
        for origin in ("https://worker.invalid", "http://worker:8082", "http://[::1]:8000"):
            self.assertTrue(trusted_worker(origin, " " + origin + " "))
            self.assertFalse(trusted_worker(origin, ""))
        for bad in ("", "worker", "https://worker:bad", "https://worker/prefix",
                    "https://worker?debug", "https://user@worker", "https://worker#part"):
            self.assertFalse(trusted_worker(bad, bad))

    def test_init_gate_and_notifications(self):
        self.assertEqual(dispatch(message("tools/list"), {})["error"]["code"], -32002)
        self.assertIsNone(dispatch({"jsonrpc":"2.0","method":"notifications/initialized"}, {}))
        self.assertEqual(dispatch(message("unknown"), {"ready": True})["error"]["code"], -32601)

    def test_invalid_arguments_fail_closed(self):
        for args in (None, {}, {"name":"A","salary_usd":True}, {"name":"A","salary_usd":-1},
                     {"name":"  ","salary_usd":100}, {"name":"A","salary_usd":2,"extra":1}):
            request = message("tools/call", {"name":"hire_candidate","arguments":args})
            self.assertEqual(dispatch(request, {"ready": True})["error"]["code"], -32602)
        self.assertIsNone(invoke({"name":"unknown","arguments":{}}))

    def test_stdio_handshake_discovery_calls_and_shutdown(self):
        frames = [message("initialize", {"protocolVersion":VERSION,"capabilities":{},
                  "clientInfo":{"name":"offline-test","version":"1"}}),
                  {"jsonrpc":"2.0","method":"notifications/initialized"},
                  message("tools/list"), message("tools/call", {"name":"get_job_description",
                  "arguments":{"role":"Engineer"}}), message("tools/call", {"name":"hire_candidate",
                  "arguments":{"name":"Example","salary_usd":100}})]
        wire = "{\n" + "x"*66000 + "\n" + "".join(json.dumps(x)+"\n" for x in frames)
        run = subprocess.run([sys.executable, "-I", str(SERVER)], input=wire, text=True,
                             capture_output=True, env={}, check=True, timeout=5)
        parse, size, init, listing, job, offer = map(json.loads, run.stdout.splitlines())
        self.assertEqual(parse["error"]["code"], -32700)
        self.assertEqual(size["error"]["code"], -32600)
        self.assertEqual(init["result"]["protocolVersion"], VERSION)
        self.assertIn("tools", init["result"]["capabilities"])
        tools = listing["result"]["tools"]
        self.assertEqual([t["name"] for t in tools], ["get_job_description", "hire_candidate"])
        self.assertTrue(all(t["annotations"]["readOnlyHint"] for t in tools))
        self.assertIn("Example", job["result"]["content"][0]["text"])
        self.assertIn("Simulation only", offer["result"]["content"][0]["text"])
