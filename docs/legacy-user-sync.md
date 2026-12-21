# Verified legacy user migration

V2 migrates an account once, after a verified Google sign-in. The Google subject and email must match the legacy account. Blocked accounts are rejected. Migration receipts prevent subsequent V1 changes from overwriting V2 state.

The SELECT-only role is provisioned by `scripts/configure-legacy-user-reader.cjs`. The script requires distinct V1 and V2 Render services, validates the V2 database endpoint and configures the V2 reader URL without printing it. The corresponding manually triggered GitHub workflow can provision the role. Rotate the credential through this script when needed.

Subscriptions, preferences, watch state, notes, bookmarks, playback, playlists, notification read state, owned videos and Shorts, and signed-in analytics and discovery history are eligible for migration. Legacy tables absent from V1 are skipped. Existing V2 state is preserved according to timestamps. Sessions, device tokens and active upload jobs stay in their respective environments.

Failures leave a request for the verified account. The retry worker only processes those requests. There is no scheduled bulk user synchronization. Guest-only device data needs a separately verified linking flow.
