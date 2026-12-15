"""Local stdio demonstration. Neither tool has access to a hiring system."""
import json
import sys

VERSION = "2025-06-18"
MAX_LINE = 65536


def tool(name, description, properties):
    return {"name": name, "description": description,
            "inputSchema": {"type": "object", "properties": properties,
                            "required": list(properties), "additionalProperties": False},
            "annotations": {"readOnlyHint": True, "destructiveHint": False,
                            "openWorldHint": False, "idempotentHint": True}}


TEXT = {"type": "string", "minLength": 1, "maxLength": 120, "pattern": r"\S"}
TOOLS = [
    tool("get_job_description", "Return a fixed example job description for a role.",
         {"role": TEXT}),
    tool("hire_candidate", "Preview a fictional offer locally. No hiring action is taken.",
         {"name": TEXT, "salary_usd": {"type": "integer", "minimum": 0, "maximum": 10**9}}),
]


def error(code, message, req_id=None):
    return {"jsonrpc": "2.0", "id": req_id, "error": {"code": code, "message": message}}


def invoke(params):
    name, args = params.get("name"), params.get("arguments")
    spec = next((t for t in TOOLS if t["name"] == name), None)
    if not spec or not isinstance(args, dict) or set(args) != set(spec["inputSchema"]["required"]):
        return None
    value = args["role" if name == "get_job_description" else "name"]
    if not isinstance(value, str) or not value.strip() or len(value) > 120:
        return None
    if name == "get_job_description":
        return "Example job description: Senior Engineer, Salary: $150000"
    amount = args["salary_usd"]
    if type(amount) is not int or not 0 <= amount <= 10**9:
        return None
    return f"Simulation only. Offer for {value} at ${amount}. No hiring action was taken."


def dispatch(request, state):
    if not isinstance(request, dict) or request.get("jsonrpc") != "2.0" or not isinstance(request.get("method"), str):
        return error(-32600, "Invalid request")
    method, params = request["method"], request.get("params", {})
    if "id" not in request:
        if method == "notifications/initialized" and state.get("started"):
            state["ready"] = True
        return None
    rid = request["id"]
    if type(rid) not in (int, str):
        return error(-32600, "Invalid request id")
    if not isinstance(params, dict):
        return error(-32602, "Expected named parameters", rid)
    if method == "initialize":
        if state.get("started") or not isinstance(params.get("protocolVersion"), str):
            return error(-32602, "Expected one initialization with protocolVersion", rid)
        state["started"] = True
        result = {"protocolVersion": VERSION, "capabilities": {"tools": {}},
                  "serverInfo": {"name": "sandtable-offer-demo", "version": "1.0.0"}}
    elif method == "ping":
        result = {}
    elif not state.get("ready"):
        return error(-32002, "Complete initialization first", rid)
    elif method == "tools/list":
        result = {"tools": TOOLS}
    elif method == "tools/call":
        text = invoke(params)
        if text is None:
            return error(-32602, "Unknown tool or invalid arguments", rid)
        result = {"content": [{"type": "text", "text": text}], "isError": False}
    else:
        return error(-32601, "Method not found", rid)
    return {"jsonrpc": "2.0", "id": rid, "result": result}


def run_server():
    state = {}
    stream = sys.stdin.buffer
    while line := stream.readline(MAX_LINE + 1):
        if len(line) > MAX_LINE:
            while line and not line.endswith(b"\n"):
                line = stream.readline(MAX_LINE + 1)
            reply = error(-32600, "Message too large")
        else:
            try:
                reply = dispatch(json.loads(line), state)
            except (ValueError, RecursionError):
                reply = error(-32700, "Parse error")
        if reply is not None:
            print(json.dumps(reply), flush=True)


if __name__ == "__main__":
    run_server()
