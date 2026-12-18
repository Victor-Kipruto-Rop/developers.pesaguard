"""V2-only disposable staging launcher. Never run against the V1 daemon."""
from __future__ import annotations
import argparse
import json
import os
from pathlib import Path
import secrets
import stat
import subprocess
import sys

CONTEXT = "pesaguard-console-v2"
LABEL = "pesaguard.environment=console-v2-staging"
PROJECT = "pesaguard-console-v2-phase0"
HOSTNAME = "console-v2.test"  # reserved local test name; no DNS/public ingress
SESSION_COOKIE = "__Host-pesaguard-v2-staging-session"  # reserved; not issued in Phase 0
ISSUER = "urn:pesaguard:console-v2:staging"
OFF = {"CHARGES": "off", "LIVE_PAYMENTS": "off", "EMAIL": "off", "WEBHOOK_DELIVERY": "off", "OAUTH": "off"}
ASSETS = Path(__file__).resolve().parent
CLEAN_ENV = {k: os.environ[k] for k in ("PATH", "HOME", "DOCKER_CONFIG", "XDG_RUNTIME_DIR") if k in os.environ}


def execute(args, *, capture=False, timeout=35):
    return subprocess.run(args, env=CLEAN_ENV, check=True, text=True, capture_output=capture, timeout=timeout)


def json_output(args):
    return json.loads(execute(args, capture=True).stdout)


def admit_context(config, info):
    if not isinstance(config, list) or len(config) != 1 or config[0].get("Name") != CONTEXT:
        raise ValueError("Expected exactly the dedicated V2 Docker context.")
    endpoint = config[0].get("Endpoints", {}).get("docker", {}).get("Host", "")
    if not endpoint.startswith("unix:///") or "?" in endpoint or "#" in endpoint:
        raise ValueError("Run on the separate V2 host using its local Unix socket, not a remote daemon.")
    labels = info.get("Labels") or []
    if LABEL not in labels or any(x.startswith("pesaguard.environment=") and x != LABEL for x in labels):
        raise ValueError("Docker daemon is not labeled exclusively for V2 staging.")
    major = str(info.get("ServerVersion", "")).split(".", 1)[0]
    if not major.isdigit() or int(major) < 28:
        raise ValueError("Docker Engine 28+ is required for an isolated bridge without a host gateway.")


def assert_admitted():
    config = json_output(["docker", "context", "inspect", CONTEXT])
    # Check the address before making any request to the daemon.
    if len(config) != 1 or not config[0].get("Endpoints", {}).get("docker", {}).get("Host", "").startswith("unix:///"):
        raise ValueError("V2 Docker context must use a dedicated local Unix socket.")
    info = json_output(["docker", "--context", CONTEXT, "info", "--format", "{{json .}}"])
    admit_context(config, info)
    projects = execute(["docker", "--context", CONTEXT, "ps", "-a", "--format",
                        '{{.Label "com.docker.compose.project"}}'], capture=True).stdout
    if any(p != PROJECT for p in projects.splitlines()):
        raise ValueError("Other containers are present. Phase 0 requires an exclusive V2 daemon.")


def model():
    common = {"networks": ["private"], "restart": "no", "security_opt": ["no-new-privileges:true"],
              "mem_limit": "160m", "cpus": 0.50, "pids_limit": 80}
    return {
        "name": PROJECT,
        "services": {
            "fixture-api": {**common, "image": "python:3.12-alpine", "read_only": True,
                "user": "65534:65534", "cap_drop": ["ALL"], "tmpfs": ["/tmp"],
                "command": ["python", "-I", "/stage/probe.py", "serve"],
                "configs": [{"source": "probe", "target": "/stage/probe.py"}],
                "environment": {"V2_STAGE": "phase0-synthetic", **OFF}},
            "fixture-db": {**common, "image": "postgres:16-alpine",
                "environment": {"POSTGRES_DB": "console_v2_phase0", "POSTGRES_USER": "v2_fixture",
                    "POSTGRES_PASSWORD_FILE": "/run/secrets/pg_password", "POSTGRES_INITDB_ARGS": "--auth-host=scram-sha-256 --auth-local=scram-sha-256"},
                "command": ["postgres", "-c", "max_connections=12", "-c", "shared_buffers=24MB"],
                "secrets": ["pg_password"],
                "configs": [{"source": "seed", "target": "/docker-entrypoint-initdb.d/10-phase0.sql"}],
                "volumes": ["fixture_db:/var/lib/postgresql/data"]},
            "fixture-queue": {**common, "image": "redis:7-alpine", "read_only": True, "user": "65534:65534", "cap_drop": ["ALL"], "tmpfs": ["/tmp", "/data"],
                "secrets": ["queue_password"],
                "configs": [{"source": "redis_start", "target": "/stage/redis-start.sh"}],
                "command": ["sh", "/stage/redis-start.sh"]},
        },
        "networks": {"private": {"internal": True, "enable_ipv6": False, "driver": "bridge",
            "driver_opts": {"com.docker.network.bridge.gateway_mode_ipv4": "isolated"}}},
        "volumes": {"fixture_db": {}},
        "configs": {"probe": {"file": "./probe.py"}, "seed": {"file": "./seed.sql"}, "redis_start": {"file": "./redis-start.sh"}},
        "secrets": {"pg_password": {"file": "./pg.password"}, "queue_password": {"file": "./queue.password"}},
    }


def check_rendered(data, runtime: Path):
    """Reject a Compose render that would give any Phase 0 container outside access."""
    if data.get("name") != PROJECT or set(data.get("services", {})) != {"fixture-api", "fixture-db", "fixture-queue"}:
        raise ValueError("Unexpected Compose project or services.")
    nets = data.get("networks", {})
    net = nets.get("private", {})
    if set(nets) != {"private"} or net.get("name") != PROJECT + "_private" or net.get("external") or net.get("internal") is not True or net.get("enable_ipv6") or net.get("driver") != "bridge" or net.get("driver_opts") != {"com.docker.network.bridge.gateway_mode_ipv4": "isolated"}:
        raise ValueError("V2 requires exactly one internal, gateway-isolated bridge.")
    banned = {"ports", "network_mode", "privileged", "extra_hosts", "env_file", "external_links",
              "devices", "cap_add", "pid", "ipc", "volumes_from", "dns", "container_name", "build", "develop", "post_start", "pre_stop"}
    template = model()
    volumes = data.get("volumes", {})
    if set(volumes) != {"fixture_db"} or volumes["fixture_db"].get("name") != PROJECT + "_fixture_db" or volumes["fixture_db"].get("external") or volumes["fixture_db"].get("driver_opts") or volumes["fixture_db"].get("driver") not in (None, "local"):
        raise ValueError("V2 requires its own local PostgreSQL volume.")
    for name, svc in data["services"].items():
        if banned.intersection(svc) or set(svc.get("networks", {})) != {"private"}:
            raise ValueError(f"Unsafe settings for {name}.")
        expected = template["services"][name]
        if set(svc) - set(expected) - {"entrypoint"} or svc.get("entrypoint") is not None:
            raise ValueError(f"Unexpected Compose keys for {name}.")
        expected_env = expected.get("environment", {})
        if svc.get("environment", {}) != expected_env or svc.get("image") != expected["image"] or svc.get("command") != expected["command"]:
            raise ValueError(f"Unapproved environment, image or command for {name}.")
        if (svc.get("security_opt") != expected["security_opt"] or svc.get("read_only", False) != expected.get("read_only", False)
            or svc.get("user") != expected.get("user") or svc.get("cap_drop", []) != expected.get("cap_drop", [])):
            raise ValueError(f"Containment settings changed for {name}.")
        expected_mounts = {
            "fixture-api": [("probe", "/stage/probe.py")],
            "fixture-db": [("seed", "/docker-entrypoint-initdb.d/10-phase0.sql")],
            "fixture-queue": [("redis_start", "/stage/redis-start.sh")],
        }[name]
        if [(c.get("source"), c.get("target")) for c in svc.get("configs", [])] != expected_mounts:
            raise ValueError("Unapproved config mount.")
        expected_secrets = expected.get("secrets", [])
        got_secrets = svc.get("secrets", [])
        if [(s["source"], s.get("target", s["source"]).removeprefix("/run/secrets/")) for s in got_secrets] != [(s, s) for s in expected_secrets]:
            raise ValueError("Unapproved secret mount.")
        mounts = svc.get("volumes", [])
        if name == "fixture-db":
            if len(mounts) != 1 or not all(mounts[0].get(k) == v for k, v in {"type": "volume", "source": "fixture_db", "target": "/var/lib/postgresql/data"}.items()):
                raise ValueError("PostgreSQL must mount only the V2 test volume.")
        elif mounts:
            raise ValueError("Unapproved data mount.")
    for group in ("configs", "secrets"):
        expected = template[group]
        actual = data.get(group, {})
        if set(actual) != set(expected):
            raise ValueError(f"Unapproved {group}.")
        for name, entry in actual.items():
            want = runtime / Path(expected[name]["file"]).name
            if entry.get("external") or entry.get("environment") or Path(entry.get("file", "")).resolve() != want:
                raise ValueError(f"{group} must resolve to V2 workspace files.")


def write_private(path: Path, data: str, mode=0o600):
    fd = os.open(path, os.O_WRONLY | os.O_CREAT | os.O_EXCL | os.O_NOFOLLOW, mode)
    with os.fdopen(fd, "w") as f:
        f.write(data)


def stage():
    runtime = ASSETS / ".runtime"
    if not runtime.exists():
        runtime.mkdir(mode=0o700)
    if runtime.is_symlink() or runtime.stat().st_uid != os.getuid() or stat.S_IMODE(runtime.stat().st_mode) != 0o700:
        raise ValueError("V2 runtime path is not a private directory.")
    for secret in ("pg.password", "queue.password"):
        p = runtime / secret
        if not p.exists():
            # The Compose init processes need read access after dropping root.
            # The enclosing mode-0700 runtime directory prevents other host users reading these files.
            write_private(p, secrets.token_hex(32) + "\n", 0o444)
            p.chmod(0o444)
        if p.is_symlink() or not p.is_file() or p.stat().st_uid != os.getuid() or stat.S_IMODE(p.stat().st_mode) != 0o444:
            raise ValueError("Unexpected V2 secret file.")
        value = p.read_text().strip()
        if len(value) != 64 or any(c not in "0123456789abcdef" for c in value):
            raise ValueError("Use only launcher-generated V2 fixture credentials.")
    if (runtime / "pg.password").read_text() == (runtime / "queue.password").read_text():
        raise ValueError("PostgreSQL and queue credentials must be distinct.")
    content = {"compose.json": json.dumps(model(), indent=2) + "\n", **{p: (ASSETS / p).read_text() for p in ("seed.sql", "probe.py", "redis-start.sh")}}
    for name, value in content.items():
        target = runtime / name
        if not target.exists():
            write_private(target, value, 0o444)
            target.chmod(0o444)
        elif target.is_symlink() or target.read_text() != value:
            raise ValueError("Saved staging configuration differs; start with a fresh isolated checkout or review the V2 fixture directory.")
    return runtime


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("command", choices=("validate", "up", "verify", "down"))
    args = parser.parse_args()
    assert_admitted()
    runtime = stage()
    docker = ["docker", "--context", CONTEXT]
    dc = [*docker, "compose", "--project-name", PROJECT, "--project-directory", str(runtime),
          "--env-file", "/dev/null", "-f", str(runtime / "compose.json")]
    check_rendered(json_output([*dc, "config", "--format", "json"]), runtime)
    if args.command == "up":
        execute([*dc, "up", "-d", "--pull", "missing"], timeout=240)
    elif args.command == "verify":
        network = json_output([*docker, "network", "inspect", PROJECT + "_private"])[0]
        if not network.get("Internal") or network.get("EnableIPv6") or network.get("Options", {}).get("com.docker.network.bridge.gateway_mode_ipv4") != "isolated":
            raise ValueError("Running network does not match the isolated V2 preview.")
        members = set(network.get("Containers", {}))
        expected_members = set()
        for svc in ("fixture-api", "fixture-db", "fixture-queue"):
            cid = execute([*dc, "ps", "-q", svc], capture=True).stdout.strip()
            if not cid or "\n" in cid:
                raise ValueError(f"Expected one running {svc} container.")
            inspect = json_output([*docker, "inspect", cid])[0]
            expected_members.add(inspect["Id"])
            host = inspect["HostConfig"]
            if set(inspect["NetworkSettings"]["Networks"]) != {PROJECT + "_private"} or host.get("PortBindings") or host.get("Privileged"):
                raise ValueError(f"Unsafe running network or privileges for {svc}.")
        if members != expected_members:
            raise ValueError("Unexpected container attached to V2 staging.")
        execute([*dc, "exec", "-T", "fixture-api", "python", "-I", "/stage/probe.py", "verify"])
        execute([*dc, "exec", "-T", "fixture-db", "sh", "-ec",
                 'export PGPASSWORD="$(cat /run/secrets/pg_password)"; '
                 'test "$(psql -X -v ON_ERROR_STOP=1 -At -U v2_fixture -d console_v2_phase0 -c \x27select count(*) from phase0_fixture\x27)" = 2'])
        execute([*dc, "exec", "-T", "fixture-queue", "sh", "-ec",
                 'export REDISCLI_AUTH="$(cat /run/secrets/queue_password)"; '
                 'r="$(redis-cli ping)"; test "$r" = PONG; '
                 'redis-cli set phase0:fixture synthetic EX 30 >/dev/null; '
                 'test "$(redis-cli get phase0:fixture)" = synthetic; redis-cli del phase0:fixture >/dev/null'])
        print("Verified: isolated API, dedicated PostgreSQL fixtures and authenticated Redis. No production target contacted.")
    elif args.command == "down":
        execute([*dc, "down"], timeout=90)  # retain dedicated fixture volume; no prune
    else:
        print("V2-only Docker context and rendered Compose configuration passed.")


if __name__ == "__main__":
    try:
        main()
    except (OSError, ValueError, KeyError, subprocess.SubprocessError) as exc:
        print(f"Phase 0 stopped: {str(exc) if isinstance(exc, (ValueError, FileNotFoundError)) else type(exc).__name__}", file=sys.stderr)
        sys.exit(1)
