# Putting CoMapeo on iOS — what I learned

A small practice app, built to try the iOS build-and-publish steps on something simple first.
This document is the real output. "I tested this" means it was actually run and the result
checked.

iOS only. Android does not change.

---

## Access — sort this first

Two separate walls, and fixing one does not fix the other.

### Agreements

Apple agreements expire or get updated, and while one is outstanding **nobody on the team can
build or submit**, whatever their role. The error rarely says "agreement":

    ✖ Failed to register bundle identifier com.comapeo.practice
    › Agreement Expired
      The following agreement has expired: Paid Apps.

**So if a build fails at "register bundle identifier", check agreements before hunting for a
config bug.** Registering a bundle ID looks like a Developer Portal job but checks App Store
Connect underneath.

All three live in **App Store Connect → Business → Agreements**
(https://appstoreconnect.apple.com/business):

| Agreement              | Who can fix it          | Status (Aug 2026)  |
| ---------------------- | ----------------------- | ------------------ |
| Free App Agreement     | Account Holder only     | Active             |
| Paid Apps              | Account Holder only     | Pending — leave it |
| EU trader status (DSA) | Account Holder or Admin | Active, non-trader |

Two of these need thought, not just a click:

- **Paid Apps** — the nonprofit fee waiver requires **not** having this agreement, and CoMapeo
  is free with no in-app purchases. Right now it sits as "Pending User Info." Leave it this way! We have the Free Apps Agreement active and don't need this completed and shouldn't as it will block our access to fee waivers.

- **EU trader status** — a real legal requirement, not an Apple formality. Apps without a
  declared trader status **are removed from the EU App Store**. Declaring as a trader means
  publishing contact details on the product page. Must be sorted before CoMapeo ships in
  Europe. Right now we have said we are not a "trader" and are not planning on distributing in the EU for now.

Account holder is **Gregor**. Legal entity is **DTWO LTD**. His personal account is the one associated and it is not ideal to be in that state. Emily will need to switch to being the account holder and provide some documentation at some point.

### Roles

| You want to                         | You need             |
| ----------------------------------- | -------------------- |
| Register or rename test devices     | Developer            |
| **Create a signing certificate**    | **Admin**            |
| Create the app in App Store Connect | App Manager or Admin |
| Submit to TestFlight or the store   | App Manager or Admin |
| Create an API key for CI            | Admin                |

**A Developer role cannot build a signed app at all:**

    ✖ Failed to create Apple distribution certificate
    Error: Apple 403 detected - Access forbidden.

Whoever does iOS releases needs **Admin**. Registering devices is the only Apple-side task a
Developer can do.

`eas credentials --platform ios` tests all of this without running a build — worth doing
before spending money on one that fails.

There is an **expired distribution certificate from September 2021** on the account, so
somebody tried iOS before. Apple only allows 2–3 certificates, so revoke it before making new
ones. No push keys or API keys exist yet.

### Expo roles are separate from Apple roles

Expo's dashboard often works where Apple's website refuses (with Developer role in Apple) — device registration and renaming
both do, with only a Developer role on Expo.

But Expo has its own permissions, and a Developer there **cannot create the `EXPO_TOKEN` that
CI needs**. That is a second, unrelated role upgrade. Ask for a **robot** rather than a
personal token — a robot is a service account that does not break when people leave.

---

## Xcode

Expo SDK 56 needs **Xcode 26.4 or newer**. Older versions fail with one line buried in ~7,500
lines of log:

    package 'apple' is using Swift tools version 6.2.0 but the installed version is 6.1.0

When `xcodebuild` fails, do not read the log — search it:

    grep -nE "error:" .expo/xcodebuild.log | grep -v IDELogStore

**Only local builds care.** EAS cloud machines already run a new Xcode.

Unlike Android, where toolchain versions are pinned in the repo, Xcode is a machine-level
install. Every developer building iOS locally has to keep it updated themselves.

---

## Permissions

CoMapeo needs at least three: location, camera, microphone. On Android today, camera and
location are asked at launch before onboarding; microphone is asked later, when the user goes
to record, behind an explanation screen (`AudioAskPermissionBottomSheet`).

I copied that shape into the practice app and it works on iOS.

### Declare them once, in app.json

One plugin config writes both platforms:

```json
"plugins": [
  ["expo-location", {
    "locationWhenInUsePermission": "This app uses your location to record where observations were made."
  }],
  ["expo-camera", {
    "cameraPermission": "This app uses the camera to attach photos to your observations."
  }],
  ["expo-audio", {
    "microphonePermission": "This app uses the microphone to attach audio recordings to your observations."
  }]
]
```

**I tested this** — the iPhone prompts showed these exact sentences. Apple rejects vague or
missing permission text, so write real ones.

### Three iOS traps

**1. iOS asks one at a time.** There is no equivalent of Android's
`PermissionsAndroid.requestMultiple`. iOS queues dialogs, and asking for two at once can
**lose the second one silently**. Await them in sequence:

```tsx
useEffect(() => {
  (async () => {
    await location.request();
    await camera.request(); // only after location is answered
  })();
}, []);
```

Porting the Android `requestMultiple` call to `Promise.all` would mean camera is never
requested, with no error.

**2. iOS asks only once, ever.** Android usually lets you re-ask after a denial. iOS does not
— `request()` does nothing at all, no error, no dialog. The only route back is the Settings
app. So every permission screen needs both states:

```tsx
{
  permission.canAskAgain ? (
    <Button title="Allow" onPress={() => permission.request()} />
  ) : (
    <Button title="Go to Settings" onPress={() => Linking.openSettings()} />
  );
}
```

**I tested this** — denied camera, reopened the camera screen, no dialog appeared. Only the
Settings button worked.

This is also why the **pre-prompt screen matters more on iOS**. "Not Now" on our own screen
costs nothing; denying the system dialog is permanent. Worth using for camera and location
too, not just audio.

**3. Re-check when the app comes back.** Granting in Settings backgrounds the app, so it
returns still believing it was denied:

```tsx
useEffect(() => {
  const sub = AppState.addEventListener("change", (state) => {
    if (state === "active") check();
  });
  return () => sub.remove();
}, [check]);
```

**I tested this** and it works. Note CoMapeo's `AudioAskPermissionBottomSheet.tsx` uses
**two** listeners — `AppState` _and_ `useFocusEffect` — because the app passcode changes the
timing. Read the comment there before simplifying it.

### Permission hooks keep separate state per call

`useCameraPermissions()` holds its own state **each time it is called**. I called it in
`App.tsx` and in the home screen; granting through one left the other showing "not asked"
forever. They never sync.

Call it once, high up, pass it down. Worth auditing in comapeo-mobile, where permissions are
read in several places.

These hooks also start as "undetermined" and only become accurate after a request — so any
screen that _displays_ status needs a `getPermissionsAsync()` on mount.

---

## The "Always" location permission

CoMapeo issue [**#2012**](https://github.com/digidem/comapeo-mobile/issues/2012) suggests removing `ACCESS_BACKGROUND_LOCATION` on Android: the foreground
service already counts as foreground location, so the extra permission only makes Play Store
approval harder.

**The same reasoning probably applies on iOS**, though it needs device testing. iOS has no
foreground services, but an app with `UIBackgroundModes: ["location"]` keeps receiving
updates while backgrounded under plain **When In Use**, showing the blue status bar — the
analogue of the FGS notification. "Always" is for apps tracking with no user involvement,
which tracks is not.

So iOS tracks likely needs `UIBackgroundModes` + When-In-Use, **not** "Always".

---

## Expo plugins add Info.plist keys no one asked for

`Info.plist` is the iOS equivalent of `AndroidManifest.xml` — bundle ID, version, permission
text. **App Store reviewers read it.** In comapeo-mobile `ios/` is checked in, so it is a real
file, but do not edit it by hand: `expo prebuild` overwrites it. Change `app.json`.

Adding three plugins also added four keys I never asked for:

| Key                                            | From          | Why it matters                     |
| ---------------------------------------------- | ------------- | ---------------------------------- |
| `NSLocationAlwaysAndWhenInUseUsageDescription` | expo-location | Declares **background location**   |
| `NSLocationAlwaysUsageDescription`             | expo-location | Same, older key                    |
| `UIBackgroundModes: ["audio"]`                 | expo-audio    | Declares background audio playback |
| `NSMotionUsageDescription`                     | transitive    | Motion sensor, never used          |

The location keys arrive with Expo's default text ("Allow $(PRODUCT_NAME) to access your
location"), which justifies nothing — and given #2012 above, declares the opposite of what we
want.

**How bad:** not a runtime problem. **I tested this** — the location dialog offered only
_Allow Once / Allow While Using App / Don't Allow_, with no "Always Allow", because iOS builds
the prompt from what the app **requests**, not what the file declares. The risk is a reviewer
reading the file and asking why background location is declared.

**You cannot remove them from `app.json`.** `ios.infoPlist` can only add or overwrite. Setting
a key to `null` writes an empty value — worse, since iOS **crashes** on a permission with
empty text. Setting `UIBackgroundModes: []` gets overwritten straight back by the plugin.

**The fix is a config plugin** that deletes the keys during prebuild — same pattern as
CoMapeo's `expo-config-plugins/removeMediaPlaybackPermission.js`. Not done here.

---

## Building

| Command             | Cost     | Needs                                   |
| ------------------- | -------- | --------------------------------------- |
| `eas build` (cloud) | ~$1 each | Nothing local                           |
| `eas build --local` | Free     | Xcode 26.4+, **and fastlane installed** |
| `npx expo run:ios`  | Free     | Xcode 26.4+                             |

The digidem EAS plan's included builds are used up, so cloud builds are pay-as-you-go. Batch
config changes rather than rebuilding to test one tweak.

`npx expo run:ios` is best for everyday work — it builds, opens the simulator, and installs by
itself, and then Metro hot-reload means no rebuilding. `eas build --local` only produces a
file; you open the simulator yourself and run `eas build:run --platform ios --latest`. It also
needs fastlane on PATH (`spawn fastlane ENOENT` otherwise), which comapeo-mobile does not
currently have.

### eas.json — the iOS-specific parts

**Build numbers must always increase.** iOS has `version` (what users see) and `buildNumber`.
Apple rejects any upload reusing a build number, so the **second** upload fails while the
first works — confusing. Fix:

```json
"cli": { "appVersionSource": "remote" },
"build": {
  "production": { "distribution": "store", "autoIncrement": true }
}
```

`remote` keeps the number on EAS servers, so nothing to commit and CI cannot clash.

- **`distribution: "internal"` already means ad-hoc.** Nothing else to set. Ignore
  `ios.enterpriseProvisioning` — Apple Enterprise accounts only ($299/yr), which we do not
  have.
- **`simulator: true` needs no signing at all** — no certificate, no Apple account. This is
  how I kept working while access was blocked.
- **`submit.production: {}`** can start empty; EAS prompts on first submit.

---

## Simulator vs. real iPhone

Most of this work needs no iPhone.

**Works on the simulator:** building and running, all three permission dialogs (including the
one-shot denial rule and the Settings path — I tested all of it there), simulated GPS via
**Features → Location**, and everything about `app.json` and config plugins.

**Needs real hardware:** registering a device (a simulator has no UDID), ad-hoc installs,
TestFlight, the actual camera and microphone (prompts work, capture does not), real GPS
behaviour, and anything about battery or performance.

**Resetting permissions** is the most useful simulator trick, since iOS only asks once:

    xcrun simctl privacy booted reset all com.comapeo.practice

Or **Device → Erase All Content and Settings** for a full wipe. No equivalent on a real
iPhone short of deleting and reinstalling.

---

## Ad-hoc / internal distribution

The closest thing iOS has to sending someone an APK — installs from a link, no App Store, no
review. But it only installs on iPhones **registered before the build was made**.

**I tested this end to end** and it works: build, open the link on the phone, app installs and
runs. One surprise, below.

### Registering devices

Either the Expo dashboard (**Credentials → Apple Devices → Register Apple device**, which
gives a QR code you can send to someone) or `eas device:create`. Both work with a plain
Developer role.

The tester opens the link or scans the QR **on the iPhone itself** and installs a small
profile. The phone then says _"Your device is ready to run internal distribution builds"_.
They never see the UDID.

Worth telling wary testers: the profile only identifies the device for testing, and can be
removed later in **Settings → General → VPN & Device Management**.

Manual fallback if the link fails: connect the iPhone to a Mac, open Finder, click the phone,
then click the text under its name until the UDID appears.

**Never paste real UDIDs into a public repo.** A UDID permanently identifies one physical
phone and cannot be changed.

### Managing devices

Do it in the **Expo dashboard** — Apple's own devices page is Admin-only, but Expo's is not.
The three-dot menu gives **Edit name** and **Delete**, both of which work with a Developer
role.

**Name each device as you register it.** `eas device:list` shows "Unknown" otherwise, and
matching UDIDs to people later is unpleasant. (Apple's 100-device-per-year limit exists probably not a big concern for us.)

### Then build

    eas build --platform ios --profile preview

First time, EAS offers to create the signing certificate and provisioning profile — **say yes
and let EAS manage them.** Hand-managed certificates cause most iOS release pain.

EAS checks the device list at build time. If a device was registered after the profile was
made, it offers to regenerate the profile right there ("No, let me choose devices again"), so
a newly registered phone is easy to include.

**But once a build is finished, its device list is fixed.** A phone registered afterwards
cannot install that build, and the only fix is another build (~$1). So register everyone
before the build you intend to hand out. Installing on an unregistered phone _should_ fail —
that is the mechanism working.

### Testers must turn on Developer Mode (iOS 16+)

**This is the awkward part of ad-hoc distribution.** The app installs fine, but on first
launch:

> "comapeo-ios-practice" [or whatever the app's name is] requires Developer Mode to run. Until Developer Mode has been
> enabled this app will not be available for use.

To fix it the tester must:

1. Go to **Settings → Privacy & Security → Developer Mode** (near the bottom, under Security)
2. Turn it on, accepting several serious-sounding security warnings
3. **Restart the phone**

**TestFlight is expected to avoid all of this** (store-signed, installed through Apple's own
app), which would be an argument for using TestFlight rather than ad-hoc for non-technical testers — even though TestFlight adds a review step for external testers. I could not confirm it: by the time I installed via TestFlight my phone already had Developer Mode on, so nothing would have prompted either way. It would be good to ask a tester whose phone has never had it enabled to see if Developer Mode is required for TestFlight apps.

---

## TestFlight

**I did this end to end.** It is the path CoMapeo releases will actually use, right?

See above about Developer mode.

### Ad-hoc and TestFlight need separate builds

An ad-hoc build is signed with an **Ad Hoc** provisioning profile; TestFlight needs an **App
Store** one. You cannot promote one to the other. You have to build twice, once per profile.

The same distribution certificate can be used for both, though (there is only one per account), but a separate
provisioning profile each. EAS handles this automatically.

### The whole flow is two commands

    eas build --platform ios --profile production
    eas submit --platform ios --latest

Then Apple processes the build for 5–30 minutes before it shows as _Ready to Test_.

CoMapeo already has an app record in App Store Connect.

### eas.json already handles build numbers

CoMapeo's `cli` block already sets `appVersionSource: "remote"`, and `build.production`
already sets `autoIncrement: true`. **Both are platform-agnostic, so iOS build numbers work
with no change.**

This matters more on iOS than Android. Apple **rejects** any upload that reuses a build
number, and the failure hits the _second_ upload while the first one succeeds — confusing if
you are not expecting it. I confirmed it worked here with the practice app: `✔ Incremented buildNumber from 1 to 2`.

**The one real change needed in CoMapeo** is `submit.production`, which currently only has an `android`
block:

```json
"submit": {
  "production": {
    "android": { "track": "production", "releaseStatus": "completed" },
    "ios": { "ascAppId": "<CoMapeo's App Store Connect app ID>" }
  }
}
```

`ascAppId` is the numeric Apple ID on the app record's General Information page. Without it,
`eas submit` logs into Apple to look it up on every run — fine by hand, but an unnecessary
dependency in CI.

### The API key: pick APP_MANAGER, not the default

`eas submit` offers to create an **App Store Connect API key**. Apple defaults the role to
**ADMIN**. I think it is ok to choose **APP_MANAGER** instead. The key only needs to upload builds, and it ends
up living in CI secrets. An App Manager key can upload builds; an Admin key could restructure
the whole Apple account.

**The key is stored on EAS servers, not downloaded.** That is fine for `eas submit`, which
then works from anywhere. But it means **there is no local `.p8`** to paste into GitHub
secrets. If a workflow needs the raw file, create a second key at
https://appstoreconnect.apple.com/access/integrations/api (Admin only) and keep a copy in a
password manager; Apple only lets you download it once.

### Submitting adds the whole team as testers, automatically

EAS created a TestFlight group called "Team (Expo)" and **added everyone with App Store
Connect access as internal testers** — for us that was Cindy, Erik, and Gregor (at two
addresses). Everyone got an invitation email without being asked.

For CoMapeo: tell people before the first submission, and decide deliberately who belongs in
the group rather than letting it default to everyone with account access.

Internal testers (up to 100) need **no Apple review**, so builds reach them quickly. External
testers require a Beta App Review each time.

### Two things to check before CoMapeo ships

- **The seller name.** The invitation email came from **"Digital Democracy"**, not DTWO LTD —
  the App Store Connect display name is not the legal entity name. That display name is what
  testers see, and what would appear as the seller on a public listing.

  **It should say Awana Digital, and only Apple can change it.** Apple lets you set the
  developer name **only when the first app is added to the account**. It cannot be edited
  afterwards in the UI, so ours was set years ago.

  To change it, the **Account Holder** files a request at https://developer.apple.com/contact/
  → Membership and Account. Apple will want documentation that Awana Digital is a legitimate
  name for DTWO LTD — either a registered trade name / DBA, or a completed legal rename.

  **Do this before CoMapeo ships publicly.** Nothing is public yet, so it is cheap to fix now;
  correcting a seller name after users have seen it is much more awkward.

- **Nothing is public until someone submits for review.** Uploading to TestFlight and adding
  internal testers are both pre-review and invisible outside the team. An app only moves
  toward the store when someone deliberately submits it from the App Store tab. Worth knowing
  so nobody is nervous about uploading builds.

---

## GitHub Actions

`.github/workflows/build-ios.yml` in this repo follows CoMapeo's existing Android workflow
shape — `expo/expo-github-action@v8`, then `eas build --no-wait`.

Two deliberate differences:

- **Manual trigger only** (`workflow_dispatch`), because each build costs money. Do not build
  on every push without checking the quota.
- **No PR comment.** CoMapeo posts links via a GitHub App token (`RELEASE_BOT_APP_ID`), which
  this repo does not have. The link goes to the workflow summary instead.

**The build half needs no Apple credentials** — only `EXPO_TOKEN`. Only _submitting_ needs an
App Store Connect API key.

**For comapeo-mobile, no new token is needed.** Expo tokens authenticate to Expo, not to a
platform, so the existing `EXPO_TOKEN` secret works for iOS too.

### What running it actually taught us

**1. `eas submit --non-interactive` fails without `ascAppId`:**

    Set ascAppId in the submit profile (eas.json) or re-run this command in interactive mode.

This is **not** a credentials problem — the API key stored on EAS servers was never the issue.
EAS simply cannot work out _which app record_ to upload to. By hand it logs into Apple and
looks it up; in CI it cannot, so the ID has to be in config:

```json
"submit": {
  "production": {
    "ios": { "ascAppId": "<numeric App Store Connect app ID>" }
  }
}
```

**So this is a required change for comapeo-mobile**, whose `submit.production` currently only
has an `android` block. Android does not need an equivalent, which is why the gap is easy to
miss until CI fails.

---

## Settings to copy into comapeo-mobile

- **`ITSAppUsesNonExemptEncryption: false`** — without it every upload stalls behind a manual
  encryption questionnaire.
- **`supportsTablet: false`** — not cosmetic. With `true`, **Apple reviews the app on an
  iPad** and iPad layout problems become rejectable.
- **`name` is user-visible** in permission dialogs (_"comapeo-ios-practice" Would Like to
  Access the Camera_), so it must be a display name, not a slug. CoMapeo already handles this
  via `APP_NAME` in `app.config.js`.
- **Bundle IDs are permanent** — never renamed or reused once registered.

---

## Not tested

- **Whether TestFlight skips the Developer Mode requirement.** Expected, but unconfirmed — my
  phone already had it enabled from the ad-hoc test. Ask a tester whose phone has never had it
  on.

- **Sideloading equivalent.** There is none. CoMapeo attaches an APK to its GitHub Releases so
  users can install without the Play Store; **iOS has no equivalent.** An `.ipa` will only
  install if the device UDID is baked into its provisioning profile, or it comes via
  TestFlight or the App Store. Worth knowing when planning distribution for users with poor
  store access.

---

## Practice app setup

Expo SDK 56.0.12 · React 19.2.3 · React Native 0.85.3 (matching
`refactor/core-react-native-module`) · Node 24.13.0 · eas-cli 21.4.0 ·
`@digidem/comapeo-ios-practice` · bundle ID `com.comapeo.practice`

Two things that wasted time:

- Versions are pinned exact. `expo install` adds `~` — strip it after.
- Global npm packages are installed **per Node version**. Switching Node with nvm makes `eas`
  seem to vanish; it is still there under the other version.
