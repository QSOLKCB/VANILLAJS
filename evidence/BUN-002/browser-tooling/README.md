# Bounded development-tool provisioning

The exact admitted dependency closure is `playwright@1.64.0` plus `playwright-core@1.64.0` (175 files). The optional film profile additionally includes `@napi-rs/canvas@0.1.100` and its sole admitted Linux x64 glibc binary package (188 files total). No package resolver, npm execution, lifecycle script, browser launch or production dependency is introduced by the installer.

`scripts/browser-tooling-pins.json` records official registry tarball URLs, exact compressed byte counts, SHA-512 integrity, SHA-256, full file inventories, original executable bits, upstream revisions, dependencies and licenses. Registry JSON responses are preserved here. Playwright/core retain their Apache-2.0 LICENSE, NOTICE and ThirdPartyNotices.txt. Canvas retains its MIT LICENSE; the platform package declares MIT but supplies no separate license file, so the companion canvas license remains present. Other optional native platforms are explicitly outside this Linux x64 glibc domain.

The Python standard-library installer rejects unknown package/version/profile/URL/dependency selections, redirecting downloads, hash/size mismatches, unsafe tar paths, duplicate files, links/devices, excessive compressed or expanded resources, altered metadata, incomplete inventories and symlinked or in-checkout destinations. It validates all files before atomically admitting the new node_modules directory. Existing installations are verified rather than overwritten. Existing browser binaries and global tools are preserved.

```sh
python3 scripts/browser-tooling.py --root "$RUNNER_TEMP/flight-browser"
python3 scripts/browser-tooling.py --root "$RUNNER_TEMP/flight-browser" --verify
python3 scripts/browser-tooling.py --root "$RUNNER_TEMP/dreamline-tools" --with-canvas
```

An optional `--archives DIRECTORY` reads only the manifest's exact named tarballs for offline provisioning. Browser retrieval remains a separate explicit bounded Playwright command under Bun:

```sh
bun "$RUNNER_TEMP/flight-browser/node_modules/playwright/cli.js" install --only-shell chromium
```

The actual browser download and launch are **NOT RUN** by this record. The Bun CLI's `--dry-run` was executed and resolved Chromium headless shell revision1248/version156.0.8078.4 plus Playwright's FFmpeg revision1013. Those are development-tool downloads, not application runtime requests.

Twelve Python regression tests passed (`unit.log`), including rollback, malformed archives, cache mutations, dependency expansion, path/redirect rejection and resource bounds. Real original registry archives were installed and reverified in isolated temporary roots. PATH contained only Bun and Python; Node/npm were absent. Bun1.4.5 revisiona7733435cf40429e3b35c36072769df2052b80f1 imported Playwright without launching it. The optional native canvas addon produced the expected 4×4 red CPU bitmap, SHA-256 `fec0f57de0b19bc7dacb5b0fc3de7b56fc68dfdbeeebc8f9f4c506bf6e821c77`. This small compatibility observation is not a new Dreamline film or browser acceptance result.

`browser-*.log`, `film-*.log`, `playwright-bun-dry-run.log` and `isolated-environment.json` retain those observations. Large third-party tarballs and installed dependencies stay outside the repository and public offline package.
