# Copyright (C) 2026 Scott Draper
# SPDX-License-Identifier: AGPL-3.0-only

"""Behavioral tests for repository-owned CI security policy checks."""

from __future__ import annotations

import json
import re
import tempfile
import unittest
from pathlib import Path

from scripts.check_ci_policy import CI_GATES, validate


class CiPolicyTests(unittest.TestCase):
    def setUp(self) -> None:
        self.tempdir = tempfile.TemporaryDirectory()
        self.root = Path(self.tempdir.name)
        (self.root / ".github" / "workflows").mkdir(parents=True)
        (self.root / ".github" / "workflows" / "ci.yml").write_text(
            """name: CI
permissions:
  contents: read
jobs:
  check:
    steps:
      - uses: actions/checkout@0123456789abcdef0123456789abcdef01234567
        with:
          node-version: 24.0.0
      - name: Install pre-commit
        run: python -m pip install --disable-pip-version-check pre-commit==4.6.0
      - name: Repository secret scan
        run: pre-commit run --hook-stage manual gitleaks-repository --all-files
      - name: Install locked dependencies
        run: pnpm install --frozen-lockfile
      - name: Validate
        run: |
          pre-commit run --all-files
      - run: pnpm typecheck
      - run: pnpm test -- --run
      - run: pnpm build
      - run: pnpm pipeline:validate
      - run: pnpm audit --audit-level=high
""",
            encoding="utf-8",
        )
        (self.root / "package.json").write_text(
            json.dumps(
                {
                    "packageManager": "pnpm@10.30.0",
                    "dependencies": {"lib": "1.2.3"},
                    "devDependencies": {"tool": "4.5.6"},
                }
            ),
            encoding="utf-8",
        )
        (self.root / ".pre-commit-config.yaml").write_text(
            """repos:
  - repo: https://github.com/gitleaks/gitleaks
    rev: 0123456789abcdef0123456789abcdef01234567
    hooks:
      - id: gitleaks
        entry: gitleaks protect --staged --redact --verbose
      - id: gitleaks
        alias: gitleaks-repository
        entry: gitleaks dir --redact --verbose .
        stages: [manual]
  - repo: local
    hooks:
      - id: ci-policy-tests
        entry: python3 -B -m unittest scripts.test_ci_policy
      - id: forbid-parquet-files
        files: (?i)\\.parquet$
""",
            encoding="utf-8",
        )
        (self.root / ".github" / "dependabot.yml").write_text(
            """version: 2
updates:
  - package-ecosystem: npm
    directory: /
    schedule:
      interval: weekly
    open-pull-requests-limit: 5
  - package-ecosystem: github-actions
    directory: /
    schedule:
      interval: weekly
    open-pull-requests-limit: 5
""",
            encoding="utf-8",
        )
        (self.root / "wrangler.jsonc").write_text(
            json.dumps(
                {
                    "env": {
                        "production": {
                            "r2_buckets": [{"binding": "DATA", "bucket_name": "loveless-data"}]
                        }
                    }
                }
            ),
            encoding="utf-8",
        )

    def tearDown(self) -> None:
        self.tempdir.cleanup()

    def test_accepts_sha_pins_least_privilege_and_active_updates(self) -> None:
        self.assertEqual(validate(self.root), [])

    def test_rejects_removal_of_each_required_ci_gate(self) -> None:
        workflow = self.root / ".github" / "workflows" / "ci.yml"
        original = workflow.read_text(encoding="utf-8")
        for gate, command in CI_GATES.items():
            with self.subTest(gate=gate):
                workflow.write_text(original.replace(command, ""), encoding="utf-8")
                self.assertTrue(
                    any(f"missing required {gate} gate" in issue for issue in validate(self.root))
                )

    def test_parquet_blocker_matches_case_insensitive_extensions(self) -> None:
        hooks = (self.root / ".pre-commit-config.yaml").read_text(encoding="utf-8")
        match = re.search(r"(?m)^\s*files:\s*(.+)$", hooks)
        self.assertIsNotNone(match)
        pattern = re.compile(match.group(1))
        for filename in ("release.parquet", "release.PARQUET", "release.PaRqUeT"):
            with self.subTest(filename=filename):
                self.assertIsNotNone(pattern.search(filename))

    def test_rejects_mutable_action_references(self) -> None:
        workflow = self.root / ".github" / "workflows" / "ci.yml"
        workflow.write_text(
            workflow.read_text(encoding="utf-8").replace(
                "actions/checkout@0123456789abcdef0123456789abcdef01234567", "actions/checkout@v4"
            ),
            encoding="utf-8",
        )
        self.assertTrue(any("full commit SHA" in issue for issue in validate(self.root)))

    def test_rejects_mutable_node_versions_in_every_workflow(self) -> None:
        workflow = self.root / ".github" / "workflows" / "deploy.yml"
        workflow.write_text(
            """name: Deploy
jobs:
  deploy:
    steps:
      - uses: actions/setup-node@0123456789abcdef0123456789abcdef01234567
        with:
          node-version: 24
""",
            encoding="utf-8",
        )
        self.assertTrue(any("deploy.yml" in issue and "exact version" in issue for issue in validate(self.root)))

    def test_rejects_bypass_and_broad_ci_permissions(self) -> None:
        workflow = self.root / ".github" / "workflows" / "ci.yml"
        content = workflow.read_text(encoding="utf-8").replace(
            "  contents: read", "  contents: write"
        ).replace("pre-commit run --all-files", "SKIP=secret-check pre-commit run --all-files")
        workflow.write_text(content, encoding="utf-8")
        issues = validate(self.root)
        self.assertTrue(any("least-privilege" in issue or "contents: read" in issue for issue in issues))
        self.assertTrue(any("bypass is forbidden" in issue for issue in issues))

    def test_rejects_automatic_pull_request_merging(self) -> None:
        workflow = self.root / ".github" / "workflows" / "ci.yml"
        workflow.write_text(
            workflow.read_text(encoding="utf-8") + "\n      - run: gh pr merge --auto\n",
            encoding="utf-8",
        )
        self.assertTrue(any("automatic pull-request merging" in issue for issue in validate(self.root)))

    def test_requires_production_private_data_binding(self) -> None:
        config_path = self.root / "wrangler.jsonc"
        config_path.write_text(
            json.dumps({"env": {"production": {"r2_buckets": []}}}),
            encoding="utf-8",
        )
        self.assertTrue(any("production must bind R2 bucket loveless-data as DATA" in issue for issue in validate(self.root)))

    def test_rejects_normal_stage_for_full_repository_secret_scan(self) -> None:
        hooks = self.root / ".pre-commit-config.yaml"
        hooks.write_text(hooks.read_text(encoding="utf-8").replace("        stages: [manual]\n", ""), encoding="utf-8")
        self.assertTrue(any("manual-only repository secret scan" in issue for issue in validate(self.root)))

    def test_rejects_removal_of_parquet_commit_blocker(self) -> None:
        hooks = self.root / ".pre-commit-config.yaml"
        hooks.write_text(hooks.read_text(encoding="utf-8").replace("      - id: forbid-parquet-files\n", ""), encoding="utf-8")
        self.assertTrue(any("Parquet commit blocker" in issue for issue in validate(self.root)))

    def test_rejects_non_exact_package_manager(self) -> None:
        package_path = self.root / "package.json"
        package = json.loads(package_path.read_text(encoding="utf-8"))
        package["packageManager"] = "pnpm@latest"
        package_path.write_text(json.dumps(package), encoding="utf-8")
        self.assertTrue(any("packageManager must pin" in issue for issue in validate(self.root)))

    def test_rejects_non_semver_dependency_specs(self) -> None:
        package_path = self.root / "package.json"
        for specifier in (
            "latest",
            "workspace:*",
            "file:../lib",
            "git+https://example.test/lib.git",
            "v1.2.3",
            "1.2.3-01",
        ):
            with self.subTest(specifier=specifier):
                package = json.loads(package_path.read_text(encoding="utf-8"))
                package["dependencies"]["lib"] = specifier
                package_path.write_text(json.dumps(package), encoding="utf-8")
                self.assertTrue(any("exact semantic version" in issue for issue in validate(self.root)))

    def test_rejects_zero_dependabot_pr_limit_and_ranged_dependency(self) -> None:
        dependabot = self.root / ".github" / "dependabot.yml"
        dependabot.write_text(
            dependabot.read_text(encoding="utf-8").replace("open-pull-requests-limit: 5", "open-pull-requests-limit: 0", 1),
            encoding="utf-8",
        )
        package = json.loads((self.root / "package.json").read_text(encoding="utf-8"))
        package["devDependencies"]["tool"] = "^4.5.6"
        (self.root / "package.json").write_text(json.dumps(package), encoding="utf-8")
        issues = validate(self.root)
        self.assertTrue(any("npm PR limit" in issue for issue in issues))
        self.assertTrue(any("exact semantic version" in issue for issue in issues))


if __name__ == "__main__":
    unittest.main()
