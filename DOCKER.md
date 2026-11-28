# Running EzyOp HMS with Docker

The image serves the built web app with Nginx on port **8080**.

**Full Kubernetes self-hosting:** use [deploy/README.md](deploy/README.md) and the
actual manifests in `deploy/k8s/`. They provide a separate web app and full backend
stack, including PostgreSQL, login, API, file storage and functions. A plain database
container is not enough. This setup is staged; no live migration or cutover was done.

The older example below describes **web-only hosting with Lovable Cloud retained**;
do not use its Cloud connection values when migrating the entire backend.

## Build

The build uses Node 24 and Bun 1.4.4 with the checked-in `bun.lock`.
It does not use the legacy `package-lock.json` or `bun.lockb`, and it fails
instead of silently resolving different dependency versions if the lockfile
is out of sync.

The backend address and public key are baked in at build time (they are
publishable values, not secrets):

```bash
docker build \
  --build-arg VITE_SUPABASE_URL=<your-backend-url> \
  --build-arg VITE_SUPABASE_PUBLISHABLE_KEY=<your-publishable-key> \
  --build-arg VITE_SUPABASE_PROJECT_ID=<your-project-id> \
  -t ezyop-hms:latest .
```

For web-only hosting, copy the three values from your `.env` file. For full
self-hosting, use the new destination API URL and public key as described in the
self-hosting guide; never put private keys in the web image.

### Recovering from the AWS dependency-install failure

Update your AWS checkout with the corrected `Dockerfile` and current `bun.lock`,
then rerun your original `docker build` command, optionally adding
`--progress=plain` for readable logs. You do not need Node or Bun installed on
the AWS host; both are installed inside the build image.

The reported `npm ci` failure came from an outdated npm lockfile. The
`EBADENGINE` warnings came from Node 20; some current dependencies require
Node 24. Both are addressed by the build configuration above.

Docker may still warn about `VITE_SUPABASE_PUBLISHABLE_KEY` in ARG/ENV.
That value is intentionally a browser-public key, not a private credential.
Never substitute an administrator/service-role key. Building this image does
not deploy or migrate a database. Using your current Cloud connection values
still connects the resulting web app to the existing live backend; it does
not move that backend to AWS.

## Run locally

```bash
docker run -p 8080:8080 ezyop-hms:latest
```

Open http://localhost:8080.

## Kubernetes

```yaml
apiVersion: apps/v1
kind: Deployment
metadata:
  name: ezyop-hms
spec:
  replicas: 2
  selector:
    matchLabels: { app: ezyop-hms }
  template:
    metadata:
      labels: { app: ezyop-hms }
    spec:
      containers:
        - name: web
          image: ezyop-hms:latest
          ports:
            - containerPort: 8080
          resources:
            requests: { cpu: 100m, memory: 128Mi }
            limits: { cpu: 500m, memory: 256Mi }
---
apiVersion: v1
kind: Service
metadata:
  name: ezyop-hms
spec:
  selector: { app: ezyop-hms }
  ports:
    - port: 80
      targetPort: 8080
---
apiVersion: networking.k8s.io/v1
kind: Ingress
metadata:
  name: ezyop-hms
  annotations:
    # Free, auto-renewed certificate via cert-manager (Let's Encrypt).
    # Remove these two annotations if you manage certificates yourself.
    cert-manager.io/cluster-issuer: letsencrypt-prod
    nginx.ingress.kubernetes.io/ssl-redirect: "true"
spec:
  ingressClassName: nginx
  rules:
    - host: www.ezyop.in
      http:
        paths:
          - path: /
            pathType: Prefix
            backend:
              service:
                name: ezyop-hms
                port:
                  number: 80
  tls:
    - hosts:
        - www.ezyop.in
      secretName: ezyop-hms-tls
```

### Ingress setup notes

1. **DNS:** create an `A` record for `www.ezyop.in` pointing at your ingress
   controller's external IP (or a `CNAME` to its hostname). Get the IP with
   `kubectl get svc -n ingress-nginx`.
2. **Ingress controller:** this assumes
   [ingress-nginx](https://kubernetes.github.io/ingress-nginx/deploy/). If you
   use another controller (Traefik, ALB, etc.), change `ingressClassName` and
   the annotations to match.
3. **HTTPS certificate:** with
   [cert-manager](https://cert-manager.io/docs/installation/) installed, the
   annotations above issue and renew a Let's Encrypt certificate automatically
   into the `ezyop-hms-tls` secret. Without cert-manager, create the TLS
   secret yourself:

   ```bash
   kubectl create secret tls ezyop-hms-tls \
     --cert=fullchain.pem --key=privkey.pem
   ```

4. **Apex domain:** to also serve `ezyop.in` (without `www`), add a second
   entry under `rules` with `host: ezyop.in` and add it to the `tls` hosts
   list — or redirect it to `www.ezyop.in` at your DNS provider.
5. **Apply (web-only example):** save the block above as `k8s.yaml` before using
   `kubectl apply -f k8s.yaml`, then check
   `kubectl get ingress ezyop-hms` and `kubectl describe certificate ezyop-hms-tls`.
