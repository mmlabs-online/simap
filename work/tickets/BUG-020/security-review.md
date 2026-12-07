# BUG-020 — security review (security-ai-generated-code-auditor)

## Attempt 1

**Verdict: no blockers.** Read-only review; no commands run. Line 205 equals line 50 (comment included). No runtime change on GitHub-hosted; with the Mac chosen, the job runs on the production host, where `release` already holds stronger secrets.

- 🟢 Expression injection via `inputs.runner`: not possible — `type: choice` `[default, github, macbook]` (`release.yml:27-31`), used only in the job-level `runs-on`, which yields only `["self-hosted","macbook-runner"]` or `'ubuntu-latest'`; `run:` gets values only via `env:` and quotes them (`:219-226`).
- 🟢 Environment `release` protection unchanged (`:203-204`, `:207`): `needs: release` + `if: success()`; `release` guards (`:65-76`) reject refs other than `release/X.Y.Z`. The branch rule on the Environment is a repo setting (not verifiable from code); the repo-secret fallback (`:200`) has no branch limit and is safe only through the guard chain.
- 🟢 Credential handling (`:228-244`): `umask 077` before `mktemp`, trap deletes, secret passed via `-H @"$hdr"`, only HTTP status printed; job token read-only, `persist-credentials: false`.
- 🟡 Follow-up: temp files in `$TMPDIR`, not `$RUNNER_TEMP` (`:233`) — a SIGKILL skips the trap and leaves the bearer header on the Mac. Fix: `mktemp "$RUNNER_TEMP/rl-hdr.XXXXXX"`.
- 🟡 Follow-up: `MMLABS_RELEASE_CREDENTIAL` is in the env of `python3 .github/scripts/release_log.py` (no `-I`) and its `gh` subprocesses (`:220`, `:236`). Fix: `env -u MMLABS_RELEASE_CREDENTIAL python3 -I …`.
- 💭 Existing: actions pinned to tags, not SHAs (`:53`, `:100`, `:104`, `:125`, `:213`).

Follow-ups (outside BUG-020): (1) `$RUNNER_TEMP` for temp files; (2) `python3 -I`, credential out of Python's env, Python 3.9 compatibility of `release_log.py`; (3) Ming confirms the branch rule on Environment `release` and that `MMLABS_RELEASE_CREDENTIAL` is not also a repository secret; (4) optionally pin actions to SHAs.
