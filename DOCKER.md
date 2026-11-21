# Running EzyOp HMS with Docker

The image serves the built web app with Nginx on port **8080**. The backend
stays on Lovable Cloud — the container only serves the front end, so no
database container is needed.

## Build

The backend address and public key are baked in at build time (they are
publishable values, not secrets):

```bash
docker build \
  --build-arg VITE_SUPABASE_URL=<your-backend-url> \
  --build-arg VITE_SUPABASE_PUBLISHABLE_KEY=<your-publishable-key> \
  --build-arg VITE_SUPABASE_PROJECT_ID=<your-project-id> \
  -t ezyop-hms:latest .
```

Copy the three values from your `.env` file.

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
```

Terminate HTTPS at your ingress/load balancer and point it at this service.
