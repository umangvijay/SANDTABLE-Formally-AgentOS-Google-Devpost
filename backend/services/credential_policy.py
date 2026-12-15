"""Outbound credential policy shared by startup and worker routing."""
from urllib.parse import urlsplit


async def startup_status(probe, env):
    if env.get("AGENTOS_PROBE_ON_STARTUP", "").strip().lower() == "true":
        return await probe()
    return {"status": "skipped", "detail": "Remote credential checks are disabled at startup."}


def trusted_worker(endpoint, configured):
    """Require exact configured origins, never ambient proxy destinations."""
    if not isinstance(endpoint, str) or endpoint not in {s.strip() for s in configured.split(",")}:
        return False
    if any(ord(c) <= 32 or ord(c) == 127 or c in "\\?#%@" for c in endpoint):
        return False
    try:
        url = urlsplit(endpoint)
        return bool(url.scheme in ("http", "https") and url.hostname
                    and url.port != 0 and not url.netloc.endswith(":")
                    and not url.path and not url.username and not url.password)
    except ValueError:
        return False
