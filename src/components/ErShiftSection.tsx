// ER back page ("หน้าหลัง") of the inspection report. Styled with plain classes
// (not Tailwind) so the print popup, which only receives erSectionCss, renders it too.
export type ErShiftReport = {
  total?: number | null; admit?: number | null; emergency?: number | null; et_tube?: number | null;
  ems_a?: number | null; ems_b?: number | null; dead?: number | null;
  refer_in?: number | null; refer_out?: number | null; refer_back?: number | null; command_count?: number | null;
  er_doctors?: string | null; er_nurses?: string | null; refer_nurse?: string | null;
  command_nurse?: string | null; ems_staff?: string | null;
  vc?: unknown; ari?: unknown; problems?: unknown;
  inspector_name?: string | null; inspector_position?: string | null; inspector_signature?: string | null;
  er_status?: string | null;
};

export const erSectionCss = `
.er-section{color:#000;font-size:13px;margin-top:24px;font-family:'TH Sarabun PSK','Sarabun',Tahoma,sans-serif}
.er-section .er-head{text-align:center;margin-bottom:8px}
.er-section .er-head h2{font-size:18px;font-weight:bold;margin:0}
.er-section .er-head div{font-size:14px;margin-top:2px}
.er-section table{width:100%;border-collapse:collapse;table-layout:fixed}
.er-section td,.er-section th{border:1px solid #000;padding:2px 6px;height:24px;vertical-align:middle;text-align:left;overflow-wrap:break-word;font-weight:normal}
.er-section .er-title{text-align:center;font-weight:bold}
.er-section .er-center{text-align:center}
.er-section .er-v{display:inline-block;min-width:22px;text-align:center;font-weight:bold}
.er-section .er-diag{position:relative;padding:0;background:linear-gradient(to top right,transparent calc(50% - .6px),#000 calc(50% - .6px),#000 calc(50% + .6px),transparent calc(50% + .6px))}
.er-section .er-edit{outline:none}
@media screen{.er-section .er-edit{background:#fffbeb;cursor:text}.er-section .er-edit:focus{background:#fef3c7;box-shadow:inset 0 0 0 2px #f59e0b}}
.er-section .er-problems{border-top:0}
.er-section .er-problems th{text-align:center;font-weight:bold}
.er-section .er-problems td{height:26px;vertical-align:top;white-space:pre-wrap}
.er-section .er-foot{display:flex;gap:24px;margin-top:14px}
.er-section .er-sign-left{flex:0 0 40%;text-align:center;padding-top:30px;line-height:1.6}
.er-section .er-sign-left img{display:inline-block;max-height:40px;max-width:60%;vertical-align:middle}
.er-section .er-comment-right{flex:1}
.er-section .er-comment-title{font-weight:bold;margin-top:6px}
.er-section .er-line{border-bottom:1px dotted #555;height:26px}
.er-section .er-signline{text-align:center;margin-top:8px}
@media print{.er-section{break-before:page;page-break-before:always;margin-top:0}.er-section td,.er-section th{height:21px}.er-section .er-problems td{height:22px}}
`;

const has = (v: unknown) => v !== null && v !== undefined && String(v).trim() !== '';
const V = ({ v }: { v: unknown }) => <span className="er-v">{has(v) ? String(v) : ''}</span>;
const txt = (v: unknown) => (typeof v === 'string' ? v.trim() : '');
// Paper-form order of the clinic rows; vc/ari array index follows the same order.
const SLOT_LABELS = ['16.30 - 20.30 น.', '12.30 - 16.30 น.', '08.30 - 12.30 น.'];

// A clinic slot holds "แพทย์เวร + ยอดผู้ป่วย": accepts {doctor,count}, "doctor/count" or a plain value.
function slot(list: unknown, i: number): { doctor: string; count: string } {
  const x = Array.isArray(list) ? list[i] : undefined;
  if (x && typeof x === 'object') {
    const o = x as Record<string, unknown>;
    return { doctor: has(o.doctor) ? String(o.doctor) : '', count: has(o.count) ? String(o.count) : has(o.total) ? String(o.total) : '' };
  }
  if (!has(x)) return { doctor: '', count: '' };
  const t = String(x).trim(), m = t.match(/^(.*?)[/|]\s*(\d+)\s*$/);
  if (m) return { doctor: m[1].trim(), count: m[2] };
  return /^\d+$/.test(t) ? { doctor: '', count: t } : { doctor: t, count: '' };
}
// เวรดึก: คลินิกปิด ขีดทแยง • เวรเช้า/บ่าย: ช่องว่างพิมพ์เพิ่มได้ก่อนสั่งพิมพ์ (ไม่บันทึกกลับ)
const ClinicCell = ({ list, i, night }: { list: unknown; i: number; night: boolean }) => {
  if (night) return <td className="er-diag" />;
  const s = slot(list, i), text = [s.doctor, s.count].filter(Boolean).join(' ');
  return <td className="er-edit" contentEditable suppressContentEditableWarning title="พิมพ์แพทย์เวร + ยอดผู้ป่วย">{text}</td>;
};

type Problem = { unit?: string; problem?: string; action?: string };

export default function ErShiftSection({ er, dateText, shift }: { er: ErShiftReport | null; dateText: string; shift: string }) {
  const e = er || {}, night = shift === 'เวรดึก';
  const problems: Problem[] = Array.isArray(e.problems) ? (e.problems as Problem[]).filter((p) => p && (p.unit || p.problem || p.action)) : [];
  const rows = [...problems, ...Array.from({ length: Math.max(0, 20 - problems.length) }, () => ({} as Problem))];
  return (
    <section className="er-section">
      <div className="er-head">
        <h2>รายงานพยาบาลเวรตรวจการ โรงพยาบาลวชิระภูเก็ต จังหวัดภูเก็ต</h2>
        <div>{dateText}&nbsp; {shift} • หน้าหลัง{(!er || (er.total == null && er.er_status == null)) && ' (ยังไม่มีข้อมูลจาก ER)'}</div>
      </div>
      <table>
        <colgroup><col style={{ width: '31%' }} /><col style={{ width: '17%' }} /><col style={{ width: '26%' }} /><col style={{ width: '26%' }} /></colgroup>
        <tbody>
          <tr>
            <td className="er-title">ห้องอุบัติเหตุ - ฉุกเฉิน</td>
            <td className="er-title" rowSpan={2}>ข้อมูลห้องตรวจ</td>
            <td className="er-title">คลินิก VC</td>
            <td className="er-title">คลินิก ARI</td>
          </tr>
          <tr>
            <td>ยอดผู้ป่วยทั้งหมด <V v={e.total} /> ราย</td>
            <td className="er-center">แพทย์เวร + ยอดผู้ป่วย</td>
            <td className="er-center">แพทย์เวร + ยอดผู้ป่วย</td>
          </tr>
          <tr><td>Admit <V v={e.admit} /> ราย</td><td>{SLOT_LABELS[0]}</td><ClinicCell list={e.vc} i={0} night={night} /><ClinicCell list={e.ari} i={0} night={night} /></tr>
          <tr><td>Emergency <V v={e.emergency} /> ราย</td><td>{SLOT_LABELS[1]}</td><ClinicCell list={e.vc} i={1} night={night} /><ClinicCell list={e.ari} i={1} night={night} /></tr>
          <tr><td>ใส่ ET Tube <V v={e.et_tube} /> ราย</td><td>{SLOT_LABELS[2]}</td><ClinicCell list={e.vc} i={2} night={night} /><ClinicCell list={e.ari} i={2} night={night} /></tr>
          <tr><td>ออก EMS A <V v={e.ems_a} /> ครั้ง&nbsp; B <V v={e.ems_b} /> ครั้ง</td><td>พยาบาลห้องตรวจ</td><td colSpan={2}></td></tr>
          <tr><td>ถึงแก่กรรม <V v={e.dead} /> ราย</td><td>พยาบาลห้องฉีดยา</td><td></td><td>พยาบาลห้องทำแผล :</td></tr>
          <tr>
            <td colSpan={2}>แพทย์เวร ER : {txt(e.er_doctors)}</td>
            <td>พยาบาลศูนย์ Refer : {txt(e.refer_nurse)}</td>
            <td>จำนวน refer in <V v={e.refer_in} /> out <V v={e.refer_out} /> back <V v={e.refer_back} /></td>
          </tr>
          <tr>
            <td colSpan={2} rowSpan={2} style={{ verticalAlign: 'top' }}>พยาบาลเวร ER : {txt(e.er_nurses)}</td>
            <td>พยาบาลสั่งการ : {txt(e.command_nurse)}</td>
            <td>จำนวนสั่งการ <V v={e.command_count} /> ราย</td>
          </tr>
          <tr><td colSpan={2}>เจ้าหน้าที่เวชกิจฉุกเฉิน : {txt(e.ems_staff)}</td></tr>
        </tbody>
      </table>
      <table className="er-problems">
        <colgroup><col style={{ width: '12%' }} /><col style={{ width: '36%' }} /><col style={{ width: '52%' }} /></colgroup>
        <thead><tr><th>หน่วยงาน</th><th>ปัญหา/ เหตุการณ์ที่เกิดขึ้น</th><th>การแก้ปัญหาที่ได้ดำเนินการแล้ว</th></tr></thead>
        <tbody>
          {rows.map((p, i) => <tr key={i}><td>{txt(p.unit)}</td><td>{txt(p.problem)}</td><td>{txt(p.action)}</td></tr>)}
        </tbody>
      </table>
      <div className="er-foot">
        <div className="er-sign-left">
          {e.inspector_signature
            ? <div>ลงชื่อ <img src={e.inspector_signature} alt="ลายเซ็นพยาบาลเวรตรวจการ" /></div>
            : <div>ลงชื่อ .............................................</div>}
          <div>( {e.inspector_name || '.............................................'} )</div>
          <div>พยาบาลเวรตรวจการ</div>
        </div>
        <div className="er-comment-right">
          <div className="er-comment-title" style={{ textAlign: 'center' }}>ความเห็นหัวหน้าพยาบาล</div>
          <div className="er-line" /><div className="er-line" /><div className="er-line" />
          <div className="er-signline">ลงชื่อ............................................. หัวหน้าพยาบาล</div>
        </div>
      </div>
      <div className="er-comment-title">ความเห็นผู้อำนวยการ</div>
      <div className="er-line" /><div className="er-line" /><div className="er-line" />
      <div className="er-signline" style={{ textAlign: 'right' }}>ลงชื่อ............................................. ผู้อำนวยการโรงพยาบาล</div>
    </section>
  );
}
