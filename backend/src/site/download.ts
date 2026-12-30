/**
 * Android test download shown on zestwell.app. The APK is attached to a GitHub Release as
 * `zestwell.apk`; the "latest/download" URL always points at the newest release, so publishing a
 * new release is enough for the link. Update version, size and checksum here in the same PR.
 *
 * Build: cd android && ./gradlew assembleRelease -PreactNativeArchitectures=armeabi-v7a,arm64-v8a
 * (one APK for 32-bit and 64-bit ARM phones; signed with the private upload key via
 * android/keystore.properties, never the debug key).
 *
 * Publish the GitHub Release only once this version is live on zestwell.app (check the page itself). If CI failed on main,
 * Railway skipped the deployment, and a follow-up that touches only tests will not start it again:
 * the follow-up has to change something under backend/ or shared/ (docs/RAILWAY.md).
 */
export const ANDROID_RELEASE = {
  version: '0.8.0',
  sizeMb: 63,
  /** SHA-256 of the published APK, so testers can check the file. */
  sha256: '9e25f3bef1eef7eb8b1a31d5c617f35f6c5bd5d83dfbc015b82d323e7d71e26d',
  minAndroid: '8.0',
  url: 'https://github.com/Kristaps1989/Balanss/releases/latest/download/zestwell.apk',
} as const;
