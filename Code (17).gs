/**
 * QR DTR System - Google Apps Script backend
 * Database = Google Sheets (Employees sheet + one DTR_YYYY-MM sheet per month)
 *
 * SETUP:
 * 1. Paste this file into your Apps Script project (replace old code).
 * 2. Deploy > Manage deployments > Edit (pencil) > Version: New version > Deploy
 *    (Execute as: Me, Who has access: Anyone). This keeps the same /exec URL.
 * 3. If the script is NOT bound to a spreadsheet, it auto-creates a Google Sheet
 *    named "QR DTR Database" in your Drive on first use.
 */

// ======= STARTING PINs =======
// After deploying, change them in the app: Settings > Passwords.
// A password changed in the app replaces the one written here.
const ADMIN_PIN = '123456';    // full access: employees, DTR records, export, print
const SCANNER_PIN = '2468';    // scan-only access (give this to authorized scanner phones)
const DELETE_PASSWORD = '987654'; // extra password asked before an employee can be removed
// ===================================================

const TZ = 'Asia/Manila';
const EMP_SHEET = 'Employees';
// QR = plain code on older cards; Token = code in the profile link on new cards. Neither changes when you edit.
const EMP_HEADERS = ['ID', 'Name', 'Position', 'Created', 'QR', 'Token', 'Links', 'Emergency', 'Employer'];
const DTR_HEADERS = ['Date', 'EmpID', 'Name', 'TIME_IN', 'TIME_OUT'];
const SLOT_LABELS = ['TIME IN', 'TIME OUT'];
const VERSION = 8;// the app checks this so it never records with an outdated backend

/* ---------- helpers ---------- */
function json_(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}
function s_(v, pattern) {
  if (v instanceof Date) return Utilities.formatDate(v, TZ, pattern || 'yyyy-MM-dd');
  return String(v == null ? '' : v).trim();
}
function getSS_() {
  let ss = SpreadsheetApp.getActiveSpreadsheet();
  if (ss) return ss;
  const props = PropertiesService.getScriptProperties();
  const id = props.getProperty('SS_ID');
  if (id) return SpreadsheetApp.openById(id);
  ss = SpreadsheetApp.create('QR DTR Database');
  props.setProperty('SS_ID', ss.getId());
  return ss;
}
function sheet_(name, headers) {
  const ss = getSS_();
  let sh = ss.getSheetByName(name);
  if (!sh) {
    sh = ss.insertSheet(name);
    sh.getRange(1, 1, 1, headers.length).setValues([headers]).setFontWeight('bold').setBackground('#e8f0fe');
    sh.getRange(1, 1, sh.getMaxRows(), headers.length).setNumberFormat('@'); // keep dates/times as plain text
    sh.setFrozenRows(1);
  }
  return sh;
}
const empSheet_ = () => {
  const sh = sheet_(EMP_SHEET, EMP_HEADERS);
  migrateEmp_(sh);
  return sh;
};

// Random, unguessable code used in the profile link on the card
function newToken_() {
  return Utilities.getUuid().replace(/-/g, '').slice(0, 12);
}

// Upgrades an older Employees sheet:
//  QR    = the plain code on cards printed before (old cards keep working for DTR)
//  Token = the code inside the profile link on new cards
function migrateEmp_(sh) {
  const head = sh.getRange(1, 1, 1, 9).getValues()[0].map(function (v) { return s_(v); });
  if (head[8] !== 'Employer') sh.getRange(1, 9).setValue('Employer').setFontWeight('bold').setBackground('#e8f0fe');
  if (head[6] !== 'Links') sh.getRange(1, 7).setValue('Links').setFontWeight('bold').setBackground('#e8f0fe');
  if (head[7] !== 'Emergency') sh.getRange(1, 8).setValue('Emergency').setFontWeight('bold').setBackground('#e8f0fe');
  if (head[4] === 'QR' && head[5] === 'Token') return;
  const n = sh.getLastRow();
  if (head[4] !== 'QR') {
    sh.getRange(1, 5).setValue('QR').setFontWeight('bold').setBackground('#e8f0fe');
    if (n >= 2) {
      const ids = sh.getRange(2, 1, n - 1, 1).getValues();
      sh.getRange(2, 5, n - 1, 1).setNumberFormat('@').setValues(ids.map(function (r) { return [s_(r[0])]; }));
    }
  }
  if (head[5] !== 'Token') {
    sh.getRange(1, 6).setValue('Token').setFontWeight('bold').setBackground('#e8f0fe');
    fillTokens_(sh);
  }
}
// Gives a Token to any employee row that has none (e.g. a row typed straight into the sheet)
function fillTokens_(sh) {
  const n = sh.getLastRow();
  if (n < 2) return;
  const rng = sh.getRange(2, 1, n - 1, 6);
  const vals = rng.getValues();
  let changed = false;
  vals.forEach(function (r) {
    if (s_(r[0]) && !s_(r[4])) { r[4] = s_(r[0]); changed = true; }
    if (s_(r[0]) && !s_(r[5])) { r[5] = newToken_(); changed = true; }
  });
  if (changed) sh.getRange(2, 5, n - 1, 2).setNumberFormat('@').setValues(vals.map(function (r) { return [r[4], r[5]]; }));
}
const dtrSheet_ = (month) => {
  const sh = sheet_('DTR_' + month, DTR_HEADERS);
  migrateOld_(sh);
  return sh;
};

// Old format (AM_IN, AM_OUT, PM_IN, PM_OUT) -> new format (TIME_IN, TIME_OUT)
function migrateOld_(sh) {
  if (String(sh.getRange(1, 4).getValue()) !== 'AM_IN') return;
  const n = sh.getLastRow();
  if (n >= 2) {
    const vals = sh.getRange(2, 1, n - 1, 7).getValues();
    const out = vals.map(function (r) {
      const t = [3, 4, 5, 6].map(function (k) { return s_(r[k], 'HH:mm'); });
      const tin = t[0] || t[1] || t[2] || t[3];
      let tout = '';
      for (let k = 3; k >= 1; k--) { if (t[k] && t[k] !== tin) { tout = t[k]; break; } }
      return [tin, tout];
    });
    sh.getRange(2, 4, n - 1, 2).setNumberFormat('@').setValues(out);
  }
  sh.getRange(1, 4, 1, 2).setValues([['TIME_IN', 'TIME_OUT']]);
  sh.getRange(1, 6, sh.getMaxRows(), 2).clearContent();
}

/* ---------- passwords ---------- */
const SECRET_KEYS = { admin: 'ADMIN_PIN', scanner: 'SCANNER_PIN', del: 'DELETE_PASSWORD' };
function secret_(which) {
  const saved = PropertiesService.getScriptProperties().getProperty(SECRET_KEYS[which]);
  return saved || String({ admin: ADMIN_PIN, scanner: SCANNER_PIN, del: DELETE_PASSWORD }[which]);
}
function changePassword_(b) {
  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    const which = String(b.which), next = s_(b.newValue);
    if (!SECRET_KEYS.hasOwnProperty(which)) throw new Error('Choose which password to change');
    if (s_(b.currentPin) !== secret_('admin')) throw new Error('Current Admin PIN is wrong');
    if (which === 'del') {
      if (s_(b.currentDelete) !== secret_('del')) throw new Error('Current delete password is wrong');
      if (next.length < 4) throw new Error('Delete password needs at least 4 characters');
    } else {
      if (!/^\d{4,12}$/.test(next)) throw new Error('PIN must be 4 to 12 digits');
      if (next === secret_(which === 'admin' ? 'scanner' : 'admin')) throw new Error('Admin PIN and Scanner PIN must be different');
    }
    PropertiesService.getScriptProperties().setProperty(SECRET_KEYS[which], next);
    return { ok: true };
  } finally {
    lock.releaseLock();
  }
}
// FORGOT A PASSWORD? In the Apps Script editor, choose resetPasswords and click Run.
// All three go back to the starting values written at the top of this file.
function resetPasswords() {
  const props = PropertiesService.getScriptProperties();
  Object.keys(SECRET_KEYS).forEach(function (k) { props.deleteProperty(SECRET_KEYS[k]); });
}

/* ---------- entry points ---------- */
function role_(pin) {
  pin = String(pin == null ? '' : pin).trim();
  if (!pin) return null;
  if (pin === secret_('admin')) return 'admin';
  if (pin === secret_('scanner')) return 'scanner';
  return null;
}
function needAdmin_(role) {
  if (role !== 'admin') throw new Error('Admin PIN required for this action');
}

function doGet(e) {
  try {
    const p = e.parameter || {};
    if (p.action === 'ping') return json_({ ok: true });
    if (p.action === 'profile') return json_(profile_(p.k)); // public: opened by any phone camera
    if (p.action === 'file' && p.k) return json_(publicFile_(p.k, p.f)); // public photo / Public portfolio item
    const role = role_(p.pin);
    if (!role) return json_({ ok: false, error: 'AUTH' });
    switch (p.action) {
      case 'login': return json_({ ok: true, role: role, version: VERSION, org: orgName_() });
      case 'today': {
        const d = s_(new Date(), 'yyyy-MM-dd');
        return json_({ ok: true, rows: getDTR_(d.slice(0, 7)).filter(function (r) { return r.date === d; }) });
      }
      case 'employees': needAdmin_(role); fillTokens_(empSheet_()); return json_({ ok: true, employees: listEmployees_() });
      case 'dtr': needAdmin_(role); return json_({ ok: true, rows: getDTR_(p.month) });
      case 'files': {
        needAdmin_(role);
        const emp = empById_(p.id);
        return json_({ ok: true, files: listFiles_(emp.token) });
      }
      case 'file': {
        needAdmin_(role);
        if (!findFile_(p.f)) throw new Error('File not found');
        return json_({ ok: true, data: fileData_(p.f) });
      }
      default: throw new Error('Unknown action');
    }
  } catch (err) {
    return json_({ ok: false, error: String(err.message || err) });
  }
}

function doPost(e) {
  try {
    const body = JSON.parse(e.postData.contents);
    const role = role_(body.pin);
    if (!role) return json_({ ok: false, error: 'AUTH' });
    switch (body.action) {
      case 'addEmployee': needAdmin_(role); return json_(addEmployee_(body));
      case 'editEmployee': needAdmin_(role); return json_(editEmployee_(body));
      case 'setOrg':
        needAdmin_(role);
        PropertiesService.getScriptProperties().setProperty('ORG_NAME', s_(body.org));
        return json_({ ok: true });
      case 'uploadFile': needAdmin_(role); return json_(uploadFile_(body));
      case 'updateFile': needAdmin_(role); return json_(updateFile_(body));
      case 'deleteFile': needAdmin_(role); return json_(deleteFile_(body.f));
      case 'removeEmployee':
        needAdmin_(role);
        if (s_(body.deletePin) !== secret_('del')) throw new Error('Wrong delete password');
        return json_(removeEmployee_(body.id));
      case 'deleteDTR':
        needAdmin_(role);
        if (s_(body.deletePin) !== secret_('del')) throw new Error('Wrong delete password');
        return json_(deleteDTR_(body.date, body.id));
      case 'changePassword': needAdmin_(role); return json_(changePassword_(body));
      case 'scan': return json_(scan_(body.id, body.mode, body.force === true, body.source));
      default: throw new Error('Unknown action');
    }
  } catch (err) {
    return json_({ ok: false, error: String(err.message || err) });
  }
}

/* ---------- employees ---------- */
function listEmployees_() {
  const sh = empSheet_();
  const data = sh.getDataRange().getValues();
  const out = [];
  for (let i = 1; i < data.length; i++) {
    if (!s_(data[i][0])) continue;
    const id = s_(data[i][0]);
    out.push({ id: id, name: s_(data[i][1]), position: s_(data[i][2]), created: s_(data[i][3], 'yyyy-MM-dd'), qr: s_(data[i][4]) || id, token: s_(data[i][5]),
              links: parseJSON_(data[i][6], []), emergency: parseJSON_(data[i][7], null), employer: s_(data[i][8]) });
  }
  return out;
}

function parseJSON_(v, fallback) {
  try { return v ? JSON.parse(String(v)) : fallback; } catch (e) { return fallback; }
}

/* ---------- social links + emergency contact ---------- */
const LINK_TYPES = ['Facebook', 'Instagram', 'TikTok', 'LinkedIn', 'X / Twitter', 'YouTube', 'Website', 'Other'];
function cleanLinks_(arr) {
  if (!Array.isArray(arr)) return [];
  return arr.slice(0, 10).map(function (l) {
    let url = s_(l && l.url);
    if (!url) return null;
    if (!/^https?:\/\//i.test(url)) url = 'https://' + url.replace(/^\/+/, '');
    if (!/^https?:\/\/[^\s\/?#]+\.[^\s]+$/i.test(url)) throw new Error('Not a valid link: ' + s_(l.url));
    const type = LINK_TYPES.indexOf(s_(l.type)) >= 0 ? s_(l.type) : 'Other';
    return { type: type, url: url.slice(0, 300) };
  }).filter(Boolean);
}
function cleanEmergency_(e) {
  if (!e) return null;
  const name = s_(e.name).slice(0, 80), relation = s_(e.relation).slice(0, 40), phone = s_(e.phone).slice(0, 30);
  if (!name && !phone) return null;
  if (phone && !/^[0-9+()\-\s]{5,30}$/.test(phone)) throw new Error('Emergency contact number: use numbers only (e.g. 0917 123 4567)');
  return { name: name, relation: relation, phone: phone, show: e.show === true };
}

function orgName_() {
  return PropertiesService.getScriptProperties().getProperty('ORG_NAME') || '';
}

// Public profile shown when a card is scanned with a normal phone camera.
// Shows only what is printed on the card anyway; no attendance, no PINs.
function profile_(token) {
  token = s_(token);
  if (!/^[A-Za-z0-9]{6,40}$/.test(token)) return { ok: false, error: 'NOT_FOUND', org: orgName_() };
  const emp = listEmployees_().filter(function (x) { return x.token === token; })[0];
  if (!emp) return { ok: false, error: 'NOT_FOUND', org: orgName_() };
  const files = listFiles_(token);
  const photo = files.filter(function (x) { return x.kind === 'photo'; })[0];
  const docs = files.filter(function (x) { return x.kind === 'doc' && x.vis === 'public'; })
    .map(function (x) { return { f: x.f, title: x.title }; });
  const em = emp.emergency && emp.emergency.show ? { name: emp.emergency.name, relation: emp.emergency.relation, phone: emp.emergency.phone } : null;
  return { ok: true, org: orgName_(), profile: { id: emp.id, name: emp.name, position: emp.position, employer: emp.employer, since: emp.created, photo: photo ? photo.f : '', docs: docs, links: cleanLinks_(emp.links), emergency: em } };
}

/* ---------- photo + portfolio (images saved in a Google Drive folder) ---------- */
// The files stay private in your Drive; the app reads them through this script.
const FILE_SHEET = 'Files';
const FILE_HEADERS = ['Token', 'Kind', 'Title', 'Visibility', 'DriveID', 'Added'];
const fileSheet_ = () => sheet_(FILE_SHEET, FILE_HEADERS);

// RUN THIS ONCE in the Apps Script editor (choose setupDrive > Run) to allow saving photos to Drive.
function setupDrive() {
  folder_();
}
function folder_() {
  const props = PropertiesService.getScriptProperties();
  const id = props.getProperty('FOLDER_ID');
  if (id) { try { return DriveApp.getFolderById(id); } catch (e) {} }
  const f = DriveApp.createFolder('QR DTR Photos and Documents');
  props.setProperty('FOLDER_ID', f.getId());
  return f;
}
function empById_(id) {
  const emp = listEmployees_().filter(function (x) { return x.id === s_(id); })[0];
  if (!emp) throw new Error('Employee not found');
  if (!emp.token) { fillTokens_(empSheet_()); return empById_(id); }
  return emp;
}
function fileRows_() {
  const data = fileSheet_().getDataRange().getValues();
  const out = [];
  for (let i = 1; i < data.length; i++) {
    if (!s_(data[i][4])) continue;
    out.push({ row: i + 1, token: s_(data[i][0]), kind: s_(data[i][1]), title: s_(data[i][2]), vis: s_(data[i][3]) === 'public' ? 'public' : 'private', f: s_(data[i][4]), added: s_(data[i][5], 'yyyy-MM-dd') });
  }
  return out;
}
function listFiles_(token) {
  return fileRows_().filter(function (x) { return x.token === token; })
    .map(function (x) { return { f: x.f, kind: x.kind, title: x.title, vis: x.vis, added: x.added }; });
}
function findFile_(f) {
  f = s_(f);
  return f ? fileRows_().filter(function (x) { return x.f === f; })[0] : null;
}
function fileData_(f) {
  const blob = DriveApp.getFileById(f).getBlob();
  return 'data:' + blob.getContentType() + ';base64,' + Utilities.base64Encode(blob.getBytes());
}
// For the public profile: only the photo and items marked Public
function publicFile_(token, f) {
  const r = findFile_(f);
  if (!r || r.token !== s_(token) || !(r.kind === 'photo' || r.vis === 'public')) return { ok: false, error: 'NOT_FOUND' };
  if (!listEmployees_().some(function (x) { return x.token === r.token; })) return { ok: false, error: 'NOT_FOUND' };
  return { ok: true, data: fileData_(f) };
}
function uploadFile_(b) {
  const lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    const emp = empById_(b.id);
    const kind = b.kind === 'photo' ? 'photo' : 'doc';
    const m = String(b.data || '').match(/^data:(image\/(?:jpeg|png|webp));base64,(.+)$/);
    if (!m) throw new Error('Please choose a JPG or PNG image');
    const bytes = Utilities.base64Decode(m[2]);
    if (bytes.length > 8 * 1024 * 1024) throw new Error('Image is too large');
    const title = kind === 'photo' ? 'Photo' : (s_(b.title).slice(0, 80) || 'Document');
    const vis = kind === 'photo' || b.visibility === 'public' ? 'public' : 'private';
    const name = emp.id + '_' + kind + '_' + s_(new Date(), 'yyyyMMdd_HHmmss') + (m[1] === 'image/png' ? '.png' : '.jpg');
    const file = folder_().createFile(Utilities.newBlob(bytes, m[1], name));

    const sh = fileSheet_();
    if (kind === 'photo') { // one photo per person: replace the old one
      fileRows_().filter(function (x) { return x.token === emp.token && x.kind === 'photo'; }).reverse()
        .forEach(function (x) { trash_(x.f); sh.deleteRow(x.row); });
    }
    const row = sh.getLastRow() + 1;
    if (row > sh.getMaxRows()) sh.insertRowAfter(sh.getMaxRows());
    sh.getRange(row, 1, 1, 6).setNumberFormat('@').setValues([[emp.token, kind, title, vis, file.getId(), s_(new Date(), 'yyyy-MM-dd')]]);
    return { ok: true, file: { f: file.getId(), kind: kind, title: title, vis: vis } };
  } finally {
    lock.releaseLock();
  }
}
function updateFile_(b) {
  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    const r = findFile_(b.f);
    if (!r) throw new Error('File not found');
    if (r.kind === 'photo') throw new Error('The profile photo is always shown on the profile');
    const sh = fileSheet_();
    if (b.title != null) sh.getRange(r.row, 3).setValue(s_(b.title).slice(0, 80) || 'Document');
    if (b.visibility != null) sh.getRange(r.row, 4).setValue(b.visibility === 'public' ? 'public' : 'private');
    return { ok: true };
  } finally {
    lock.releaseLock();
  }
}
function deleteFile_(f) {
  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    const r = findFile_(f);
    if (!r) throw new Error('File not found');
    trash_(r.f);
    fileSheet_().deleteRow(r.row);
    return { ok: true };
  } finally {
    lock.releaseLock();
  }
}
function trash_(f) {
  try { DriveApp.getFileById(f).setTrashed(true); } catch (e) {} // already gone
}

// What the scanner read -> employee.
//  camera: a profile link (new cards) or the plain code on an old card
//  manual: the employee's current ID typed by hand
function findByScan_(list, text, source) {
  const m = text.match(/[?&]k=([A-Za-z0-9]+)/);
  if (m) return list.filter(function (x) { return x.token && x.token === m[1]; })[0];
  const key = text.toLowerCase();
  const byId = function () { return list.filter(function (x) { return x.id.toLowerCase() === key; })[0]; };
  const byCard = function () { return list.filter(function (x) { return x.qr.toLowerCase() === key; })[0]; };
  if (source === 'camera') return byCard(); // a retired old card is never matched to someone else
  if (source === 'manual') return byId() || byCard();
  return byCard() || byId();
}

// Is this ID free? Another employee's current ID always blocks it.
// Another employee's OLD printed card (plain code) blocks it unless retireOldCard is true,
// in which case that old card is retired and stops working (the person uses their new card).
const RETIRED = '(retired)';
function claimId_(list, value, skipIndex, retireOldCard) {
  const v = value.toLowerCase();
  const holder = list.filter(function (x, i) { return i !== skipIndex && x.id.toLowerCase() === v; })[0];
  if (holder) throw new Error(value + ' is already the ID of ' + holder.name + '. Change ' + holder.name + "'s ID first.");
  const card = list.filter(function (x, i) { return i !== skipIndex && x.qr.toLowerCase() === v; })[0];
  if (!card) return null;
  if (!retireOldCard) return { ok: false, code: 'oldcard', other: card.name, error: value + " is still printed on " + card.name + "'s old QR card." };
  const sh = empSheet_();
  const data = sh.getDataRange().getValues();
  for (let i = 1; i < data.length; i++) {
    if (s_(data[i][0]) === card.id) { sh.getRange(i + 1, 5).setNumberFormat('@').setValue(RETIRED); break; }
  }
  card.qr = RETIRED;
  return null;
}

function addEmployee_(b) {
  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    const name = s_(b.name);
    if (!name) throw new Error('Name is required');
    const list = listEmployees_();
    let id = s_(b.id);
    if (!id) {
      let max = 0;
      list.forEach(function (x) {
        [x.id, x.qr].forEach(function (v) {
          const m = v.match(/^EMP-(\d+)$/);
          if (m) max = Math.max(max, parseInt(m[1], 10));
        });
      });
      id = 'EMP-' + ('0000' + (max + 1)).slice(-4);
    }
    const stop = claimId_(list, id, -1, b.retireOldCard === true);
    if (stop) return stop;
    const sh = empSheet_();
    const row = sh.getLastRow() + 1;
    if (row > sh.getMaxRows()) sh.insertRowAfter(sh.getMaxRows());
    const token = newToken_();
    const employer = s_(b.employer).slice(0, 120);
    sh.getRange(row, 1, 1, 9).setNumberFormat('@').setValues([[id, name, s_(b.position), s_(new Date(), 'yyyy-MM-dd'), id, token, '[]', '', employer]]);
    return { ok: true, employee: { id: id, name: name, position: s_(b.position), qr: id, token: token, employer: employer } };
  } finally {
    lock.releaseLock();
  }
}

// Change an employee's ID, name or position. The QR code stays the same,
// so the printed card keeps working. Past DTR rows are updated to the new ID and name.
function editEmployee_(b) {
  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    const oldId = s_(b.oldId), id = s_(b.id), name = s_(b.name), position = s_(b.position);
    if (!id) throw new Error('Employee ID is required');
    if (!name) throw new Error('Name is required');
    const list = listEmployees_();
    const idx = list.findIndex(function (x) { return x.id === oldId; });
    if (idx < 0) throw new Error('Employee not found: ' + oldId);
    const emp = list[idx];
    const stop = claimId_(list, id, idx, b.retireOldCard === true);
    if (stop) return stop;

    // Find the sheet row (blank rows are skipped by listEmployees_)
    const sh = empSheet_();
    const data = sh.getDataRange().getValues();
    let rowNum = -1;
    for (let i = 1; i < data.length; i++) { if (s_(data[i][0]) === oldId) { rowNum = i + 1; break; } }
    if (rowNum < 0) throw new Error('Employee not found: ' + oldId);

    const links = b.links === undefined ? emp.links : cleanLinks_(b.links);
    const emergency = b.emergency === undefined ? emp.emergency : cleanEmergency_(b.emergency);
    sh.getRange(rowNum, 1, 1, 3).setNumberFormat('@').setValues([[id, name, position]]);
    sh.getRange(rowNum, 5).setNumberFormat('@').setValue(emp.qr);
    const employer = b.employer === undefined ? emp.employer : s_(b.employer).slice(0, 120);
    sh.getRange(rowNum, 7, 1, 3).setNumberFormat('@').setValues([[JSON.stringify(links || []), emergency ? JSON.stringify(emergency) : '', employer]]);

    let updated = 0;
    if (id !== oldId || name !== emp.name) updated = renameInDTR_(oldId, id, name);
    return { ok: true, employee: { id: id, name: name, position: position, qr: emp.qr, token: emp.token, links: links || [], emergency: emergency, employer: employer }, dtrRowsUpdated: updated };
  } finally {
    lock.releaseLock();
  }
}

// Update EmpID and Name in every DTR_YYYY-MM sheet
function renameInDTR_(oldId, newId, newName) {
  let count = 0;
  getSS_().getSheets().forEach(function (sh) {
    if (!/^DTR_\d{4}-\d{2}$/.test(sh.getName())) return;
    migrateOld_(sh);
    const n = sh.getLastRow();
    if (n < 2) return;
    const rng = sh.getRange(2, 2, n - 1, 2);
    const vals = rng.getValues();
    let changed = false;
    vals.forEach(function (r) {
      if (s_(r[0]) === oldId) { r[0] = newId; r[1] = newName; changed = true; count++; }
    });
    if (changed) rng.setNumberFormat('@').setValues(vals);
  });
  return count;
}

function removeEmployee_(id) {
  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    id = s_(id);
    const sh = empSheet_();
    const data = sh.getDataRange().getValues();
    for (let i = 1; i < data.length; i++) {
      if (s_(data[i][0]) === id) {
        sh.deleteRow(i + 1); // DTR history is kept
        return { ok: true };
      }
    }
    throw new Error('Employee not found');
  } finally {
    lock.releaseLock();
  }
}

/* ---------- DTR ---------- */
function getDTR_(month) {
  if (!/^\d{4}-\d{2}$/.test(month || '')) throw new Error('Invalid month (use YYYY-MM)');
  const sh = getSS_().getSheetByName('DTR_' + month);
  if (!sh) return [];
  migrateOld_(sh);
  const data = sh.getDataRange().getValues();
  const out = [];
  for (let i = 1; i < data.length; i++) {
    const r = data[i];
    if (!s_(r[0])) continue;
    out.push({
      date: s_(r[0], 'yyyy-MM-dd'), id: s_(r[1]), name: s_(r[2]),
      timeIn: s_(r[3], 'HH:mm'), timeOut: s_(r[4], 'HH:mm')
    });
  }
  return out;
}

// mode = 'in' or 'out' (the button tapped on the phone). One TIME IN and one TIME OUT per day.
// force = the operator confirmed a TIME OUT for someone who has no TIME IN.
function scan_(id, mode, force, source) {
  if (mode !== 'in' && mode !== 'out') return { ok: false, error: 'Please close and reopen the app to update it.' };
  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    id = s_(id);
    const emp = findByScan_(listEmployees_(), id, source);
    if (!emp) return { ok: false, error: 'Unknown QR code / employee not found' + (/^https?:/i.test(id) ? '' : ': ' + id) };

    const now = new Date();
    const date = s_(now, 'yyyy-MM-dd');
    const time = s_(now, 'HH:mm');
    const sh = dtrSheet_(date.slice(0, 7));
    const data = sh.getDataRange().getValues();

    let rowNum = -1, tin = '', tout = '';
    for (let i = 1; i < data.length; i++) {
      if (s_(data[i][0], 'yyyy-MM-dd') === date && s_(data[i][1]) === emp.id) {
        rowNum = i + 1; tin = s_(data[i][3], 'HH:mm'); tout = s_(data[i][4], 'HH:mm'); break;
      }
    }

    // Reject before writing anything
    const pub = { id: emp.id, name: emp.name, position: emp.position }; // scanner phones never get contact details
    const no = function (code, msg, at) { return { ok: false, code: code, employee: pub, at: at || '', error: msg }; };
    if (tout) return no('done', emp.name + ' already TIMED OUT today.', tout);
    if (mode === 'in' && tin) return no('dup', emp.name + ' already TIMED IN today.', tin);
    if (mode === 'out' && !tin && !force) return no('noin', emp.name + ' has no TIME IN today.');

    if (rowNum < 0) {
      rowNum = sh.getLastRow() + 1;
      if (rowNum > sh.getMaxRows()) sh.insertRowAfter(sh.getMaxRows());
      sh.getRange(rowNum, 1, 1, 5).setNumberFormat('@').setValues([[date, emp.id, emp.name, '', '']]);
    }
    const slot = mode === 'in' ? 0 : 1;
    sh.getRange(rowNum, 4 + slot).setNumberFormat('@').setValue(time);
    return { ok: true, employee: pub, date: date, time: time, slot: slot, label: SLOT_LABELS[slot] };
  } finally {
    lock.releaseLock();
  }
}

function deleteDTR_(date, id) {
  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    date = s_(date); id = s_(id);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new Error('Invalid date');
    const sh = getSS_().getSheetByName('DTR_' + date.slice(0, 7));
    if (!sh) throw new Error('No records for that month');
    const data = sh.getDataRange().getValues();
    for (let i = 1; i < data.length; i++) {
      if (s_(data[i][0], 'yyyy-MM-dd') === date && s_(data[i][1]) === id) {
        sh.deleteRow(i + 1);
        return { ok: true };
      }
    }
    throw new Error('Record not found');
  } finally {
    lock.releaseLock();
  }
}
