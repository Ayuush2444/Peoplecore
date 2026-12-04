# Assessment 14 · Secure local HRMS deployment

A local Docker reverse proxy provides HTTPS with a project-local certificate. Restore checks the SHA-256 checksum and AES-GCM authentication tag and imports into an isolated database.

[Local instructions](../../../docs/deployment/local.md) · [Private networking validation](private-config.txt) · [HTTPS headers](https-headers.txt) · [Verified restore](restore.txt)

## Open acceptance items

The certificate is trusted per invocation. Hosting and public DNS are outside the authorized scope.

