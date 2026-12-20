# Production V2 legacy user sync

The production workflow runs every six hours after initialization. It reads V1
in a read-only, repeatable-read transaction and writes V2 in a single
transaction. A weekly reconciliation covers users active within 90 days.
Between reconciliations, a one-day overlap on the checkpoint catches late
writes. Failed runs leave the checkpoint unchanged.

The sync covers accounts, subscriptions, preferences, watch state, reading
items, playback, playlists, notification reads, and published or failed
short requests and creations. Creator videos are inserted when missing.
Existing V2 profiles and roles remain authoritative. A V1 block propagates
to V2. Mutable records use their timestamps, and preferences merge per field.
Playlist items follow the winning playlist snapshot. V2 account removals are
excluded from subsequent imports. Sessions, device tokens, analytics events,
and in-flight jobs stay in their original environment.

On the first Google sign-in, the backend refreshes core user state using a
restricted read-only V1 role. It records completion in V2. If the source is
unavailable or the importer is busy, sign-in continues and the scheduled sync
can retry. A detected blocked or mismatched legacy identity is denied.

## Operations

1. Deploy the V2 backend and its database migration.
2. Run **Production V2 legacy user sync** with the default audit setting.
3. Review the candidate count and successful audit, then dispatch with
   **apply** enabled to initialize the checkpoint.
4. Run **Configure production V2 legacy reader** to provision the restricted
   role and configure the V2 Render variables. Redeploy V2 if Render has not
   already applied the variables.
5. Verify the next scheduled run and a test sign-in. The scheduled job refuses
   to apply before initialization.

The configuration workflow rotates the managed reader password when rerun.
If configuration fails after rotation, rerun it to update Render. Disable
login refresh by setting `LEGACY_USER_LOGIN_REFRESH_ENABLED=false` on V2.
Disable the scheduled workflow to pause periodic imports. Neither operation
changes V1 user data.
