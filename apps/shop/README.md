# ERP71 Shop

The Flutter customer app for Android and iOS. Shoppers sign in, pick a tenant
storefront, and place online orders. This is not the staff app — that lives
in `apps/mobile` (`com.erp71.app`) and stays unchanged.

Package / bundle: `com.erp71.shop`.

## Running it

Flutter **3.47.5**, the same SDK the staff app uses. See
[`apps/mobile/README.md`](../mobile/README.md) for toolchain notes.

```bash
cd apps/shop
flutter pub get
flutter run
```

Checks, as CI runs them (`.github/workflows/shop.yml`):

```bash
dart format --output=none --set-exit-if-changed lib test
flutter analyze
flutter test
```

The shop workflow does not gate the VPS deploy.

## Distributing to testers

Android builds reach a chosen few through **Firebase App Distribution** in
project `erp71-709cf` (Android app `1:31523003932:android:24bee388450e7abbdd09d9`).
Testers get an email, install the Firebase App Tester app or open the link, and
are told when a new build arrives. They need "install unknown apps" allowed once.

```bash
scripts/distribute-android.sh                 # build, upload, send to the `pilot` group
scripts/distribute-android.sh pilot "notes"   # same, with your own release notes
```

The script sets the build number to the commit count, so each upload is a newer
version and phones offer it as an update; `pubspec.yaml`'s version name is left
alone. It refuses to run without the upload key:

- **The upload key** is `~/.config/erp71/android/erp71-upload.jks`, alias
  `erp71-upload`, the same key as the staff app, named by `android/key.properties`
  (gitignored):

  ```properties
  storeFile=/Users/<you>/.config/erp71/android/erp71-upload.jks
  storePassword=…
  keyAlias=erp71-upload
  keyPassword=…
  ```

  **Back up both the keystore and its password.** A phone only updates an app
  signed by the same key, so a lost key means every tester uninstalls and
  reinstalls. It will become the Play upload key later.
- **Testers:** same `pilot` group as the staff app
  (`firebase appdistribution:testers:add --project erp71-709cf --group-alias pilot a@example.com`).
- **Google sign-in** in these builds needs an **Android OAuth client** for
  `com.erp71.shop` with the upload key's SHA-1
  (`A1:E8:0F:76:F6:AE:6C:41:5B:2A:42:BC:39:02:48:90:3E:9E:F9:F6`), created in
  Cloud Console › APIs & Services › Credentials of `erp71-709cf` — the backend
  web client's project. Adding the SHA to the Firebase Android app does **not**
  create one.

Without `android/key.properties` a release build signs with the debug key —
fine for checks, never for testers.
