# Copyright (C) 2026 Scott Draper
# SPDX-License-Identifier: AGPL-3.0-only

"""Behavioral tests for repository-owned CI security policy checks."""

from __future__ import annotations

import json
import re
import tempfile
import unittest
from pathlib import Path

import yaml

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
      - run: pnpm routes:check
      - name: Build fixture dataset and application
        run: pnpm build
        env:
          CLOUDFLARE_ENV: production
      - run: pnpm pipeline:validate
      - run: pnpm audit --audit-level=high
""",
            encoding="utf-8",
        )
        (self.root / ".github" / "workflows" / "deploy.yml").write_text(
            """name: Deploy
on:
  workflow_dispatch: {}
permissions:
  contents: read
concurrency:
  group: loveless-production
  cancel-in-progress: false
jobs:
  deploy:
    if: github.ref == 'refs/heads/main'
    environment: production
    steps:
      - name: Harden runner
        uses: step-security/harden-runner@0123456789abcdef0123456789abcdef01234567
        with:
          egress-policy: block
          allowed-endpoints: github.com:443
      - name: Validate pipeline release state
        run: pnpm pipeline:validate
      - name: Lint
        run: pnpm lint
      - name: Typecheck
        run: pnpm typecheck
      - name: Test
        run: pnpm test
      - name: Create source archive for this commit
        env:
          DEPLOY_COMMIT: ${{ github.sha }}
        run: git archive --format=tar.gz --output=public/source.tar.gz "$DEPLOY_COMMIT"
      - name: Build application
        run: pnpm build
        env:
          CLOUDFLARE_ENV: production
      - name: Deploy Worker
        run: pnpm wrangler deploy
        env:
          CLOUDFLARE_API_TOKEN: ${{ secrets.CLOUDFLARE_API_TOKEN }}
          CLOUDFLARE_ACCOUNT_ID: ${{ secrets.CLOUDFLARE_ACCOUNT_ID }}
""",
            encoding="utf-8",
        )
        (self.root / ".github" / "workflows" / "refresh-data.yml").write_text(
            """name: Publish data
on:
  workflow_dispatch: {}
permissions:
  contents: read
concurrency:
  group: loveless-production
  cancel-in-progress: false
jobs:
  publish:
    if: github.ref == 'refs/heads/main'
    environment: production
    steps:
      - name: Harden runner
        uses: step-security/harden-runner@0123456789abcdef0123456789abcdef01234567
        with:
          egress-policy: block
          allowed-endpoints: github.com:443
      - name: Require source rights record
        run: test -s pipeline/rights.json
      - name: Build rights-approved candidate
        run: pnpm pipeline:ingest
      - name: Require a generated release candidate
        run: test -s .cache/loveless-data/manifest.json
      - name: Validate release candidate
        run: pnpm pipeline:validate
      - name: Require the production R2 bucket
        run: test "$R2_BUCKET_NAME" = "loveless-data"
        env:
          R2_BUCKET_NAME: ${{ secrets.R2_BUCKET_NAME }}
      - name: Publish immutable release and promote active pointer
        run: pnpm pipeline:publish-r2
        env:
          CLOUDFLARE_ACCOUNT_ID: ${{ secrets.CLOUDFLARE_ACCOUNT_ID }}
          R2_BUCKET_NAME: ${{ secrets.R2_BUCKET_NAME }}
          R2_ACCESS_KEY_ID: ${{ secrets.R2_ACCESS_KEY_ID }}
          R2_SECRET_ACCESS_KEY: ${{ secrets.R2_SECRET_ACCESS_KEY }}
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
    open-pull-requests-limit: 0
  - package-ecosystem: github-actions
    directory: /
    schedule:
      interval: weekly
    open-pull-requests-limit: 0
""",
            encoding="utf-8",
        )
        (self.root / "wrangler.jsonc").write_text(
            json.dumps(
                {
                    "name": "loveless",
                    "env": {
                        "production": {
                            "name": "loveless",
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

    def _rewrite_workflow(self, name: str, mutate) -> None:
        path = self.root / ".github" / "workflows" / name
        workflow = yaml.load(path.read_text(encoding="utf-8"), Loader=yaml.BaseLoader)
        mutate(workflow)
        path.write_text(yaml.safe_dump(workflow, sort_keys=False), encoding="utf-8")

    def test_production_workflows_are_manual_branch_guarded_and_serialized(self) -> None:
        self._rewrite_workflow(
            "deploy.yml",
            lambda workflow: workflow["on"].update({"push": {"branches": ["main"]}}),
        )
        self.assertTrue(any("trigger only by workflow_dispatch" in issue for issue in validate(self.root)))

        self._rewrite_workflow(
            "deploy.yml", lambda workflow: workflow["jobs"]["deploy"].update({"if": "always()"})
        )
        self.assertTrue(any("restricted to refs/heads/main" in issue for issue in validate(self.root)))
        self._rewrite_workflow(
            "refresh-data.yml",
            lambda workflow: workflow["jobs"]["publish"].update({"environment": "staging"}),
        )
        self.assertTrue(any("protected production environment" in issue for issue in validate(self.root)))
        self._rewrite_workflow(
            "refresh-data.yml",
            lambda workflow: workflow["concurrency"].update({"cancel-in-progress": "true"}),
        )
        self.assertTrue(any("non-cancelling loveless-production" in issue for issue in validate(self.root)))

    def test_ci_build_uses_the_production_worker_configuration(self) -> None:
        workflow = self.root / ".github" / "workflows" / "ci.yml"
        workflow.write_text(
            workflow.read_text(encoding="utf-8").replace(
                "CLOUDFLARE_ENV: production", "CLOUDFLARE_ENV: preview"
            ),
            encoding="utf-8",
        )
        self.assertTrue(any("build must validate the production Worker configuration" in issue for issue in validate(self.root)))

    def test_production_rights_validation_bucket_and_source_archive_gates_are_discriminating(self) -> None:
        self._rewrite_workflow(
            "refresh-data.yml",
            lambda workflow: workflow["jobs"]["publish"]["steps"].remove(
                next(
                    step
                    for step in workflow["jobs"]["publish"]["steps"]
                    if step.get("name") == "Require source rights record"
                )
            ),
        )
        self.assertTrue(any("missing required production steps" in issue for issue in validate(self.root)))

        self._rewrite_workflow(
            "refresh-data.yml",
            lambda workflow: next(
                step
                for step in workflow["jobs"]["publish"]["steps"]
                if step.get("name") == "Require the production R2 bucket"
            ).update({"run": 'test "$R2_BUCKET_NAME" = "another-bucket"'}),
        )
        self.assertTrue(any("checked against loveless-data" in issue for issue in validate(self.root)))

        def publish_before_validation(workflow):
            steps = workflow["jobs"]["publish"]["steps"]
            publish = next(step for step in steps if step.get("name") == "Publish immutable release and promote active pointer")
            steps.remove(publish)
            steps.insert(2, publish)

        self._rewrite_workflow("refresh-data.yml", publish_before_validation)
        self.assertTrue(any("rights and candidate validation must precede R2 publication" in issue for issue in validate(self.root)))

        def build_before_archive(workflow):
            steps = workflow["jobs"]["deploy"]["steps"]
            archive = next(step for step in steps if step.get("name") == "Create source archive for this commit")
            steps.remove(archive)
            build_index = next(i for i, step in enumerate(steps) if step.get("name") == "Build application")
            steps.insert(build_index + 1, archive)

        self._rewrite_workflow("deploy.yml", build_before_archive)
        self.assertTrue(any("validation and source archive must precede" in issue for issue in validate(self.root)))

        deploy_path = self.root / ".github" / "workflows" / "deploy.yml"
        deploy_path.write_text(
            deploy_path.read_text(encoding="utf-8").replace(
                'git archive --format=tar.gz --output=public/source.tar.gz "$DEPLOY_COMMIT"',
                'cp stale.tar.gz public/source.tar.gz',
            ), encoding="utf-8",
        )
        self.assertTrue(any("source archive must use git archive" in issue for issue in validate(self.root)))

    def test_cloudflare_vite_build_resolves_production_before_wrangler_deploy(self) -> None:
        self._rewrite_workflow(
            "deploy.yml",
            lambda workflow: next(
                step
                for step in workflow["jobs"]["deploy"]["steps"]
                if step.get("name") == "Build application"
            ).update({"env": {"CLOUDFLARE_ENV": "preview"}}),
        )
        self.assertTrue(any("select the production environment" in issue for issue in validate(self.root)))

        self._rewrite_workflow(
            "deploy.yml",
            lambda workflow: next(
                step
                for step in workflow["jobs"]["deploy"]["steps"]
                if step.get("name") == "Deploy Worker"
            ).update({"run": "pnpm wrangler deploy --env production"}),
        )
        self.assertTrue(any("without the Wrangler --env flag" in issue for issue in validate(self.root)))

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

    def test_rejects_version_updates_and_ranged_dependency(self) -> None:
        dependabot = self.root / ".github" / "dependabot.yml"
        dependabot.write_text(
            dependabot.read_text(encoding="utf-8").replace("open-pull-requests-limit: 0", "open-pull-requests-limit: 5", 1),
            encoding="utf-8",
        )
        package = json.loads((self.root / "package.json").read_text(encoding="utf-8"))
        package["devDependencies"]["tool"] = "^4.5.6"
        (self.root / "package.json").write_text(json.dumps(package), encoding="utf-8")
        issues = validate(self.root)
        self.assertTrue(any("npm version-update PR limit" in issue for issue in issues))
        self.assertTrue(any("exact semantic version" in issue for issue in issues))


if __name__ == "__main__":
    unittest.main()
