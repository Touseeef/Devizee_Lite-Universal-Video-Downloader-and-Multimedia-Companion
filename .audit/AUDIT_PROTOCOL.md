# Devizee Audit Protocol (v2)

**Scope**: Desktop app (Tauri v2, Rust, React 19, TS) + browser extension (MV3). Windows 11 only for now. No new features. Only verify, fix, remove dead code, harden, test, document.

**Context rules**:
- Work in small batches (one module/file group).
- Write findings to `.audit/AUDIT_LOG.md` immediately.
- Before any change/deletion, search all usages across Rust, TS, extension. Check both sides of string links (Tauri commands, events, HTTP routes, message names, storage keys, port).
- After each batch: run `cargo check`, `npm run build`, extension syntax check. Tick regression column in `FEATURE_MAP.md`. Commit.

**Feature safety**:
- `FEATURE_MAP.md` is ground truth. Every mapped feature must still work.
- `FEATURE_CHECKLIST.md` is the final gate. At the end of every phase, you MUST update this checklist. Mark each feature as `[X] WORKING`, `[!] BROKEN`, or `[?] UNTESTED`. If any feature is marked `[!] BROKEN` or is missing from the checklist, you must STOP immediately, log the issue in AUDIT_LOG.md, and ask the user for permission to proceed. Do not fix it silently.
- Never delete a user-visible feature. If broken beyond repair, log to `PROPOSED REMOVALS` and stop.
- Dead code removal requires evidence: zero references (list searches), build passes, no mapped feature affected. Log as `REMOVED: <what> | <why> | <evidence>`.
- Do not rewrite working code without logged reason (bug, security, crash, duplication, dead code).

**Evidence rule**:
- VERIFIED: code location + command output/passing test.
- PARTIAL / NOT IMPLEMENTED / WRONG: state what's missing.
- MANUAL-REQUIRED: runtime/GUI behavior you cannot check. Goes to manual test plan.
- Never mark runtime behavior VERIFIED from reading code alone. Never invent output.

**One pass only**: Each item ends DONE, WONTFIX (reason), or ASK-USER. No re-auditing earlier phases.

**Severity**: Critical (data loss, remote exploit, false privacy claim), High, Medium, Low. Fix Critical/High in the phase found. Medium/Low: fix if cheap, else list under "Known issues".

**Code style**:
- Comments only explain why. Remove narrating comments, banners, emoji, debug prints, commented-out code, stale TODOs.
- Rust: small modules, typed errors, `Result` not `unwrap` on runtime paths.
- TS: strict types, no `any`, no dead props.
- User text: short, plain, specific. No marketing words ("ultimate", "seamless", "robust", "studio-grade").
- Commit messages: lowercase, imperative, short.

**Never**: No telemetry/analytics. No secrets/tokens/personal paths. No full URLs with query strings/cookies/tokens/user paths in logs.

**Files maintained (in `.audit/`)**:
- `FEATURE_MAP.md`: features, owning files, links, regression column.
- `FEATURE_CHECKLIST.md`: binary checklist of every feature.
- `AUDIT_LOG.md`: per phase: Done, Removed, Fixed, Proposed removals, Ask-user, Manual-required, Known issues, Handoff (≤10 lines).
- `CLAIMS.md`, `NETWORK.md`, `PRIVACY_FACTS.md`, `RELEASE_READINESS.md` (created in relevant phases).