# Code signing

Releases are signed with Azure Artifact Signing (Trusted Signing), the same setup as the owner's other apps.

| Setting | Value |
| --- | --- |
| Endpoint | `https://eus.codesigning.azure.net` |
| Signing account | `networktoolkit-signing` |
| Certificate profile | `jpaull-codesign` |
| Sign tool | `sign` 0.9.1-beta.25278.1 (dotnet tool, installed per run) |
| Certificate subject | `CN=James Paull, O=James Paull, L=New Bedford, S=ma, C=US` |

## How it is wired
- The GitHub environment `release` holds the secrets `AZURE_CLIENT_ID`, `AZURE_TENANT_ID` and `AZURE_SUBSCRIPTION_ID`.
- The Entra app registration **github-codesign** has a federated credential for this repository's `release` environment, so `azure/login@v2` signs in with OIDC and no stored password.
- `.github/workflows/release.yml` signs `app/update-install.ps1` (the update helper that ships inside the app) if it changed since the latest release, then runs `npm run build:windows` with `CBB_SIGN=1`. electron-builder calls `scripts/sign-windows.cjs` for every executable it makes (the app, `elevate.exe` and the portable EXE); the script signs each one and stops the build unless `Get-AuthenticodeSignature` says `Valid`.
- A second step checks the portable EXE and the app inside it again, including the signer's subject, before anything is published. Local and CI builds stay unsigned because `CBB_SIGN` is not set.

## Never sign the same file twice

The owner's rule (2026-12-30): a file that is already signed and has not changed is never signed again. Every signature counts toward the account's monthly allowance, which all his apps share.

`scripts/reuse-signed.cjs` opens the latest published portable EXE before a release is built and takes the signed `app/update-install.ps1` out of it, and the signed `elevate.exe` that electron-builder adds to every build. A copy is used only when it is exactly the file at hand plus a `Valid`, timestamped signature from the expected signer. Only what changed is signed, so a normal release uses two signatures: the app and the portable EXE.

When a file has **not** changed since that release but its signed copy can't be used, the release stops before it signs anything. Find out why (line endings, the package's layout, the signer); don't work around it. To sign everything again on purpose, run the workflow by hand from `main` with **resign** ticked.

CI runs `node scripts/reuse-signed.cjs --check` against the published release. It uses no signature.

## Publishing
1. Bump `version` in `package.json` (and `package-lock.json`).
2. Add `docs/releases/v<version>.md`. Its first line must be `# Cable Buddy Builder <version>`, followed by short `- ` bullets; the first three become the update banner's summary.
3. Merge to `main`, wait for CI, then push the tag `v<version>` (or run **Actions > Release > Run workflow** from `main`).

The release reuses CI's passing result for the exact commit instead of re-running the tests, and never replaces a published release.

## What the app checks before installing an update
The release and manifest must come from this repository over HTTPS, the EXE's SHA-256 and size must match `update-manifest.json`, and the file must be a 64-bit Windows program with the right product name and version.
