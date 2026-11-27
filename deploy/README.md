# EzyOp — full Kubernetes self-hosting

**Status: deployment scaffold, not a completed migration or production clearance.**
No cluster was contacted, no live records or backend settings were changed, and no
database migration or deployment was applied while preparing these files.

## Architecture: two groups, not two containers

```text
www.ezyop.in ── HTTPS ingress ── web Service ── Nginx / React (2 replicas)
api.ezyop.in ── HTTPS ingress ── backend gateway
                                   ├── login / authentication
                                   ├── REST API / database functions / RLS
                                   ├── realtime
                                   ├── private file storage + image processing
                                   └── application function runtime
                                             │
                                    private PostgreSQL Service + persistent disk
```

There are **8 application Kubernetes Services** in this baseline: one web and
seven backend services (PostgreSQL, auth, REST, realtime, storage, function runtime,
gateway). The operator and ingress controller are additional cluster infrastructure.
Image processing is a storage sidecar, not another public endpoint. PostgreSQL is
never exposed through Ingress or a public LoadBalancer.

The browser cannot connect directly to PostgreSQL. Keeping only web + PostgreSQL
would require a separate, substantial API/auth/storage rewrite; that is not done here.

## Files

| File | Purpose |
|---|---|
| `k8s/namespace.yaml` | Destination namespace only |
| `k8s/web.yaml` | Web Deployment, ClusterIP Service and disruption budget |
| `k8s/backend-values.yaml` | Full backend operator project with persistent database/files |
| `k8s/database-network-policy.yaml` | PostgreSQL access restricted to operator-managed pods in the same namespace |
| `k8s/ingress.yaml` | Separate web/API HTTPS hosts; apply only at authorized cutover |
| `functions/Dockerfile` | Packages the existing eight functions and shared authentication code |
| `k8s/upstream-lock.json` | Reviewed community chart version, provenance and package checksums |
| `k8s/validate.py` | Offline Helm rendering and pinned CRD schema validation |
| `tests/test_kubernetes.py` | Offline deployment contract/security checks |

### Upstream limitations

This uses the **community Kubernetes operator**, matching operator/project chart
versions **0.8.5**, not the deprecated monolithic chart. The upstream operator is
early-stage and its API may change; it is not an officially supported or certified
hospital deployment. Sources and package hashes are pinned in the lock file.
Review its release notes before upgrading. Do not install a moving `latest` version.
Published container tags are pinned by the operator version; production supply-chain
review should also pin container digests and scan both built app images.

## 1. Validate locally (no cluster writes)

Requires Python 3.12+, Helm 3 and network access to download the two pinned charts.
Use a virtual environment **outside the checkout**, so it contains no credentials.

```bash
python3 -m venv /tmp/ezyop-validation
/tmp/ezyop-validation/bin/pip install -r deploy/k8s/requirements.txt
/tmp/ezyop-validation/bin/python deploy/k8s/validate.py
/tmp/ezyop-validation/bin/python -m unittest discover -s deploy/tests -v
```

The validator downloads into a temporary directory, verifies chart hashes, renders
locally and checks the project against the operator's CRD schemas. It never calls
`kubectl`, `helm install`, SQL, or a Kubernetes API. Native resources are parsed,
not server-side certified. These checks cannot prove that a destination cluster runs.

## 2. Destination prerequisites

- A **separate cluster or isolated namespace**; never point migration tooling at
  the connected live backend. Use a dedicated kubeconfig for the destination.
- Kubernetes 1.28+, Helm 3, ingress-nginx, cert-manager and an existing
  `letsencrypt-prod` ClusterIssuer. Verify the installed controller is maintained
  and compatible with the chosen Kubernetes release.
- DNS/TLS access for `www.ezyop.in` and `api.ezyop.in`. Use separate **staging
  hostnames** during restore/testing: change project public URL, auth site/redirect
  allowlist, frontend build URL and ingress hosts together. Do not repoint production
  DNS merely to perform a test.
- Encrypted SSD volumes with a **Retain** reclaim policy, snapshots and off-cluster
  backups. Select the actual storage class in database and storage values before
  provisioning. PVCs are **not backups**; chart uninstallation/resource deletion can
  remove data or credentials. Never use uninstall as a rollback strategy.
- A CNI enforcing NetworkPolicy. Label-based restrictions are only as strong as
  cluster RBAC; restrict who may create/label pods in this namespace.
- A private image registry, pull credentials and compatible CPU architecture.
- Reviewed outbound access for runtime imports (`npm`, `esm.sh`, `deno.land`) and
  the configured AI/email providers. The function image contains code, not a fully
  vendored offline dependency cache; an air-gapped cluster needs a separate build.
- Destination SMTP credentials stored securely, not pasted into chat or committed.

### Capacity starting point (not a load-test result)

For a small, non-HA destination, provision roughly **4–8 vCPU, 8–16 GiB RAM** plus
cluster/ingress overhead and **50 GiB PostgreSQL + 50 GiB private files** initially.
These are starting allocations, not verified current data size or a concurrency
guarantee. Database requests are 1 CPU/2 GiB, limits 2 CPU/4 GiB; the rest have
explicit resource budgets. The single database and file-storage replicas are
failure points; production HA/PITR and recovery objectives require separate design.

## 3. Prepare secrets on the destination

Use your cluster's secret manager/external-secret integration. Do not save real
credentials, database exports, patient files or secret YAML anywhere in this source
tree. Deployment instructions do not require disclosing credentials to Lovable.

| Secret | Keys | Requirement |
|---|---|---|
| `ezyop-smtp` | `host`, `port`, `username`, `password`, `sender-email` | Required before auth starts; invitations/recovery must be tested |
| `ezyop-ai` | `api-key` | Optional technically; required for the four existing AI functions to work |
| registry pull secret | Registry-specific | Required if images are private; add `imagePullSecrets` to web and function pod specs |

The operator generates **new destination** database/JWT credentials; it does not
retrieve or transfer Cloud service-role credentials. Destination credentials remain
in Kubernetes Secrets. Restrict RBAC, encrypt secrets at rest and back them up
securely. Only the destination **public/publishable API key** belongs in the browser
build. Never use a secret/service-role key as a `VITE_*` value.

The existing medicine scan, prescription scan, natural-language search and voice
transcription call an external AI provider. Its credential is not bundled or exported;
without a newly provisioned compatible credential those features fail with their
existing error responses. Self-hosted API processes do not make the AI model local.

No bootstrap secret is configured and `bootstrap-admin` is not routed publicly.
Do not invoke it to overwrite imported administrators. Restore existing identities.

## 4. Provision only an EMPTY isolated destination

**Commands below write to the cluster you select; none were executed here.** Review
the context and values first. Bootstrap jobs initialize platform schemas on this new
database. They do not restore EzyOp records or apply the repository's app migrations.

```bash
kubectl config current-context
kubectl apply -f deploy/k8s/namespace.yaml

helm repo add supabase https://supabase-community.github.io/supabase-kubernetes
helm repo update
helm install ezyop-operator supabase/supabase-operator \
  --version 0.8.5 --namespace ezyop-operator --create-namespace

# Build the function image from the repository ROOT, then push to your registry.
docker build -f deploy/functions/Dockerfile -t "$FUNCTIONS_IMAGE" .
docker push "$FUNCTIONS_IMAGE"

# First select storage classes and create the SMTP secret using your secret manager.
helm install ezyop-backend supabase/supabase-project \
  --version 0.8.5 --namespace ezyop \
  -f deploy/k8s/backend-values.yaml \
  --set-string edgeRuntime.pod.spec.containers[0].image="$FUNCTIONS_IMAGE"

kubectl apply -f deploy/k8s/database-network-policy.yaml
kubectl get projects,singledatabases,auths,rests,realtimes,storages,edgeruntimes,envoys -n ezyop
kubectl get pods,jobs,svc,pvc -n ezyop
```

Set `FUNCTIONS_IMAGE` to your registry's immutable image reference before running.
The runtime router/import map are operator-managed; the image supplies existing
function code at `/home/deno/functions`. Do not hide this directory with a volume.
Existing function-level caller checks remain intact; `VERIFY_JWT=false` permits the
public hospital-snapshot function but does **not** authorize private function calls.
Verify direct unauthorized requests and hospital isolation after restoring schemas.

## 5. Export/restore — a separate approval and acceptance gate

The repository **is not a backup**. In Lovable, export the full database through
**More → Database → Manage → Settings → Export data**. It includes database structure,
data and user accounts/password hashes; it does **not** include storage files, secrets,
provider settings or function code. Download private files separately through
**More → Storage**, preserving bucket/path identity and verifying checksums.

Record the export time and the newest successful backup's UTC timestamp from
**More → Database → Manage → Backups**. No backup timestamp or successful restore has
been verified for this project; do not assume the export alone proves recoverability.

A destination administrator must review the export format, PostgreSQL/extensions,
roles, auth/storage schemas, grants/RLS, cron jobs, URLs, external callbacks and the
operator's bootstrap/synchronization behavior **before** running a restore. A blind
import over initialized platform schemas can conflict with auth/storage migrations,
JWT keys and role passwords. No generic restore command or auto-replay Job is
provided because that would be unsafe without inspecting the actual export.

- Restore into isolation first; retain all hospital IDs, patient IDs, auth user IDs,
  financial history, sequences, private bucket paths and immutable adjustment records.
- Do **not** replay every SQL file in `supabase/`, `drizzle/` or `db/`. They contain
  historical revisions and are not a reviewed self-hosting bootstrap manifest.
- Do not merge, renumber, clear or "repair" historical rows while migrating.
- Preserve the reviewed Amoxicillin adjustment 50→49 and its linked batch at 49;
  compare fingerprints/counts against a fresh authorized read-only baseline.
- Reconfigure email/social/SMS providers explicitly if used; provider settings are
  not exported. Email/password login is configured here; phone login and anonymous
  signup remain off until an authorized provider configuration exists.
- Fresh destination signing keys mean users must sign in again. Old JWT sessions
  must not be accepted automatically just to avoid a login prompt.
- Restore storage objects using the destination's supported storage tooling; copying
  Cloud downloads blindly to the storage disk may not match the storage API layout.
- Review any scheduled reminders and external webhook destinations; do not allow
  a staging clone to send production notifications.
- Never remove the connected Cloud backend: removal permanently destroys its data,
  users, files and backups. Keep it intact through the entire cutover/retention period.

## 6. Build the web image for the DESTINATION

Do **not** copy the current Cloud values from `.env` for this self-hosted build.
Obtain only the new public API key through your destination's secure administration
workflow. `PUBLIC_API_KEY` below is publishable, never a private/service-role key.
The app reads the backend URL at build time; pod environment variables alone cannot
change an already-built web image. No source client changes are required.

```bash
docker build \
  --build-arg VITE_SUPABASE_URL=https://api.ezyop.in \
  --build-arg VITE_SUPABASE_PUBLISHABLE_KEY="$PUBLIC_API_KEY" \
  --build-arg VITE_SUPABASE_PROJECT_ID=ezyop-selfhost \
  -t "$WEB_IMAGE" .
docker push "$WEB_IMAGE"
```

Use the staging API URL instead during isolated testing. Replace the image in
`web.yaml` with `WEB_IMAGE` before applying; do not rely on the local example tag
being present on cluster nodes. Keep registry authentication in Kubernetes Secrets.

## 7. Acceptance and cutover

**No real-stock/payment testing or production clearance is implied by these files.**
Existing SYS-01 and clinical/financial release blockers are not fixed by moving hosts.

On the isolated destination verify:

1. All bootstrap/sync jobs finish; containers are Ready; logs contain no schema,
   auth, permission, missing-function or transaction errors.
2. Existing hospital admin, doctor, nurse, pharmacist and unauthorized staff logins;
   cross-hospital reads/writes and direct RPC/function attack attempts are denied.
3. Counts, IDs, numeric totals, ledger links and the historical adjustment/batch
   fingerprint match the approved source baseline, with no silent data cleanup.
4. Patient registration/search, all Clinic tabs and confirmed completion, Labs orders,
   Day Care, IPD, Pharmacy sales/returns/prescriptions, supplier payments, Accounts,
   Inventory, Staff, Users, Hospital Setup and Support work and read back persisted data.
5. Duplicate submits, concurrent stock/payments, denied actions and failed requests
   preserve history and never display success on failed writes.
6. Private file uploads/downloads and short signed URLs, HTTPS, CORS/preflight,
   websocket updates, deep-link refresh, invitation/recovery email and AI functions.
7. Anonymous private-function requests fail; `bootstrap-admin`, gateway root and
   metadata routes are not externally reachable. Public snapshots reveal only approved data.
8. Database AND file backup/restore, destination credential recovery, restart/PVC
   survival and failover/recovery objectives are demonstrated and documented.

Only after approval: freeze source writes, take a final consistent export/file set,
repeat the reviewed restore and reconciliation, then deploy web and ingress and
change DNS. Do not allow simultaneous writable source/destination hospital systems.

```bash
# AUTHORIZED CUTOVER ONLY; not part of validation or provisioning.
kubectl apply -f deploy/k8s/web.yaml
kubectl apply -f deploy/k8s/ingress.yaml
kubectl get ingress -n ezyop
```

API ingress exposes only the existing API paths/function names, never its root or
bootstrap endpoint. Websockets and uploads require the documented ingress settings.
DNS records for both hosts must point to the destination ingress; certificates must
be issued before use. Existing `opd.ezyop.in` remains unchanged.

### Rollback boundary

Before destination writes, switching web/DNS back to the unchanged Cloud system is
possible, allowing for DNS caches and new sign-in. **After destination writes**, a
DNS rollback alone loses visibility of new clinical/financial records. Freeze writes,
preserve both systems and use a reviewed reconciliation plan; never overwrite the
source with a stale export or run a destructive "rollback migration". Actual rollback,
restore and hosted acceptance remain untested until your destination is available.