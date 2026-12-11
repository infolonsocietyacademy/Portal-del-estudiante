# OLFX Connect signed auto-update channel

The VPS bootstrap `OLFX_Connect_AutoUpdate.py` installs V8.2 Delta Sync, a fixed Ed25519 verifier and the existing interactive Axi-only supervisor with a safe update handoff. Keep `olfx_agent_v5_core.py`, credentials, task name and all other OLFX services unchanged.

The reader checks the authenticated `olfx-connect-updates` endpoint every 300 seconds when no account lease is being processed. The endpoint reads only explicitly enabled releases in `private.olfx_connect_releases` and signs the manifest using a key stored in Vault. The public key is pinned in the local verifier. No general-purpose remote shell or arbitrary target paths are supported.

## Release process

1. Review and test the complete reader source from the currently installed release. Preserve the `release_control.maybe_stage`, `EXIT_UPDATE` and `OLFX_RELEASE_READY` contract. Increase the literal `RELEASE_SEQUENCE` integer (bootstrap is 1); update the version string. Never replace the verifier, supervisor, credentials or MT5 executable through this channel.
2. Compile and run tests. Encode the exact source as standard base64. Record the source revision and checksum in the review. Insert the sequence, version, payload with enabled=false using an authorized database owner; the client and service role cannot publish releases. Do not reuse sequences. Enable only the explicitly approved candidate after review.
3. The agent validates the signed manifest and stages it; the supervisor waits for the worker's safe exit, swaps only the reader, keeps a local backup and confirms after API handshake plus successful Axi read. A candidate that exits before confirmation is rolled back and its sequence is rejected locally; a subsequent fix needs a higher sequence. There is no automatic rollback guarantee for a hung process that never exits. Monitor the existing connect.log after each release.

The backend is deployed; the initial Windows bootstrap and first real signed update must still be verified. No live release is enabled by default. The Virginia pilot and Copy Engine remain independent. Remote settings controls in Command Center are not part of this bootstrap.
