"""Explicit staging-only Telegram upload/download smoke test."""
import hashlib
import json
import os
import pathlib
import re
import subprocess
import tempfile

PORT = int(os.environ.get("RELAY_BOT_PORT", "18082"))
BASE = f"http://127.0.0.1:{PORT}"


def call(token, method, args=()):
    url = f"{BASE}/bot{token}/{method}"
    # Keep the token out of command-line arguments and error output.
    config = f'url = "{url}"\n'
    result = subprocess.run(
        ["curl", "--silent", "--fail", "--max-time", "900", "--config", "-", *args],
        input=config.encode(), capture_output=True, check=False,
    )
    if result.returncode:
        raise RuntimeError(f"{method}: transport failed ({result.returncode})")
    data = json.loads(result.stdout)
    if not data.get("ok"):
        raise RuntimeError(f"{method}: Telegram rejected request")
    return data["result"]


def main():
    if os.environ.get("RELAY_BOT_SMOKE_CONFIRM") != "staging":
        raise SystemExit("Explicit staging confirmation required")
    token = os.environ["RELAY_BOT_TEST_TOKEN"]
    chat = os.environ["RELAY_BOT_TEST_CHAT_ID"]
    if not re.fullmatch(r"[0-9]+:[A-Za-z0-9_-]+", token):
        raise SystemExit("Invalid token format")
    if not re.fullmatch(r"-?[0-9]+", chat):
        raise SystemExit("Numeric test chat required")
    identity = call(token, "getMe")
    if str(identity["id"]) != os.environ["RELAY_BOT_TEST_BOT_ID"]:
        raise SystemExit("Unexpected bot identity")
    print("PASS: staging getMe")
    with tempfile.TemporaryDirectory() as tmp:
        path = pathlib.Path(tmp) / "relay-smoke.bin"
        with path.open("wb") as stream:
            for _ in range(55):
                stream.write(os.urandom(1024 * 1024))
        with path.open("rb") as stream:
            expected = hashlib.file_digest(stream, "sha256").hexdigest()
        message = call(token, "sendDocument", (
            "-F", f"chat_id={chat}", "-F", f"document=@{path}",
        ))
        print("PASS: 55 MiB upload")
        file = call(token, "getFile", ("--data-urlencode", f"file_id={message['document']['file_id']}"))
        # Local mode returns an absolute server-side path. Read via the
        # trusted Docker container, not a public file endpoint.
        remote = file["file_path"]
        if not remote.startswith("/var/lib/telegram-bot-api/") or ".." in pathlib.PurePosixPath(remote).parts:
            raise RuntimeError("Unexpected local file path")
        compose = pathlib.Path(__file__).resolve().parents[1] / "compose.yaml"
        result = subprocess.run(
            ["docker", "compose", "-f", str(compose), "exec", "-T",
             "telegram-bot-api", "sha256sum", remote],
            capture_output=True, check=False,
        )
        if result.returncode or result.stdout.decode().split()[0] != expected:
            raise RuntimeError("Downloaded file checksum mismatch")
        print("PASS: local getFile and SHA-256")
        call(token, "deleteMessage", ("--data-urlencode", f"chat_id={chat}",
             "--data-urlencode", f"message_id={message['message_id']}"))
        print("PASS: staging message cleanup")


if __name__ == "__main__":
    main()


