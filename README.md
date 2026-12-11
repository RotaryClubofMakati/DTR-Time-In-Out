# QR DTR System

Files: `index.html` (app) · `manifest.json` + `sw.js` + `icon-*.png` (phone install) · `Code.gs` (Google Apps Script backend — NOT uploaded to GitHub; paste it into script.google.com).

## How to scan
1. Tap **TIME IN** or **TIME OUT** (the camera starts by itself).
2. Show the QR code. The button stays selected for the next person, and clears at noon and midnight.
3. A second TIME IN or TIME OUT on the same day is refused and nothing changes.

## Editing an employee
Admin > Employees > **Edit**. You can change the employee ID/number, name and position.
The printed QR card keeps working: each card holds a permanent QR code (the `QR` column in the Employees sheet),
which does not change when you edit the ID. Past DTR records are updated to the new ID and name.
If the ID was changed, the Employees list shows "QR card: …" under it. Do not edit the `QR` column by hand.

## Changing passwords
Sign in as admin > Settings > Passwords. A scanner phone using an old Scanner PIN is asked to sign in again on its next action.
Forgot one? In the Apps Script editor, choose `resetPasswords` and click Run. All three return to the values at the top of `Code.gs`.

## Updating from the old version
Do the backend first (section 1), then upload `index.html`, `sw.js` and `README.md` to GitHub. Close and reopen the app on each phone.
If your live script has your own PINs and delete password, copy them into the new `Code.gs` before deploying.

## 1. Backend (Google Apps Script)
1. Open your Apps Script project, replace the code with `Code.gs`.
2. Set the starting `ADMIN_PIN`, `SCANNER_PIN` and `DELETE_PASSWORD` at the top.
3. Deploy > Manage deployments > Edit > New version > Deploy (Execute as: Me, Access: Anyone).

## 2. Put the app live on GitHub Pages
1. Create a GitHub repo, upload `index.html`, `manifest.json`, `sw.js`, `icon-192.png`, `icon-512.png`.
2. Settings > Pages > Source: Deploy from branch > `main` / root > Save.
3. Your app is at `https://<username>.github.io/<repo>/`.

## 3. Install on phones
Open the link in Chrome (Android) > menu > Install app / Add to Home screen. On iPhone use Safari > Share > Add to Home Screen.
Sign in with the Scanner PIN to scan only, or the Admin PIN for employees, DTR, CSV and printing.
