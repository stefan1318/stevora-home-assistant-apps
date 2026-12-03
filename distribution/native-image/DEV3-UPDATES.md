# Local OS updates on x86-64 Dev3

The image builder exports the boot-tested VM disk and a corresponding RAUC bundle. The RAUC file in CI is input for a publisher, signed with the upstream build's temporary development key. Keep the long-lived release signing key offline. Before release, verify the source commit and artifact hash, then re-sign the bundle on the signing machine:

    rauc --no-verify --cert=publisher.pem --key=publisher.key resign INPUT.raucb stevora-os-update.raucb
    rauc --keyring=publisher.pem info stevora-os-update.raucb

The --no-verify flag in the offline re-signing step is for the incoming temporary CI signature. Installation always verifies the release signature. Use a dedicated long-lived self-signed RAUC publisher certificate. Record its SHA-256 fingerprint separately. This certificate is independent of each home's mobile TLS CA.

On the Dev3 host console, enroll the public release certificate once:

    stevoractl-enroll-publisher /path/to/publisher.pem EXPECTED_SHA256_FINGERPRINT

Create a backup, open STEVORA Update Center as administrator, select the publisher-signed .raucb and approve. RAUC installs the compatible update to the inactive slot. Restart after the UI reports reboot_required. The data partition and signing trust persist. The bundled STEVORA component loads from the active OS slot. Dev2 lacks this upload interface. Interrupted uploads can be retried. After a power loss during installation check RAUC slot status before retrying. Full two-version upgrade and rollback require VM acceptance.

## Mobile TLS

Download STEVORA CA (.cer) on the trusted local network. Compare its SHA-256 fingerprint with the gateway boot log using a separately trusted console. Install as a trusted root. On iOS enable full trust under Settings > General > About > Certificate Trust Settings. On Android user CA support depends on the client. Use a DNS name or IP included in the server certificate. Each installation has its own CA; the download contains only its public certificate.

## Integration and app access

The native wizard uses Core config and options flows. It handles Tuya's local QR selector, menu choices, common scalar and select fields, external provider links and progress. Complex selectors accept their Core JSON value. Optional integrations and apps must be available to the connected Core/Supervisor. Open uses the app's authenticated Ingress session. Apps without an Ingress web UI require their own supported client.

## GitHub releases on feed-enabled images

Configure the protected GitHub environment `stevora-os-release` once. Set
`STEVORA_RAUC_CERT_PEM` and `STEVORA_RAUC_KEY_PEM` to the matching publisher
certificate and private key as multiline secrets. Restrict publishing to trusted
release tags and protect tag creation. Release-tag builds embed the public certificate in the installation images and
initialize persistent trust before RAUC starts. The same certificate is used
to sign the bundles. Existing publisher enrollment takes precedence. Images
built outside the release workflow can use the console enrollment above.

Push a tag such as `stevora-os-v1.2.3` at the intended release commit. The
release workflow builds the Pi 4, UTM and OVA targets, re-signs their RAUC
bundles on a separate runner, verifies all three and creates a GitHub Release.
Use a fresh, increasing version for each release. The release job creates
the release itself.

The gateway checks public GitHub Releases at startup and every 30 minutes.
It caches a newer stable bundle for its own board after checking its signature.
An administrator opens Update Center, approves installation and restarts to
activate the new slot. The manual upload remains available. Existing Dev4
systems need one initial upgrade to a build containing the release client.


Official publishing is triggered manually by a repository administrator against a
`stevora-os-vMAJOR.MINOR.PATCH` tag after release acceptance. Creating the tag
does not start publisher signing. Update Center installation requests require
the explicit approval header emitted after the administrator confirms in the UI.

An official image only accepts newer releases staged from the official feed.
Unversioned uploads remain available on Dev4 enrollment builds. In the lab,
enroll and boot the initial official version before testing rejection of a
previous version and bootloader rollback to the known-good slot.

## Update Center 2.0

Dev4 development starts from the accepted LAB baseline `1.1.1` on UTM and
Raspberry Pi 4. The installed STEVORA version and channel come from
`/usr/share/stevora-os/release-feed` in the booted slot. A staged release
cannot change that display. An unversioned image displays an unknown version.

The administrator can trigger a release check immediately. Automatic checks
run every 30 minutes. The last successful check records when a valid feed
response was obtained. It may be followed by a separate download or signature
error. Transfer progress reports the bytes written for the current download.
The gateway verifies checksum, publisher signature and RAUC compatible
hardware before making an update available. It checks the signature and
hardware again on the install path. Installation still requires an explicit
administrator approval.

The data partition retains a rolling history of 30 observed boots and update
outcomes. A restart into the previous version after an interrupted or
unsuccessful activation is recorded as such. History starts when a version
with Update Center 2.0 first boots. It cannot reconstruct earlier installs.

CI tests interrupted and rejected downloads, insufficient cache space and
wrong hardware metadata. It signs and verifies synthetic bundles with real
RAUC and rejects a signer outside the trusted keyring. Go tests simulate
power loss, first boot of the new slot and fallback to the previous slot by
reopening the persisted journal with different boot IDs. A power cut against
a running guest or physical Pi remains VM/hardware acceptance.


## Reverse proxy and Update Center Origin validation

Update Center reads (GET) may work while administrative POST actions (Check now,
approve install, upload) return `400 Invalid origin` if a public HTTPS proxy
connects to the local STEVORA gateway using HTTP. The gateway deliberately
requires the browser's `Origin` to equal the externally visible scheme and
`Host`, and does not trust arbitrary forwarded headers.

For a TLS-terminating reverse proxy:

1. Forward the original client `Host` header unchanged, including any public
   port, and overwrite `X-Forwarded-Proto` with the actual public protocol.
   Nginx example (inside the HTTPS location that proxies to the gateway):

   ```nginx
   proxy_set_header Host $http_host;
   proxy_set_header X-Forwarded-Proto $scheme;
   ```

2. On the STEVORA host, set `STEVORA_TRUSTED_PROXIES` in the persistent
   `/mnt/data/stevora/gateway.env` environment file to **only the actual
   source IP address or CIDR of that proxy** (example:
   `STEVORA_TRUSTED_PROXIES=192.0.2.10/32`). A local proxy can use
   `127.0.0.1` if the gateway really receives its connection over loopback.
   Never use `0.0.0.0/0`; don't trust the router or arbitrary internet
   clients. Restart `stevora-native-web.service` after editing.

3. Test by opening Update Center through its public HTTPS URL and selecting
   **Check now**. A 400 Invalid origin indicates the visible scheme/host still
   does not match the trusted forwarded scheme and preserved Host. Inspect the
   request's `Origin`, `Host`, `X-Forwarded-Proto` and gateway peer IP
   locally, without logging or sharing bearer tokens.

With no `STEVORA_TRUSTED_PROXIES` configured, the gateway ignores all
forwarded protocol headers. Local HTTP and directly terminated HTTPS continue
to be validated using the actual transport, and cross-origin requests still
fail. Do not expose unauthenticated HTTP on the public internet as a workaround;
use authenticated HTTPS and preserve administrator approvals, RAUC signature
verification and rollback checks.
