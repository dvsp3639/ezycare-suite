"""Offline web-image dependency-install regression contracts."""
from pathlib import Path
import unittest

ROOT = Path(__file__).resolve().parents[2]


class DockerBuildContracts(unittest.TestCase):
    def setUp(self):
        self.instructions = [line.strip() for line in
            (ROOT / "Dockerfile").read_text().splitlines()
            if line.strip() and not line.startswith("#")]

    def test_build_node_supports_current_dependency_engines(self):
        self.assertIn("FROM node:24-alpine AS build", self.instructions)

    def test_install_uses_only_current_frozen_lockfile(self):
        self.assertIn("COPY package.json bun.lock ./", self.instructions)
        self.assertIn("RUN bun install --frozen-lockfile", self.instructions)
        self.assertTrue((ROOT / "bun.lock").is_file())
        for instruction in self.instructions:
            self.assertNotIn("npm ci", instruction)
            self.assertNotIn("package-lock.json", instruction)
            self.assertNotIn("bun.lockb", instruction)
        self.assertLess(self.instructions.index("COPY package.json bun.lock ./"),
            self.instructions.index("RUN bun install --frozen-lockfile"))

    def test_package_manager_is_pinned_and_build_uses_node(self):
        self.assertIn("RUN npm install --global bun@1.4.4", self.instructions)
        self.assertIn("RUN npm run build", self.instructions)
        self.assertLess(self.instructions.index("RUN npm install --global bun@1.4.4"),
            self.instructions.index("RUN bun install --frozen-lockfile"))


if __name__ == "__main__":
    unittest.main()