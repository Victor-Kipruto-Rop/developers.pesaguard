import copy
import importlib.util
import json
from pathlib import Path
import threading
import unittest
import urllib.error
import urllib.request

HERE = Path(__file__).resolve().parent


def module(name):
    spec = importlib.util.spec_from_file_location(name, HERE / f"{name}.py")
    obj = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(obj)
    return obj


iso, probe = module("isolation"), module("probe")


def expected_render(runtime):
    """Test fixture for the subset of normalized fields the Docker runtime must validate."""
    rendered = iso.model()
    rendered["networks"]["private"]["name"] = iso.PROJECT + "_private"
    rendered["volumes"]["fixture_db"]["name"] = iso.PROJECT + "_fixture_db"
    for name, svc in rendered["services"].items():
        svc["networks"] = {"private": None}
        if name == "fixture-db":
            svc["volumes"] = [{"type": "volume", "source": "fixture_db", "target": "/var/lib/postgresql/data"}]
        if "secrets" in svc:
            svc["secrets"] = [{"source": x} for x in svc["secrets"]]
    for group in ("configs", "secrets"):
        for node in rendered[group].values():
            node["file"] = str(runtime / Path(node["file"]).name)
    return rendered


class BoundaryTests(unittest.TestCase):
    def setUp(self):
        self.runtime = HERE / ".runtime"
        self.clean = expected_render(self.runtime)

    def test_dedicated_docker_engine_only(self):
        local = [{"Name": iso.CONTEXT, "Endpoints": {"docker": {"Host": "unix:///var/run/docker.sock"}}}]
        valid = {"Labels": [iso.LABEL], "ServerVersion": "28.5.0"}
        iso.admit_context(local, valid)
        for metadata in (
            {"ServerVersion": "28.5.0"},
            {"ServerVersion": "27.5.1", "Labels": [iso.LABEL]},
            {"ServerVersion": "28.1.0", "Labels": [iso.LABEL, "pesaguard.environment=production"]},
        ):
            with self.assertRaises(ValueError):
                iso.admit_context(local, metadata)
        remote = copy.deepcopy(local)
        remote[0]["Endpoints"]["docker"]["Host"] = "ssh://v1.invalid"
        with self.assertRaises(ValueError):
            iso.admit_context(remote, valid)

    def test_expected_render_and_prohibited_mutations(self):
        iso.check_rendered(self.clean, self.runtime)
        for name, value in {
            "ports": ["0.0.0.0:8080:8080"], "network_mode": "host", "privileged": True,
            "extra_hosts": {"host.docker.internal": "host-gateway"}, "env_file": ["../production.env"],
            "cap_add": ["NET_ADMIN"], "volumes": [{"type": "bind", "source": "/var/run/docker.sock", "target": "/var/run/docker.sock"}],
            "networks": {"private": {}, "v1": {}}, "environment": {"V2_STAGE": "phase0-synthetic", "LIVE_PAYMENTS": "on"},
        }.items():
            with self.subTest(name=name):
                obj = copy.deepcopy(self.clean)
                obj["services"]["fixture-api"][name] = value
                with self.assertRaises(ValueError):
                    iso.check_rendered(obj, self.runtime)
        for group, key, prop, value in [
            ("volumes", "fixture_db", "external", True),
            ("networks", "private", "internal", False),
            ("networks", "private", "driver_opts", {}),
            ("secrets", "pg_password", "file", "/unrelated/production-password"),
            ("configs", "probe", "file", "/unrelated/probe.py"),
        ]:
            obj = copy.deepcopy(self.clean)
            obj[group][key][prop] = value
            with self.subTest(group=group, prop=prop), self.assertRaises(ValueError):
                iso.check_rendered(obj, self.runtime)

    def test_probe_rejects_missing_flags_and_external_configuration(self):
        probe.assert_config(dict(probe.CONFIG))
        for changes in (
            {"V2_STAGE": "production"}, {"EMAIL": "on"}, {"DATABASE_URL": "postgresql://unrelated.invalid/db"},
            {"STRIPE_SECRET_KEY": "test-only"}, {"PESAGUARD_OAUTH_CLIENT": "sample"}
        ):
            with self.subTest(flags=changes), self.assertRaises(ValueError):
                probe.assert_config(probe.CONFIG | changes)

    def test_http_probe_has_no_auth_cookie_or_mutation(self):
        server = probe.HTTPServer(("127.0.0.1", 0), probe.Handler)
        worker = threading.Thread(target=server.serve_forever)
        worker.start()
        base = f"http://127.0.0.1:{server.server_address[1]}"
        client = urllib.request.build_opener(urllib.request.ProxyHandler({}))
        try:
            for host, method, path, status in (
                (probe.HOST, "GET", "/api/v2/phase0/status", 200),
                ("app.pesaguard.co.ke", "GET", "/livez", 421),
                (probe.HOST, "GET", "/api/v1/auth/session", 404),
                (probe.HOST, "POST", "/api/v2/phase0/status", 405),
            ):
                try:
                    response = client.open(urllib.request.Request(base + path, headers={"Host": host}, method=method), timeout=2)
                except urllib.error.HTTPError as exc:
                    response = exc
                with response:
                    self.assertEqual(response.status, status)
                    self.assertIsNone(response.headers.get("Set-Cookie"))
                    self.assertEqual(response.headers["Cache-Control"], "no-store")
                    if status == 200:
                        self.assertEqual(json.load(response)["effects"], "disabled")
        finally:
            server.shutdown()
            worker.join()
            server.server_close()


if __name__ == "__main__":
    unittest.main()
