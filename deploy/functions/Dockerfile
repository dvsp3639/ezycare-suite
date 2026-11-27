# The pinned operator supplies the router and shared import map.
FROM supabase/edge-runtime:v1.79.2
COPY supabase/functions/ /home/deno/functions/
# Only code is copied. Destination keys arrive through Kubernetes Secrets.
# Never mount a volume over /home/deno/functions: it would hide this code.