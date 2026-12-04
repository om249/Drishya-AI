# Batch 12.2 · Public production on OCI

The approved initial production target is one Always Free OCI Ubuntu ARM64 VM with **1 OCPU and 6 GB RAM**, serving `https://<chosen-label>.duckdns.org` through Caddy. Public users will use a regular browser after launch approval. The private Tailscale staging profile remains available separately. Start with a fresh database and empty uploads volume.

The repository has two independent launch controls. Keep `DRISHYA_EDGE_ACCESS=locked` so only the operator’s configured public IP reaches the app, and keep `PUBLIC_REGISTRATION_ENABLED=false` so only temporary prelaunch bootstrap addresses can register. Caddy can obtain a certificate on 80/443 while the edge is locked. Change these controls during the approved activation window only.

## 1. OCI console · create the account and VM

1. Sign up for OCI Free Tier and complete Oracle’s own identity and payment verification. Choose the home region carefully. Running **1 OCPU and 6 GB RAM** for a 31-day month uses up to 744 OCPU-hours and 4,464 GB-hours. The documented tenancy allowances are 1,500 OCPU-hours, 9,000 GB-hours and 200 GB of combined Always Free block storage. Confirm the free labels and the combined usage of all resources in the tenancy. Keep the account on Free Tier and check the estimate before creating resources. Oracle can reclaim eligible idle instances. [Always Free limits and capacity](https://docs.oracle.com/en-us/iaas/Content/FreeTier/freetier_topic-Always_Free_Resources.htm) · [Account FAQ](https://www.oracle.com/cloud/free/faq/)
2. Create a VCN with a public subnet and internet gateway or select an approved existing one. Allow inbound TCP 22 only from the administrator’s actual public IP as a `/32`. Check **all** effective subnet security lists and NSGs because their allow rules can combine. Remove any broad SSH rule. Add public TCP 80 and 443 only when ready for ACME and operator verification. Leave database, API and Docker management ports unexposed. This setup uses HTTPS over TCP. [OCI security rules](https://docs.oracle.com/en-us/iaas/Content/Network/Concepts/securityrules.htm)
3. In **Compute → Instances → Create instance**, select an Always Free-eligible Canonical Ubuntu ARM64 image, `VM.Standard.A1.Flex`, one OCPU and 6 GB RAM. Use an Always Free-eligible boot volume within your allocation, for example 50 GB if supported by the image and shape. Assign the VM a public IPv4 in the chosen subnet. Paste **only** the SSH public key from the next step into OCI. The official x64 runner and Windows machine cannot establish ARM64 runtime compatibility by themselves.
4. If OCI reports **Out of host capacity**, stop provisioning. Eligible availability domains in the same home region may have different capacity. If none is available, the existing approved Linux-host fallback from [Batch 12.1](STAGING.md) can run the same public profile if you authorize it and it has a reachable IP with 80/443. Changing providers or exposing a laptop is a separate decision.

## 2. Windows PowerShell · generate a key and connect

Run this in your own PowerShell. Enter a passphrase when OpenSSH prompts. Before creating the VM, copy the displayed public key into the OCI console.

```powershell
$key = Join-Path $env:USERPROFILE '.ssh/id_ed25519_drishya_oci'
if (!(Test-Path -LiteralPath $key)) {
    ssh-keygen -t ed25519 -f $key -C 'drishya-oci'
} elseif (!(Test-Path -LiteralPath ($key + '.pub'))) {
    $publicKey = ssh-keygen -y -f $key
    if ($LASTEXITCODE -ne 0) { throw 'Could not read the existing key.' }
    $publicKey | Set-Content -LiteralPath ($key + '.pub') -Encoding ascii
}
Get-Content -LiteralPath ($key + '.pub')
```

After the VM starts, run this from the same **Windows PowerShell** session.

```powershell
$vmIp = Read-Host 'OCI VM public IPv4'
ssh -o IdentitiesOnly=yes -i $key ubuntu@$vmIp
```

Compare the first SSH host-key fingerprint with the instance’s fingerprint obtained independently through OCI’s trusted console or approved Run Command before accepting it. The VM command to display the fingerprint is `sudo ssh-keygen -lf /etc/ssh/ssh_host_ed25519_key.pub`. Keep your working SSH session open while validating any firewall changes from a second Windows session. Only the public key belongs in the console. [OCI instance access](https://docs.oracle.com/en-us/iaas/Content/Compute/Tasks/accessinginstance.htm)

## 3. Ubuntu VM · verify ARM64, firewall and Docker

Run the following **over SSH on Ubuntu**. Replace the prompted administrative IP with your Windows network’s public source address. Apply 80/443 in OCI and Ubuntu before certificate issuance. Check the image’s existing `INPUT` and `FORWARD` rules for rejects that precede UFW. Docker may bypass parts of UFW when publishing container ports, so also inspect the OCI ingress rules and actual Compose port mapping.

```bash
uname -m
sudo iptables -S INPUT
sudo iptables -S FORWARD
read -rp 'Administrator public IPv4: ' admin_ip
sudo ufw default deny incoming
sudo ufw default allow outgoing
sudo ufw allow from "$admin_ip" to any port 22 proto tcp
sudo ufw allow 80/tcp
sudo ufw allow 443/tcp
sudo ufw status
sudo ufw enable

sudo apt update
sudo apt install -y ca-certificates curl git age
sudo install -m 0755 -d /etc/apt/keyrings
sudo curl -fsSL https://download.docker.com/linux/ubuntu/gpg -o /etc/apt/keyrings/docker.asc
sudo chmod a+r /etc/apt/keyrings/docker.asc
sudo tee /etc/apt/sources.list.d/docker.sources >/dev/null <<EOF
Types: deb
URIs: https://download.docker.com/linux/ubuntu
Suites: $(. /etc/os-release && echo "${UBUNTU_CODENAME:-$VERSION_CODENAME}")
Components: stable
Architectures: $(dpkg --print-architecture)
Signed-By: /etc/apt/keyrings/docker.asc
EOF
sudo apt update
sudo apt install -y docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin
sudo docker version
sudo docker compose version
sudo ss -lntp
```

Expect `aarch64` from the kernel, `arm64` from dpkg, and Compose v2.24.4 or newer for the override syntax. Use `sudo docker` on the VM. Keep Docker’s socket on the host and limit privileged access to operators. [Docker Ubuntu installation](https://docs.docker.com/engine/install/ubuntu/) · [Compose merge rules](https://docs.docker.com/reference/compose-file/merge/#replace-value)

## 4. DuckDNS dashboard and Windows · publish the DNS name

Sign into DuckDNS, pick an available label, and set its A record to the VM public IPv4. Clear any stale IPv6 address unless you configured and verified IPv6, and leave the DuckDNS update token private. Adjust the record in the dashboard if the assigned address changes. Avoid attempting repeated certificate issuance until DNS resolves correctly.

**Windows PowerShell**

```powershell
$hostname = Read-Host 'DuckDNS hostname, including .duckdns.org'
Resolve-DnsName $hostname -Type A
Resolve-DnsName $hostname -Type AAAA -ErrorAction SilentlyContinue
```

The A result must match OCI, and any AAAA record must point to the same working service. Caddy issues and renews certificates automatically with the bare hostname and reachable 80/443. Certificates and Caddy state live in persistent production volumes. [DuckDNS specification](https://www.duckdns.org/spec.jsp) · [Caddy automatic HTTPS](https://caddyserver.com/docs/automatic-https)

## 5. GitHub and Ubuntu · verify the exact release candidate

Publishing to `batch-12-2-production` starts **Actions → Validate production candidate**. The workflow can also be run manually after it is on the default branch. It invokes backend and frontend CI, audits and AMD64/ARM64 container smoke jobs for both deployment profiles. It records the tested commit and uses no production credentials. Actual promotion is a manual VM-console step following operator authorization. Use the ARM64 VM to verify the exact images and wheels again. If your GitHub plan or runner quota cannot execute ARM64, run equivalent candidate checks on a separate approved ARM64 runner before promotion. [GitHub hosted runners](https://docs.github.com/en/actions/reference/runners/github-hosted-runners) · [GitHub deployment protections](https://docs.github.com/en/actions/how-tos/deploy/configure-and-manage-deployments/manage-environments)

For a private repository, create a separate read-only GitHub deploy key on the **Ubuntu VM**, register its public half under the repository’s deploy keys, and verify GitHub’s SSH fingerprint before accepting the host. A public repository can be cloned over HTTPS without a repository credential.

```bash
mkdir -p ~/.ssh
chmod 700 ~/.ssh
test -f ~/.ssh/drishya_github.pub || ssh-keygen -t ed25519 -f ~/.ssh/drishya_github -C drishya-read-only
cat ~/.ssh/drishya_github.pub
read -rp 'GitHub SSH clone URL (git@github.com:OWNER/REPO.git): ' repo
GIT_SSH_COMMAND='ssh -i ~/.ssh/drishya_github -o IdentitiesOnly=yes' git clone "$repo" ~/drishya
cd ~/drishya
read -rp 'Commit SHA from successful production-candidate run: ' sha
git switch --detach "$sha"
git rev-parse HEAD
```

The second block assumes a fresh checkout. For later updates, fetch reviewed revisions from the approved origin and keep an existing deployment’s files and volumes. [GitHub read-only deploy keys](https://docs.github.com/en/authentication/connecting-to-github-with-ssh/managing-deploy-keys) · [GitHub SSH fingerprints](https://docs.github.com/en/authentication/keeping-your-account-and-data-secure/githubs-ssh-key-fingerprints)

## 6. Ubuntu VM · set production secrets and initialize a fresh database

Run from the reviewed repository root. The guards preserve existing secret files.

```bash
install -d -m 700 deploy/secrets/production
test -e deploy/secrets/production/database.env || install -m 600 deploy/database.env.example deploy/secrets/production/database.env
test -e deploy/secrets/production/api.env || install -m 600 deploy/production.api.env.example deploy/secrets/production/api.env
test -e deploy/secrets/production/migration.env || install -m 600 deploy/migration.env.example deploy/secrets/production/migration.env
sudo install -d -m 750 /etc/drishya
sudo test -e /etc/drishya/production.compose.env || sudo install -m 600 deploy/production.compose.env.example /etc/drishya/production.compose.env
sudoedit /etc/drishya/production.compose.env
nano deploy/secrets/production/database.env
nano deploy/secrets/production/migration.env
nano deploy/secrets/production/api.env
```

- Compose env. Set `DRISHYA_SITE_ADDRESS` to your bare DuckDNS hostname, `RELEASE_TAG` to the approved commit or recorded immutable build tag, `DRISHYA_OPERATOR_IP` to one trusted public IP, and `DRISHYA_EDGE_ACCESS=locked`. Keep `DRISHYA_ROBOTS=noindex, nofollow` during verification.
- Database env. Set three distinct strong passwords for bootstrap, migration and runtime. Generate values independently on the VM using `python3 -c 'import secrets; print(secrets.token_urlsafe(48))'` and put them directly in the protected files. The migration DSN uses the owner, the API DSN uses the app role. Set the same exact DuckDNS hostname in both app env files’ `ALLOWED_HOSTS`. Keep `FRONTEND_ORIGINS` blank for same-origin access. Give the API a long random `SECRET_KEY`, set `PUBLIC_REGISTRATION_ENABLED=false`, and list only the exact operator and approved test mailbox addresses in `PRODUCTION_PRELAUNCH_EMAILS`.
- Email and AI. Use a dedicated Gmail address, verified sending identity, and app password eligible under your Google account policy. Configure free-only model accounts and model/key pairs privately, with billing and top-ups disabled. In production an enabled OpenRouter model must end in `:free`. Review each provider’s terms and data controls before passing actual personal data, especially Gemini unpaid-tier restrictions and OpenRouter routing. Use synthetic evidence during verification. If Gmail port 587 or sender authentication fails, keep launch closed and select a free HTTPS mail transport. Gmail API with `gmail.send` is a potential fallback after OAuth setup and token-lifetime validation. [Gmail SMTP](https://developers.google.com/workspace/gmail/imap/imap-smtp) · [Gmail API scopes](https://developers.google.com/workspace/gmail/api/auth/scopes) · [Gemini terms](https://ai.google.dev/gemini-api/terms) · [Groq data controls](https://console.groq.com/docs/your-data) · [OpenRouter limits](https://openrouter.ai/docs/api_reference/limits)

```bash
dc() { sudo docker compose --env-file /etc/drishya/production.compose.env -f compose.yml -f compose.production.yml "$@"; }
dc config --quiet
dc build --pull api
dc build --pull web
dc up -d db
dc run --rm migrate
dc exec -T db sh -ec 'exec psql -v ON_ERROR_STOP=1 --username="$POSTGRES_USER" --dbname="$POSTGRES_DB"' <<'SQL'
\getenv runtime DRISHYA_DB_APP
REVOKE INSERT, UPDATE, DELETE ON platform_operators, alembic_version FROM :"runtime";
REVOKE UPDATE, DELETE ON platform_audit FROM :"runtime";
SQL
dc up -d --wait api web
dc ps
dc logs --tail=40 web
```

Avoid printing resolved Compose configuration or secret files. Postgres, private originals and certificates use separate persistent named volumes. The API and DB have no host port mappings. The public project uses `172.29.43.0/24` and trusts only the Caddy address for forwarded headers. Check host/subnet conflicts before deployment.

## 7. Locked production · operator smoke and platform role

**Windows on the approved source IP**

```powershell
curl.exe -fSs "https://$hostname/health/live"
curl.exe -fSs "https://$hostname/health/ready"
curl.exe -fSs "https://$hostname/api/platform/status"
curl.exe -I "http://$hostname/"
```

Check the certificate covers the hostname and HTTP redirects to HTTPS. From a different network, verify the public HTTPS response is a 503 launch notice with no app or API access. An HTTP response alone cannot verify either the certificate or the origin isolation.

**Ubuntu VM**

```bash
dc ps
dc logs --tail=50 api
dc exec -T api ls -ld /data/resumes
timeout 15 openssl s_client -starttls smtp -connect smtp.gmail.com:587 -servername smtp.gmail.com </dev/null
```

1. On the HTTPS site at the approved source IP, verify Gmail OTP sign-up and password recovery with the listed test mailbox, including inbox delivery and old-token revocation. Confirm a different email is refused. Check the secure context, then grant camera and microphone permissions explicitly for Nova Live, test both interview modes, and replay a browser-local test recording.
2. Create the operator via ordinary verified registration first. On Ubuntu run `dc run --rm migrate python -m app.manage_platform grant --email operator@example.org` with the actual verified address. Check ordinary users and institution admins cannot access platform operations, and cross-tenant endpoints refuse another institution’s data. Enable institution registration in the locked environment only if required to create synthetic practice institutions and confirm DNS/role behavior. Restore the chosen restriction before launch.
3. Upload a synthetic DOCX, open it as the owner, and check that another account and an unsigned request cannot download it. Save, edit, export and reopen a synthetic draft. Run `dc up -d --no-deps --force-recreate --wait api` and repeat the owner download to prove volume persistence. Verify registration remains closed to other addresses after replacement. Exercise each enabled free AI provider separately with synthetic inputs, then verify multi-provider fallback and configured cooldown behavior. Record latency and any quota or funding errors.
4. Verify public ports with the OCI rules and `dc ps`. Use the existing Docker database and API readiness checks. Compose rotates each service's local logs. Check readiness, recent request failures, disk usage, and backup age with the commands below. Set an operator alert and review schedule before launch. Keep one API worker while request limits are process-local. Use `MAINTENANCE_MODE=true` and recreate the API to pause new work during a planned update. Use the Caddy lock when the site itself should be restricted. The sample disables Coding Arena and institution registration as initial release choices. Release only features that pass the applicable checks.

```bash
dc ps
dc logs --since=1h --no-color api | grep -E '"status":(429|5[0-9][0-9])|delivery failed|request.failed'
df -h / /var/lib/docker
find "$HOME/drishya-backups" -maxdepth 2 -name SHA256SUMS -printf '%TY-%Tm-%Td %TH:%TM %p\n' | sort
```

## 8. Locked production · measure capacity on OCI

The initial profile uses one Uvicorn worker, 12 slots for synchronous FastAPI work, a four-connection SQLAlchemy pool with one overflow connection, and 20 PostgreSQL client slots. Caddy, the API, and PostgreSQL have memory caps of 256 MiB, 1.5 GiB and 1.5 GiB respectively. The one-off migration container is capped at 768 MiB. PostgreSQL retains autovacuum and uses single-process queries. Container CPU shares govern contention on the one core. Run builds sequentially and schedule migrations and encrypted backups in separate quiet windows. There is no separate background worker service. [Compose resource controls](https://docs.docker.com/reference/compose-file/services/) · [PostgreSQL memory settings](https://www.postgresql.org/docs/18/runtime-config-resource.html)

The API allows one AI provider operation at a time, including fallback, and two concurrent document uploads, imports or DOCX exports combined. Document requests at capacity return HTTP 503 with a short `Retry-After`. Browser print-to-PDF and local Nova recordings stay on the client. Existing file size, privacy, and request-rate checks still apply.

Confirm the VM shape with `nproc` and `free -h`. On **Ubuntu**, keep the edge locked and collect one idle sample file and a separate file for each active cohort. Start the sampler before participants begin. Use one name for each run and keep file permissions private.

```bash
umask 077
set -o pipefail
bash deploy/sample-production-resources.sh /etc/drishya/production.compose.env 12 | tee capacity-idle.txt
cohort_start="$(date -Is)"
bash deploy/sample-production-resources.sh /etc/drishya/production.compose.env 60 | tee capacity-4-active.txt
dc logs --since="$cohort_start" --timestamps --no-color --no-log-prefix api > capacity-4-active-api.log
```

From an approved client IP, use synthetic accounts and resumes. Test 1, 2, 4, 6 and 8 active sessions in steps of at least five minutes, with realistic pauses between actions. Repeat the largest passing cohort. Mix dashboard and draft navigation, save and export, and occasional uploads. Check backpressure separately with overlapping document requests. Run Nova turns and provider fallback in a separate pass, keeping combined requests from the same IP within the existing rate limit and tracking provider quotas separately. Idle signed-in sessions are a separate count.

Use browser timings and the API's `request.completed` log entries to record the sample count, p50 and p95 latency for ordinary requests, document operations and AI calls separately. Record 429s, 503s, other failures, maximum container memory, minimum host `MemAvailable`, host CPU and swap activity, peak PostgreSQL connections and any restarts or OOM kills. For initial acceptance, use p95 targets of 500 ms for ordinary API requests and 3 seconds for representative document operations, at least 1 GiB of host memory available, average host CPU below 70% during the cohort, and zero unplanned errors, health failures, restarts or swap churn. Report AI latency and quota/capacity rejections alongside the one-operation concurrency limit.

**Recommended concurrent user capacity is pending VM measurement.** Record the largest cohort that passes twice as the initial active-session recommendation for the tested mix. Document the workload and separate limits for simultaneous AI and document work. If a test exceeds a limit, stop growing the cohort and record the last passing one. Release approval requires a dated result in the deployment record.

## 9. Ubuntu and an independent recovery machine · encryption and rollback

On an **independent trusted recovery machine**, use `age-keygen -o drishya-recovery.agekey` to create an identity, and export only its public recipient with `age-keygen -y drishya-recovery.agekey > drishya-recipients.txt`. Keep the identity offline and upload only the recipient file to the VM. These tools are optional operator infrastructure, independent of the app. Choose an encrypted off-host destination you already control.

On **Ubuntu**, choose an existing protected directory, schedule a writer pause, and run the backup helper. The helper streams encrypted database and file archives and writes ciphertext checksums. Resume the API after backup. Do this in a restricted maintenance window and check recovery before public launch.

```bash
install -d -m 700 "$HOME/drishya-backups"
dc stop api
bash deploy/encrypted-production-backup.sh /etc/drishya/production.compose.env "$HOME/drishya-backups" "$HOME/drishya-recipients.txt"
dc up -d --wait api
```

Copy the encrypted bundle to the agreed off-host store over a trusted channel and verify `sha256sum -c SHA256SUMS` from the bundle directory. On the trusted recovery machine, inspect both decrypted streams with `age -d -i private.agekey database.dump.age | pg_restore --list` and `age -d -i private.agekey resumes.tar.gz.age | tar -tzf -`. Rehearse restore with a fresh isolated database and an empty uploads location. Apply PostgreSQL grants and check the Alembic revision, table counts and a private download before a deliberate cutover. Retain known-good image tags and tested backups independently. Avoid rollback to an older API against an ahead schema; readiness requires the expected head. Re-lock the Caddy edge and disable registration immediately if rollback is needed. [Production recovery guide](PRODUCTION.md#backups-and-recovery) · [age encryption](https://github.com/FiloSottile/age)

## 10. Final activation · operator decision required

Before asking to activate, record successful CI on the exact revision, actual ARM64 builds, restart and persistence results, HTTPS and network isolation, live SMTP and Nova verification, enabled-module browser checks, tenant and operator authorization, measured one-core capacity, an off-host restore drill, and your approval of the completed [privacy and terms drafts](LEGAL_DRAFTS.md). Resolve the operator, support contact, hosting and processing regions, retention, deletion, and public AI/data policy. A free provider’s availability by itself does not authorize processing real resumes.

**Only after your final approval**, blank `PRODUCTION_PRELAUNCH_EMAILS`, set `PUBLIC_REGISTRATION_ENABLED=true` in the production API env, and recreate the API. While the edge is still locked, check `/api/platform/status` reports `registration: open` and a fresh verified signup succeeds. Then set `DRISHYA_EDGE_ACCESS=public` in the Compose env, decide whether to retain no-indexing, and recreate the web service.

```bash
dc up -d --no-deps --force-recreate --wait api
# Verify open registration from the still-authorized operator IP before changing the edge.
dc up -d --no-deps --force-recreate web
```

Verify HTTPS and new registration from outside the operator’s network. If verification fails, return the edge to `locked`, turn public registration back off, and recreate both services. Keep previous images and persistent volumes intact.
