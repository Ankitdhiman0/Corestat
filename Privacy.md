# Privacy Policy for Corestat

**Effective Date:** December 26, 2026  
**Last Updated:** December 31, 2026

Thank you for using **Corestat**. Your privacy is important to us. This Privacy Policy explains what data Corestat accesses, how it is processed on your device, and how voluntary support communications are handled.

---

## 1. Overview

Corestat is a free, open-source system information and resource monitoring desktop application developed by **Ankit Dhiman** under the **MIT License**.

Corestat does **not** collect, sell, rent, track, or upload your hardware specifications, system telemetry, or personal files to any external servers.

---

## 2. Local System Monitoring & Telemetry

Corestat retrieves processor, memory, graphics, display, storage, battery, audio, USB/peripheral, network, operating system, and sensor telemetry locally on your computer using operating system interfaces.

- **Strictly Local Processing:** All system metrics, hardware details, and process lists are processed and displayed **locally on your device**.
- **Temporary In-Memory History:** Short-term performance charts (such as 1-minute to 1-hour history graphs) are stored only in temporary application memory (RAM) while Corestat is running and are discarded when you close the app.
- **No Analytics or Ads:** Corestat does **not** contain third-party analytics, telemetry SDKs, behavioral tracking, or advertisements.

---

## 3. Location Access (Wi-Fi Information on Windows)

On Windows 10 and Windows 11, reading details about your active Wi-Fi connection (such as network SSID and BSSID) requires Windows Location Services / location permission to be enabled at the operating system level.

- Corestat relies on Windows location access **solely** so the operating system permits displaying your local Wi-Fi connection status inside the app.
- Corestat does **not** read, log, store, or transmit your physical geographic location.
- You can disable Windows Location Services at any time in your Windows Privacy settings (when disabled, Wi-Fi network details may appear unavailable).

---

## 4. Network Activity & Contacting Support

Corestat works offline for local hardware and resource monitoring. Network connections occur only in the following cases:

1. **Voluntary Support Form Submissions:**
   If you choose to submit a message using the in-app **Support** page, only the information you explicitly type into the form (**Name**, **Email address**, **Topic/Category**, **Subject**, and **Message**) is transmitted over HTTPS to Corestat's serverless support endpoint (hosted on **Cloudflare Workers**) and forwarded via **Resend** to the developer's support inbox (`ankitdhiman4567@gmail.com`).
   - Corestat does **not** automatically attach hardware telemetry, system UUIDs, process lists, or background device data to support submissions.
   - Your email address is used solely as a `Reply-To` address so the developer can respond to your inquiry or troubleshoot the issue you reported.
2. **External Links:**
   Clicking external links inside the app (such as GitHub, LinkedIn, portfolio links, or `mailto:` links) opens them in your system's default web browser or email client.
3. **Font Assets:**
   When an internet connection is available, the user interface may load font stylesheets/files from Google Fonts (`fonts.googleapis.com` / `fonts.gstatic.com`), subject to [Google's Privacy Policy](https://policies.google.com/privacy).

---

## 5. Data Storage, Retention & Deletion

- **No Cloud Telemetry Database:** Corestat does not require user accounts and does not store device telemetry or support submissions in an application database.
- **Support Correspondence:** Messages delivered through the Support form are retained in the developer's support email inbox only as long as necessary to resolve your inquiry or feedback.
- **Deletion Requests:** You may email `ankitdhiman4567@gmail.com` at any time to request deletion of any prior support correspondence you have sent.

---

## 6. Open-Source Transparency

Corestat is open-source software. You can inspect both the desktop application and the support email worker source code at any time in the official repository:  
https://github.com/Ankitdhiman0/Corestat

---

## 7. Children's Privacy

Corestat does not knowingly collect personal information from anyone, including children under the age of 13 (or the applicable age of consent in your jurisdiction).

---

## 8. Changes to This Privacy Policy

This Privacy Policy may be updated from time to time to reflect improvements to Corestat or legal/Store requirements. Updates will be published in the official GitHub repository with an updated **Last Updated** date.

---

## 9. Contact Information

If you have any questions, privacy requests, or concerns about Corestat, please contact:

- **Developer:** Ankit Dhiman
- **Email:** ankitdhiman4567@gmail.com
- **Website:** https://ankitt.is-a.dev
- **GitHub:** https://github.com/Ankitdhiman0/Corestat
