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
.er-section{margin-top:16px;color:#000;font-size:12px}
.er-section h3{font-size:13px;font-weight:bold;margin:10px 0 4px}
.er-section table{width:100%;border-collapse:collapse;table-layout:fixed}
.er-section th,.er-section td{border:1px solid #000;padding:4px;vertical-align:top;text-align:left;overflow-wrap:break-word}
.er-section th{background:#eee;text-align:center}
.er-section .er-num{text-align:center;font-weight:bold}
.er-section .er-empty{padding:12px;text-align:center;color:#555}
.er-section .er-sign{display:flex;flex-wrap:wrap;gap:16px;margin-top:12px}
.er-section .er-sign>div{flex:1 1 30%;min-width:180px;border:1px solid #000;padding:6px;min-height:90px}
.er-section .er-sign img{max-height:48px;max-width:100%;display:block;margin:4px auto}
.er-section .er-muted{color:#444;font-size:11px}
@media print{.er-section{break-before:page;page-break-before:always;margin-top:0}}
`;

const num = (v: unknown) => (v === null || v === undefined || v === '' ? '-' : String(v));
const text = (v: unknown) => (typeof v === 'string' && v.trim() ? v.trim() : '-');
const slots = (v: unknown) => (Array.isArray(v) ? v.slice(0, 3).map((x) => (x === null || x === undefined || String(x).trim() === '' ? '-' : String(x))) : ['-', '-', '-']);
// Same order as the paper form.
const SLOT_LABELS = ['08.30-12.30 น.', '12.30-16.30 น.', '16.30-20.30 น.'];

type Problem = { unit?: string; problem?: string; action?: string };

export default function ErShiftSection({ er }: { er: ErShiftReport | null }) {
  const problems: Problem[] = Array.isArray(er?.problems) ? (er!.problems as Problem[]).filter((p) => p && (p.unit || p.problem || p.action)) : [];
  const vc = slots(er?.vc), ari = slots(er?.ari);
  return (
    <section className="er-section">
      <h3>ห้องอุบัติเหตุ-ฉุกเฉิน</h3>
      {!er ? (
        <table><tbody><tr><td className="er-empty">ยังไม่มีข้อมูล ER ของวันที่และเวรนี้</td></tr></tbody></table>
      ) : (
        <>
          <table>
            <thead>
              <tr>{['ยอดผู้ป่วยทั้งหมด', 'Admit', 'Emergency', 'ใส่ ET Tube', 'ออก EMS A (ครั้ง)', 'ออก EMS B (ครั้ง)', 'ถึงแก่กรรม'].map((h) => <th key={h}>{h}</th>)}</tr>
            </thead>
            <tbody>
              <tr>{[er.total, er.admit, er.emergency, er.et_tube, er.ems_a, er.ems_b, er.dead].map((v, i) => <td key={i} className="er-num">{num(v)}</td>)}</tr>
            </tbody>
          </table>
          <table style={{ marginTop: 6 }}>
            <colgroup><col style={{ width: '22%' }} /><col /></colgroup>
            <tbody>
              <tr><th>แพทย์เวร ER</th><td>{text(er.er_doctors)}</td></tr>
              <tr><th>พยาบาลเวร ER</th><td>{text(er.er_nurses)}</td></tr>
            </tbody>
          </table>

          <h3>ข้อมูลห้องตรวจ (ยอดผู้ป่วย)</h3>
          <table>
            <thead><tr><th>คลินิก</th>{SLOT_LABELS.map((s) => <th key={s}>{s}</th>)}</tr></thead>
            <tbody>
              <tr><th>คลินิก VC</th>{vc.map((v, i) => <td key={i} className="er-num">{v}</td>)}</tr>
              <tr><th>คลินิก ARI</th>{ari.map((v, i) => <td key={i} className="er-num">{v}</td>)}</tr>
            </tbody>
          </table>

          <h3>ศูนย์ Refer / สั่งการ</h3>
          <table>
            <thead><tr>{['พยาบาลศูนย์ Refer', 'Refer in', 'Refer out', 'Refer back', 'พยาบาลสั่งการ', 'จำนวนสั่งการ'].map((h) => <th key={h}>{h}</th>)}</tr></thead>
            <tbody>
              <tr>
                <td>{text(er.refer_nurse)}</td>
                <td className="er-num">{num(er.refer_in)}</td>
                <td className="er-num">{num(er.refer_out)}</td>
                <td className="er-num">{num(er.refer_back)}</td>
                <td>{text(er.command_nurse)}</td>
                <td className="er-num">{num(er.command_count)}</td>
              </tr>
            </tbody>
          </table>
          <table style={{ marginTop: 6 }}>
            <colgroup><col style={{ width: '22%' }} /><col /></colgroup>
            <tbody><tr><th>เจ้าหน้าที่เวชกิจฉุกเฉิน</th><td>{text(er.ems_staff)}</td></tr></tbody>
          </table>
        </>
      )}

      <h3>ปัญหา/เหตุการณ์ที่เกิดขึ้น</h3>
      <table>
        <colgroup><col style={{ width: '20%' }} /><col style={{ width: '40%' }} /><col style={{ width: '40%' }} /></colgroup>
        <thead><tr><th>หน่วยงาน</th><th>ปัญหา/เหตุการณ์ที่เกิดขึ้น</th><th>การแก้ปัญหาที่ได้ดำเนินการแล้ว</th></tr></thead>
        <tbody>
          {problems.length === 0 ? (
            <tr><td colSpan={3} className="er-empty">-</td></tr>
          ) : problems.map((p, i) => (
            <tr key={i}><td>{text(p.unit)}</td><td style={{ whiteSpace: 'pre-wrap' }}>{text(p.problem)}</td><td style={{ whiteSpace: 'pre-wrap' }}>{text(p.action)}</td></tr>
          ))}
        </tbody>
      </table>

      <div className="er-sign">
        <div>
          <strong>พยาบาลเวรตรวจการ</strong>
          {er?.inspector_signature ? <img src={er.inspector_signature} alt="ลายเซ็นพยาบาลเวรตรวจการ" /> : <div style={{ height: 48 }} />}
          <div style={{ textAlign: 'center' }}>({er?.inspector_name || '..............................'})</div>
          <div className="er-muted" style={{ textAlign: 'center' }}>{er?.inspector_position || ''}</div>
        </div>
        <div><strong>ความเห็นหัวหน้าพยาบาล</strong></div>
        <div><strong>ความเห็นผู้อำนวยการ</strong></div>
      </div>
    </section>
  );
}
