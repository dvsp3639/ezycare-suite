# Kubernetes preparation — verification evidence

Date: 27/11/2026 (UTC).

**Prepared, not deployed. No connected database or stored records were changed.**

## Passed locally

- Both community chart packages at version 0.8.5 matched the SHA-256 checksums in
  `k8s/upstream-lock.json`.
- Both charts passed Helm lint.
- Eight rendered backend custom resources passed validation against the CRD schemas
  shipped in the pinned operator chart: Project, SingleDatabase, Auth, Rest,
  Realtime, Storage, EdgeRuntime and Envoy.
- Seven native documents passed Kubernetes 1.30 standalone strict JSON schemas:
  Namespace, Deployment, Service, PodDisruptionBudget, two Ingresses and NetworkPolicy.
- Nine offline deployment contract tests passed: requested host/TLS, matching API
  address, application-function coverage, no public admin/bootstrap routes, private
  persistent database, single-replica file storage, non-anonymous/non-autoconfirm
  auth, secret references and code-only function packaging.
- Existing application regression suite: **181 tests passed across 24 files**,
  zero failed or skipped; synthetic database fixtures only, no live database writes.
- Current preview build logs reported build OK; no app source or database logic changed.

The native schema reference used for validation was
`yannh/kubernetes-json-schema`, `v1.30.0-standalone-strict`. This checks Kubernetes
API structure, not actual ingress-controller behavior or database authorization.

## Not executed / blockers

- Docker image builds/runs: Docker is not available in this workspace.
- Cluster install, generated pods/services, PVCs, network enforcement, DNS/TLS,
  ingress routing and browser flow against the self-hosted endpoint: destination
  access and credentials have not been provided.
- Database export/import, private-file recovery, matching counts/fingerprints,
  hospital role/RLS/direct-RPC/concurrency and all clinical/financial journeys on
  the restored destination: actual export and isolated destination are required.
- SMTP delivery, password recovery, invitations, provider configuration and four AI
  functions: destination credentials and provider acceptance are required.
- Successful backup timestamp, recovery exercise and rollback after destination
  writes: **NOT VERIFIED**.
- SYS-01 and the previously recorded hospital release blockers: unchanged.

**Not cleared for production cutover or testing involving real stock/money.**
Do not interpret local schema/tests as hosted acceptance evidence. The current
Cloud backend remains connected and untouched.