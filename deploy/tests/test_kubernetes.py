"""Offline deployment security/integration contracts; no database connection."""
from pathlib import Path
import unittest
import yaml

ROOT = Path(__file__).resolve().parents[1]
K8S = ROOT / "k8s"


class KubernetesContracts(unittest.TestCase):
    def setUp(self):
        self.values = yaml.safe_load((K8S / "backend-values.yaml").read_text())
        self.ingresses = list(yaml.safe_load_all((K8S / "ingress.yaml").read_text()))

    def test_web_host_is_requested_domain(self):
        self.assertEqual(self.ingresses[0]["spec"]["rules"][0]["host"], "www.ezyop.in")
        self.assertEqual(self.ingresses[0]["spec"]["tls"][0]["hosts"], ["www.ezyop.in"])

    def test_backend_url_matches_its_ingress(self):
        host = self.ingresses[1]["spec"]["rules"][0]["host"]
        self.assertEqual(self.values["project"]["publicUrl"], "https://" + host)

    def test_all_application_functions_except_bootstrap_are_routed(self):
        functions = {p.name for p in (ROOT.parent / "supabase/functions").iterdir()
            if p.is_dir() and not p.name.startswith("_") and p.name != "bootstrap-admin"}
        paths = self.ingresses[1]["spec"]["rules"][0]["http"]["paths"]
        exposed = {p["path"].removeprefix("/functions/v1/") for p in paths
            if p["path"].startswith("/functions/v1/")}
        self.assertEqual(exposed, functions)

    def test_no_admin_root_or_bootstrap_is_exposed(self):
        paths = [p["path"] for p in self.ingresses[1]["spec"]["rules"][0]["http"]["paths"]]
        self.assertNotIn("/", paths)
        self.assertNotIn("/functions/v1", paths)
        self.assertNotIn("/functions/v1/bootstrap-admin", paths)
        self.assertFalse(self.values["studio"]["enable"])
        self.assertFalse(self.values["meta"]["enable"])

    def test_database_is_private_and_persistent(self):
        db = self.values["singleDatabase"]
        self.assertEqual(db["service"]["spec"]["type"], "ClusterIP")
        self.assertEqual(db["storage"]["resources"]["requests"]["storage"], "50Gi")
        policy = yaml.safe_load((K8S / "database-network-policy.yaml").read_text())
        self.assertEqual(policy["spec"]["ingress"][0]["ports"], [{"protocol": "TCP", "port": 5432}])
        peer = policy["spec"]["ingress"][0]["from"][0]
        self.assertEqual(peer["podSelector"]["matchLabels"], {"app.kubernetes.io/managed-by": "supabase-operator"})

    def test_local_storage_is_single_replica(self):
        self.assertEqual(self.values["storage"]["replicas"], 1)
        self.assertEqual(self.values["storage"]["storage"]["accessModes"], ["ReadWriteOnce"])

    def test_auth_does_not_allow_anonymous_or_unconfirmed_signups(self):
        config = {c["name"]: c.get("value") for c in self.values["auth"]["config"]}
        self.assertEqual(config["GOTRUE_EXTERNAL_ANONYMOUS_USERS_ENABLED"], "false")
        self.assertEqual(config["GOTRUE_MAILER_AUTOCONFIRM"], "false")
        self.assertEqual(config["GOTRUE_DISABLE_SIGNUP"], "true")

    def test_sensitive_auth_credentials_use_secret_references(self):
        config = {c["name"]: c for c in self.values["auth"]["config"]}
        for name in ("GOTRUE_SMTP_USER", "GOTRUE_SMTP_PASS"):
            with self.subTest(name=name):
                self.assertNotIn("value", config[name])
                self.assertEqual(config[name]["valueFrom"]["secretKeyRef"]["name"], "ezyop-smtp")

    def test_function_code_image_does_not_copy_app_env_or_run_sql(self):
        dockerfile = (ROOT / "functions/Dockerfile").read_text()
        instructions = [l.strip() for l in dockerfile.splitlines() if l.strip() and not l.startswith("#")]
        self.assertEqual(instructions, ["FROM supabase/edge-runtime:v1.79.2",
            "COPY supabase/functions/ /home/deno/functions/"])
        for text in (self.values["edgeRuntime"], self.values["singleDatabase"]):
            self.assertNotIn("initContainers", text["pod"]["spec"])


if __name__ == "__main__":
    unittest.main()