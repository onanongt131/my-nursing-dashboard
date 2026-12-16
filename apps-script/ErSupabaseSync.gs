/**
 * ซิงก์แท็บ "ER_หน้าหลัง" → Supabase ตาราง er_shift_reports
 *
 * วิธีติดตั้ง (ทำครั้งเดียว)
 * 1. วางไฟล์นี้ใน Apps Script ของสเปรดชีต "รายงานเวรตรวจการ_2570" (ไฟล์ .gs ใหม่)
 * 2. Project Settings → Script properties เพิ่ม
 *      ER_SUPABASE_URL          = https://<project>.supabase.co
 *      ER_SUPABASE_SERVICE_KEY  = service_role key (Supabase → Settings → API)
 *      ER_SHEET_ID              = (ไม่บังคับ) ใส่เมื่อสคริปต์ไม่ได้ผูกกับสเปรดชีตนี้
 * 3. รัน syncAllErToSupabase() หนึ่งครั้ง เพื่อส่งข้อมูลย้อนหลังทั้งหมด
 * 4. รัน installErSyncTrigger() หนึ่งครั้ง เพื่อให้ซิงก์อัตโนมัติทุก 10 นาที
 *
 * ถ้าต้องการให้ขึ้นทันทีหลังบันทึก ให้เรียก syncErRowToSupabase(date, shift)
 * ต่อท้ายฟังก์ชันที่บันทึก ER หรือบันทึกเวรตรวจการ (date = วันที่ตารางเวร yyyy-mm-dd)
 */
var ER_SYNC_SHEET_NAMES = ['ER_หน้าหลัง', 'ER หน้าหลัง'];
var ER_SYNC_RECENT_DAYS = 7;

function syncAllErToSupabase() { return erSync_(null); }
function syncRecentErToSupabase() { return erSync_(ER_SYNC_RECENT_DAYS); }
function syncErRowToSupabase(date, shift) {
  var key = erDateText_(date) + '|' + String(shift || '').trim();
  return erSync_(null, function (row) { return row.key === key; });
}

function installErSyncTrigger() {
  ScriptApp.getProjectTriggers().forEach(function (t) {
    if (t.getHandlerFunction() === 'syncRecentErToSupabase') ScriptApp.deleteTrigger(t);
  });
  ScriptApp.newTrigger('syncRecentErToSupabase').timeBased().everyMinutes(10).create();
}

function erSync_(recentDays, filter) {
  var props = PropertiesService.getScriptProperties();
  var url = String(props.getProperty('ER_SUPABASE_URL') || '').replace(/\/+$/, '');
  var key = props.getProperty('ER_SUPABASE_SERVICE_KEY');
  if (!url || !key) throw new Error('ยังไม่ได้ตั้งค่า ER_SUPABASE_URL / ER_SUPABASE_SERVICE_KEY ใน Script properties');
  var sheetId = props.getProperty('ER_SHEET_ID');
  var ss = sheetId ? SpreadsheetApp.openById(sheetId) : SpreadsheetApp.getActiveSpreadsheet();
  var sheet = null;
  ER_SYNC_SHEET_NAMES.forEach(function (n) { sheet = sheet || ss.getSheetByName(n); });
  if (!sheet) throw new Error('ไม่พบแท็บ ' + ER_SYNC_SHEET_NAMES.join(' หรือ '));
  var values = sheet.getDataRange().getValues();
  if (values.length < 2) return 0;
  var header = values[0].map(function (h) { return String(h).trim(); });
  var col = function (name) { return header.indexOf(name); };
  var c = {
    date: col('วันที่ (ตารางเวร)'), shift: col('เวร'), total: col('ยอดผู้ป่วยทั้งหมด'), admit: col('Admit'),
    emergency: col('Emergency'), etTube: col('ใส่ ET Tube'), emsA: col('ออก EMS A'), emsB: col('ออก EMS B'),
    dead: col('ถึงแก่กรรม'), referIn: col('Refer in'), referOut: col('Refer out'), referBack: col('Refer back'),
    command: col('จำนวนสั่งการ'), erJson: col('ข้อมูล ER (JSON)'), inspJson: col('ข้อมูลเวรตรวจการ (JSON)'),
    signature: col('ลายเซ็นเวรตรวจการ')
  };
  if (c.date < 0 || c.shift < 0) throw new Error('หัวตารางชีต ER ไม่ตรง (ต้องมี "วันที่ (ตารางเวร)" และ "เวร")');
  var cutoff = recentDays ? erDateText_(new Date(Date.now() - recentDays * 864e5)) : '';
  var byKey = {};
  for (var i = 1; i < values.length; i++) {
    var r = values[i];
    var scheduleDate = erDateText_(r[c.date]);
    var shift = String(r[c.shift] || '').trim();
    if (!scheduleDate || ['เวรเช้า', 'เวรบ่าย', 'เวรดึก'].indexOf(shift) < 0) continue;
    if (cutoff && scheduleDate < cutoff) continue;
    var row = erBuildRow_(r, c, scheduleDate, shift);
    row.key = scheduleDate + '|' + shift;
    if (filter && !filter(row)) continue;
    byKey[row.report_date + '|' + shift] = row; // แถวล่างสุดชนะเมื่อซ้ำ
  }
  var rows = Object.keys(byKey).map(function (k) { var x = byKey[k]; delete x.key; return x; });
  for (var s = 0; s < rows.length; s += 50) erUpsert_(url, key, rows.slice(s, s + 50));
  return rows.length;
}

function erBuildRow_(r, c, scheduleDate, shift) {
  var er = erParseJson_(c.erJson >= 0 ? r[c.erJson] : '');
  var insp = erParseJson_(c.inspJson >= 0 ? r[c.inspJson] : '');
  var sourceDate = erDateText_(er.sourceDate);
  var reportDate = shift === 'เวรดึก' ? (sourceDate || erAddDays_(scheduleDate, 1)) : scheduleDate;
  var cell = function (idx, fallback) {
    var v = idx >= 0 ? r[idx] : '';
    return erInt_(v !== '' && v !== null ? v : fallback);
  };
  var signature = c.signature >= 0 ? String(r[c.signature] || '') : '';
  if (signature.indexOf('data:image/') !== 0) signature = '';
  return {
    report_date: reportDate, shift: shift, schedule_date: scheduleDate,
    total: cell(c.total, er.total), admit: cell(c.admit, er.admit), emergency: cell(c.emergency, er.emergency),
    et_tube: cell(c.etTube, er.etTube), ems_a: cell(c.emsA, er.emsA), ems_b: cell(c.emsB, er.emsB),
    dead: cell(c.dead, er.dead), refer_in: cell(c.referIn, er.referIn), refer_out: cell(c.referOut, er.referOut),
    refer_back: cell(c.referBack, er.referBack), command_count: cell(c.command, er.commandCount),
    er_doctors: erText_(er.erDoctors), er_nurses: erText_(er.erNurses), refer_nurse: erText_(er.referNurse),
    command_nurse: erText_(er.commandNurse), ems_staff: erText_(er.emsStaff),
    vc: Array.isArray(er.vc) ? er.vc : null, ari: Array.isArray(er.ari) ? er.ari : null,
    problems: Array.isArray(insp.problems) ? insp.problems : null,
    inspector_name: erText_(insp.name), inspector_position: erText_(insp.position),
    inspector_signature: signature || null, er_status: erText_(er.erStatus),
    er_data: Object.keys(er).length ? er : null, inspection_data: Object.keys(insp).length ? insp : null,
    synced_at: new Date().toISOString()
  };
}

function erUpsert_(url, key, rows) {
  if (!rows.length) return;
  var res = UrlFetchApp.fetch(url + '/rest/v1/er_shift_reports?on_conflict=report_date,shift', {
    method: 'post', contentType: 'application/json', muteHttpExceptions: true,
    headers: { apikey: key, Authorization: 'Bearer ' + key, Prefer: 'resolution=merge-duplicates,return=minimal' },
    payload: JSON.stringify(rows)
  });
  var code = res.getResponseCode();
  if (code >= 300) throw new Error('Supabase ' + code + ': ' + res.getContentText().slice(0, 300));
}

function erParseJson_(v) {
  if (!v) return {};
  try { var o = JSON.parse(String(v)); return o && typeof o === 'object' ? o : {}; } catch (e) { return {}; }
}
function erText_(v) { var s = v === null || v === undefined ? '' : String(v).trim(); return s || null; }
function erInt_(v) {
  if (v === null || v === undefined || String(v).trim() === '') return null;
  var n = Number(String(v).replace(/,/g, ''));
  return isFinite(n) ? Math.round(n) : null;
}
function erDateText_(v) {
  if (!v) return '';
  if (Object.prototype.toString.call(v) === '[object Date]') {
    if (isNaN(v.getTime())) return '';
    v = Utilities.formatDate(v, Session.getScriptTimeZone() || 'Asia/Bangkok', 'yyyy-MM-dd');
  }
  var m = String(v).trim().match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (!m) return '';
  var y = Number(m[1]); if (y > 2400) y -= 543; // พ.ศ. → ค.ศ.
  return y + '-' + ('0' + m[2]).slice(-2) + '-' + ('0' + m[3]).slice(-2);
}
function erAddDays_(text, days) {
  var p = text.split('-').map(Number), d = new Date(Date.UTC(p[0], p[1] - 1, p[2] + days));
  return d.toISOString().slice(0, 10);
}
