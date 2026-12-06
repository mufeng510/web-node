# Kubernetes

There is no official Kubernetes manifest in this repository. The container is a single stateful service, so a `Deployment` (or `StatefulSet`) with a `PersistentVolumeClaim` works.

## Constraints

- **Single replica.** The database is SQLite; multiple pods must not open the same database file. Use `replicas: 1` and a `ReadWriteOnce` volume, or a shared storage setup you have verified.
- Mount the app data at `/app-data` and your libraries at `/data`.

## Example

```yaml
apiVersion: apps/v1
kind: Deployment
metadata:
  name: web-note
spec:
  replicas: 1
  strategy:
    type: Recreate
  selector:
    matchLabels: { app: web-note }
  template:
    metadata:
      labels: { app: web-note }
    spec:
      containers:
        - name: web-note
          image: ghcr.io/mufeng510/web-note:latest
          ports: [{ containerPort: 8080 }]
          env:
            - name: MASTER_ENCRYPTION_KEY
              valueFrom: { secretKeyRef: { name: web-note, key: master-key } }
          volumeMounts:
            - { name: app-data, mountPath: /app-data }
            - { name: data, mountPath: /data }
          readinessProbe:
            httpGet: { path: /health, port: 8080 }
      volumes:
        - name: app-data
          persistentVolumeClaim: { claimName: web-note-app-data }
        - name: data
          persistentVolumeClaim: { claimName: web-note-data }
```

Add a `Service` (ClusterIP) and expose it through an Ingress with TLS. Store `MASTER_ENCRYPTION_KEY` in a `Secret`.
