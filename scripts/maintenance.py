#!/usr/bin/env python3
"""Create or close an Upptime-compatible scheduled maintenance issue."""

from __future__ import annotations

import datetime as dt
import json
import os
import sys
import urllib.error
import urllib.parse
import urllib.request
from typing import Any


PREFIX = "🛠️ Scheduled maintenance: "
SERVICES = [
    "java-edition",
    "bedrock-edition",
    "luna-java-endpoint",
    "luna-bedrock-endpoint",
    "website",
    "news",
    "updates",
    "connection-test",
    "fiesta-login",
    "bluemap",
]


def repo_parts() -> tuple[str, str]:
    parts = os.environ.get("GITHUB_REPOSITORY", "open-fiestasmp/status").split("/", 1)
    if len(parts) != 2:
        raise RuntimeError("GITHUB_REPOSITORY must be owner/repository")
    return parts[0], parts[1]


def request(method: str, path: str, payload: dict[str, Any] | None = None) -> tuple[Any, Any]:
    token = os.environ.get("GH_TOKEN", "").strip()
    if not token:
        raise RuntimeError("GH_TOKEN is required")
    data = json.dumps(payload).encode("utf-8") if payload is not None else None
    req = urllib.request.Request(
        "https://api.github.com" + path,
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
        response = urllib.request.urlopen(req, timeout=20)
    except urllib.error.HTTPError as error:
        body = error.read().decode("utf-8", "replace")
        raise RuntimeError("GitHub API request failed with HTTP " + str(error.code) + ": " + body[:500]) from error
    with response:
        raw = response.read()
        return (json.loads(raw) if raw else None), response.headers


def parse_time(value: str, label: str) -> dt.datetime:
    try:
        parsed = dt.datetime.fromisoformat(value.replace("Z", "+00:00"))
    except ValueError as error:
        raise RuntimeError(label + " must be an ISO 8601 date/time") from error
    if parsed.tzinfo is None:
        raise RuntimeError(label + " must include a timezone offset, for example +05:30 or Z")
    return parsed.astimezone(dt.timezone.utc)


def labels_ready(owner: str, repo: str) -> None:
    labels, _ = request("GET", "/repos/" + owner + "/" + repo + "/labels?per_page=100")
    names = {label.get("name") for label in labels or []}
    for name, color, description in [
        ("status", "e11d48", "Upptime incidents and status notices"),
        ("maintenance", "d97706", "Scheduled service maintenance"),
    ]:
        if name not in names:
            try:
                request(
                    "POST",
                    "/repos/" + owner + "/" + repo + "/labels",
                    {"name": name, "color": color, "description": description},
                )
            except RuntimeError as error:
                if "HTTP 422" not in str(error):
                    raise
    for slug in SERVICES:
        if slug not in names:
            try:
                request(
                    "POST",
                    "/repos/" + owner + "/" + repo + "/labels",
                    {"name": slug, "color": "334155", "description": "Monitored service " + slug},
                )
            except RuntimeError as error:
                if "HTTP 422" not in str(error):
                    raise


def affected_slugs(value: str) -> list[str]:
    requested = [part.strip() for part in value.split(",") if part.strip()]
    if not requested or requested == ["all"]:
        return SERVICES
    unknown = sorted(set(requested) - set(SERVICES))
    if unknown:
        raise RuntimeError("Unknown service slug(s): " + ", ".join(unknown))
    return list(dict.fromkeys(requested))


def start_window(owner: str, repo: str) -> None:
    title = os.environ.get("MAINTENANCE_TITLE", "").strip()
    if not title:
        raise RuntimeError("A maintenance title is required")
    start_text = os.environ.get("MAINTENANCE_START_TIME", "").strip()
    end_text = os.environ.get("MAINTENANCE_END_TIME", "").strip()
    start = parse_time(start_text, "start_time") if start_text else dt.datetime.now(dt.timezone.utc)
    if not end_text:
        raise RuntimeError("end_time is required for a scheduled maintenance window")
    end = parse_time(end_text, "end_time")
    if end <= start:
        raise RuntimeError("end_time must be after start_time")
    slugs = affected_slugs(os.environ.get("MAINTENANCE_AFFECTED_SERVICES", "all"))
    message = os.environ.get("MAINTENANCE_MESSAGE", "").strip() or "Staff scheduled a maintenance window."
    body = (
        "<!--\n"
        + "start: "
        + start.isoformat(timespec="seconds").replace("+00:00", "Z")
        + "\nend: "
        + end.isoformat(timespec="seconds").replace("+00:00", "Z")
        + "\nexpectedDown: "
        + ",".join(slugs)
        + "\n-->\n\n"
        + "**Affected services:** "
        + ", ".join(slugs)
        + "\n\n"
        + message
    )
    issue, _ = request(
        "POST",
        "/repos/" + owner + "/" + repo + "/issues",
        {"title": PREFIX + title, "body": body, "labels": ["maintenance", "status"]},
    )
    print("Opened maintenance issue " + str(issue["number"]) + ": " + issue["html_url"])


def end_window(owner: str, repo: str) -> None:
    title = os.environ.get("MAINTENANCE_TITLE", "").strip()
    issue_number = os.environ.get("MAINTENANCE_ISSUE_NUMBER", "").strip()
    if issue_number:
        issue, _ = request("GET", "/repos/" + owner + "/" + repo + "/issues/" + issue_number)
        labels = {label.get("name") for label in issue.get("labels", [])}
        if "maintenance" not in labels or issue.get("state") != "open":
            raise RuntimeError("The requested issue is not an open maintenance issue")
        matches = [issue]
    else:
        issues, _ = request(
            "GET",
            "/repos/"
            + owner
            + "/"
            + repo
            + "/issues?state=open&labels=maintenance&per_page=100",
        )
        expected_title = title if title.startswith(PREFIX) else PREFIX + title
        matches = [
            item
            for item in issues or []
            if "pull_request" not in item and item.get("title") == expected_title
        ]
    if len(matches) != 1:
        raise RuntimeError(
            "Expected one matching open maintenance issue; found "
            + str(len(matches))
            + ". Supply issue_number to select one."
        )
    issue = matches[0]
    request(
        "POST",
        "/repos/" + owner + "/" + repo + "/issues/" + str(issue["number"]) + "/comments",
        {"body": "Staff ended this maintenance window."},
    )
    request(
        "PATCH",
        "/repos/" + owner + "/" + repo + "/issues/" + str(issue["number"]),
        {"state": "closed"},
    )
    print("Closed maintenance issue " + str(issue["number"]) + ": " + issue["html_url"])


def main() -> int:
    owner, repo = repo_parts()
    labels_ready(owner, repo)
    action = os.environ.get("MAINTENANCE_ACTION", "").strip().lower()
    if action == "start":
        start_window(owner, repo)
    elif action == "end":
        end_window(owner, repo)
    else:
        raise RuntimeError("MAINTENANCE_ACTION must be start or end")
    return 0


if __name__ == "__main__":
    try:
        sys.exit(main())
    except Exception as error:
        print("maintenance action failed: " + str(error), file=sys.stderr)
        sys.exit(1)
