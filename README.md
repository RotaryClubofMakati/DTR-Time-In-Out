# QR DTR System

Files: `index.html` (app) · `logo.png` (Rotary Club of Makati logo) · `manifest.json` + `sw.js` + `icon-*.png` (phone install) · `Code.gs` (Google Apps Script backend — NOT uploaded to GitHub; paste it into script.google.com).

## How to scan
1. Tap **TIME IN** or **TIME OUT** (the camera starts by itself).
2. Show the QR code. The button stays selected for the next person, and clears at noon and midnight.
3. A second TIME IN or TIME OUT on the same day is refused and nothing changes.

## Editing an employee
Admin > Employees > **Edit**. You can change the employee ID/number, name and position.
The printed QR card keeps working, because the code on the card does not change when you edit the ID.
Past DTR records are updated to the new ID and name.

**"…is still printed on [name]'s old QR card"**: cards printed before the profile-link update hold the old number.
When you give that number to someone else, the app asks first. If you say OK, that person's OLD card stops
working (it can't clock in the wrong person) and they use their new card. A number that is someone's
current ID can't be reused until you change that person's ID first.

## Profile page (scan with any phone camera)
New QR cards hold a link to this app's profile page. Any phone camera that scans the card opens the profile
(company name, name, position, employee ID, date registered and a "Verified employee" badge). No PIN is needed,
and no attendance or private details are shown. The DTR scanner reads the same card for TIME IN / TIME OUT.
- Cards printed before this update still work for DTR but do not open a profile. Reprint them once:
  Employees > Print all QR ID cards. Print from the live GitHub Pages app, not from a file on your computer.
- Editing the ID, name or position later does not need a new card. The profile shows the new details.
- A removed employee's card shows "Not a valid ID" and can no longer time in or out.
- The company name on the profile comes from Settings > Company / Office name.
- Keep `DEFAULT_URL` in `index.html` set to your Apps Script /exec URL, because visitors' phones use it.
- Don't edit the `QR` or `Token` columns in the sheet by hand.

## Logo and employer
- `logo.png` is shown in the app header, the sign-in screen, the profile page, printed QR ID cards and printed DTRs.
  To change it, upload a new `logo.png` with the same name.
- **Employer / Company**: set it when adding an employee or in **Edit**. Earlier names are suggested as you type,
  so both companies are spelled the same way every time. The profile page, ID card and printed DTR show the employer.
  If an employee has no employer, the printed DTR uses the company name from Settings.

## Social media links and emergency contact
Admin > Employees > **Edit**, then **Save changes**:
- **Social media / links**: choose the type (Facebook, Instagram, TikTok, LinkedIn, X / Twitter, YouTube, Website, Other)
  and paste the link. Up to 10. Links are always shown on the profile page.
- **Emergency contact**: name, relationship and phone number. Tick **Show on profile page** if whoever finds the card
  should be able to call them (the profile shows a red Call button). If not ticked, only admins see it.
- Scanner phones never receive links or emergency contacts; they only get name, ID and position.

## Photo and portfolio
Admin > Employees > **Edit**:
- **Change photo**: take a picture or choose one. It replaces the old photo and is shown on the profile page.
- **Portfolio / documents**: type a title, choose 🔒 Private (admins only) or 🌐 Public (shown on the profile),
  then **+ Add image**. You can switch Private/Public or delete an item at any time.
- Anyone who scans the card can see the photo and Public items. Keep government IDs, contact details
  and personal documents Private.
- Images only (JPG/PNG). For a paper document, take a photo of it. Pictures are made smaller before upload.
- Files are saved in your Google Drive, in the folder "QR DTR Photos and Documents", and listed in the
  `Files` sheet. They are not shared publicly in Drive; the app reads them through the script.

**One-time setup after deploying:** in the Apps Script editor, choose `setupDrive` and click **Run**, then allow
access to Google Drive. Without this, uploads fail with a permission error.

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
1. Create a GitHub repo, upload `index.html`, `logo.png`, `manifest.json`, `sw.js`, `icon-192.png`, `icon-512.png`.
2. Settings > Pages > Source: Deploy from branch > `main` / root > Save.
3. Your app is at `https://<username>.github.io/<repo>/`.

## 3. Install on phones
Open the link in Chrome (Android) > menu > Install app / Add to Home screen. On iPhone use Safari > Share > Add to Home Screen.
Sign in with the Scanner PIN to scan only, or the Admin PIN for employees, DTR, CSV and printing.
