# OLFX Lockdown — native development builds

Status: source code only, not compiled, signed, distributed or tested on physical devices. No phone is currently paired. No backend, OLFX Connect, broker, or production credentials are involved. These builds implement local timed restrictions, not recurring sessions or remote portal commands.

## Android
Open android/ in Android Studio with JDK 17 and Android SDK 35. Gradle 8.9 with AGP 8.7.3; use the IDE to generate a wrapper if needed. Build and run on a test device. The user grants accessibility permission explicitly. The service receives window-state events only for official MetaTrader 4 and 5 package IDs and returns to the home screen while the saved timer is active. It does not read UI nodes, credentials, notifications, or network data. It is not an OS-level app suspension; split screen, OEM background limits, disabled service, or altered device time can defeat it. Google Play declaration and review are required for store distribution.

## iOS
On a Mac with Xcode and XcodeGen, run `cd ios && xcodegen generate`, open the generated project, select the developer team for both targets and provision the App Group plus Family Controls capabilities. Request the Family Controls distribution entitlement for the app AND monitor extension for TestFlight/App Store. The system picker returns opaque tokens, so this build cannot programmatically guarantee the user chose MetaTrader: select and visually confirm ONLY MT4/MT5. Category and web selections are rejected. Managed Settings applies shields; Device Activity is used for expiration. System callbacks may be delayed; verify on devices, including locked/sleeping phones, app termination and across midnight. Reopening Lockdown reconciles an expired timer.

## Safety / acceptance tests
Use a demo account only at first. Before any lock, ensure no open positions or pending orders and an independent emergency way to manage positions. No in-app early unlock, but users retain the ability to revoke OS permissions. Do not deploy to students until tested:
- Only MT4 and MT5 affected; confirm unrelated apps open normally.
- 15/30/60/120/480 minute durations; reboot, sleep, offline, expiry, midnight.
- Permissions revoked, changed device time, Android split screen, and iOS token changes.
- Automatic expiration with app not open; no false 'protected' status when permissions are missing.
- Secure authenticated pairing with Virginia, per-user device policies, acknowledgements, revocation detection and audit log are separate future integration requirements.
