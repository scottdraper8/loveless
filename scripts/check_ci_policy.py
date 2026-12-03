# Copyright (C) 2026 Scott Draper
# SPDX-License-Identifier: AGPL-3.0-only

#!/usr/bin/env python3
"""Check security invariants that are easy to regress in CI and dependency config."""

from __future__ import annotations

import json
import re
import sys
from pathlib import Path

import yaml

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
    "server-rendered route checks": "pnpm routes:check",
    "build": "pnpm build",
    "pipeline validation": "pnpm pipeline:validate",
    "dependency audit": "pnpm audit --audit-level=high",
}
PRODUCTION_WORKFLOWS = {
    "deploy.yml": {
        "job": "deploy",
        "required_steps": [
            "Lint",
            "Typecheck",
            "Test",
            "Validate pipeline release state",
            "Create source archive for this commit",
            "Build application",
            "Deploy Worker",
        ],
    },
    "refresh-data.yml": {
        "job": "publish",
        "required_steps": [
            "Require source rights record",
            "Build rights-approved candidate",
            "Require a generated release candidate",
            "Validate release candidate",
            "Require the production R2 bucket",
            "Publish immutable release and promote active pointer",
        ],
    },
}


def read_workflow(path: Path) -> dict[str, object] | None:
    try:
        value = yaml.load(path.read_text(encoding="utf-8"), Loader=yaml.BaseLoader)
    except (OSError, yaml.YAMLError):
        return None
    return value if isinstance(value, dict) else None


def check_production_workflow(path: Path, errors: list[str]) -> None:
    relative = path.name
    workflow = read_workflow(path)
    if workflow is None:
        errors.append(f".github/workflows/{relative}: cannot parse YAML workflow")
        return

    triggers = workflow.get("on")
    if not isinstance(triggers, dict) or set(triggers) != {"workflow_dispatch"}:
        errors.append(f".github/workflows/{relative}: production workflow must trigger only by workflow_dispatch")

    if workflow.get("permissions") != {"contents": "read"}:
        errors.append(f".github/workflows/{relative}: expected only contents: read permission")

    concurrency = workflow.get("concurrency")
    if not isinstance(concurrency, dict) or concurrency.get("group") != "loveless-production" or concurrency.get("cancel-in-progress") != "false":
        errors.append(f".github/workflows/{relative}: production workflows must share non-cancelling loveless-production concurrency")

    jobs = workflow.get("jobs")
    job_spec = PRODUCTION_WORKFLOWS[relative]
    job = jobs.get(job_spec["job"]) if isinstance(jobs, dict) else None
    if not isinstance(job, dict):
        errors.append(f".github/workflows/{relative}: missing production job {job_spec['job']}")
        return
    if job.get("if") != "github.ref == 'refs/heads/main'":
        errors.append(f".github/workflows/{relative}: production job must be restricted to refs/heads/main")
    if job.get("environment") != "production":
        errors.append(f".github/workflows/{relative}: production job must use the protected production environment")

    steps = job.get("steps")
    if not isinstance(steps, list):
        errors.append(f".github/workflows/{relative}: production job must define steps")
        return
    names = [step.get("name") for step in steps if isinstance(step, dict)]
    missing = [name for name in job_spec["required_steps"] if name not in names]
    if missing:
        errors.append(f".github/workflows/{relative}: missing required production steps: {', '.join(missing)}")

    harden = next(
        (step for step in steps if isinstance(step, dict) and step.get("name") == "Harden runner"),
        None,
    )
    if not isinstance(harden, dict) or harden.get("with", {}).get("egress-policy") != "block" or not harden.get("with", {}).get("allowed-endpoints"):
        errors.append(f".github/workflows/{relative}: Harden-Runner must enforce a block egress policy with an allowlist")

    if relative == "deploy.yml":
        step_positions = {name: names.index(name) for name in names}
        if not (
            step_positions.get("Validate pipeline release state", -1)
            < step_positions.get("Create source archive for this commit", -1)
            < step_positions.get("Build application", -1)
            < step_positions.get("Deploy Worker", -1)
        ):
            errors.append(".github/workflows/deploy.yml: validation and source archive must precede the build and deployment")
        deploy_step = next(
            (step for step in steps if isinstance(step, dict) and step.get("name") == "Deploy Worker"),
            {},
        )
        build_step = next(
            (step for step in steps if isinstance(step, dict) and step.get("name") == "Build application"),
            {},
        )
        if not isinstance(build_step, dict) or build_step.get("env") != {"CLOUDFLARE_ENV": "production"}:
            errors.append(".github/workflows/deploy.yml: Cloudflare Vite build must select the production environment")
        if not isinstance(deploy_step, dict) or deploy_step.get("run") != "pnpm wrangler deploy":
            errors.append(".github/workflows/deploy.yml: deploy the production Vite build without the Wrangler --env flag")
        if not isinstance(deploy_step, dict) or deploy_step.get("env") != {
            "CLOUDFLARE_API_TOKEN": "${{ secrets.CLOUDFLARE_API_TOKEN }}",
            "CLOUDFLARE_ACCOUNT_ID": "${{ secrets.CLOUDFLARE_ACCOUNT_ID }}",
        }:
            errors.append(".github/workflows/deploy.yml: Cloudflare deployment secrets must be scoped to the deploy step")
        if "git archive --format=tar.gz --output=public/source.tar.gz \"$DEPLOY_COMMIT\"" not in path.read_text(encoding="utf-8"):
            errors.append(".github/workflows/deploy.yml: source archive must use git archive and DEPLOY_COMMIT")
        if "pipeline:publish-r2" in path.read_text(encoding="utf-8"):
            errors.append(".github/workflows/deploy.yml: code deployment must remain separate from data publication")
        permitted_secret_step_names = {"Deploy Worker"}
    else:
        required_order = [
            "Require source rights record",
            "Build rights-approved candidate",
            "Require a generated release candidate",
            "Validate release candidate",
            "Require the production R2 bucket",
            "Publish immutable release and promote active pointer",
        ]
        positions = {name: names.index(name) for name in names}
        if any(positions.get(left, -1) >= positions.get(right, -1) for left, right in zip(required_order, required_order[1:])):
            errors.append(".github/workflows/refresh-data.yml: rights and candidate validation must precede R2 publication")
        publish_step = next(
            (step for step in steps if isinstance(step, dict) and step.get("name") == required_order[-1]),
            {},
        )
        if not isinstance(publish_step, dict) or publish_step.get("env") != {
            "CLOUDFLARE_ACCOUNT_ID": "${{ secrets.CLOUDFLARE_ACCOUNT_ID }}",
            "R2_BUCKET_NAME": "${{ secrets.R2_BUCKET_NAME }}",
            "R2_ACCESS_KEY_ID": "${{ secrets.R2_ACCESS_KEY_ID }}",
            "R2_SECRET_ACCESS_KEY": "${{ secrets.R2_SECRET_ACCESS_KEY }}",
        }:
            errors.append(".github/workflows/refresh-data.yml: R2 credentials must be scoped only to publication")
        bucket_step = next(
            (step for step in steps if isinstance(step, dict) and step.get("name") == required_order[-2]),
            {},
        )
        if not isinstance(bucket_step, dict) or bucket_step.get("env") != {
            "R2_BUCKET_NAME": "${{ secrets.R2_BUCKET_NAME }}"
        } or bucket_step.get("run") != 'test "$R2_BUCKET_NAME" = "loveless-data"':
            errors.append(".github/workflows/refresh-data.yml: R2_BUCKET_NAME must be checked against loveless-data before publication")
        if "wrangler deploy" in path.read_text(encoding="utf-8"):
            errors.append(".github/workflows/refresh-data.yml: data publication must remain separate from Worker deployment")
        permitted_secret_step_names = {
            "Require the production R2 bucket",
            "Publish immutable release and promote active pointer",
        }

    for step in steps:
        if not isinstance(step, dict):
            continue
        serialized_step = json.dumps(step)
        if "${{ secrets." in serialized_step and step.get("name") not in permitted_secret_step_names:
            errors.append(f".github/workflows/{relative}: production secrets must be scoped to their gated step")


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
        if (
            wrangler.get("name") != "loveless"
            or not isinstance(environments, dict)
            or set(environments) != {"production"}
        ):
            errors.append("wrangler.jsonc: exactly one loveless production Worker environment is allowed")
        if "vars" in wrangler:
            errors.append("wrangler.jsonc: unused Worker vars must be removed")
        if production.get("name") != "loveless":
            errors.append("wrangler.jsonc: production environment must retain Worker name loveless")

    for filename in PRODUCTION_WORKFLOWS:
        path = workflows / filename
        if not path.is_file():
            errors.append(f".github/workflows/{filename}: required production workflow is missing")
        else:
            check_production_workflow(path, errors)
    for path in [wrangler_path, *workflow_files]:
        try:
            text = path.read_text(encoding="utf-8")
        except OSError:
            continue
        if re.search(r"(?i)staging", text):
            errors.append(f"{path.relative_to(root)}: staging configuration or deployment options are forbidden")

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
        ci_workflow = read_workflow(ci_path)
        ci_jobs = ci_workflow.get("jobs") if isinstance(ci_workflow, dict) else None
        ci_steps = [
            step
            for job in (ci_jobs.values() if isinstance(ci_jobs, dict) else [])
            for step in (job.get("steps", []) if isinstance(job, dict) else [])
            if isinstance(step, dict)
        ]
        production_build = next(
            (step for step in ci_steps if step.get("name") == "Build fixture dataset and application"),
            None,
        )
        if not isinstance(production_build, dict) or production_build.get("env") != {
            "CLOUDFLARE_ENV": "production"
        }:
            errors.append(".github/workflows/ci.yml: build must validate the production Worker configuration")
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
            if not limit or int(limit.group(1)) != 0:
                errors.append(f".github/dependabot.yml: {ecosystem} version-update PR limit must be zero")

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
