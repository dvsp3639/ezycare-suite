"""Validate deployment artifacts without Kubernetes credentials or API access."""
import argparse
import hashlib
import json
from pathlib import Path
import subprocess
import tarfile
import tempfile
import urllib.request

import yaml
from jsonschema import Draft7Validator

ROOT = Path(__file__).resolve().parent


def documents(text):
    return [doc for doc in yaml.safe_load_all(text) if doc]


def helm_run(helm, *args):
    return subprocess.run([helm, *args], check=True, capture_output=True, text=True).stdout


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--helm", default="helm")
    args = parser.parse_args()
    lock = json.loads((ROOT / "upstream-lock.json").read_text())
    with tempfile.TemporaryDirectory(prefix="ezyop-chart-check-") as work:
        work = Path(work)
        for name, info in lock["charts"].items():
            filename = f'{name}-{lock["version"]}.tgz'
            url = f'https://github.com/supabase-community/supabase-kubernetes/releases/download/{name}-{lock["version"]}/{filename}'
            with urllib.request.urlopen(url, timeout=60) as response:
                payload = response.read()
            if hashlib.sha256(payload).hexdigest() != info["sha256"]:
                raise ValueError(f"Chart checksum mismatch: {name}")
            archive = work / filename
            archive.write_bytes(payload)
            with tarfile.open(archive) as package:
                package.extractall(work, filter="data")
            params = ["lint", str(work / name)]
            if name == "supabase-project":
                params += ["-f", str(ROOT / "backend-values.yaml")]
            print(helm_run(args.helm, *params).strip())

        operator = documents(helm_run(args.helm, "template", "ezyop-operator",
            str(work / "supabase-operator"), "--namespace", "ezyop-operator", "--include-crds"))
        backend = documents(helm_run(args.helm, "template", "ezyop-backend",
            str(work / "supabase-project"), "--namespace", "ezyop",
            "-f", str(ROOT / "backend-values.yaml")))
        schemas = {}
        for doc in operator:
            if doc["kind"] != "CustomResourceDefinition":
                continue
            for version in doc["spec"]["versions"]:
                schemas[(f'{doc["spec"]["group"]}/{version["name"]}',
                    doc["spec"]["names"]["kind"])] = version["schema"]["openAPIV3Schema"]
        for doc in backend:
            schema = schemas[(doc["apiVersion"], doc["kind"])]
            Draft7Validator(schema).validate(doc)
        native = []
        for filename in ("namespace.yaml", "web.yaml", "ingress.yaml", "database-network-policy.yaml"):
            for doc in documents((ROOT / filename).read_text()):
                if not all(key in doc for key in ("apiVersion", "kind", "metadata")):
                    raise ValueError(f"Incomplete Kubernetes document: {filename}")
                native.append(doc)
        print(f"PASS: verified 2 chart hashes; validated {len(backend)} backend resources against pinned CRD schemas; parsed {len(native)} native resources.")
        print("No Kubernetes connection, installation, database import or live change was performed.")


if __name__ == "__main__":
    main()