# Local HTTPS and recovery

For a loopback-only HTTPS demonstration, generate a project-local certificate and run the TLS overlay:

```powershell
.\scripts\setup-local-tls.ps1
docker compose -f compose.yaml -f compose.full.yaml -f compose.tls.yaml up -d --build --wait
curl.exe --cacert .data/tls/localhost.crt --fail https://localhost:14443/
```

The certificate and private key remain in `.data/tls`. The verification command explicitly trusts that certificate for the single invocation. Local service ports bind to the loopback interface. HTTPS terminates at the unprivileged Nginx container. The database migration uses owner credentials. API and worker containers use the restricted PeopleCore runtime role.

To stop Docker services while preserving the database:

```powershell
docker compose -f compose.yaml -f compose.full.yaml -f compose.tls.yaml stop
```

To verify a backup without modifying the running database:

```powershell
$backup = .\backup.ps1
.\restore.ps1 -Backup $backup
```

The backup script encrypts the SQL export with AES-256-GCM and writes a SHA-256 checksum. Restore validates the hash and authentication tag, creates a uniquely named isolated database, imports in a single transaction, and queries employees. The encrypted archive includes synthetic payroll and account records. Keep its key separate from the archive. Backup files are excluded through `.gitignore`.

