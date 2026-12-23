# ChristianApp production V2 on Cloud Run

The API is public and the worker requires Cloud Run IAM authentication. Cloud Scheduler invokes the worker using its dedicated service account. The local YouTube processor remains on its existing host.

Build and push the image from the repository root to the production V2 Artifact Registry repository. Use an immutable commit tag or image digest.

The runtime identity needs access to the `ct-prod-v2-config` secret. The scheduler identity needs the Cloud Run Invoker role on the worker. Import configuration from the existing Render V2 service with `import-render-config.py`. The script copies values directly to Secret Manager and validates the database URLs.

Run `deploy.ps1 -Project PROJECT_ID -Image IMAGE` to stage both services privately. Verify health, a database-backed read, and the worker authorization before running the same command with `-Activate`. Activation publishes the API, configures the WebSub origin and enables scheduled tasks. It does not update mobile or web client URLs.

The Cloud Run entry point skips database migrations. Apply approved migrations separately before deploying a schema change. The configuration secret is pinned to version 1 in the deployment script.

The public API rejects the worker task route. Background work is delivered at least once by Cloud Scheduler. Monitor worker failures and the WebSub delivery queue after activation.
