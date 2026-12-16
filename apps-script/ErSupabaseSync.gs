/**
 * ส่งแท็บ "ER_หน้าหลัง" → Supabase ตาราง er_shift_reports
 * ใช้ได้ทั้งในโปรเจกต์ VNDR ER (ส่งทันทีเมื่อกดบันทึก/ส่งเวรตรวจการ) และในโปรเจกต์ของไฟล์รายงานเวรตรวจการ
 *
 * Script properties
 *   ER_SUPABASE_URL          = https://<project>.supabase.co
 *   ER_SUPABASE_SERVICE_KEY  = service_role key (Supabase → Settings → API)
 *   ไฟล์ต้นทาง: ER_SHEET_ID หรือ SHIFT_REPORT_SPREADSHEET_ID (VNDR ER มีอยู่แล้ว) ถ้าไม่ตั้งใช้ไฟล์ที่ผูกกับสคริปต์
 *
 * VNDR ER: ใน pushShiftReportEr_ (ShiftReportLink.gs) หลังบรรทัด sh.getRange(rowNo, 1, 1, row.length)...setValues(...)
 *   เพิ่ม  pushErSheetRowToSupabase(sh, rowNo);
 * ส่งย้อนหลังครั้งเดียว: รัน syncAllErToSupabase()
 * ตัวสำรอง (ไม่บังคับ): รัน installErSyncTrigger() ครั้งเดียว ให้ซิงก์ 7 วันล่าสุดทุก 10 นาที
 *   (ช่วยดึงปัญหา/เหตุการณ์และลายเซ็นที่เวรตรวจการบันทึกภายหลังด้วย)
 */
var ER_SYNC_SHEET_NAMES = ['ER_หน้าหลัง', 'ER หน้าหลัง'];
var ER_SYNC_RECENT_DAYS = 7;

function syncAllErToSupabase() { return erSbSync_(null); }
function syncRecentErToSupabase() { return erSbSync_(ER_SYNC_RECENT_DAYS); }
function syncErRowToSupabase(date, shift) {
  var key = erSbDate_(date) + '|' + String(shift || '').trim();
  return erSbSync_(null, function (row) { return row.key === key; });
}

/** ส่งแถวเดียว (หลังเขียนลงชีต) ไม่ throw: คืน {ok:true} หรือ {ok:false,error} */
function pushErSheetRowToSupabase(sheet, rowNo) {
  try {
    var cfg = erSbConfig_(), lastCol = sheet.getLastColumn();
    var c = erSbColumns_(sheet.getRange(1, 1, 1, lastCol).getValues()[0]);
    var r = sheet.getRange(rowNo, 1, 1, lastCol).getValues()[0];
    var scheduleDate = erSbDate_(r[c.date]), shift = String(r[c.shift] || '').trim();
    if (!scheduleDate || ['เวรเช้า', 'เวรบ่าย', 'เวรดึก'].indexOf(shift) < 0) return {ok: false, error: 'แถวไม่มีวันที่/เวร'};
    erSbUpsert_(cfg.url, cfg.key, [erSbBuildRow_(r, c, scheduleDate, shift)]);
    return {ok: true};
  } catch (e) {
    console.warn('ส่ง ER เข้า Supabase ไม่สำเร็จ: ' + (e.message || e));
    return {ok: false, error: String(e.message || e).slice(0, 300)};
  }
}

function installErSyncTrigger() {
  ScriptApp.getProjectTriggers().forEach(function (t) {
    if (t.getHandlerFunction() === 'syncRecentErToSupabase') ScriptApp.deleteTrigger(t);
  });
  ScriptApp.newTrigger('syncRecentErToSupabase').timeBased().everyMinutes(10).create();
}

function erSbConfig_() {
  var props = PropertiesService.getScriptProperties();
  var url = String(props.getProperty('ER_SUPABASE_URL') || '').trim().replace(/\/+$/, '');
  var key = String(props.getProperty('ER_SUPABASE_SERVICE_KEY') || '').trim();
  if (!url || !key) throw new Error('ยังไม่ได้ตั้งค่า ER_SUPABASE_URL / ER_SUPABASE_SERVICE_KEY ใน Script properties');
  var raw = String(props.getProperty('ER_SHEET_ID') || props.getProperty('SHIFT_REPORT_SPREADSHEET_ID') || '').trim();
  var m = raw.match(/\/d\/([A-Za-z0-9_-]{20,})/);
  return {url: url, key: key, sheetId: m ? m[1] : raw};
}

function erSbColumns_(headerRow) {
  var header = headerRow.map(function (h) { return String(h).trim(); });
  var col = function (name) { return header.indexOf(name); };
  var c = {
    date: col('วันที่ (ตารางเวร)'), shift: col('เวร'), total: col('ยอดผู้ป่วยทั้งหมด'), admit: col('Admit'),
    emergency: col('Emergency'), etTube: col('ใส่ ET Tube'), emsA: col('ออก EMS A'), emsB: col('ออก EMS B'),
    dead: col('ถึงแก่กรรม'), referIn: col('Refer in'), referOut: col('Refer out'), referBack: col('Refer back'),
    command: col('จำนวนสั่งการ'), erJson: col('ข้อมูล ER (JSON)'), inspJson: col('ข้อมูลเวรตรวจการ (JSON)'),
    signature: col('ลายเซ็นเวรตรวจการ')
  };
  if (c.date < 0 || c.shift < 0) throw new Error('หัวตารางชีต ER ไม่ตรง (ต้องมี "วันที่ (ตารางเวร)" และ "เวร")');
  return c;
}

function erSbSync_(recentDays, filter) {
  var cfg = erSbConfig_();
  var ss = cfg.sheetId ? SpreadsheetApp.openById(cfg.sheetId) : SpreadsheetApp.getActiveSpreadsheet();
  var sheet = null;
  ER_SYNC_SHEET_NAMES.forEach(function (n) { sheet = sheet || ss.getSheetByName(n); });
  if (!sheet) throw new Error('ไม่พบแท็บ ' + ER_SYNC_SHEET_NAMES.join(' หรือ '));
  var values = sheet.getDataRange().getValues();
  if (values.length < 2) return 0;
  var c = erSbColumns_(values[0]);
  var cutoff = recentDays ? erSbDate_(new Date(Date.now() - recentDays * 864e5)) : '';
  var byKey = {};
  for (var i = 1; i < values.length; i++) {
    var r = values[i];
    var scheduleDate = erSbDate_(r[c.date]);
    var shift = String(r[c.shift] || '').trim();
    if (!scheduleDate || ['เวรเช้า', 'เวรบ่าย', 'เวรดึก'].indexOf(shift) < 0) continue;
    if (cutoff && scheduleDate < cutoff) continue;
    var row = erSbBuildRow_(r, c, scheduleDate, shift);
    row.key = scheduleDate + '|' + shift;
    if (filter && !filter(row)) continue;
    byKey[row.report_date + '|' + shift] = row; // แถวล่างสุดชนะเมื่อซ้ำ
  }
  var rows = Object.keys(byKey).map(function (k) { var x = byKey[k]; delete x.key; return x; });
  for (var s = 0; s < rows.length; s += 50) erSbUpsert_(cfg.url, cfg.key, rows.slice(s, s + 50));
  return rows.length;
}

function erSbBuildRow_(r, c, scheduleDate, shift) {
  var er = erSbJson_(c.erJson >= 0 ? r[c.erJson] : '');
  var insp = erSbJson_(c.inspJson >= 0 ? r[c.inspJson] : '');
  var sourceDate = erSbDate_(er.sourceDate);
  var reportDate = shift === 'เวรดึก' ? (sourceDate || erSbAddDays_(scheduleDate, 1)) : scheduleDate;
  var cell = function (idx, fallback) {
    var v = idx >= 0 ? r[idx] : '';
    return erSbInt_(v !== '' && v !== null ? v : fallback);
  };
  var signature = c.signature >= 0 ? String(r[c.signature] || '') : '';
  if (signature.indexOf('data:image/') !== 0) signature = '';
  return {
    report_date: reportDate, shift: shift, schedule_date: scheduleDate,
    total: cell(c.total, er.total), admit: cell(c.admit, er.admit), emergency: cell(c.emergency, er.emergency),
    et_tube: cell(c.etTube, er.etTube), ems_a: cell(c.emsA, er.emsA), ems_b: cell(c.emsB, er.emsB),
    dead: cell(c.dead, er.dead), refer_in: cell(c.referIn, er.referIn), refer_out: cell(c.referOut, er.referOut),
    refer_back: cell(c.referBack, er.referBack), command_count: cell(c.command, er.commandCount),
    er_doctors: erSbText_(er.erDoctors), er_nurses: erSbText_(er.erNurses), refer_nurse: erSbText_(er.referNurse),
    command_nurse: erSbText_(er.commandNurse), ems_staff: erSbText_(er.emsStaff),
    vc: Array.isArray(er.vc) ? er.vc : null, ari: Array.isArray(er.ari) ? er.ari : null,
    problems: Array.isArray(insp.problems) ? insp.problems : null,
    inspector_name: erSbText_(insp.name), inspector_position: erSbText_(insp.position),
    inspector_signature: signature || null, er_status: erSbText_(er.erStatus),
    er_data: Object.keys(er).length ? er : null, inspection_data: Object.keys(insp).length ? insp : null,
    synced_at: new Date().toISOString()
  };
}

function erSbUpsert_(url, key, rows) {
  if (!rows.length) return;
  var res = UrlFetchApp.fetch(url + '/rest/v1/er_shift_reports?on_conflict=report_date,shift', {
    method: 'post', contentType: 'application/json', muteHttpExceptions: true,
    headers: { apikey: key, Authorization: 'Bearer ' + key, Prefer: 'resolution=merge-duplicates,return=minimal' },
    payload: JSON.stringify(rows)
  });
  var code = res.getResponseCode();
  if (code >= 300) throw new Error('Supabase ' + code + ': ' + res.getContentText().slice(0, 300));
}

function erSbJson_(v) {
  if (!v) return {};
  try { var o = JSON.parse(String(v)); return o && typeof o === 'object' ? o : {}; } catch (e) { return {}; }
}
function erSbText_(v) { var s = v === null || v === undefined ? '' : String(v).trim(); return s || null; }
function erSbInt_(v) {
  if (v === null || v === undefined || String(v).trim() === '') return null;
  var n = Number(String(v).replace(/,/g, ''));
  return isFinite(n) ? Math.round(n) : null;
}
function erSbDate_(v) {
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
function erSbAddDays_(text, days) {
  var p = text.split('-').map(Number), d = new Date(Date.UTC(p[0], p[1] - 1, p[2] + days));
  return d.toISOString().slice(0, 10);
}
