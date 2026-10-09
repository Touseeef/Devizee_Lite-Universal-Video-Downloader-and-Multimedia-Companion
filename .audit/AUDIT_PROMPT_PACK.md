# Devizee Audit Prompt Pack (v2)

**How to use:**
1. Run Phase 1 on High. Let it finish, read handoff, run app, commit. Close chat.
2. Run Phase 2 on Medium. Let it finish, read handoff, run app, commit. Close chat.
3. Run Phase 3 on High. Let it finish, read handoff, run app, commit. Close chat.
4. Run Phase 4 on High (first run for bug fixes, then Medium for UX text). Commit.
5. Run Phase 5 on Medium. Commit.
6. Run Phase 6 on Medium. Commit.
7. Run Phase 7 on Medium (Post-Audit UX). Commit.

---

## Phase 1: Map & Verify Claims (High)

Phase 1/7: map app & verify claims. Read .audit/AUDIT_PROTOCOL.md fully. This phase changes no source except trivial build fixes.

.audit/PROJECT_REPORT_V3.md is a list of claims, not truth.

Tasks:
1. Baseline: run `cargo check`, `cargo clippy`, `npm run build`, any existing tests. Record exact results in AUDIT_LOG.md under "Baseline".
2. Create .audit/FEATURE_MAP.md from actual code. One row per feature: ID (F01...), feature, user-visible behavior, owning files/functions (Rust commands, TS components, extension scripts), links (Tauri command names, events, HTTP routes, message names, storage keys), empty regression column. Cover at least: dashboard stream receiver/analyzer, range trimmer, subtitle harvester, scheduler, download queue & states, bulk/selection actions, batch URL importer, playlist explorer, expired-token refresh, multimedia hub & 8-band EQ, theatre mode, waveform, settings, 4 themes, announcements drawer, yt-dlp updater, Job Object isolation, extension pill, sniffer, batch collector, now-playing radar, fullscreen auto-hide, loopback server, token handshake, devizee:// protocol, pre-flight check & browser fallback.
2b. Create `.audit/FEATURE_CHECKLIST.md`. This is a simple binary checklist. Extract every single feature ID and name from `FEATURE_MAP.md` and format it exactly like this:
- [ ] F01: Dashboard stream receiver
- [ ] F02: Range trimmer
- [ ] F03: Subtitle harvester
(Continue for all features). Do not guess. Only list what is actually in the code. Leave all boxes unchecked for now.
3. Create .audit/CLAIMS.md. Go through every claim in report (all sections, Lite/Pro table, test matrix). One row each: claim, status (VERIFIED/PARTIAL/WRONG/NOT IMPLEMENTED), evidence (file:line, command output). Scrutinize: "zero external network calls", "zero telemetry", 1,000+ sites, exact yt-dlp format string & `-S` flags, FFmpeg merger flags (aac 192k, faststart), 10 MB pre-flight rule, token handshake, 4-hour announcement cache, Job Object, features listed as Lite but missing in code, code features not in report.
4. Create .audit/NETWORK.md: every outbound request (fetch, reqwest, yt-dlp, updater, announcements, remote images/thumbnails, fonts, CDN scripts, iframes/embeds). For each: destination, purpose, data sent, user-triggered?
5. Dead code detection only: run/emulate cargo-machete or cargo-udeps, knip or ts-prune, eslint no-unused, search unreferenced Tauri commands, unused components, CSS, assets, extension functions/permissions, duplicated logic, stale files. Write candidates to AUDIT_LOG.md under "Removal candidates". Delete nothing.
6. Consistency check: list every value two parts must agree on (port 45454, token header/storage names, message/event names, route paths, localStorage keys, protocol scheme) and confirm each side matches. List docs vs code disagreements, half-finished features.

FINAL STEP: Open `.audit/FEATURE_CHECKLIST.md`. Go through every single item. If you verified it still works, mark it `- [X]`. If you broke it or removed it, mark it `- [!]`. If you didn't touch it, leave it `- [ ]`. If there is even ONE `[!]`, you must stop the phase immediately, write a detailed explanation in AUDIT_LOG.md under "CRITICAL REGRESSION", and do not proceed further. Do not fix it silently.

Write Phase 1 handoff (≤10 lines): counts of verified/partial/wrong claims, top risks, biggest removal candidates. Then stop.

---

## Phase 2: Clean Codebase (Medium)

Phase 2/7: clean codebase. Read .audit/AUDIT_PROTOCOL.md, FEATURE_MAP.md, CLAIMS.md, Phase 1 handoff. Follow protocol.

Tasks:
1. Work through "Removal candidates" in batches of 5–10. Re-search references before each deletion. Delete, run builds, tick FEATURE_MAP regression, commit. Anything touching a user-visible feature → PROPOSED REMOVALS, wait for user.
2. Fix WRONG/PARTIAL claims where code is at fault and fix is small. Where claim is wrong, write corrected wording in AUDIT_LOG.md under "Wording fixes" for README (privacy claims use NETWORK.md truth; author wants "no tracking" style, not "zero external network calls").
3. Remove duplication. Merge duplicate helpers. Put shared constants (port, token/header names, message/event names, storage keys) in one module per language, both sides use them.
4. Consistency: run rustfmt, fix clippy (`-D warnings` where practical; each remaining allow gets one-line reason), run eslint/prettier, enable TS strict, remove `any` where practical. Remove unused deps from Cargo.toml/package.json, unused permissions from extension manifest.
5. Apply style rules: remove narrating comments, banners, emoji, debug prints, commented-out code, stale TODOs (fix or log).
6. Remove dev-only leftovers: hardcoded local paths, test URLs, scratch scripts, unused assets, committed build output, .env files, large files not belonging.

After each batch: build checks, update FEATURE_MAP regression column. 

FINAL STEP: Open `.audit/FEATURE_CHECKLIST.md`. Go through every single item. If you verified it still works, mark it `- [X]`. If you broke it or removed it, mark it `- [!]`. If you didn't touch it, leave it `- [ ]`. If there is even ONE `[!]`, you must stop the phase immediately, write a detailed explanation in AUDIT_LOG.md under "CRITICAL REGRESSION", and do not proceed further. Do not fix it silently.

Handoff (≤10 lines): removed, needs user, build status. Stop.

---

## Phase 3: Security & Privacy (High)

Phase 3/7: security & privacy. Read .audit/AUDIT_PROTOCOL.md, FEATURE_MAP.md, CLAIMS.md, NETWORK.md, Phase 2 handoff. Fix Critical/High findings here, log before/after.

A. Loopback server (127.0.0.1:45454) & extension link:
- Binds 127.0.0.1 only, never 0.0.0.0.
- Auth token per install, secure random, not hardcoded/shared, constant-time compare.
- Every route (incl. /status) requires token or reveals nothing sensitive.
- Origin & Host checked (DNS rebinding protection). CORS not wildcard. Only extension origin accepted where possible.
- Body size limit, strict JSON validation, rate limiting/sane queue limits.
- Port in use: clear handling, no crash.
- devizee:// handler validates input, never starts download/writes file without normal checks. Deep links from web pages must not silently start downloads.

B. Input handling & process execution:
- Only http/https URLs. Reject file://, javascript:, data:, local network targets where sensible.
- yt-dlp/FFmpeg started with argument array, never shell string. URLs after "--". No user-controlled --exec, --postprocessor-args, output template pieces.
- Filenames from remote titles sanitized: path separators, "..", reserved Windows names (CON, NUL, COM1...), trailing dots/spaces, length limits.
- Output paths cannot escape chosen download folder.
- Batch .txt importer & playlist explorer handle huge/malformed input without hanging.

C. Untrusted content:
- React: no dangerouslySetInnerHTML with remote strings. Extension: no innerHTML with page titles/URLs; use textContent. Widgets must not run page-controlled code in page context.
- Extension widgets isolated from host page CSS/scripts (shadow DOM or equivalent).

D. Tauri config:
- Strict CSP, no unsafe-eval, no remote scripts. Capabilities/permissions minimum needed. fs, shell, asset-protocol scopes narrow. Devtools disabled in release.
- No remote domains with IPC access.

E. Extension permissions: list every permission & host permission, what needs it, remove/narrow unused. Confirm no reading/storing browsing history, page contents, form data beyond feature needs.

F. Updater & bundled binaries: yt-dlp updater uses HTTPS from official source, verifies published checksum before replacing, atomic replace. Record bundled yt-dlp & FFmpeg versions, source, license.

G. Secrets & supply chain: scan repo & git history for secrets (gitleaks/trufflehog if installable, else patterns). Run cargo audit, cargo deny if available, npm audit. Lockfiles committed. List vulnerable deps, fix or justify.

H. Privacy truth table: using NETWORK.md, produce .audit/PRIVACY_FACTS.md: each outbound connection, what sent, user-initiated? Check embedded YouTube players/remote thumbnails contacting third parties, what stored beyond local SQLite/localStorage, what stored locally (URLs in history, file paths), can user clear it? Propose accurate public wording. If announcements/update checks cannot be turned off, add to ASK-USER as small privacy setting proposal; do not build unasked.

I. Logging: logs local, no tokens/cookies/query strings/user paths at default level.

FINAL STEP: Open `.audit/FEATURE_CHECKLIST.md`. Go through every single item. If you verified it still works, mark it `- [X]`. If you broke it or removed it, mark it `- [!]`. If you didn't touch it, leave it `- [ ]`. If there is even ONE `[!]`, you must stop the phase immediately, write a detailed explanation in AUDIT_LOG.md under "CRITICAL REGRESSION", and do not proceed further. Do not fix it silently.

Handoff (≤10 lines): critical/high fixed, items open, MANUAL-REQUIRED (e.g., loopback attacks from real web page). Stop.

---

## Phase 4: Crash Prevention, Error Handling & UX (High then Medium)

Phase 4/7: reliability, error handling, UX. Read .audit/AUDIT_PROTOCOL.md, FEATURE_MAP.md, latest handoffs. Follow protocol.

Goal: users never see developer errors; developers get detail in local logs.

1. Error model: three tiers:
   - Recoverable: silent retry/fallback, log only (browser fallback when desktop closed, expired CDN tokens, temporary network drops).
   - User-fixable: short plain message ("Not enough disk space in D:\Downloads", "This video needs a login", "Update extraction engine in Settings").
   - Unexpected/critical: friendly dialog ("Something went wrong") with Copy diagnostics button and link to report, reuse existing Reddit links in Settings. Diagnostics: app version, Windows version, error code, short redacted message. No URLs with query strings, no cookies/tokens, no user path segments (replace username).

2. Rust side: find every unwrap, expect, indexing that can panic, unchecked `as` on runtime paths. Replace with typed errors (thiserror or small enum) returned to frontend as stable error codes. Add panic hook: log locally, show critical dialog. Check mutex poisoning, thread panics, cancelled tasks, SQLite open/migration failures (schema versioning, recovery/backup if corrupt), map yt-dlp stderr to friendly categories.

3. Frontend: add React error boundaries (app-level, per-tab) with critical dialog fallback. Handle every failed Tauri call: no unhandled promise rejections, no raw error text. Every async action has loading/success/failure/empty states. Destructive actions (Delete Files from Disk, Cancel All) ask confirmation.

4. Extension: wrap content-script/background so errors never break host page. Failures show quiet toast, not console spam. Handle desktop app closed, changed token, port conflict, browser restarted.

5. Edge cases (check code, fix missing): disk full, folder deleted/read-only, path >260 chars, non-ASCII/spaced Windows usernames, invalid/reserved filenames, duplicate filenames, very long titles, partial/.part files after crash/force-close, app closed/PC sleeping mid-download, network switch/VPN change, proxy, huge queues, many parallel tasks, unsupported/DRM URLs, private/deleted/age-restricted videos, live streams, playlists with removed items, FFmpeg/yt-dlp missing/quarantined, first run no internet, empty states.
   **Add specifically:**
   - **Fix `.part` file bug**: when a download fails and user changes output path, old `.part` file must be moved to new path for resumption or deleted. On successful completion, **all** `.part` files explicitly cleaned up regardless of path changes. Search Rust codebase for `.part`, `temp`, `output_path` to understand current handling; log findings in AUDIT_LOG.md before changing code.
   - **Remove redundant "Activity Status" card** on Dashboard. Verify zero references in React code. Ensure "booting image" handles empty state.
   - **Subtitles default OFF**: change default setting to OFF. Verify persists in SQLite, doesn't break subtitle harvester.
   - **Filename sanitization improvement**: strip garbage strings like `Ashke_Music_Video_Karan_Aujla_Mxrci_Aujla_Szn_1 [Pd1yGW-g2T8]` → clean, readable `Ashke - Karan Aujla.mp4`. Handle reserved Windows names, length limits.

6. First-run & basics: sensible default download folder, short first-run state, keyboard navigation/focus order, contrast in all 4 themes, minimum window size, tooltips on icon-only buttons, consistent wording, clean shutdown (no leftover processes).

Log all in AUDIT_LOG.md. Anything needing real hardware/browser → MANUAL-REQUIRED. 

FINAL STEP: Open `.audit/FEATURE_CHECKLIST.md`. Go through every single item. If you verified it still works, mark it `- [X]`. If you broke it or removed it, mark it `- [!]`. If you didn't touch it, leave it `- [ ]`. If there is even ONE `[!]`, you must stop the phase immediately, write a detailed explanation in AUDIT_LOG.md under "CRITICAL REGRESSION", and do not proceed further. Do not fix it silently.

Handoff (≤10 lines). Stop.

---

## Phase 5: Tests & Manual Test Plan (Medium)

Phase 5/7: tests. Read .audit/AUDIT_PROTOCOL.md, FEATURE_MAP.md, CLAIMS.md, latest handoffs. Follow protocol. Do not lock in buggy behavior. If test exposes bug, log and fix if small.

Part A: automated tests (run & report):
1. Rust (cargo test): yt-dlp format/sort arg builder (H.264/AAC priority, MP4 vs audio-only, resolution caps), FFmpeg merger args, filename sanitizer (reserved names, long names, unicode, separators), URL validator, download queue state transitions (queued, running, paused, failed, done, cancel, refresh URL), scheduler time logic, SQLite layer on temp DB (create, migrate, reopen, corrupt recovery), error-to-user-message mapping, announcements cache expiry.
   **Add**: test for failed download with changed output path: assert old `.part` cleaned up, new path used for retry. Test that `.part` files are removed on success regardless of path.
2. Loopback server integration tests on ephemeral port: valid token accepted; missing/wrong token rejected; bad Origin/Host rejected; oversize body rejected; malformed JSON rejected; bad URL scheme rejected; /status reveals nothing sensitive.
3. Frontend (vitest): pure helpers, error boundary fallback, queue toolbar logic (bulk vs selection), format/duration helpers.
4. Extension (node test runner or vitest): title extraction, URL filtering, batch deduplication, storage position clamping, behavior when desktop app unreachable.
5. Run everything. Record in AUDIT_LOG.md: number tests, passes, failures, skipped & why. Show real command output summary. Add short test section to contributor docs.

Part B: manual test plan for author. Create docs/MANUAL_TEST_PLAN.md. Format: table per section, columns ID, preconditions, steps, expected result, Pass/Fail checkbox, notes. Mark auto-covered as [AUTO: test name]; rest [MANUAL]. Sections:
1. Smoke test: 15 tests, ~10 minutes, repeat every release candidate.
2. Install, first run, update, uninstall, reinstall; clean Windows install (Sandbox/VM) no dev tools. Windows 11 25H2 & 26H2.
3. Every feature on FEATURE_MAP, one block per feature, including edge cases.
4. Extension per browser: Chrome, Brave, Edge, Opera, Opera GX (drag-near-top-edge fix), Vivaldi, Firefox. Pill, sniffer, batch collector, fullscreen auto-hide, pre-flight fallback with desktop app closed.
5. Editor import: downloaded MP4s open in Premiere Pro & DaVinci Resolve with audio, scrub instantly.
6. Error handling: pull network mid-download, fill disk, delete FFmpeg, kill yt-dlp, corrupt database, paste garbage URLs, close app mid-download. Confirm friendly messages, never stack traces.
7. Security smoke tests: request loopback server without token (expect rejection); fetch from normal web page's dev console to localhost:45454 (expect fail); try devizee:// link from web page.
8. Privacy check: run app with network monitor (Resource Monitor/Wireshark) idle & using each feature, compare connections to PRIVACY_FACTS.md.
9. Performance: idle RAM/CPU, 20 parallel downloads, 3-hour video trim, 500-link batch import.

FINAL STEP: Open `.audit/FEATURE_CHECKLIST.md`. Go through every single item. If you verified it still works, mark it `- [X]`. If you broke it or removed it, mark it `- [!]`. If you didn't touch it, leave it `- [ ]`. If there is even ONE `[!]`, you must stop the phase immediately, write a detailed explanation in AUDIT_LOG.md under "CRITICAL REGRESSION", and do not proceed further. Do not fix it silently.

Handoff (≤10 lines). Stop.

---

## Phase 6: Release Preparation & Final Regression (Medium)

Phase 6/7: release prep. Read .audit/AUDIT_PROTOCOL.md, FEATURE_MAP.md, CLAIMS.md, PRIVACY_FACTS.md, all handoffs. Follow protocol. Last phase: no new features.

1. Versions: make consistent across package.json, Cargo.toml, tauri.conf.json, extension manifest. Recommend whether first public release should be beta (reason in AUDIT_LOG.md).
2. Licensing: add LICENSE (Apache-2.0 unless user chose otherwise). Create THIRD_PARTY_NOTICES.md for Rust crates, npm packages, yt-dlp, FFmpeg (use cargo-about or license-checker). Record which FFmpeg build bundled, source, LGPL or GPL, link to source. Flag license conflicts.
3. Documentation (plain human voice, no buzzwords/emoji):
   - README.md: what Devizee is in 2 sentences, screenshots placeholder, install (Windows 11 only; Linux/macOS planned), loading extension unpacked, using it, build from source, known limitations, honest privacy summary from PRIVACY_FACTS.md, short responsible-use note (users responsible for downloads, site terms, copyright; Devizee does not bypass DRM).
   - PRIVACY.md (short), SECURITY.md (how to report vulnerability privately, e.g., GitHub private vulnerability reporting), CONTRIBUTING.md (build, test, code style, how to run audit tests), CHANGELOG.md (Keep a Changelog), issue templates for bug reports (ask for diagnostics from Copy diagnostics button) and feature requests.
4. Repo hygiene: no secrets, no personal paths, no build output, no unused files. .gitignore complete. Layout sensible for desktop app & extension.
5. Build: run production build (`npm run tauri build`). Record installer type, size, output path. Create SHA256SUMS for release files. Confirm devtools off, no debug logging in release. Check bundled yt-dlp & FFmpeg inside installer, versions match THIRD_PARTY_NOTICES.md.
6. Release notes draft: highlights, known issues (from log), what's not included yet.
7. Final regression: go through FEATURE_MAP.md row by row. Run all builds & tests. Update regression column with evidence or MANUAL-REQUIRED.
8. Create .audit/RELEASE_READINESS.md: go/no-go table (builds, tests, security findings open, privacy wording, license, docs, installer, MANUAL tests pending) and list things only author can do: run MANUAL_TEST_PLAN.md, test on clean Windows install, decide code signing, publish GitHub release.

FINAL STEP: Open `.audit/FEATURE_CHECKLIST.md`. Go through every single item. If you verified it still works, mark it `- [X]`. If you broke it or removed it, mark it `- [!]`. If you didn't touch it, leave it `- [ ]`. If there is even ONE `[!]`, you must stop the phase immediately, write a detailed explanation in AUDIT_LOG.md under "CRITICAL REGRESSION", and do not proceed further. Do not fix it silently.

Summary of release state. Stop.

---

## Phase 7: Post-Audit UX Updates (Medium)

Phase 7: UX updates (post-audit). Read .audit/AUDIT_PROTOCOL.md and FEATURE_MAP.md first. No new features beyond the three specified. Do not re-audit earlier phases.

1. Range Trimmer overhaul: replace text inputs with sliders and editable timestamp fields (arrows up/down, proper timestamp format, colons). Clicking timestamp allows editing with arrows. Ensure no regressions in underlying trim logic. Update FEATURE_MAP regression.
2. Theatre Mode onboarding: do not make it default. Add automatic tooltips/guide for first-time users on how to navigate and exit. Option to skip. Use existing UI patterns.
3. Dashboard default location option: add selector for default download location in Dashboard hero section. Persist in SQLite. Ensure it integrates with existing settings.

FINAL STEP: Open `.audit/FEATURE_CHECKLIST.md`. Go through every single item. If you verified it still works, mark it `- [X]`. If you broke it or removed it, mark it `- [!]`. If you didn't touch it, leave it `- [ ]`. If there is even ONE `[!]`, you must stop the phase immediately, write a detailed explanation in AUDIT_LOG.md under "CRITICAL REGRESSION", and do not proceed further. Do not fix it silently.

After each change: run builds, tick FEATURE_MAP, commit. Handoff (≤5 lines). Stop.