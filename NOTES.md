# Putting CoMapeo on iOS — what I learned

This repo is a small practice app. It is not real software. I built it to try the iOS
build-and-publish steps on something simple, so that doing it on comapeo-mobile is not the
first attempt.

This document is the result. It is a how-to for adding iOS to comapeo-mobile, plus the
reason behind each step. Where it says "I tested this", it means it was tried in this
practice app and the result is written down.

Everything below is about iOS only. Android does not change.

---

## Start here: things that block you

Do these first. They take days, not minutes, because they need other people.

### 1. Apple account agreements can silently block everything

We have an Apple Developer account for Awana. The legal entity name is **DTWO LTD**.
**Gregor is the Account Holder.**

Apple has several agreements that expire or get updated. When any of them is outstanding,
work stops — and the error you get often has nothing to do with agreements.

Here are three to know about, all found in **App Store Connect → Business → Agreements**
(https://appstoreconnect.apple.com/business):

| Agreement                 | Who can fix it          |
| ------------------------- | ----------------------- |
| Program License Agreement | Account Holder only     |
| Paid Apps                 | Account Holder only     |
| EU trader status (DSA)    | Account Holder or Admin |

**The Program License Agreement** shows as a banner at developer.apple.com/account. Until
the Account Holder accepts it, nobody can create apps or submit builds, whatever their role.

**Paid Apps** is a separate agreement for selling apps. Worth knowing: the **nonprofit fee
waiver requires NOT having a Paid Applications Agreement**, and CoMapeo is free with no
in-app purchases. So do not renew this one automatically — ask first.

**EU trader status** is a real legal requirement, not an Apple formality. Under the EU
Digital Services Act, apps without a declared trader status **are removed from the App Store
in the EU**. Apple's deadline was February 2025. Declaring as a trader means publishing
contact details on the App Store product page. This has to be sorted before CoMapeo can be
distributed in Europe.

### What an agreement problem looks like

The error usually does not say "agreement". `eas build --platform ios --profile preview`
failed like this:

    ✖ Failed to register bundle identifier com.comapeo.practice
    › Agreement Expired
      The following agreement has expired: Paid Apps.

Registering a bundle ID looks like a Developer Portal job, but it checks App Store Connect's
agreements underneath. **So if a build fails at "register bundle identifier", check the
agreements before looking for a bug in the config.**

Some things do keep working — I registered a test device fine while agreements were
outstanding:

| Task                            | Blocked by agreements? |
| ------------------------------- | ---------------------- |
| Registering test devices        | No                     |
| `eas device:list`               | No                     |
| Registering a bundle identifier | **Yes**                |
| Builds, TestFlight, submitting  | **Yes**                |

### 2. You need the right role

Apple roles are not all the same:

| You want to                               | You need             |
| ----------------------------------------- | -------------------- |
| Register test devices                     | Developer is enough  |
| List devices via `eas device:list`        | Developer is enough  |
| Rename devices **in the Expo dashboard**  | Developer is enough  |
| View or rename devices on Apple's website | Admin                |
| **Create a signing certificate**          | **Admin**            |
| Create the app in App Store Connect       | App Manager or Admin |
| Submit to TestFlight or the store         | App Manager or Admin |
| Create an API key for CI                  | Admin                |

**A Developer role cannot build a signed app at all.** Trying to create a distribution
certificate fails with:

    ✖ Failed to create Apple distribution certificate
    Error: Apple 403 detected - Access forbidden.
    This request is forbidden for security reasons - You currently don't have access to
    this membership resource. Contact your team's Account Holder or an Admin.

This is a **permissions** error, not an agreements one — the two are separate walls. Fixing
the agreements does not fix this, and vice versa.

Signing certificates are the thing every real build needs, so whoever is doing iOS releases
needs at least Admin for this part. Registering devices is the only Apple-side task a plain
Developer can actually do.

**Useful command:** `eas credentials --platform ios` manages all of this without running a
build. It logs into Apple and shows a menu for distribution certificates, provisioning
profiles, and the **App Store Connect API key** used by CI. Good way to test what your role
can actually do before spending money on a build that fails.

**There is an old expired certificate on the account.** Expo's credentials page shows an
Apple Distribution Certificate for DTWO LTD that **expired in September 2021**. Apple limits how many distribution certificates an account can hold
(usually 2–3), so this stale one is worth revoking before creating new ones.

The same page shows **no Apple Push Keys and no App Store Connect API keys** yet, so the CI
key genuinely has to be created from scratch.

**App Manager**, covers creating the app record and submitting to TestFlight.
App Manager is still below Admin, so signing certificates and device management may still
need Admin — worth testing with `eas credentials` rather than assuming.

Check your own role in App Store Connect under **Users and Access**.

### 3. Xcode must be new enough to build locally

Expo SDK 56 needs **Xcode 26.4 or newer**. I had 16.4 and the build failed.

The error was one line hidden in about 7,500 lines of output:

    package 'apple' is using Swift tools version 6.2.0 but the installed version is 6.1.0

**Tip:** when an iOS build fails, do not read the whole log. Search it:

    grep -nE "error:" .expo/xcodebuild.log | grep -v IDELogStore

**Important:** this only affects builds on your own Mac. **EAS cloud builds work fine**,
because EAS machines already have a new Xcode. So you are not blocked — you can build on
EAS while you download Xcode. However, EAS builds cost $1 each.

This is a real difference from Android. On Android the tool versions are pinned inside the
repo, so everyone gets the same ones. Xcode is installed on the machine and cannot be pinned
per project. So every developer who wants to build iOS locally has to keep Xcode updated
themselves.

---

## Permissions

CoMapeo needs at least three: location, camera, microphone.

### How CoMapeo does it on Android today

- **Camera and location** are asked at launch, before onboarding.
- **Microphone** is asked later, when the user goes to record audio. There is a screen
  explaining why first (`AudioAskPermissionBottomSheet`), and then the system asks.

I copied this same shape into the practice app and it works on iOS.

### Write the permissions once, in app.json

You do not write iOS and Android permissions separately. You add the Expo plugin and it
writes both:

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

**I tested this.** All three prompts on the iPhone showed exactly these sentences. So what
you type here is what the user reads.

Write real sentences. Apple rejects apps whose permission text is vague or missing. Say what
the app does and why.

### iOS asks one at a time — this will catch you out

Android has `PermissionsAndroid.requestMultiple([...])`. You give it a list, it handles them.

**iOS has nothing like this.** It shows one dialog at a time and queues the rest. If you ask
for two permissions at once, **the second dialog can be lost.**

So on iOS you must wait for each one to finish:

```tsx
useEffect(() => {
  (async () => {
    await location.request();
    await camera.request(); // only after location is answered
  })();
}, []);
```

If someone converts the Android `requestMultiple` call to a `Promise.all` on iOS, camera
will silently never be asked. This is easy to miss because nothing errors.

### iOS only asks once. Ever.

This is the biggest difference from Android.

- **Android:** if the user denies, you can usually ask again.
- **iOS:** if the user denies, **the system never shows that dialog again.** Calling
  `request()` does nothing at all. No error, no dialog.

After a denial the only way to get the permission is for the user to go to the **Settings
app** and turn it on by hand.

So every permission screen needs two versions, for example:

```tsx
{
  permission.canAskAgain ? (
    <Button title="Allow" onPress={() => permission.request()} />
  ) : (
    <Button title="Go to Settings" onPress={() => Linking.openSettings()} />
  );
}
```

`canAskAgain` is how you know which one to show. When it is `false`, the "Allow" button is
useless — it must become "Go to Settings".

**I tested this**: denied camera, opened the camera screen, and no dialog appeared. Only
the Settings button worked.

### Re-check when the user comes back

When the user taps "Go to Settings", your app goes to the background. When they come back,
your app still thinks the permission is denied — because nothing told it otherwise.

So listen for the app coming back to the front and check again:

```tsx
useEffect(() => {
  const sub = AppState.addEventListener("change", (state) => {
    if (state === "active") check();
  });
  return () => sub.remove();
}, [check]);
```

**I tested this** and it works. CoMapeo already does something like this in
`AudioAskPermissionBottomSheet.tsx`, but with **two** listeners — `AppState` _and_
`useFocusEffect`. The comment there explains why: when the app passcode is on, the timing is
different and one listener alone misses the change. Keep both. Do not simplify that file
without reading the comment.

### The pre-prompt screen is worth keeping

CoMapeo shows its own screen before asking for the microphone, with "Not Now" and "Allow".

This matters more on iOS than Android, because of the one-shot rule above.

- If the user taps **"Not Now"** on _our_ screen, nothing is spent. We can ask again later.
- If the user denies the _system_ dialog, it is gone forever.

So the pre-prompt protects the one chance you get. Worth doing for camera and location too
on iOS, not just audio.

### Careful: permission hooks keep separate state

`useCameraPermissions()` from expo-camera keeps its own state **each time you call it**.

I hit this bug: the hook was called in `App.tsx` _and_ in the home screen. The permission
was granted through one of them, and the other one kept saying "not asked" forever. They
never talk to each other.

**Fix:** call it once, high up, and pass the value down as a prop.

Worth checking in comapeo-mobile, where permissions are read in several places.

Also: these hooks start out as "undetermined" and only become correct after you request. If
a screen just _displays_ permission status, it needs to call `getPermissionsAsync()` when it
mounts, or it will show the wrong thing.

---

## The "Always" location permission

CoMapeo issue **#2012** says to remove `ACCESS_BACKGROUND_LOCATION` on Android. The reason:
the app uses a foreground service, and Android already counts that as foreground location.
The extra permission just makes Play Store approval harder.

**The same thinking probably applies on iOS**, though it still needs testing on a device.

iOS has no foreground services. But it has an equivalent: an app with
`UIBackgroundModes: ["location"]` keeps getting location while in the background, and iOS
shows a blue bar at the top so the user can see it. That works with plain **"When In Use"**
permission.

iOS "Always" is meant for apps that track location with no user involvement at all. Tracks
is not that — the user starts it and can see it running.

**So iOS tracks likely needs `UIBackgroundModes` plus When-In-Use, not "Always".** Same
benefit as #2012: one less permission to ask for, and an easier review.

This matters for the next section.

---

## Expo plugins add Info.plist keys you did not ask for

### What Info.plist is

It is the iOS version of `AndroidManifest.xml`. It holds the bundle ID, the version, and the
permission text. **Apple's reviewers read this file.**

In comapeo-mobile the `ios/` folder is checked in, so `Info.plist` is a real file you can
open. But **do not edit it by hand** — `expo prebuild` can overwrite it. Change `app.json`
instead.

### The problem

I added three plugins. They also added these, which I never asked for (and don't want!):

| Key added                                      | Added by       | Why it is a problem                        |
| ---------------------------------------------- | -------------- | ------------------------------------------ |
| `NSLocationAlwaysAndWhenInUseUsageDescription` | expo-location  | Says the app wants **background location** |
| `NSLocationAlwaysUsageDescription`             | expo-location  | Same, older version of the key             |
| `UIBackgroundModes: ["audio"]`                 | expo-audio     | Says the app plays audio in the background |
| `NSMotionUsageDescription`                     | something else | Motion sensor, never used                  |

The location ones come with Expo's default text — "Allow $(PRODUCT_NAME) to access your
location" — which explains nothing.

Given the section above, this is the wrong message to send. We are trying to _move away_
from background location, and the file says we want it.

### How bad is it really

**I tested this.** The location dialog showed only _Allow Once / Allow While Using App /
Don't Allow_. There was **no "Always Allow"** option, even with those keys present.

So iOS builds the dialog from what the app **asks for**, not what the file declares. The
extra keys do not break the app.

But **App Store reviewers read the file**, not the dialog. A reviewer can see background
location declared and ask why. That is the actual risk.

### You cannot delete these from app.json

I tried. It does not work:

- Setting a key to `null` writes an **empty value** instead of removing it. That is worse —
  iOS **crashes** if it asks for a permission whose text is empty.
- Setting `UIBackgroundModes: []` gets overwritten straight back to `["audio"]` by the
  plugin.

`ios.infoPlist` in `app.json` can only **add or change** keys. It cannot remove them.

### How to actually remove them

Write a small config plugin that deletes the keys during prebuild.

CoMapeo already does exactly this on Android — see
`expo-config-plugins/removeMediaPlaybackPermission.js`. Same idea, iOS side.

**Still to do.** Not done in the practice app.

---

## Building and submitting

### eas.json

CoMapeo already has one with iOS entries. These are the iOS-specific parts:

**Build numbers must always go up.** iOS has two numbers: the `version` users see ("1.0.0")
and the `buildNumber`. Apple **rejects** any upload whose build number was used before. So:

```json
"cli": { "appVersionSource": "remote" },
"build": {
  "production": { "distribution": "store", "autoIncrement": true }
}
```

`appVersionSource: "remote"` means EAS keeps the number on its servers, so nobody has to
commit it and CI cannot clash. `autoIncrement` bumps it each build.

Without this your **second** upload fails. The first works fine, which makes it confusing.

**`distribution: "internal"` already means ad-hoc.** There is nothing else to set. Ignore
`ios.enterpriseProvisioning` — that is only for Apple Enterprise accounts ($299/yr), which
we do not have.

**`simulator: true` builds with no signing at all.** No certificate, no Apple account. This
is how I kept working while the account was blocked. Very useful.

**`submit.production: {}` can be empty** to start. EAS asks for what it needs the first time.

### Builds cost money

The digidem EAS plan's included builds are already used up. Each build now costs about $1.

So: batch your changes. Do not rebuild to test one small config change. And check the
remaining quota before setting up CI that builds on every push.

### Two ways to build

|                     | Cost     | Needs                                   |
| ------------------- | -------- | --------------------------------------- |
| `eas build` (cloud) | ~$1 each | Nothing local                           |
| `eas build --local` | Free     | Xcode 26.4+, **and fastlane installed** |
| `npx expo run:ios`  | Free     | Xcode 26.4+                             |

`eas build --local` fails with `spawn fastlane ENOENT` if fastlane is missing. comapeo-mobile
has a `Gemfile` for CocoaPods but no fastlane, and `expo prebuild` does not add one.

For everyday work `npx expo run:ios` is the fastest, because you can then use Metro
hot-reload and never rebuild.

These two behave differently:

- **`npx expo run:ios`** builds, then **opens the simulator and installs the app by itself**.
  Nothing to do beforehand.
- **`eas build --local`** only produces a build file. It does not open or install anything —
  you open the simulator yourself and then run `eas build:run --platform ios --latest`.

---

## Simulator vs. real iPhone

You do **not** need an iPhone for most of this work. The simulator comes free with Xcode and
covers almost everything. But some things only exist on real hardware, and it is worth
knowing which is which before planning who does what.

Not everyone on the team has an iPhone. Anything in the right-hand column below needs to be
handed to someone who does.

### What works on the simulator

- Building and running the app
- **All three permission dialogs** — location, camera, microphone. The wording, the
  Allow/Don't Allow buttons, the one-shot denial rule, the "Go to Settings" path. I tested
  all of it on the simulator.
- Resetting permissions to test the flow again (see below)
- Simulated GPS coordinates — **Features → Location** in the Simulator menu lets you pick a
  city or a moving route
- Everything about `app.json`, Info.plist, and config plugins

### What needs a real iPhone

- **`eas device:create`** — registering a device UDID. A simulator has no UDID.
- **Ad-hoc / internal distribution installs.** The whole point is installing on registered
  hardware. Cannot be done on a simulator at all.
- **TestFlight.** The TestFlight app only exists on real devices.
- **The camera.** The simulator has no camera. The permission dialog appears and can be
  granted, but there is no picture. `expo-camera` shows a blank or black view.
- **The microphone.** Same idea — the prompt works, recording does not.
- Real GPS behaviour: poor signal, drifting accuracy, indoor/outdoor
- Anything about battery, performance, or heat

### Resetting permissions to test again

This is a super useful simulator trick. iOS only asks for a permission once, so to test the
prompt a second time you have to clear it:

    xcrun simctl privacy booted reset all com.comapeo.practice (or whatever your app is)

Or, in the Simulator menu: **Device → Erase All Content and Settings** (heavier — wipes
everything, not just permissions).

There is no equivalent on a real iPhone short of deleting and reinstalling the app.

### Practical suggestion

Anyone can do the permission and config work on a simulator alone. When it comes to
**ad-hoc distribution and TestFlight**, those steps need a real device — so it might be quite helpful to have a real iPhone.

---

## Ad-hoc / internal distribution

This is the closest thing iOS has to sending someone an APK. The app installs straight from
a link, with **no App Store and no Apple review**. It is how QA testing should work.

The catch: it only installs on iPhones that were **registered before the build was made**.

### Registering a device

Two ways, both work with a plain Developer role.

**From the Expo website** (easier for handing to other people): open the project on
expo.dev → **Credentials** → **Apple Devices** → **Register Apple device**. Pick the DTWO LTD
team and it shows a QR code you can send to whoever is testing.

**From the terminal:**

    eas device:create

Either way, the person opens the link or scans the QR code **on the iPhone itself**, installs
a small profile, and the phone is registered. When it works the phone says:

> Your device is ready to run internal distribution builds

A plain **Developer** role is enough for this — no role upgrade needed.

A simulator has no UDID and cannot be registered. This step always needs real hardware.

### Checking what is registered

    eas device:list

It asks which Apple team first — pick **DTWO LTD**. Then it prints one block per device:

    UDID             00008140-XXXXXXXXXXXXXXXX
    Name             Unknown
    Class            iPhone
    Apple Team ID    XXXXXXXXXX
    Apple Team Name  DTWO LTD (Company/Organization)

What to look at:

- **Is the phone listed at all?** That is the real question. If it appears, registration
  worked and it can install ad-hoc builds.
- **`Name` says "Unknown"** — this is normal and not a problem. Registering by link sends the
  UDID but not the phone's name. It only matters once several devices are listed and you
  cannot tell them apart.
- **`Class`** should say `iPhone`.
- **`Apple Team ID`** should be the same for every device. If one shows a different team, it
  was registered under the wrong account and will not work.

**Do not paste real UDIDs into this repo or any public place.** A UDID permanently
identifies one physical phone and cannot be changed. Keep them in the Apple portal, where
they already are.

### Manage devices in Expo, not on Apple's website

Apple's own device page is Admin-only. Opening
developer.apple.com/account/resources/devices/list as a Developer gives:

> This request is forbidden for security reasons. You currently don't have access to this
> membership resource. Contact your team's Account Holder or an Admin.

**But you do not need it.** Expo keeps its own copy of the device list, and its permissions
are separate from Apple's. Go to the project on expo.dev → **Credentials** → **Apple
Devices**. I can see my registered iPhone there and rename it, with only a Developer role on
Apple.

So: **name devices in the Expo dashboard as you register them.** `eas device:list` shows the
name as "Unknown" otherwise, and working out later which UDID is whose would be difficult.

The one thing that does still need an Apple Admin is clearing out old devices against the
100-device yearly limit.

Run `eas device:list` **before** paying for an ad-hoc build. Every phone that needs to
install the build must already appear.

### Collecting UDIDs from non-technical testers

A UDID is a long unique code identifying one specific iPhone. Testers do not need to know
what it is, and should not have to hunt for it.

**The easy way — send them a link or QR code.** Get one from the Expo dashboard
(Credentials → Apple Devices → Register Apple device) or from `eas device:create`, and send
it to the tester. They:

1. Open the link **on their iPhone** (not a computer — it must be the phone being registered)
2. Tap through to install a small configuration profile
3. Go to Settings when prompted and tap Install

That is all. The UDID is sent automatically and they never see it. This is the method to use
with field testers or anyone non-technical.

**The manual way**, if the link method fails: they connect the iPhone to a Mac, open Finder,
click the phone in the sidebar, and click the text under the device name until the UDID
appears. Then right-click to copy it.

**Privacy note worth mentioning to testers:** the profile they install only identifies the
device for testing. It is normal for beta testing and can be removed afterwards in
**Settings → General → VPN & Device Management**. Some people are (reasonably) wary of
installing profiles, so it helps to say this up front.

**For CoMapeo:** collect UDIDs from every tester before making a build. Apple's limit is 100
devices per type per membership year, and the count only resets once a year.

### Then build

    eas build --platform ios --profile preview

`preview` is the profile with `"distribution": "internal"`. The first time, EAS offers to
create the signing certificate and provisioning profile — **say yes and let EAS manage
them.** Hand-managing certificates is where most of the pain in iOS releases comes from.

When it finishes, EAS gives an install URL and a QR code. Open it on a registered iPhone and
the app installs.

### The ordering trap — this one costs money

**Register every device first, then build.**

The list of allowed devices is baked into the build. A phone registered afterwards is not in
it and simply cannot install the app. There is no way to add it later — you have to build
again, and each build costs about $1.

But for CoMapeo, when ready and interested, collect UDIDs from **everyone** who might test (QA, other developers, field
testers) before building. Apple allows 100 devices per type per year.

Ad-hoc is also the best way to prove the mechanism works: try installing on a phone that was
**not** registered. It should fail. That failure is the system working correctly, and it is
the main limitation to understand before relying on this for CoMapeo testing.

---

## GitHub Actions

There is a working example in this repo: `.github/workflows/build-ios.yml`. It follows the
same shape as CoMapeo's existing Android workflows — `expo/expo-github-action@v8`, then
`eas build --no-wait`.

Two deliberate differences from CoMapeo's Android workflows:

- **Manual trigger only** (`workflow_dispatch`). Every EAS build costs about $1 and the
  plan's included builds are used up. Do not make iOS build on every push without checking
  the quota.
- **No PR comment.** CoMapeo posts build links using a GitHub App token
  (`RELEASE_BOT_APP_ID`). This repo has no such app, so the link goes to the workflow summary
  page instead.

**The build half needs no Apple credentials at all** — only `EXPO_TOKEN`. So CI can be built
and tested while the Apple side is still blocked. Only the _submit_ half needs an App Store
Connect API key.

I do not have the right role to get the EXPO TOKEN so I could not test it out.

## Settings to copy into comapeo-mobile

- **`ITSAppUsesNonExemptEncryption: false`** — set this. Without it, every single upload
  stops and waits for you to answer an encryption questionnaire by hand in App Store Connect.
- **`supportsTablet: false`** — this is not cosmetic. If it is `true`, **Apple tests the app
  on an iPad**, and iPad layout problems can get you rejected. CoMapeo is a phone app.
- **The app name shows in permission dialogs.** Ours said _"comapeo-ios-practice" Would Like
  to Access the Camera_. So `name` must be a proper display name. CoMapeo already
  handles this with `APP_NAME` in `app.config.js`.
- **Bundle ID is permanent.** Once registered with Apple it can never be renamed or reused.
  Be sure before creating it.

---

## Still unknown

Everything here was blocked by account access, not by anything technical:

- **Ad-hoc distribution end to end.** Devices register fine, but the build needs a signing
  certificate, which needs Admin. Next step once that exists:
  `eas build --platform ios --profile preview`, then open the install link on a registered
  iPhone.
- **TestFlight** — creating the app record, uploading, inviting testers.
- **The GitHub Actions workflow.** `.github/workflows/build-ios.yml` is written and the YAML
  is valid, but it never ran — the repo has no `EXPO_TOKEN`, and a Developer role on Expo
  cannot create one. In comapeo-mobile this is not a problem, since a token is already there.
  Treat the workflow as a starting point, not something proven.

---

## Practice app setup, for reference

Expo SDK 56.0.12 · React 19.2.3 · React Native 0.85.3 — same as
`refactor/core-react-native-module` in comapeo-mobile.

Node 24.13.0 · eas-cli 21.4.0 · EAS project `@digidem/comapeo-ios-practice` ·
bundle ID `com.comapeo.practice`

Two small things that wasted time:

- Versions are pinned exact, with no `^` or `~`. `expo install` adds `~` — take it off after.
- Global npm packages like eas-cli are installed **per Node version**. Switch Node with nvm
  and the `eas` command seems to vanish. It is still there under the other version.
