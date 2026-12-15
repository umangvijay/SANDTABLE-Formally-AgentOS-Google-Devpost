"""Exercise the actual router without a provider or a database."""
from types import SimpleNamespace
from unittest import IsolatedAsyncioTestCase
from unittest.mock import AsyncMock, patch

from backend.mcp import tool_router as router
from backend.mcp.circuit_breaker import BreakerConfig, CircuitBreaker


class RouterRecovery(IsolatedAsyncioTestCase):
    def setUp(self):
        self.registry = CircuitBreaker()
        self.registry.configure("demo", BreakerConfig(failure_threshold=1, recovery_timeout_seconds=30))
        self.enterContext(patch.object(router, "circuit_breaker", self.registry))
        self.clock = self.enterContext(patch("time.time", return_value=1000))
        self.registry.record_failure("demo")
        self.repo = SimpleNamespace(get_mcp=AsyncMock(return_value={"owner": "reader"}))
        self.route = SimpleNamespace(mcp_repo=self.repo, idempotency_guard=None,
                                     execute_tool=AsyncMock(return_value={"ok": True}))

    async def call(self):
        return await router.ToolRouter.execute_tool_safe(
            self.route, "demo__lookup", {}, {"user_id": "reader", "workflow_id": "w", "task_id": "t"})

    async def test_timeout_admits_one_probe_then_recovers(self):
        with self.assertRaisesRegex(router.ToolRouterError, "BLOCKED_UPSTREAM_OUTAGE"):
            await self.call()
        self.route.execute_tool.assert_not_awaited()
        self.clock.return_value += 30
        self.assertEqual(await self.call(), {"ok": True})
        self.assertEqual(self.registry.get_status("demo")["state"], "CLOSED")

    async def test_approval_does_not_consume_probe(self):
        self.clock.return_value += 30
        self.route.execute_tool.side_effect = router.ApprovalRequiredException("review", None)
        with self.assertRaises(router.ApprovalRequiredException):
            await self.call()
        self.route.execute_tool.side_effect = None
        await self.call()
        self.assertEqual(self.registry.get_status("demo")["total_failures"], 1)

    async def test_cached_write_cannot_prove_recovery(self):
        self.clock.return_value += 30
        self.route.idempotency_guard = SimpleNamespace(execute_once=AsyncMock(
            return_value=SimpleNamespace(blocked=False, result="cached")))
        self.assertEqual(await self.call(), "cached")
        self.route.execute_tool.assert_not_awaited()
        self.assertEqual(self.registry.get_status("demo")["total_successes"], 0)
        self.route.idempotency_guard = None
        await self.call()
        self.route.execute_tool.assert_awaited_once()

    async def test_failed_probe_restarts_timeout_and_blocks_dispatch(self):
        self.clock.return_value += 30
        self.route.execute_tool.side_effect = TimeoutError("test timeout")
        with self.assertRaises(TimeoutError):
            await self.call()
        self.clock.return_value += 29
        with self.assertRaisesRegex(router.ToolRouterError, "BLOCKED_UPSTREAM_OUTAGE"):
            await self.call()
        self.route.execute_tool.assert_awaited_once()
        self.assertEqual(self.registry.get_status("demo")["total_failures"], 2)
