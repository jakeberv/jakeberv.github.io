# Workflows spec template

Use this template to plan any `.github/workflows/*` changes before implementation.

## File extension convention

- GitHub Actions supports both `.yaml` and `.yml`.
- Preferred extension for new workflow files: `.yaml`.
- Existing workflow files may keep their current extension (for example `.yml`) to avoid unnecessary churn.

## Safety rule (required)

Workflow files may only be modified when explicitly requested by the user.

## 1) Workflow overview

- Workflow name:
- Objective:
- Why change is needed:
- In-scope workflow files:
- Out-of-scope workflow files:

## 2) Trigger and execution model

- Trigger type:
  - `push`
  - `pull_request`
  - `schedule`
  - `workflow_dispatch`
  - `workflow_run`
- Branch filters:
- Path filters:
- Concurrency policy:

## 3) Permissions and security

- Required `permissions` block:
- Secrets used:
- Token scopes required:
- Third-party actions pinned by version/SHA:

## 4) Dependencies and environment

- Runtime version(s) (Ruby/Python/Node):
- External dependencies to install:
- Caching strategy:
- Matrix strategy (if any):

## 5) Inputs and outputs

- Input files/data:
- Generated outputs/artifacts:
- Repo-tracked files expected to change (if any):
- Log/report output location:

## 6) Failure and rollback behavior

- Retry strategy:
- Failure conditions:
- Alerts/visibility:
- Rollback plan:

## 7) Compatibility constraints

- Must not break existing deploy behavior:
- Must remain compatible with current branch workflow:
- Backward compatibility requirements:

## 8) Acceptance criteria

- Trigger behaves as expected.
- Permissions are minimal and sufficient.
- Workflow succeeds on intended events.
- Existing deployment workflow remains unchanged unless explicitly intended.

## 9) Test plan

- Dry-run or manual dispatch scenario:
- Failure injection scenario:
- Success criteria checks:

## Current Pages automation

- `deploy_site.yml` validates every PR and builds on pushes to `master` or manual dispatch. Only non-PR runs on `refs/heads/master` can upload or deploy. Only the deployment job has Pages and OIDC write permissions.
- The `workflow_run` trigger follows completed runs of **Fetch Google Scholar Metrics** and **Refresh Impact Reach Data** on `master`. Keep these names in sync. Only success starts the version check. These workflows use the repository token, whose pushes do not start another push workflow.
- The daily check at 06:37 UTC runs after Chicago midnight in both seasons. GitHub schedules can be delayed. Later checks catch missed releases. Automatic checks use the default-branch event revision and never consume upstream artifacts or checkout the upstream head.
- `scripts/deployment-state.mjs` hashes the revision, date-eligible HTML and search paths, and active appointment key. Use the same profile selection as the Jekyll overlay so a scheduled check catches an appointment change even with unchanged paths. Exclude the calendar day itself to avoid daily rebuilds. An identical live `/deployment-version.txt` skips the full build. A missing marker, timeout or mismatch requests a validated build. Failed checks or builds cannot deploy. A manual dispatch on `master` bypasses the comparison for recovery.
- The weekly and manual reach refresh uses Node 24 and `npm ci --ignore-scripts` for the shared YAML reader. Generate current impact inputs under `$RUNNER_TEMP` and commit only the existing reach outputs. Keep live Tranco lookups in this workflow.
- In Pages builds, generate impact data before the Jekyll exclusion overlay. After Jekyll, apply committed Tranco ranks to the current eligible mentions in `_site` using `--snapshot-dir`. Missing or invalid inputs fail the build before upload.
- Production runs share a concurrency group without interrupting an active deployment. New revisions may cancel obsolete PR builds. The version file ships in the validated artifact and never requires a repository commit.
- After rollout, check the first successful refresh, confirm a matching daily check skips the build, and compare the published version with the expected digest. Roll back by reverting the deployment change and dispatching the prior workflow on `master`.

## Monthly publication maintenance

- `audit_publications.yaml` runs **Audit Publications** at 13:23 UTC on the first day of each month and on manual dispatch. The scheduled run uses the default branch. The manual run uses the selected ref. Use a dedicated concurrency group and a 30-minute timeout.
- Use Node 24, `npm ci --ignore-scripts`, read-only contents permission and checkout without persisted credentials. No secrets, writes, Pages permissions or deployment triggers are needed.
- Run the same read-only maintenance audit available locally. Send its Markdown report to the job summary. Routine access restrictions are counted. List possible journal publications, metadata changes and suspect links for review. Keep the detailed JSON option available locally.
- Findings are advisory. A validation or primary registry failure marks this audit incomplete and fails only this workflow. Inspect the job summary and rerun manually after service recovery. Disabling the workflow leaves local auditing and Pages unchanged.
- Before rollout, lint the workflow, check that its only triggers are the schedule and manual dispatch, and preview the summary against successful and incomplete reports. After merging, use a manual run to verify the hosted job.
