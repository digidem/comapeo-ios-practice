# Putting CoMapeo on iOS

Findings from a throwaway practice app built to work through the iOS build-and-publish
process before doing it on comapeo-mobile. "Tested" means it was actually run and checked.

iOS only.

---

## Access

Two separate walls - Agreements and Roles. Fixing one does not fix the other.

### Agreements

While any Apple agreement is outstanding, **nobody on the team can build or submit**,
whatever their role. The error usually does not mention agreements:

    ✖ Failed to register bundle identifier
    › Agreement Expired
      The following agreement has expired: Paid Apps.

**If a build fails at "register bundle identifier", check agreements first.** Registering a
bundle ID looks like a Developer Portal job but checks App Store Connect underneath.

All of them live in **App Store Connect → Business → Agreements**
(https://appstoreconnect.apple.com/business):

| Agreement              | Who can fix it          | Status (Aug 2026)  |
| ---------------------- | ----------------------- | ------------------ |
| Free App Agreement     | Account Holder only     | Active             |
| Paid Apps              | Account Holder only     | Pending — leave it |
| EU trader status (DSA) | Account Holder or Admin | Active, non-trader |

- **Paid Apps** — the nonprofit fee waiver requires **not** having this agreement, and CoMapeo
  is free with no in-app purchases. It sits at "Pending User Info". **Leave it that way.** The
  Free App Agreement is active and is all a free app needs; completing Paid Apps would block
  access to fee waivers (https://developer.apple.com/help/account/membership/fee-waivers/).
- **EU trader status** — a real legal requirement, not an Apple formality. Apps without a
  declared trader status **are removed from the EU App Store**. Declaring as a trader means
  publishing contact details on the product page. We have declared non-trader and are not
  planning EU distribution for now.

The account is under legal entity **DTWO LTD**, currently tied to a personal Apple ID rather
than an organizational one. That should move to an organizational account holder at some
point, which requires documentation.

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

Whoever does iOS releases needs **Admin**. `eas credentials --platform ios` tests what your
role can do without spending money on a build that fails.

**Expo roles are separate from Apple roles.** Expo's dashboard often works where Apple's
website refuses — device registration and renaming both do.

---

## Xcode

Expo SDK 56 needs **Xcode 26.4 or newer**. Older versions fail with one line buried in ~7,500
lines of log:

    package 'apple' is using Swift tools version 6.2.0 but the installed version is 6.1.0

When `xcodebuild` fails, search the log rather than reading it:

    grep -nE "error:" .expo/xcodebuild.log | grep -v IDELogStore

**Only local builds care** — EAS cloud machines already run a new Xcode. Unlike Android, where
toolchain versions are pinned in the repo, Xcode is a machine-level install, so every
developer building iOS locally has to keep it updated themselves.

---

## Permissions

On Android today, camera and location are asked at launch before onboarding; microphone is
asked later, when the user goes to record, behind an explanation screen
(`AudioAskPermissionBottomSheet`). The same shape works on iOS, which is what is tested by this practice app.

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

Tested — the prompts show these exact sentences. Apple rejects vague or missing permission
text, so write real ones.

### Three iOS traps

**1. iOS asks one at a time.** There is no equivalent of Android's
`PermissionsAndroid.requestMultiple`. iOS queues dialogs, and asking for two at once can
**lose the second one silently**, with no error. Await them in sequence:

```tsx
useEffect(() => {
  (async () => {
    await location.request();
    await camera.request(); // only after location is answered
  })();
}, []);
```

**2. iOS asks only once, ever.** Android usually lets you re-ask after a denial. iOS does not
— `request()` then does nothing at all, no error, no dialog. The only route back is the
Settings app, so every permission screen needs both states:

```tsx
{
  permission.canAskAgain ? (
    <Button title="Allow" onPress={() => permission.request()} />
  ) : (
    <Button title="Go to Settings" onPress={() => Linking.openSettings()} />
  );
}
```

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

CoMapeo's `AudioAskPermissionBottomSheet.tsx` uses **two** listeners — `AppState` _and_
`useFocusEffect` — because the app passcode changes the timing. Read the comment there before
simplifying it.

### Permission state starts out wrong

Permission hooks report "undetermined" until something requests or checks, so a screen that
_displays_ status needs a `getPermissionsAsync()` on mount or it will show the wrong thing on
launch.

---

## The "Always" location permission

CoMapeo issue [**#2012**](https://github.com/digidem/comapeo-mobile/issues/2012) suggests
removing `ACCESS_BACKGROUND_LOCATION` on Android: the foreground service already counts as
foreground location, so the extra permission only makes Play Store approval harder.

**The same reasoning probably applies on iOS**, though it needs device testing. iOS has no
foreground services, but an app with `UIBackgroundModes: ["location"]` keeps receiving updates
while backgrounded under plain **When In Use**, showing the blue status bar — the analogue of
the FGS notification. "Always" is for apps tracking with no user involvement, which tracks is
not.

So iOS tracks likely needs `UIBackgroundModes` + When-In-Use, **not** "Always".

---

## Expo plugins add Info.plist keys no one asked for

`Info.plist` is the iOS equivalent of `AndroidManifest.xml` — bundle ID, version, permission
text. **App Store reviewers read it.** In comapeo-mobile `ios/` is checked in, so it is a real
file, but do not edit it by hand: `expo prebuild` overwrites it. Change `app.json`.

Adding three permission plugins also added four keys nobody asked for:

| Key                                            | From          | Why it matters                     |
| ---------------------------------------------- | ------------- | ---------------------------------- |
| `NSLocationAlwaysAndWhenInUseUsageDescription` | expo-location | Declares **background location**   |
| `NSLocationAlwaysUsageDescription`             | expo-location | Same, older key                    |
| `NSMotionUsageDescription`                     | expo-location | Motion sensor, never used          |
| `UIBackgroundModes: ["audio"]`                 | expo-audio    | Declares background audio playback |

`expo-location` writes all four of its keys unconditionally (three location descriptions plus
motion), whether you configure them or not — see `expo-location/plugin/build/withLocation.js`.
**CoMapeo uses the same plugins, so it will get the same keys.**

The location keys arrive with Expo's default text ("Allow $(PRODUCT_NAME) to access your
location"), which justifies nothing — and given #2012 above, declares the opposite of what we
want.

**Not a runtime problem.** Tested: the location dialog offered only _Allow Once / Allow While
Using App / Don't Allow_, with no "Always Allow", because iOS builds the prompt from what the
app **requests**, not what the file declares. The risk is a reviewer reading the file and
asking why background location is declared.

**They cannot be removed from `app.json`.** `ios.infoPlist` can only add or overwrite. Setting
a key to `null` writes an empty value — worse, since iOS **crashes** on a permission with empty
text. Setting `UIBackgroundModes: []` gets overwritten straight back by the plugin.

**The fix is to make a config plugin** that deletes the keys during prebuild, same pattern as CoMapeo's
`expo-config-plugins/removeMediaPlaybackPermission.js`. Not done here.

---

## Building

| Command             | Cost     | Needs                                   |
| ------------------- | -------- | --------------------------------------- |
| `eas build` (cloud) | ~$1 each | Nothing local                           |
| `eas build --local` | Free     | Xcode 26.4+, **and fastlane installed** |
| `npx expo run:ios`  | Free     | Xcode 26.4+                             |

The digidem EAS plan's included builds are (usually) used up, so FYI cloud builds are pay-as-you-go and plan builds accordingly.

`npx expo run:ios` is best for everyday work — it builds, opens the simulator, and installs by
itself, and Metro hot-reload then means no rebuilding. `eas build --local` only produces a
file; you open the simulator yourself and run `eas build:run --platform ios --latest`. It also
needs fastlane on PATH (`spawn fastlane ENOENT` otherwise), which comapeo-mobile does not
currently have.

### eas.json

**Build numbers must always increase.** iOS has `version` (what users see) and `buildNumber`.
Apple rejects any upload reusing a build number, and the failure hits the **second** upload
while the first succeeds — confusing if you are not expecting it.

CoMapeo already sets `appVersionSource: "remote"` and `autoIncrement: true`, and **both are
platform-agnostic, so iOS build numbers need no change.** Confirmed here:
`✔ Incremented buildNumber from 1 to 2`.

`submit.production` needs an `ios` block with `ascAppId` — see "What comapeo-mobile needs"
below. Without it, `eas submit` cannot work out which app record to upload to: by hand it logs
into Apple and looks it up, but **in CI it fails**.

Also worth knowing:

- **`distribution: "internal"` already means ad-hoc.** Nothing else to set. Ignore
  `ios.enterpriseProvisioning` — Apple Enterprise accounts only ($299/yr), which we do not
  have.
- **`simulator: true` needs no signing at all** — no certificate, no Apple account. Useful for
  working while account access is blocked.

---

## Simulator vs. real iPhone

Most of this work doesn't need an iPhone.

**Works on the simulator:** building and running, all three permission dialogs (including the
one-shot denial rule and the Settings path), simulated GPS via **Features → Location**, and
everything about `app.json` and config plugins.

**What needs real hardware:** registering a device (a simulator has no UDID), ad-hoc installs,
TestFlight, the actual camera and microphone (prompts work, capture does not), real GPS
behaviour, and anything about battery or performance.

**Resetting permissions** is a very useful simulator trick, since iOS only asks once:

    xcrun simctl privacy booted reset all <bundle-id>

Or **Device → Erase All Content and Settings** for a full wipe. No equivalent on a real iPhone
short of deleting and reinstalling.

---

## Distribution: ad-hoc vs TestFlight

Both work. They need **separate builds** — ad-hoc uses an **Ad Hoc** provisioning profile,
TestFlight needs an **App Store** one, and one cannot be promoted to the other. The same
distribution certificate covers both (there is only one per account); EAS handles the profiles
automatically.

**There is no sideloading equivalent on iOS.** Through the Github Action for building releases, CoMapeo attaches an APK to its GitHub Releases
so users can install without the Play Store. An `.ipa` only installs if the device UDID is
baked into its provisioning profile, or it comes through TestFlight or the App Store.

### Ad-hoc

Installs from a link, no App Store, no review — but only on iPhones **registered before the
build was made**.

    eas build --platform ios --profile preview

Register devices from the Expo dashboard (**Credentials → Apple Devices → Register Apple
device**, which gives a QR code you can send to someone) or `eas device:create`. The tester
opens the link **on the iPhone itself** and installs a small profile; they never see the UDID.
It can be removed later in **Settings → General → VPN & Device Management**.

Manual fallback if the link fails: connect the iPhone to a Mac, open Finder, click the phone,
then click the text under its name until the UDID appears.

**Never paste real UDIDs into a public repo.** A UDID permanently identifies one physical
phone and cannot be changed.

Manage devices in the **Expo dashboard** — Apple's own devices page is Admin-only, but Expo's
is not, and its three-dot menu gives **Edit name** and **Delete**. **Name each device as you
register it**; `eas device:list` shows "Unknown" otherwise, and matching UDIDs to people later
is unpleasant. (Apple's 100-device-per-year limit is unlikely to matter for a team this size.)

EAS checks the device list at build time and offers to regenerate the profile if a device was
added since. **But once a build is finished its device list is fixed** — a phone registered
afterwards cannot install it, and the only fix is another build. Installing on an unregistered
phone _should_ fail.

**The catch: testers must turn on Developer Mode (iOS 16+).** The app installs, but on first
launch:

> "…" requires Developer Mode to run. Until Developer Mode has been enabled this app will not
> be available for use.

They must go to **Settings → Privacy & Security → Developer Mode**, turn it on accepting
several serious-sounding warnings, and **restart the phone**.

### TestFlight

The path CoMapeo releases will use. Two commands:

    eas build --platform ios --profile production
    eas submit --platform ios --latest

Apple then processes the build for 5–30 minutes before it shows as _Ready to Test_. CoMapeo
already has an app record in App Store Connect.

**TestFlight will probably avoid the Developer Mode problem** (store-signed, installed through
Apple's own app), which would make it the better route for non-technical testers — though
external testers need a Beta App Review each time, while internal testers (up to 100) need no
review at all. But this is unconfirmed: see "Not tested".

**The API key.** `eas submit` offers to create an App Store Connect API key. Apple defaults the
role to **ADMIN**; BUT, **APP_MANAGER** is enough and is the safer choice, since the key ends up in
CI secrets — an App Manager key can upload builds, an Admin key could restructure the whole
account.

The key is **stored on EAS servers, not downloaded**, which is fine for `eas submit` from
anywhere but means **there is no local `.p8`** to paste into GitHub secrets. If a workflow ever
needs the raw file, create a second key at
https://appstoreconnect.apple.com/access/integrations/api (Admin only) and keep a copy in a
password manager — Apple only lets you download it once.

**Submitting adds the whole team as testers automatically.** EAS creates a group called "Team
(Expo)" and adds everyone with App Store Connect access as internal testers, who all get
invitation emails without being asked. Tell people before the first submission, and decide
deliberately who belongs in the group.

---

## GitHub Actions

`.github/workflows/build-ios.yml` in this repo mirrors comapeo-mobile's `build-release.yml`:
`expo/expo-github-action@v8`, a build job that polls `eas build:view` for status, and a
separate submit job using `--id` and `--non-interactive`.

**No new Expo token is needed for comapeo-mobile.** Expo tokens authenticate to Expo, not to a
platform, so the existing `EXPO_TOKEN` secret covers iOS. The build half needs **no Apple
credentials at all** — only submitting touches Apple.

**1. `eas submit --non-interactive` fails without `ascAppId`:**

    Set ascAppId in the submit profile (eas.json) or re-run this command in interactive mode.

EAS simply cannot work out which app record to upload to. This is
the `eas.json` change described above, and it is easy to miss because Android needs no
equivalent.

**2. Re-running a submit is free.** `eas submit --id <build-id>` reuses an existing build, so
fixing a submit problem costs nothing. Re-running the _job_ in GitHub would re-run the build
step and cost again, so it is cheaper to run the submit locally against the same build ID.

---

## What comapeo-mobile needs

**`app.json`** — the `ios` block currently has only `bundleIdentifier`:

```json
"ios": {
  "bundleIdentifier": "com.comapeo",
  "supportsTablet": false,
  "infoPlist": {
    "ITSAppUsesNonExemptEncryption": false
  }
}
```

- **`ITSAppUsesNonExemptEncryption: false`** — without it every upload stalls behind a manual
  encryption questionnaire in App Store Connect.
- **`supportsTablet: false`** — not cosmetic. With `true`, **Apple reviews the app on an iPad**
  and iPad layout problems become rejectable.

**`eas.json`** — `submit.production` currently has only `android`:

```json
"submit": {
  "production": {
    "android": { "track": "production", "releaseStatus": "completed" },
    "ios": { "ascAppId": "<numeric App Store Connect app ID>" }
  }
}
```

Get the ID from App Store Connect → the app → **App Information** → Apple ID. It is not a
secret. Without it, CI submissions fail.

**A config plugin** to strip the Info.plist keys `expo-location` and `expo-audio` inject —
same pattern as `expo-config-plugins/removeMediaPlaybackPermission.js`.

Already handled, so nobody re-does them: the **app name** (built from `APP_NAME` in
`app.config.js`, and user-visible in permission dialogs so it must not be a slug), the
**bundle ID** (per-variant via `APP_ID`; note these are **permanent** once registered with
Apple), and **build numbers** (`appVersionSource: "remote"` plus `autoIncrement` already work
for iOS unchanged).

---

## Before CoMapeo ships publicly

**The seller name is wrong and only Apple can change it.** TestFlight invitations come from
**"Digital Democracy"** — the App Store Connect display name, which is not the legal entity
name and is what would appear as the seller on a public listing. It should say Awana Digital, right?

Apple lets you set the developer name **only when the first app is added to the account**, and
it cannot be edited afterwards in the UI. Changing it means the **Account Holder** filing a
request at https://developer.apple.com/contact/ → Membership and Account, with documentation
that Awana Digital is a legitimate name for the entity (registered trade name / DBA, or a
completed legal rename).

It would be good to do this before anything is public.

**Nothing is public until someone submits for review.** Uploading to TestFlight and adding
internal testers are both pre-review and invisible outside the team. An app only moves toward
the store when someone deliberately submits it from the App Store tab.

---

## Not tested

- **Whether TestFlight skips the Developer Mode requirement.** Expected, but the phone used had
  it enabled already from ad-hoc testing. It would be good to ask a tester whose phone has never had it on.
