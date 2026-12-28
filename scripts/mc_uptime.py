#!/usr/bin/env python3
"""Probe FiestaSMP endpoints and write Upptime-compatible status data."""

from __future__ import annotations

import argparse
import datetime as dt
import json
import os
import re
import secrets
import socket
import struct
import subprocess
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path
from typing import Any


ROOT = Path(__file__).resolve().parents[1]
HISTORY = ROOT / "history"
STATE_PATH = HISTORY / "probe-state.json"
SUMMARY_PATH = HISTORY / "summary.json"
MINUTE_HISTORY = HISTORY / "minute-uptime"
ICON = "https://fiestamc.neocities.org/assets/img/icon-192.png"
GENERATOR = "Upptime <https://github.com/upptime/upptime>"
HTTP_TIMEOUT = 8
SOCKET_TIMEOUT = 5
UDP_TIMEOUT = 3
DAILY_HISTORY_SECONDS = 24 * 60 * 60


class ProbeError(Exception):
    def __init__(self, message: str, code: int = 0):
        super().__init__(message)
        self.code = code


MONITORS: list[dict[str, Any]] = [
    {
        "slug": "java-edition",
        "name": "FiestaSMP Java (Oracle Proxy)",
        "url": "https://fiestamc.neocities.org/",
        "kind": "java",
        "host": "fiesta.debarkak.xyz",
        "port": 25565,
    },
    {
        "slug": "bedrock-edition",
        "name": "FiestaSMP Bedrock / Geyser (Oracle Proxy)",
        "url": "https://fiestamc.neocities.org/",
        "kind": "bedrock",
        "host": "fiesta.debarkak.xyz",
        "port": 19132,
    },
    {
        "slug": "luna-java-endpoint",
        "name": "Luna Java Endpoint",
        "url": "https://fiestamc.neocities.org/",
        "kind": "java",
        "host": "157.173.204.104",
        "port": 25565,
    },
    {
        "slug": "luna-bedrock-endpoint",
        "name": "Luna Bedrock Endpoint",
        "url": "https://fiestamc.neocities.org/",
        "kind": "bedrock",
        "host": "157.173.204.104",
        "port": 19132,
    },
    {
        "slug": "website",
        "name": "Website",
        "url": "https://fiestamc.neocities.org/",
        "kind": "http",
        "expected_code": 200,
    },
    {
        "slug": "news",
        "name": "News",
        "url": "https://fiestamc.neocities.org/news",
        "kind": "http",
        "expected_code": 200,
    },
    {
        "slug": "updates",
        "name": "Updates",
        "url": "https://fiestamc.neocities.org/updates/",
        "kind": "http",
        "expected_code": 200,
    },
    {
        "slug": "connection-test",
        "name": "Connection Test",
        "url": "https://fiestamc.neocities.org/network",
        "kind": "http",
        "expected_code": 200,
    },
    {
        "slug": "fiesta-login",
        "name": "Fiesta Login",
        "url": "https://fiesta.debarkak.xyz/login",
        "kind": "http",
        "expected_code": 200,
    },
    {
        "slug": "bluemap",
        "name": "BlueMap",
        "url": "http://fiesta.debarkak.xyz:8100/",
        "kind": "http",
        "expected_code": 200,
    },
]


def now_utc() -> dt.datetime:
    return dt.datetime.now(dt.timezone.utc)


def iso_utc(value: dt.datetime | None = None) -> str:
    value = value or now_utc()
    return value.astimezone(dt.timezone.utc).isoformat(timespec="seconds").replace("+00:00", "Z")


def parse_time(value: str | None) -> dt.datetime | None:
    if not value:
        return None
    try:
        parsed = dt.datetime.fromisoformat(value.replace("Z", "+00:00"))
        if parsed.tzinfo is None:
            parsed = parsed.replace(tzinfo=dt.timezone.utc)
        return parsed.astimezone(dt.timezone.utc)
    except ValueError:
        return None


def encode_varint(value: int) -> bytes:
    if value < 0:
        value &= 0xFFFFFFFF
    out = bytearray()
    while True:
        byte = value & 0x7F
        value >>= 7
        if value:
            out.append(byte | 0x80)
        else:
            out.append(byte)
            return bytes(out)


def read_varint(sock: socket.socket) -> int:
    value = 0
    for index in range(5):
        byte = sock.recv(1)
        if not byte:
            raise ProbeError("Incomplete Java SLP response")
        value |= (byte[0] & 0x7F) << (7 * index)
        if not byte[0] & 0x80:
            return value
    raise ProbeError("Invalid Java SLP response length")


def read_exact(sock: socket.socket, size: int) -> bytes:
    chunks = bytearray()
    while len(chunks) < size:
        part = sock.recv(size - len(chunks))
        if not part:
            raise ProbeError("Incomplete protocol response")
        chunks.extend(part)
    return bytes(chunks)


def component_text(value: Any) -> str:
    if isinstance(value, str):
        return value
    if isinstance(value, list):
        return "".join(component_text(item) for item in value)
    if isinstance(value, dict):
        text = str(value.get("text", ""))
        return text + "".join(component_text(item) for item in value.get("extra", []))
    return ""


def java_probe(host: str, port: int) -> dict[str, Any]:
    started = time.monotonic()
    host_bytes = host.encode("utf-8")
    handshake = (
        encode_varint(0)
        + encode_varint(-1)
        + encode_varint(len(host_bytes))
        + host_bytes
        + struct.pack(">H", port)
        + encode_varint(1)
    )
    with socket.create_connection((host, port), timeout=SOCKET_TIMEOUT) as sock:
        sock.settimeout(SOCKET_TIMEOUT)
        sock.sendall(encode_varint(len(handshake)) + handshake)
        sock.sendall(b"\x01\x00")
        packet_length = read_varint(sock)
        packet = read_exact(sock, packet_length)
    packet_id = packet[0] if packet else None
    if packet_id != 0:
        raise ProbeError("Unexpected Java SLP packet")
    json_length, offset = decode_varint_from_bytes(packet, 1)
    payload = packet[offset : offset + json_length]
    if len(payload) != json_length:
        raise ProbeError("Truncated Java SLP JSON")
    status = json.loads(payload.decode("utf-8"))
    if not isinstance(status, dict):
        raise ProbeError("Invalid Java SLP JSON")
    players = status.get("players") or {}
    version = status.get("version") or {}
    motd = component_text(status.get("description"))[:500]
    online = players.get("online")
    maximum = players.get("max")
    return {
        "responseTime": max(1, round((time.monotonic() - started) * 1000)),
        "code": 200,
        "metadata": {
            "motd": motd,
            "playersOnline": online if isinstance(online, int) else None,
            "playersMax": maximum if isinstance(maximum, int) else None,
            "version": str(version.get("name", ""))[:100],
        },
        "detail": "Minecraft SLP response received",
    }


def decode_varint_from_bytes(data: bytes, offset: int) -> tuple[int, int]:
    value = 0
    for index in range(5):
        if offset + index >= len(data):
            raise ProbeError("Incomplete Java SLP response length")
        byte = data[offset + index]
        value |= (byte & 0x7F) << (7 * index)
        if not byte & 0x80:
            return value, offset + index + 1
    raise ProbeError("Invalid Java SLP JSON length")


RAKNET_MAGIC = bytes.fromhex("00ffff00fefefefefdfdfdfd12345678")


def bedrock_probe(host: str, port: int) -> dict[str, Any]:
    started = time.monotonic()
    timestamp = int(time.time() * 1000)
    client_guid = secrets.randbits(64)
    packet = b"\x01" + struct.pack(">Q", timestamp) + RAKNET_MAGIC + struct.pack(">Q", client_guid)
    infos = socket.getaddrinfo(host, port, type=socket.SOCK_DGRAM)
    if not infos:
        raise ProbeError("No UDP address found")
    family, socktype, proto, _, address = infos[0]
    with socket.socket(family, socktype, proto) as sock:
        sock.settimeout(UDP_TIMEOUT)
        sock.sendto(packet, address)
        response, _ = sock.recvfrom(2048)
    if len(response) < 35 or response[0] != 0x1C or response[17:33] != RAKNET_MAGIC:
        raise ProbeError("Invalid RakNet Unconnected Pong")
    string_length = struct.unpack(">H", response[33:35])[0]
    advertisement = response[35 : 35 + string_length].decode("utf-8", "replace")
    if len(advertisement.encode("utf-8")) != string_length:
        raise ProbeError("Truncated RakNet advertisement")
    fields = advertisement.split(";")
    metadata: dict[str, Any] = {"motd": fields[1][:500] if len(fields) > 1 else ""}
    if len(fields) > 3:
        metadata["version"] = fields[3][:100]
    if len(fields) > 4 and fields[4].isdigit():
        metadata["playersOnline"] = int(fields[4])
    else:
        metadata["playersOnline"] = None
    if len(fields) > 5 and fields[5].isdigit():
        metadata["playersMax"] = int(fields[5])
    else:
        metadata["playersMax"] = None
    if len(fields) > 7:
        metadata["levelName"] = fields[7][:100]
    return {
        "responseTime": max(1, round((time.monotonic() - started) * 1000)),
        "code": 200,
        "metadata": metadata,
        "detail": "RakNet Unconnected Pong received",
    }


def http_probe(url: str, expected_code: int | None = 200) -> dict[str, Any]:
    started = time.monotonic()
    request = urllib.request.Request(
        url,
        headers={"User-Agent": "open-fiestasmp-status/1.0", "Accept": "*/*"},
        method="GET",
    )
    try:
        with urllib.request.urlopen(request, timeout=HTTP_TIMEOUT) as response:
            code = response.status
    except urllib.error.HTTPError as error:
        code = error.code
    if expected_code is not None and code != expected_code:
        raise ProbeError("HTTP status " + str(code), code=code)
    if expected_code is None and not 200 <= code < 300:
        raise ProbeError("HTTP status " + str(code), code=code)
    return {
        "responseTime": max(1, round((time.monotonic() - started) * 1000)),
        "code": code,
        "metadata": {},
        "detail": "HTTP " + str(code),
    }


def probe_one(monitor: dict[str, Any]) -> dict[str, Any]:
    started = time.monotonic()
    result: dict[str, Any] = {
        "slug": monitor["slug"],
        "name": monitor["name"],
        "url": monitor["url"],
        "status": "unknown",
        "code": 0,
        "responseTime": None,
        "configured": True,
        "metadata": {},
        "detail": "Not configured",
    }
    try:
        kind = monitor["kind"]
        if kind == "java":
            check = java_probe(monitor["host"], monitor["port"])
        elif kind == "bedrock":
            check = bedrock_probe(monitor["host"], monitor["port"])
        elif kind == "http":
            check = http_probe(monitor["url"], monitor.get("expected_code"))
        else:
            raise ProbeError("Unknown monitor type")
        result.update(check)
        result["status"] = "up"
    except urllib.error.URLError as error:
        reason = error.reason
        result["detail"] = type(reason).__name__ if isinstance(reason, BaseException) else "Network error"
        result["responseTime"] = max(1, round((time.monotonic() - started) * 1000))
        result["status"] = "down"
    except (ProbeError, OSError, ValueError, json.JSONDecodeError, struct.error) as error:
        result["detail"] = str(error) if isinstance(error, ProbeError) else type(error).__name__
        result["responseTime"] = max(1, round((time.monotonic() - started) * 1000))
        if isinstance(error, ProbeError):
            result["code"] = error.code
        result["status"] = "down"
    result["checkedAt"] = iso_utc()
    return result


def read_state() -> dict[str, Any]:
    if not STATE_PATH.exists():
        return {"version": 1, "sites": {}}
    try:
        parsed = json.loads(STATE_PATH.read_text(encoding="utf-8"))
        if isinstance(parsed, dict) and isinstance(parsed.get("sites"), dict):
            return parsed
    except (OSError, json.JSONDecodeError):
        pass
    return {"version": 1, "sites": {}}


def read_history_fields(slug: str) -> dict[str, str]:
    path = HISTORY / (slug + ".yml")
    if not path.exists():
        return {}
    fields: dict[str, str] = {}
    for line in path.read_text(encoding="utf-8").splitlines():
        match = re.match(r"^([A-Za-z][A-Za-z0-9]*):\s*(.*)$", line)
        if match:
            fields[match.group(1)] = match.group(2).strip().strip('"')
    return fields


def yaml_scalar(value: str) -> str:
    return json.dumps(value, ensure_ascii=False)


def history_text(monitor: dict[str, Any], result: dict[str, Any], start_time: str) -> str:
    lines = [
        "url: " + yaml_scalar(str(monitor["url"])),
        "status: " + str(result["status"]),
        "code: " + str(result.get("code", 0)),
        "responseTime: " + str(result.get("responseTime") or 0),
        "lastUpdated: " + iso_utc(),
        "startTime: " + start_time,
        "generator: " + GENERATOR,
    ]
    for key, value in (result.get("metadata") or {}).items():
        if value is None:
            continue
        lines.append(key + ": " + yaml_scalar(str(value)) if isinstance(value, str) else key + ": " + str(value))
    lines.append("")
    return "\n".join(lines)


def github_api(method: str, path: str, payload: dict[str, Any] | None = None) -> tuple[Any, Any]:
    token = os.environ.get("GH_TOKEN", "").strip()
    if not token:
        raise RuntimeError("GITHUB_TOKEN is required for --update")
    url = "https://api.github.com" + path
    data = json.dumps(payload).encode("utf-8") if payload is not None else None
    request = urllib.request.Request(
        url,
        data=data,
        method=method,
        headers={
            "Accept": "application/vnd.github+json",
            "Authorization": "Bearer " + token,
            "X-GitHub-Api-Version": "2022-11-28",
            "User-Agent": "open-fiestasmp-status",
            "Content-Type": "application/json",
        },
    )
    try:
        response = urllib.request.urlopen(request, timeout=20)
    except urllib.error.HTTPError as error:
        body = error.read().decode("utf-8", "replace")
        raise RuntimeError("GitHub API " + method + " failed with HTTP " + str(error.code) + ": " + body[:500]) from error
    with response:
        raw = response.read()
        parsed = json.loads(raw) if raw else None
        return parsed, response.headers


def repo_parts() -> tuple[str, str]:
    value = os.environ.get("GITHUB_REPOSITORY", "open-fiestasmp/status").strip()
    parts = value.split("/", 1)
    if len(parts) != 2:
        raise RuntimeError("GITHUB_REPOSITORY must be owner/repository")
    return parts[0], parts[1]


def list_status_issues(state: str = "all") -> list[dict[str, Any]]:
    owner, repo = repo_parts()
    next_url = (
        "https://api.github.com/repos/"
        + urllib.parse.quote(owner)
        + "/"
        + urllib.parse.quote(repo)
        + "/issues?state="
        + urllib.parse.quote(state)
        + "&labels=status&per_page=100&page=1"
    )
    all_issues: list[dict[str, Any]] = []
    token = os.environ.get("GH_TOKEN", "").strip()
    while next_url:
        request = urllib.request.Request(
            next_url,
            headers={
                "Accept": "application/vnd.github+json",
                "Authorization": "Bearer " + token,
                "X-GitHub-Api-Version": "2022-11-28",
                "User-Agent": "open-fiestasmp-status",
            },
        )
        try:
            response = urllib.request.urlopen(request, timeout=20)
        except urllib.error.HTTPError as error:
            body = error.read().decode("utf-8", "replace")
            raise RuntimeError("GitHub issue listing failed with HTTP " + str(error.code) + ": " + body[:500]) from error
        with response:
            page = json.loads(response.read())
            all_issues.extend(issue for issue in page if "pull_request" not in issue)
            link = response.headers.get("Link", "")
        next_match = re.search(r'<([^>]+)>;\s*rel="next"', link)
        next_url = next_match.group(1) if next_match else ""
    return all_issues


def labels_for(issue: dict[str, Any]) -> set[str]:
    return {
        label.get("name", "") if isinstance(label, dict) else str(label)
        for label in issue.get("labels", [])
    }


def ensure_labels(slugs: list[str]) -> None:
    owner, repo = repo_parts()
    existing, _ = github_api("GET", "/repos/" + owner + "/" + repo + "/labels?per_page=100")
    names = {item.get("name") for item in (existing or [])}
    required = [("status", "e11d48"), ("maintenance", "d97706")]
    required.extend((slug, "334155") for slug in slugs)
    for name, color in required:
        if name in names:
            continue
        try:
            github_api(
                "POST",
                "/repos/" + owner + "/" + repo + "/labels",
                {"name": name, "color": color, "description": "Upptime status tracking"},
            )
        except RuntimeError as error:
            if "HTTP 422" not in str(error):
                raise


def issue_comment(number: int, message: str) -> None:
    owner, repo = repo_parts()
    github_api(
        "POST",
        "/repos/" + owner + "/" + repo + "/issues/" + str(number) + "/comments",
        {"body": message},
    )


def sync_issues(results: list[dict[str, Any]], open_issues: list[dict[str, Any]]) -> dict[str, str]:
    owner, repo = repo_parts()
    slugs = [item["slug"] for item in MONITORS]
    ensure_labels(slugs)
    open_by_slug: dict[str, list[dict[str, Any]]] = {slug: [] for slug in slugs}
    for issue in open_issues:
        labels = labels_for(issue)
        for slug in slugs:
            if slug in labels and "status" in labels:
                open_by_slug[slug].append(issue)
    transitions: dict[str, str] = {}
    for result in results:
        slug = result["slug"]
        if result["status"] == "unknown":
            continue
        active = open_by_slug.get(slug, [])
        if result["status"] in ("down", "degraded"):
            desired_title = (
                "🛑 " + result["name"] + " is down"
                if result["status"] == "down"
                else "⚠️ " + result["name"] + " has degraded performance"
            )
            if not active:
                body = (
                    "The automated " + result["name"] + " probe is " + result["status"] + ".\n\n"
                    + "- Probe result: " + str(result.get("detail", "No response")) + "\n"
                    + "- Response time: " + str(result.get("responseTime") or 0) + " ms\n\n"
                    + "This issue is maintained by the FiestaSMP GitHub Actions status monitor."
                )
                issue, _ = github_api(
                    "POST",
                    "/repos/" + owner + "/" + repo + "/issues",
                    {"title": desired_title, "body": body, "labels": ["status", slug]},
                )
                transitions[slug] = "down" if result["status"] == "down" else "degraded"
                result["issueUrl"] = issue.get("html_url", "")
            else:
                primary = active[0]
                old_title = primary.get("title", "")
                if old_title != desired_title:
                    github_api(
                        "PATCH",
                        "/repos/" + owner + "/" + repo + "/issues/" + str(primary["number"]),
                        {"title": desired_title},
                    )
                    issue_comment(
                        primary["number"],
                        "Automated probe state changed to " + result["status"] + ".",
                    )
                    transitions[slug] = result["status"]
        elif result["status"] == "up" and active:
            for issue in active:
                issue_comment(issue["number"], "Automated probe succeeded; this incident is resolved.")
                github_api(
                    "PATCH",
                    "/repos/" + owner + "/" + repo + "/issues/" + str(issue["number"]),
                    {"state": "closed"},
                )
            transitions[slug] = "up"
    return transitions


def post_discord(webhook: str, result: dict[str, Any], transition: str) -> None:
    if not webhook:
        return
    issue_url = result.get("issueUrl", "")
    if transition == "up":
        content = "🟩 " + result["name"] + " is back up."
    elif transition == "degraded":
        content = "🟨 " + result["name"] + " is experiencing degraded performance."
    else:
        content = "🟥 " + result["name"] + " is down."
    if issue_url:
        content += " " + issue_url
    request = urllib.request.Request(
        webhook,
        data=json.dumps({"content": content[:1900]}).encode("utf-8"),
        headers={"Content-Type": "application/json", "User-Agent": "open-fiestasmp-status"},
        method="POST",
    )
    with urllib.request.urlopen(request, timeout=10):
        pass


def issue_ranges(issues: list[dict[str, Any]], slug: str, start: dt.datetime, end: dt.datetime) -> list[tuple[float, float]]:
    ranges: list[tuple[float, float]] = []
    start_ts = start.timestamp()
    end_ts = end.timestamp()
    for issue in issues:
        labels = labels_for(issue)
        if "status" not in labels or slug not in labels:
            continue
        created = parse_time(issue.get("created_at"))
        closed = parse_time(issue.get("closed_at")) if issue.get("closed_at") else end
        if not created or not closed:
            continue
        left = max(start_ts, created.timestamp())
        right = min(end_ts, closed.timestamp())
        if right > left:
            ranges.append((left, right))
    ranges.sort()
    merged: list[tuple[float, float]] = []
    for left, right in ranges:
        if not merged or left > merged[-1][1]:
            merged.append((left, right))
        else:
            merged[-1] = (merged[-1][0], max(merged[-1][1], right))
    return merged


def downtime_seconds(ranges: list[tuple[float, float]], start: float, end: float) -> float:
    return sum(max(0.0, min(right, end) - max(left, start)) for left, right in ranges)


def percent_uptime(elapsed: float, down: float) -> str:
    if elapsed <= 0:
        return "—"
    percent = max(0.0, min(100.0, 100.0 * (elapsed - min(elapsed, down)) / elapsed))
    return f"{percent:.2f}%"


def average_latency(site_state: dict[str, Any], now: dt.datetime, days: int | None) -> int:
    daily = site_state.get("daily", {})
    if days is None:
        total = int(site_state.get("lifetimeResponseTotal", 0))
        count = int(site_state.get("lifetimeResponseCount", 0))
    else:
        cutoff = (now - dt.timedelta(days=days)).date().isoformat()
        total = 0
        count = 0
        for day, entry in daily.items():
            if day >= cutoff:
                total += int(entry.get("responseTotal", 0))
                count += int(entry.get("responseCount", 0))
    return round(total / count) if count else 0


def summary_rows(
    results: list[dict[str, Any]],
    state: dict[str, Any],
    issues: list[dict[str, Any]],
    now: dt.datetime,
) -> list[dict[str, Any]]:
    rows: list[dict[str, Any]] = []
    now_ts = now.timestamp()
    for result in results:
        slug = result["slug"]
        site_state = state["sites"].get(slug, {})
        started = parse_time(site_state.get("startedAt"))
        current_status = result["status"]
        row: dict[str, Any] = {
            "name": result["name"],
            "url": result["url"],
            "icon": ICON,
            "slug": slug,
            "status": current_status,
            "lastUpdated": iso_utc(now),
            "code": result.get("code", 0),
            "time": average_latency(site_state, now, None),
            "timeDay": average_latency(site_state, now, 1),
            "timeWeek": average_latency(site_state, now, 7),
            "timeMonth": average_latency(site_state, now, 30),
            "timeYear": average_latency(site_state, now, 365),
            "dailyMinutesDown": {},
            "motd": (result.get("metadata") or {}).get("motd", ""),
            "playersOnline": (result.get("metadata") or {}).get("playersOnline"),
            "playersMax": (result.get("metadata") or {}).get("playersMax"),
            "version": (result.get("metadata") or {}).get("version", ""),
            "levelName": (result.get("metadata") or {}).get("levelName", ""),
            "checkDetail": result.get("detail", ""),
        }
        if not started or current_status == "unknown":
            row.update(
                {
                    "uptime": "—",
                    "uptimeDay": "—",
                    "uptimeWeek": "—",
                    "uptimeMonth": "—",
                    "uptimeYear": "—",
                }
            )
            row["time"] = 0
            row["timeDay"] = 0
            row["timeWeek"] = 0
            row["timeMonth"] = 0
            row["timeYear"] = 0
        else:
            ranges = issue_ranges(issues, slug, started, now)
            elapsed = max(0.0, now_ts - started.timestamp())
            day_start = now_ts - 86400
            week_start = now_ts - 7 * 86400
            month_start = now_ts - 2628288
            year_start = now_ts - 31536000
            row.update(
                {
                    "uptime": percent_uptime(elapsed, downtime_seconds(ranges, started.timestamp(), now_ts)),
                    "uptimeDay": percent_uptime(min(86400, elapsed), downtime_seconds(ranges, max(started.timestamp(), day_start), now_ts)),
                    "uptimeWeek": percent_uptime(min(604800, elapsed), downtime_seconds(ranges, max(started.timestamp(), week_start), now_ts)),
                    "uptimeMonth": percent_uptime(min(2628288, elapsed), downtime_seconds(ranges, max(started.timestamp(), month_start), now_ts)),
                    "uptimeYear": percent_uptime(min(31536000, elapsed), downtime_seconds(ranges, max(started.timestamp(), year_start), now_ts)),
                }
            )
            for days_ago in range(365):
                day = now.date() - dt.timedelta(days=days_ago)
                left = dt.datetime.combine(day, dt.time.min, tzinfo=dt.timezone.utc).timestamp()
                right = left + 86400
                minutes = round(downtime_seconds(ranges, left, right) / 60)
                if minutes:
                    row["dailyMinutesDown"][day.isoformat()] = minutes
        if result.get("responseTime") is not None:
            row["responseTime"] = result["responseTime"]
        rows.append(row)
    return rows


def record_sample(state: dict[str, Any], result: dict[str, Any], now: dt.datetime) -> None:
    site_state = state["sites"].setdefault(
        result["slug"],
        {
            "startedAt": None,
            "lastStatus": None,
            "lastWrittenAt": None,
            "daily": {},
            "lifetimeResponseTotal": 0,
            "lifetimeResponseCount": 0,
        },
    )
    if not result.get("configured", True):
        return
    if not site_state.get("startedAt"):
        site_state["startedAt"] = iso_utc(now)
    site_state["lastStatus"] = result["status"]
    if result["status"] != "up" or not result.get("responseTime"):
        return
    day = now.date().isoformat()
    entry = site_state.setdefault("daily", {}).setdefault(
        day, {"responseTotal": 0, "responseCount": 0}
    )
    entry["responseTotal"] += int(result["responseTime"])
    entry["responseCount"] += 1
    site_state["lifetimeResponseTotal"] = int(site_state.get("lifetimeResponseTotal", 0)) + int(
        result["responseTime"]
    )
    site_state["lifetimeResponseCount"] = int(site_state.get("lifetimeResponseCount", 0)) + 1
    cutoff = now.date() - dt.timedelta(days=400)
    for old_day in list(site_state["daily"]):
        try:
            if dt.date.fromisoformat(old_day) < cutoff:
                del site_state["daily"][old_day]
        except ValueError:
            del site_state["daily"][old_day]


def write_minute_history(results: list[dict[str, Any]], state: dict[str, Any], now: dt.datetime) -> None:
    MINUTE_HISTORY.mkdir(parents=True, exist_ok=True)
    for result in results:
        if not result.get("configured", True):
            continue
        slug = result["slug"]
        path = MINUTE_HISTORY / (slug + ".json")
        if path.exists():
            history = json.loads(path.read_text(encoding="utf-8"))
        else:
            history = {
                "version": 1,
                "slug": slug,
                "name": result["name"],
                "startedAt": state["sites"].get(slug, {}).get("startedAt") or iso_utc(now),
                "probeIntervalSeconds": 300,
                "samples": [],
            }
        checked_at = parse_time(result.get("checkedAt")) or now
        sample = [int(checked_at.timestamp()), result["status"]]
        samples = history.setdefault("samples", [])
        if samples and samples[-1][0] == sample[0]:
            samples[-1] = sample
        elif not samples or samples[-1][0] < sample[0]:
            samples.append(sample)
        history["updatedAt"] = iso_utc(checked_at)
        history["samples"] = samples
        path.write_text(json.dumps(history, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8")


def git_run(args: list[str], check: bool = True) -> subprocess.CompletedProcess[str]:
    result = subprocess.run(
        ["git", *args],
        cwd=ROOT,
        text=True,
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
        check=False,
    )
    if check and result.returncode:
        raise RuntimeError("git " + " ".join(args) + " failed: " + result.stderr.strip())
    return result


def commit_file(path: Path, message: str) -> None:
    relative = str(path.relative_to(ROOT))
    git_run(["add", "--", relative])
    changed = git_run(["diff", "--cached", "--quiet"], check=False)
    if changed.returncode == 1:
        git_run(["commit", "-m", message])


def update_repo(results: list[dict[str, Any]]) -> None:
    if not os.environ.get("GH_TOKEN", "").strip():
        raise RuntimeError("GH_TOKEN is required for --update")
    git_run(["config", "--local", "user.name", "FiestaSMP Status Bot"])
    git_run(["config", "--local", "user.email", "status-bot@users.noreply.github.com"])
    HISTORY.mkdir(parents=True, exist_ok=True)
    now = now_utc()
    state = read_state()
    state.setdefault("sites", {})
    previous = {slug: read_history_fields(slug) for slug in [item["slug"] for item in MONITORS]}
    open_issues = list_status_issues(state="open")
    transitions = sync_issues(results, open_issues)
    webhook = os.environ.get("DISCORD_WEBHOOK_URL", "").strip() or os.environ.get(
        "NOTIFICATION_DISCORD_WEBHOOK_URL", ""
    ).strip()
    for result in results:
        transition = transitions.get(result["slug"])
        if transition:
            post_discord(webhook, result, transition)

    for result in results:
        if result["status"] == "unknown":
            continue
        slug = result["slug"]
        site_state = state["sites"].setdefault(
            slug,
            {
                "startedAt": iso_utc(now),
                "lastStatus": None,
                "lastWrittenAt": None,
                "daily": {},
                "lifetimeResponseTotal": 0,
                "lifetimeResponseCount": 0,
            },
        )
        if not site_state.get("startedAt"):
            site_state["startedAt"] = iso_utc(now)
        old_status = previous[slug].get("status") or site_state.get("lastStatus")
        last_written = parse_time(previous[slug].get("lastUpdated") or site_state.get("lastWrittenAt"))
        due_for_sample = not last_written or (now - last_written).total_seconds() >= DAILY_HISTORY_SECONDS
        if old_status != result["status"] or due_for_sample:
            history_path = HISTORY / (slug + ".yml")
            history_path.write_text(
                history_text(MONITORS[[x["slug"] for x in MONITORS].index(slug)], result, site_state["startedAt"]),
                encoding="utf-8",
            )
            prefix = "🟩" if result["status"] == "up" else "🟨" if result["status"] == "degraded" else "🟥"
            message = (
                prefix
                + " "
                + result["name"]
                + " is "
                + result["status"]
                + " ("
                + str(result.get("code", 0))
                + " in "
                + str(result.get("responseTime") or 0)
                + " ms) [skip ci] [upptime]"
            )
            commit_file(history_path, message)
            site_state["lastWrittenAt"] = iso_utc(now)
        record_sample(state, result, now)

    write_minute_history(results, state, now)
    state["version"] = 1
    state["lastRun"] = iso_utc(now)
    all_issues = list_status_issues(state="all")
    rows = summary_rows(results, state, all_issues, now)
    STATE_PATH.write_text(json.dumps(state, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    SUMMARY_PATH.write_text(json.dumps(rows, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    commit_file(STATE_PATH, "Update probe state [skip ci]")
    commit_file(SUMMARY_PATH, "Update status summary [skip ci] [upptime]")
    commit_file(MINUTE_HISTORY, "Update minute uptime samples [skip ci]")
    git_run(["push", "origin", "HEAD:master"])


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    mode = parser.add_mutually_exclusive_group(required=True)
    mode.add_argument("--dry-run", action="store_true", help="Probe without changing files or GitHub")
    mode.add_argument("--update", action="store_true", help="Probe, sync incidents, and write Upptime data")
    parser.add_argument("--only", help="Comma-separated monitor slugs to probe")
    args = parser.parse_args()
    selected = MONITORS
    if args.only:
        requested = {part.strip() for part in args.only.split(",") if part.strip()}
        known = {item["slug"] for item in MONITORS}
        invalid = sorted(requested - known)
        if invalid:
            parser.error("unknown monitor slug(s): " + ", ".join(invalid))
        selected = [item for item in MONITORS if item["slug"] in requested]
    results = [probe_one(item) for item in selected]
    if args.dry_run:
        print(json.dumps(results, ensure_ascii=False, indent=2))
        return 0
    if len(selected) != len(MONITORS):
        raise RuntimeError("--update always checks the complete monitor list")
    update_repo(results)
    print(json.dumps([{"slug": x["slug"], "status": x["status"], "responseTime": x["responseTime"]} for x in results], ensure_ascii=False))
    return 0


if __name__ == "__main__":
    try:
        sys.exit(main())
    except Exception as error:
        print("status update failed: " + str(error), file=sys.stderr)
        sys.exit(1)
