# Copyright (C) 2026 Scott Draper
# SPDX-License-Identifier: AGPL-3.0-only

#!/usr/bin/env python3
"""Check security invariants that are easy to regress in CI and dependency config."""

from __future__ import annotations

import json
import re
import sys
from pathlib import Path

ACTION_SHA = re.compile(r"^[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+@[0-9a-f]{40}(?:\s+#.*)?$")
SEMVER_IDENTIFIER = r"(?:0|[1-9]\d*|[0-9A-Za-z-]*[A-Za-z-][0-9A-Za-z-]*)"
SEMVER = re.compile(
    r"^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)"
    rf"(?:-{SEMVER_IDENTIFIER}(?:\.{SEMVER_IDENTIFIER})*)?"
    r"(?:\+[0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*)?$"
)
CI_GATES = {
    "pre-commit": "pre-commit run --all-files",
    "typecheck": "pnpm typecheck",
    "application tests": "pnpm test -- --run",
    "build": "pnpm build",
    "pipeline validation": "pnpm pipeline:validate",
    "dependency audit": "pnpm audit --audit-level=high",
}


def validate(root: Path) -> list[str]:
    errors: list[str] = []
    workflows = root / ".github" / "workflows"
    workflow_files = sorted((*workflows.glob("*.yml"), *workflows.glob("*.yaml")))

    if not workflow_files:
        return ["no GitHub Actions workflow files found"]

    wrangler_path = root / "wrangler.jsonc"
    try:
        wrangler_text = wrangler_path.read_text(encoding="utf-8")
        wrangler_text = re.sub(r"(?m)^\s*//.*$", "", wrangler_text)
        wrangler_text = re.sub(r",\s*([}\]])", r"\1", wrangler_text)
        wrangler = json.loads(wrangler_text)
    except (OSError, json.JSONDecodeError) as error:
        errors.append(f"wrangler.jsonc: cannot parse Worker configuration ({error})")
    else:
        environments = wrangler.get("env", {}) if isinstance(wrangler, dict) else {}
        production = environments.get("production", {}) if isinstance(environments, dict) else {}
        buckets = production.get("r2_buckets", []) if isinstance(production, dict) else []
        if not any(
            isinstance(binding, dict)
            and binding.get("binding") == "DATA"
            and binding.get("bucket_name") == "loveless-data"
            for binding in (buckets if isinstance(buckets, list) else [])
        ):
            errors.append("wrangler.jsonc: production must bind R2 bucket loveless-data as DATA")

    for path in workflow_files:
        text = path.read_text(encoding="utf-8")
        for number, line in enumerate(text.splitlines(), start=1):
            stripped = line.strip()
            action = re.match(r"^-?\s*uses:\s*(.+)$", stripped)
            if action:
                reference = action.group(1).strip()
                if not reference.startswith("./") and not ACTION_SHA.fullmatch(reference):
                    errors.append(f"{path.relative_to(root)}:{number}: action must be pinned to a full commit SHA")
            if re.match(r"node-version\s*:", stripped):
                version = stripped.split(":", 1)[1].strip()
                if not re.fullmatch(r"\d+\.\d+\.\d+", version):
                    errors.append(f"{path.relative_to(root)}:{number}: Node.js must use an exact version")
            if "--no-verify" in line or re.search(r"\bSKIP\s*[:=]", line):
                errors.append(f"{path.relative_to(root)}:{number}: hook bypass is forbidden in workflows")
            if re.search(r"\b(?:gh\s+pr\s+merge|enable-auto-merge|auto-merge)\b", line, re.IGNORECASE):
                errors.append(f"{path.relative_to(root)}:{number}: automatic pull-request merging is forbidden")

    ci_path = workflows / "ci.yml"
    if ci_path.is_file():
        ci = ci_path.read_text(encoding="utf-8")
        if re.search(r"(?m)^permissions:\s*(?:read-all|write-all)\s*$", ci):
            errors.append(".github/workflows/ci.yml: CI must use explicit least-privilege permissions")
        elif not re.search(r"(?m)^permissions:\n  contents: read\s*$", ci):
            errors.append(".github/workflows/ci.yml: expected only contents: read permission")
        for gate, command in CI_GATES.items():
            if command not in ci:
                errors.append(f".github/workflows/ci.yml: missing required {gate} gate ({command})")
        if not re.search(r"(?m)^\s*node-version:\s*\d+\.\d+\.\d+\s*$", ci):
            errors.append(".github/workflows/ci.yml: Node.js must use an exact version")
        manual_gitleaks = "pre-commit run --hook-stage manual gitleaks-repository --all-files"
        install_precommit = "python -m pip install --disable-pip-version-check pre-commit==4.6.0"
        install_dependencies = "pnpm install --frozen-lockfile"
        if (
            install_precommit not in ci
            or manual_gitleaks not in ci
            or install_dependencies not in ci
            or not ci.index(install_precommit) < ci.index(manual_gitleaks) < ci.index(install_dependencies)
        ):
            errors.append(".github/workflows/ci.yml: full repository secret scan must run before dependency installation")

    hooks_path = root / ".pre-commit-config.yaml"
    try:
        hooks = hooks_path.read_text(encoding="utf-8")
    except OSError as error:
        errors.append(f".pre-commit-config.yaml: cannot read hook configuration ({error})")
    else:
        required_hooks = {
            "staged secret scan": "gitleaks protect --staged --redact --verbose",
            "repository secret scan": "gitleaks dir --redact --verbose .",
            "manual-only repository secret scan": "stages: [manual]",
            "CI-policy unit tests": "python3 -B -m unittest scripts.test_ci_policy",
            "Parquet commit blocker": "id: forbid-parquet-files",
            "case-insensitive Parquet matching": r"files: (?i)\.parquet$",
        }
        for label, text in required_hooks.items():
            if text not in hooks:
                errors.append(f".pre-commit-config.yaml: missing {label}")

    package_path = root / "package.json"
    try:
        package = json.loads(package_path.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError) as error:
        errors.append(f"package.json: cannot parse dependency manifest ({error})")
    else:
        package_manager = package.get("packageManager", "")
        if not isinstance(package_manager, str) or not re.fullmatch(r"pnpm@\d+\.\d+\.\d+", package_manager):
            errors.append("package.json: packageManager must pin pnpm to an exact version")
        for section in ("dependencies", "devDependencies", "optionalDependencies"):
            for name, version in package.get(section, {}).items():
                if not isinstance(version, str) or not SEMVER.fullmatch(version):
                    errors.append(f"package.json: {section}.{name} must use an exact semantic version")

    dependabot_path = root / ".github" / "dependabot.yml"
    try:
        dependabot = dependabot_path.read_text(encoding="utf-8")
    except OSError as error:
        errors.append(f".github/dependabot.yml: cannot read configuration ({error})")
    else:
        for ecosystem in ("npm", "github-actions"):
            blocks = re.findall(
                rf"(?ms)^  - package-ecosystem: {re.escape(ecosystem)}\n(.*?)(?=^  - package-ecosystem:|\Z)",
                dependabot,
            )
            if len(blocks) != 1:
                errors.append(f".github/dependabot.yml: expected exactly one {ecosystem} update")
                continue
            limit = re.search(r"(?m)^    open-pull-requests-limit:\s*(\d+)\s*$", blocks[0])
            if not limit or int(limit.group(1)) < 1:
                errors.append(f".github/dependabot.yml: {ecosystem} PR limit must be greater than zero")

    return errors


def main() -> int:
    errors = validate(Path(__file__).resolve().parents[1])
    if errors:
        print("CI policy check failed:", file=sys.stderr)
        for error in errors:
            print(f"- {error}", file=sys.stderr)
        return 1
    print("CI policy check passed")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
