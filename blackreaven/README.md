# Blackreaven for free e-Books

Android app focused on searching free ebook repositories and keeping downloaded files in the app's private storage.

## Included

- Search Library Genesis and Z-Library, with title, author, format, language, and year filters.
- Optional Tor routing through Orbot for repository searches, cover requests, and downloads.
- Local ebook library stored in IndexedDB inside the Android app sandbox. Downloads remain on this device unless the user explicitly exports a file.
- EPUB, PDF, MOBI, FB2, DJVU, AZW3, and other repository-provided file extensions are preserved as downloaded.
- Optional Z-Library login is kept on-device; the password is used for sign-in and is not retained.

This lite edition has no AI, translation, or cloud library features. Repository availability and the rights to download individual works depend on the source and the user's location.

## Build

```sh
npm ci
npm run android
cd android
./gradlew assembleRelease
```

The release signing properties are read from `PC_KEYSTORE_PROPS` or `~/keys/puente-movil/keystore.properties`; do not commit signing keys or passwords.
