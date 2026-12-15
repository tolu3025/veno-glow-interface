# Veno — Google Play Store Upload Guide & Compliance Checklist

This guide covers everything needed to upload **Veno** (`com.ng.venobot.app`) to the Google Play Console, verify store compliance, and ship future updates.

---

## 1. Release Build Summary

| Setting | Value |
|---|---|
| **App Name** | Veno |
| **Package Name (Application ID)** | `com.ng.venobot.app` |
| **Version Name** | `1.0.0` |
| **Version Code** | `1` |
| **Min SDK** | API 24 (Android 7.0 Nougat) |
| **Compile / Target SDK** | API 36 (Android 16) — meets Google Play target API requirements |
| **Upload Bundle (`.aab`)** | `play-store-assets/builds/veno-release.aab` (6.65 MB) |
| **Test Release APK (`.apk`)** | `play-store-assets/builds/veno-release.apk` (6.84 MB) |
| **Upload Keystore** | `android/app/veno-upload-keystore.jks` *(gitignored — back up securely!)* |
| **Keystore Config** | `android/keystore.properties` *(gitignored — back up securely!)* |
| **Key Alias** | `veno-upload` |
| **Upload Cert SHA-1** | `0B:BA:65:46:29:4B:6A:CF:72:BA:18:92:2A:65:2F:93:17:05:73:C0` |
| **Upload Cert SHA-256** | `97:B4:59:FD:D2:1C:E0:C6:95:51:FB:C2:1D:CD:8A:B0:62:54:FE:53:CA:83:36:C0:02:88:90:D5:3F:3E:D1:28` |

> **IMPORTANT — BACK UP YOUR KEYSTORE NOW!**
> Copy `android/app/veno-upload-keystore.jks` and `android/keystore.properties` to a secure password manager or encrypted cloud backup outside this folder. Both files are excluded in `.gitignore` so they are never committed to Git. You will need this upload key for all future app updates. (When enrolling in **Play App Signing** in Google Play Console, Google manages the final app signing key and allows resetting a lost upload key if needed.)

---

## 2. Play Store Graphic Assets (`play-store-assets/`)

- **App Icon (512 × 512 PNG):** `play-store-assets/app-icon-512x512.png` — ready to upload.
- **Feature Graphic (1024 × 500 PNG):** `play-store-assets/feature-graphic-1024x500.png` — ready to upload.
- **Phone Screenshots (Required: 2 to 8 images):**
  - Install `play-store-assets/builds/veno-release.apk` on an Android phone (or open the app in Chrome DevTools mobile device mode at `1080×1920` / `9:16`) and capture 4–6 clean screenshots showing:
    1. Home / Dashboard
    2. CBT Practice / JAMB Mode
    3. Quiz Questions & Explanations
    4. AI Study Assistant / Voice Tutor
    5. Offline Courses & Streak Leaderboard

---

## 3. Ready-to-Paste Store Listing Copy

- **App name (max 30 chars):**
  `Veno`
- **Short description (max 80 chars):**
  `CBT practice, past questions, AI study assistant, and offline exam prep.`
- **Full description:**
  ```text
  Prepare smarter and score higher with Veno — your all-in-one CBT practice, exam preparation, and AI-powered study companion.

  KEY FEATURES
  • CBT & JAMB Practice Mode: Simulate real timed computer-based tests with instant scoring and detailed question explanations.
  • Past Questions & Custom Tests: Practice curated past questions, create custom tests, or join tests by share code.
  • AI Study Assistant & Voice Tutor: Get step-by-step explanations, study guidance, and interactive voice tutoring whenever you get stuck.
  • Offline Courses & Library: Download study materials and keep learning even without an internet connection.
  • Streak Challenges & Leaderboards: Stay motivated with daily streaks, study challenges, and performance analytics.
  • Organization Exams: Create, manage, and join structured assessments with access codes.

  Whether you are preparing for JAMB, school assessments, or self-paced study, Veno brings interactive testing, analytics, and personalized AI tutoring together in one clean mobile experience.
  ```
- **App category:** `Education`
- **Tags:** `Education`, `Study`, `Exam Prep`, `Quiz`
- **Contact email:** `support@venoeducation.com`
- **Privacy Policy URL:** Must be a live public HTTPS URL hosting your privacy policy (e.g., `https://yourdomain.com/privacy-policy`).

---

## 4. Critical Google Play Compliance Checklist

Because the current web app features were kept as-is, review these items carefully before submitting to **Production** in Google Play Console to avoid review rejections:

### A. In-App Payments (Flutterwave vs. Google Play Billing) — HIGH PRIORITY
- `src/services/billingService.ts` currently routes digital plan upgrades (`Starter Plan`, `Pro Plan`, `Voice Tutor Premium`) through **Flutterwave** web checkout.
- **Google Play Policy:** Apps distributed on Google Play that sell **digital features or subscriptions** inside the app are generally required to use **Google Play Billing** (or Google Play's User Choice Billing where eligible). Using an external web payment gateway for digital unlockables inside an Android app frequently triggers a **Payments Policy rejection** during Play Store review.
- **Options before/after submission:**
  1. Integrate Google Play Billing (e.g., via RevenueCat or a Capacitor Play Billing plugin) for Android in-app subscriptions.
  2. Or hide external checkout buttons inside the Android app (`Capacitor.isNativePlatform()`) if plans are managed externally on the web (note: review Google Play's current "reader app" / external offers rules for your region).

### B. Google AdSense Inside WebView — HIGH PRIORITY
- `index.html` currently loads Google AdSense (`pagead2.googlesyndication.com/pagead/js/adsbygoogle.js`).
- **Google Policy:** AdSense is designed for web browsers, not native Android WebViews. Running AdSense inside a Capacitor WebView can lead to AdSense policy warnings or Play Store review issues.
- **Recommended fix:** Skip loading AdSense when `Capacitor.isNativePlatform()` is true, and use **Google AdMob** (`@capacitor-community/admob`) for native Android ads instead. Also declare **"Yes, my app contains ads"** in Play Console -> *App content -> Ads* if ads are shown.

### C. Account Deletion Requirement — MANDATORY
- Because Veno lets users create accounts (via Supabase Auth), **Google Play strictly requires**:
  1. An **in-app option** (e.g., in Settings or Profile) for users to request/delete their account and associated data.
  2. A **public web URL** entered in Play Console (*App content -> Data safety -> Account deletion*) where users can request account deletion outside the app.
- Make sure both are available before submitting to Production.

### D. Remove Dev-Only Script Tag (Recommended)
- `index.html` includes `<script src="https://cdn.gpteng.co/gptengineer.js" type="module"></script>` (Lovable preview helper). Removing it for production builds eliminates an unnecessary third-party external script request.

### E. Privacy Policy & Data Safety Form Guide
In Google Play Console -> **App content -> Data safety**, declare the data Veno collects/shares:
- **Personal info:** Name, Email address (Account management, App functionality — stored in Supabase).
- **App activity & performance:** Test scores, quiz attempts, streaks, analytics (via Supabase & Google Analytics `gtag.js`).
- **Audio:** Microphone audio (only when user opens Voice Tutor — ephemeral / not shared with third parties unless sent to AI voice endpoint).
- **Financial info:** Purchase history / payment records (if payments are active).
- **Security practices:**
  - Data is encrypted in transit? **Yes** (HTTPS enforced; `android:usesCleartextTraffic="false"`).
  - Can users request data deletion? **Yes** (once Account Deletion flow is live).

### F. Permissions Declared (`AndroidManifest.xml`)
- `INTERNET` & `ACCESS_NETWORK_STATE` — Supabase API, AI tutor, and online tests.
- `RECORD_AUDIO` & `MODIFY_AUDIO_SETTINGS` — Voice Tutor microphone input (`android.hardware.microphone` is set `required="false"` so devices without a mic are not excluded).

---

## 5. Step-by-Step Google Play Console Upload

1. Sign in to [Google Play Console](https://play.google.com/console) and click **Create app**.
2. Enter:
   - **App name:** `Veno`
   - **Default language:** English (United States) or English (United Kingdom)
   - **App or game:** App
   - **Free or paid:** Free
3. Complete the **Dashboard -> Set up your app** checklist:
   - Privacy policy URL
   - App access (provide a test email/password if reviewers need to sign in to test CBT/Voice Tutor!)
   - Ads declaration
   - Content rating (IARC questionnaire — typically **Everyone / PEGI 3**)
   - Target audience (select 13+ or appropriate age groups; if under-13 is selected, stricter Families Policy rules apply)
   - Data safety form
   - Government apps: **No**
   - Financial features / Health declarations (confirm N/A)
   - Store settings (Category: `Education`, contact email)
   - Main store listing (paste descriptions + upload `app-icon-512x512.png`, `feature-graphic-1024x500.png`, and 2–8 phone screenshots)
4. Go to **Testing -> Internal testing** (recommended first) or **Closed testing** *(note: new personal Google Play accounts require 12 opted-in closed testers for 14 continuous days before Production access is unlocked)*:
   - Click **Create new release**.
   - Opt in to **Play App Signing** (recommended — Google protects your signing key).
   - Upload `play-store-assets/builds/veno-release.aab`.
   - Enter release notes (e.g., `"Initial release of Veno for Android"`).
   - Click **Next** -> **Save** -> **Start rollout**.

---

## 6. Building Future Updates

Whenever you update the web app and want to upload a new version to Google Play:

1. Open `android/app/build.gradle` and increment **both** `versionCode` (must be strictly higher every upload, e.g., `1` -> `2`) and `versionName` (e.g., `"1.0.0"` -> `"1.0.1"`).
2. Run the release build script from the project root in PowerShell:
   ```powershell
   powershell -ExecutionPolicy Bypass -File .\build-release.ps1
   ```
3. Upload the updated `play-store-assets/builds/veno-release.aab` in Google Play Console.
