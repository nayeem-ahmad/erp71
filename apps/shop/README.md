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

Android builds will reach testers through **Firebase App Distribution**, the
same path as the staff app. That is not wired yet.
