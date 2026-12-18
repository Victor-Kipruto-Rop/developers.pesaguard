"""Private Phase 0 boundary probe, not a production Core implementation."""
import errno
from http.server import BaseHTTPRequestHandler, HTTPServer
import json
import os
import socket
import sys
import urllib.error
import urllib.request

HOST = "console-v2.test"
CONFIG = {"V2_STAGE": "phase0-synthetic", "CHARGES": "off", "LIVE_PAYMENTS": "off",
          "EMAIL": "off", "WEBHOOK_DELIVERY": "off", "OAUTH": "off"}
PLAINTEXT_ROUTES = {"/livez", "/api/v2/phase0/status"}


class Handler(BaseHTTPRequestHandler):
    def reply(self, code, body):
        payload = json.dumps(body).encode("ascii")
        self.send_response(code)
        self.send_header("Content-Type", "application/json")
        self.send_header("Cache-Control", "no-store")
        self.send_header("Content-Length", str(len(payload)))
        self.end_headers()
        if self.command != "HEAD":
            self.wfile.write(payload)

    def do_GET(self):
        if self.headers.get("Host") != HOST:
            self.reply(421, {"error": "wrong host"})
        elif self.path not in PLAINTEXT_ROUTES:
            self.reply(404, {"error": "not found"})
        else:
            self.reply(200, {"stage": "phase0-synthetic", "effects": "disabled", "authentication": "not enabled"})

    do_HEAD = do_GET

    def do_POST(self):
        self.reply(405, {"error": "read-only fixture"})

    do_PUT = do_PATCH = do_DELETE = do_POST

    def log_message(self, *_):
        pass


def assert_config(environ):
    if any(environ.get(k) != v for k, v in CONFIG.items()):
        raise ValueError("Phase 0 requires synthetic-only mode and all effects disabled.")
    # No inherited backend or provider settings are expected or allowed.
    harmless = {"PATH", "HOME", "HOSTNAME", "TERM", "LANG", "LC_ALL", "PWD", "SHLVL",
                "PYTHON_VERSION", "PYTHON_SHA256", "GPG_KEY", "LC_CTYPE", "_"}
    if set(environ) - harmless - set(CONFIG):
        raise ValueError("Unexpected environment keys; refusing Phase 0 startup.")


def smoke():
    # Inspect the kernel route table before any network operation. An isolated
    # container should have its private subnet route, never an IPv4 default.
    routes = open("/proc/net/route", encoding="ascii").read().splitlines()[1:]
    if any(r.split()[1] == "00000000" for r in routes if len(r.split()) >= 2):
        raise RuntimeError("Unexpected default IPv4 route.")
    # These are documentation-only addresses, never real PesaGuard hosts.
    for family, address in ((socket.AF_INET, ("192.0.2.1", 443)), (socket.AF_INET6, ("2001:db8::1", 443))):
        with socket.socket(family, socket.SOCK_STREAM) as sock:
            sock.settimeout(1)
            if sock.connect_ex(address) not in {errno.ENETUNREACH, errno.EHOSTUNREACH, errno.EADDRNOTAVAIL, errno.EAFNOSUPPORT}:
                raise RuntimeError("Expected no route from V2 to outside networks.")
    opener = urllib.request.build_opener(urllib.request.ProxyHandler({}))
    for host, method, expected in [(HOST, "GET", 200), ("v1.invalid", "GET", 421), (HOST, "POST", 405)]:
        request = urllib.request.Request("http://127.0.0.1:8080/api/v2/phase0/status", method=method, headers={"Host": host})
        try:
            response = opener.open(request, timeout=2)
        except urllib.error.HTTPError as e:
            response = e
        with response:
            if response.status != expected or response.headers.get("Set-Cookie"):
                raise RuntimeError("Unexpected API effect, cookie or host handling.")
            if expected == 200 and json.load(response).get("effects") != "disabled":
                raise RuntimeError("Effects should be disabled.")
    for service, port in (("fixture-db", 5432), ("fixture-queue", 6379)):
        with socket.create_connection((service, port), timeout=3):
            pass


if __name__ == "__main__":
    assert_config(os.environ)
    if sys.argv[1:] == ["serve"]:
        HTTPServer(("0.0.0.0", 8080), Handler).serve_forever()
    elif sys.argv[1:] == ["verify"]:
        smoke()
    else:
        sys.exit("Expected serve or verify.")
