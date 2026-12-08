'use client';

import { useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import {saveUnitRecord,loadUnitMonthly} from '@/lib/unitRecords/client';
import type {summarizeReadmitDischarges} from '@/lib/readmitDischarges';
import {usesManualTotals,isEr} from '@/lib/dialysisStats';

interface ReadmitCareModalProps {
  isOpen: boolean;
  onClose: () => void;
  departmentId: string | number;
  departmentName: string;
  supabase: any;
  onSuccess: () => void;
}

const shiftOptions = ['เวรเช้า', 'เวรบ่าย', 'เวรดึก'];
const severityOptions = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I'];

export default function ReadmitCareModal({
  isOpen,
  onClose,
  departmentId,
  departmentName,
  supabase,
  onSuccess,
}: ReadmitCareModalProps) {
  const [activeTab, setActiveTab] = useState<'incident' | 'summary'>('incident');
  const [saving, setSaving] = useState(false);

  const term=isEr(departmentName)?'Revisit':'Re-admit';
  // --- State ส่วนที่ 1: บันทึกอุบัติการณ์รายเคส (Re-admit) ---
  const [hn, setHn] = useState('');
  const [an, setAn] = useState('');
  const [age, setAge] = useState('');
  const [ageMonths, setAgeMonths] = useState('');
  const [ageDays, setAgeDays] = useState('');
  const [admitDate, setAdmitDate] = useState(new Date().toISOString().slice(0, 10));
  const [admitDiagnosis, setAdmitDiagnosis] = useState('');
  const [previousDischargeDate, setPreviousDischargeDate] = useState('');
  const [dischargeWard, setDischargeWard] = useState('');
  const [dischargeDiagnosis, setDischargeDiagnosis] = useState('');
  
  // สาเหตุที่ต้องมา adm ครั้งนี้
  const [causePatient, setCausePatient] = useState('');
  const [causeDischargePlanning, setCauseDischargePlanning] = useState('');
  const [causeDiseaseCondition, setCauseDiseaseCondition] = useState('');

  // --- State ส่วนที่ 2: บันทึกสรุปรายเดือน ---
  const [selectedMonthYear, setSelectedMonthYear] = useState(() => {
    const now = new Date();
    const y = now.getFullYear();
    const m = String(now.getMonth() + 1).padStart(2, '0');
    return `${y}-${m}`;
  });

  const currentYearTh = new Date().getFullYear() + 543;
  const currentMonthNum = new Date().getMonth() + 1;
  const [fiscalYear, setFiscalYear] = useState(currentYearTh);
  const [month, setMonth] = useState(currentMonthNum);
  const [prevMonthDischarges, setPrevMonthDischarges] = useState('');
  // ตุลาคม (ต้นปีงบ) หรือหน่วยงานที่ไม่มีสถิติรายเวร (ไตเทียม/ER): กรอกยอดจำหน่ายเดือนก่อนหน้าเอง
  const manualUnit=usesManualTotals(departmentName);
  const manualDischarges=manualUnit||selectedMonthYear.endsWith('-10');
  const [dischargeStats,setDischargeStats]=useState<ReturnType<typeof summarizeReadmitDischarges>|null>(null);

  // State สำหรับแสดงผลสรุปจำนวนเคส Readmit ในเดือนนั้น (อ้างอิงจาก admit_date)
  const [summaryError,setSummaryError]=useState('');
  const [totalReadmits, setTotalReadmits] = useState(0);
  const [loadingSummaryData, setLoadingSummaryData] = useState(false);

  // ดึงข้อมูลสรุปอุบัติการณ์ของเดือนที่เลือกมาแสดงโดยอ้างอิงจาก admit_date
  useEffect(() => {
    if (isOpen && activeTab === 'summary' && departmentId) {
      const controller=new AbortController();
      fetchMonthlyReadmitStats(controller.signal);
      return ()=>controller.abort();
    }
  }, [isOpen, activeTab, selectedMonthYear, departmentId]);

  const fetchMonthlyReadmitStats = async (signal?:AbortSignal) => {
    setLoadingSummaryData(true);setSummaryError('');setDischargeStats(null);setPrevMonthDischarges('');setTotalReadmits(0);
    try {
      const result=await loadUnitMonthly('readmit',departmentId,selectedMonthYear,signal);
      if(!signal?.aborted){
        setTotalReadmits(result.count);
        setDischargeStats(result.denominator.stats);
        if(!result.denominator.manual)setPrevMonthDischarges(result.denominator.stats?.total==null?'':String(result.denominator.stats.total));
      }

    } catch (error) {
      if(signal?.aborted)return;
      setSummaryError(error instanceof Error?error.message:`อ่านจำนวน ${term} ไม่สำเร็จ`);
    } finally {
      if(!signal?.aborted)setLoadingSummaryData(false);
    }
  };

  // Same as the other modals: lock page scroll while open.
  useEffect(() => {
    if (!isOpen) return;
    const before = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { document.body.style.overflow = before; };
  }, [isOpen]);

  if (!isOpen || typeof document === 'undefined') return null;

  // บันทึกข้อมูลส่วนที่ 1 (รายเคส Re-admit)
  const handleSaveIncident = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!departmentId || saving) return;

    setSaving(true);
    try {
      await saveUnitRecord('readmit-incident',{
        department_id: Number(departmentId),
        hn,
        an,
        age: age !== '' ? Number(age) : (ageMonths !== '' || ageDays !== '' ? 0 : null),
        // เด็ก: เก็บอายุเต็ม ปี เดือน วัน (รูปแบบเดียวกับที่ VNDR ส่ง)
        age_text: ageMonths !== '' || ageDays !== '' ? `${Number(age || 0)} ปี ${Number(ageMonths || 0)} เดือน ${Number(ageDays || 0)} วัน` : null,
        admit_date: admitDate || null,
        admit_diagnosis: admitDiagnosis || null,
        previous_discharge_date: previousDischargeDate || null,
        discharge_ward: dischargeWard || null,
        discharge_diagnosis: dischargeDiagnosis || null,
        cause_patient: causePatient || null,
        cause_discharge_planning: causeDischargePlanning || null,
        cause_disease_condition: causeDiseaseCondition || null,
        status: 'pending',
      });


      alert(`บันทึกข้อมูล ${term} รายเคสสำเร็จ`);
      setHn('');
      setAn('');
      setAge('');setAgeMonths('');setAgeDays('');
      setAdmitDiagnosis('');
      setPreviousDischargeDate('');
      setDischargeWard('');
      setDischargeDiagnosis('');
      setCausePatient('');
      setCauseDischargePlanning('');
      setCauseDiseaseCondition('');
      
      onSuccess();
      onClose();
    } catch (error: any) {
      alert('เกิดข้อผิดพลาด: ' + error.message);
    } finally {
      setSaving(false);
    }
  };

  // บันทึกข้อมูลส่วนที่ 2 (สรุปรายเดือน) ลงตาราง readmit_monthly_summary
  const handleSaveSummary = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!departmentId || saving) return;
    if(loadingSummaryData||summaryError||(!manualDischarges&&!dischargeStats?.complete)||prevMonthDischarges.trim()===''){alert('กรุณาตรวจสอบยอดจำหน่ายเดือนก่อนหน้าก่อนบันทึก');return;}

    setSaving(true);
    try {
      await saveUnitRecord('readmit-summary',{
        department_id: Number(departmentId),
        month: selectedMonthYear,
        prev_month_discharges: Number(prevMonthDischarges),
      });


      alert(`บันทึกข้อมูลสรุปรายเดือน ${term} สำเร็จ`);
      setPrevMonthDischarges('');
      onSuccess();
      onClose();
    } catch (error: any) {
      alert('เกิดข้อผิดพลาด: ' + error.message);
    } finally {
      setSaving(false);
    }
  };

  // Rendered on document.body above the site header (z-[100]), like the other modals.
  return createPortal(
    <div role="dialog" aria-modal="true" aria-label={`บันทึกข้อมูลผู้ป่วยกลับมารักษาซ้ำ (${term})`} className="fixed inset-0 z-[99999] flex items-center justify-center bg-black/50 p-4 overflow-y-auto">
      <div className="bg-white rounded-2xl shadow-xl max-w-3xl w-full max-h-[90vh] flex flex-col overflow-hidden">
        
        {/* Header */}
        <div className="bg-teal-700 text-white px-6 py-4 flex justify-between items-center">
          <div>
            <h2 className="text-lg font-bold">บันทึกข้อมูลผู้ป่วยกลับมารักษาซ้ำ ({term})</h2>
            <p className="text-xs text-teal-100">หน่วยงาน: {departmentName}</p>
          </div>
          <button onClick={onClose} className="text-white hover:text-gray-200 text-xl font-bold">✕</button>
        </div>

        {/* Tabs Switcher */}
        <div className="flex border-b bg-gray-50">
          <button
            type="button"
            onClick={() => setActiveTab('incident')}
            className={`flex-1 py-3 text-sm font-semibold transition border-b-2 ${
              activeTab === 'incident'
                ? 'border-teal-700 text-teal-800 bg-white shadow-sm'
                : 'border-transparent text-gray-500 hover:text-gray-700'
            }`}
          >
            ส่วนที่ 1: บันทึก {term} (เมื่อพบผู้ป่วยกลับมารักษาซ้ำ)
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('summary')}
            className={`flex-1 py-3 text-sm font-semibold transition border-b-2 ${
              activeTab === 'summary'
                ? 'border-teal-700 text-teal-800 bg-white shadow-sm'
                : 'border-transparent text-gray-500 hover:text-gray-700'
            }`}
          >
            ส่วนที่ 2: สรุปรายเดือน (บันทึกเดือนละ 1 ครั้ง)
          </button>
        </div>

        {/* Body Content */}
        <div className="flex-1 overflow-y-auto p-6">
          {activeTab === 'incident' ? (
            <form onSubmit={handleSaveIncident} className="space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4 bg-teal-50/50 p-4 rounded-xl border border-teal-100">
                <div>
                  <label className="block text-xs font-semibold text-teal-900 mb-1">HN</label>
                  <input
                    type="text"
                    placeholder="ระบุ HN"
                    value={hn}
                    onChange={(e) => setHn(e.target.value)}
                    className="w-full px-3 py-2 border rounded-lg text-sm bg-white focus:ring-2 focus:ring-teal-500"
                    required
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-teal-900 mb-1">AN</label>
                  <input
                    type="text"
                    placeholder="ระบุ AN ใหม่"
                    value={an}
                    onChange={(e) => setAn(e.target.value)}
                    className="w-full px-3 py-2 border rounded-lg text-sm bg-white focus:ring-2 focus:ring-teal-500"
                    required
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-teal-900 mb-1">อายุ <span className="font-normal text-teal-700">(เด็ก: ใส่เดือน วัน)</span></label>
                  <div className="grid grid-cols-3 gap-1.5">
                    {([['ปี',age,setAge,150],['เดือน',ageMonths,setAgeMonths,11],['วัน',ageDays,setAgeDays,30]] as const).map(([unit,value,set,max])=>(
                      <label key={unit} className="relative block">
                        <input type="number" min="0" max={max} step="1" placeholder="0" aria-label={`อายุ (${unit})`} value={value} onChange={(e) => set(e.target.value)}
                          className="w-full rounded-lg border bg-white py-2 pl-2 pr-10 text-sm [appearance:textfield] focus:ring-2 focus:ring-teal-500 [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none" />
                        <span className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 text-xs text-slate-500">{unit}</span>
                      </label>))}
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-bold text-gray-700 mb-1">วันที่ Admit</label>
                  <input
                    type="date"
                    value={admitDate}
                    onChange={(e) => setAdmitDate(e.target.value)}
                    className="w-full px-3 py-2 border rounded-lg text-sm bg-white"
                    required
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-gray-700 mb-1">โรคที่ Admit</label>
                  <input
                    type="text"
                    placeholder="ระบุโรคที่มารักษาซ้ำ"
                    value={admitDiagnosis}
                    onChange={(e) => setAdmitDiagnosis(e.target.value)}
                    className="w-full px-3 py-2 border rounded-lg text-sm bg-white"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs font-bold text-gray-700 mb-1">วันที่จำหน่ายครั้งที่แล้ว</label>
                  <input
                    type="date"
                    value={previousDischargeDate}
                    onChange={(e) => setPreviousDischargeDate(e.target.value)}
                    className="w-full px-3 py-2 border rounded-lg text-sm bg-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-gray-700 mb-1">จำหน่ายจากหอผู้ป่วย</label>
                  <input
                    type="text"
                    placeholder="ระบุหอผู้ป่วยเดิม"
                    value={dischargeWard}
                    onChange={(e) => setDischargeWard(e.target.value)}
                    className="w-full px-3 py-2 border rounded-lg text-sm bg-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-gray-700 mb-1">โรคที่จำหน่าย</label>
                  <input
                    type="text"
                    placeholder="ระบุโรคเดิมที่จำหน่าย"
                    value={dischargeDiagnosis}
                    onChange={(e) => setDischargeDiagnosis(e.target.value)}
                    className="w-full px-3 py-2 border rounded-lg text-sm bg-white"
                  />
                </div>
              </div>

              {/* ส่วนสาเหตุที่ต้องมา adm ครั้งนี้ */}
              <div className="border border-teal-200 p-4 rounded-xl space-y-3 bg-teal-50/30">
                <label className="block text-xs font-bold text-teal-900 uppercase tracking-wider">
                  สาเหตุที่ต้องมา adm ครั้งนี้
                </label>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                  <div>
                    <span className="text-xs font-semibold text-gray-600">ด้านผู้ป่วย</span>
                    <textarea rows={2} placeholder="สาเหตุด้านผู้ป่วย..." value={causePatient} onChange={(e) => setCausePatient(e.target.value)} className="w-full mt-1 px-3 py-1.5 border rounded-lg text-xs bg-white" />
                  </div>
                  <div>
                    <span className="text-xs font-semibold text-gray-600">การปฏิบัติตัวจากการวางแผนจำหน่าย</span>
                    <textarea rows={2} placeholder="สาเหตุการปฏิบัติตัว..." value={causeDischargePlanning} onChange={(e) => setCauseDischargePlanning(e.target.value)} className="w-full mt-1 px-3 py-1.5 border rounded-lg text-xs bg-white" />
                  </div>
                  <div>
                    <span className="text-xs font-semibold text-gray-600">ภาวะโรค</span>
                    <textarea rows={2} placeholder="สาเหตุด้านภาวะโรค..." value={causeDiseaseCondition} onChange={(e) => setCauseDiseaseCondition(e.target.value)} className="w-full mt-1 px-3 py-1.5 border rounded-lg text-xs bg-white" />
                  </div>
                </div>
              </div>

              <div className="flex justify-end gap-3 pt-4 border-t">
                <button type="button" onClick={onClose} className="px-5 py-2 border rounded-lg text-gray-700 hover:bg-gray-100 text-sm font-medium">ยกเลิก</button>
                <button type="submit" disabled={saving || loadingSummaryData || !!summaryError || (!manualDischarges && !dischargeStats?.complete) || prevMonthDischarges.trim()===''} className="px-6 py-2 bg-teal-700 hover:bg-teal-800 text-white rounded-lg text-sm font-bold shadow disabled:opacity-50">
                  {saving ? 'กำลังบันทึก...' : `บันทึก ${term}`}
                </button>
              </div>
            </form>
          ) : (
            /* ================= FORM ส่วนที่ 2 (สรุปรายเดือน) ================= */
            <form onSubmit={handleSaveSummary} className="space-y-4">
              <div className="bg-teal-50 p-4 rounded-xl border border-teal-200 space-y-4">
                <h3 className="text-sm font-bold text-teal-900">สรุปข้อมูลรายเดือน {term}</h3>
                
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-bold text-gray-700 mb-1">ประจำเดือน (Month)</label>
                    <input
                      type="month"
                      value={selectedMonthYear}
                      onChange={(e) => {
                        const val = e.target.value;
                        setSelectedMonthYear(val);
                        if (val) {
                          const [y, m] = val.split('-');
                          setFiscalYear(Number(y) + 543);
                          setMonth(Number(m));
                        }
                      }}
                      className="w-full px-3 py-2 border rounded-lg text-sm bg-white font-semibold focus:ring-2 focus:ring-teal-500"
                      required
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-gray-700 mb-1">ยอดจำหน่ายแพทย์อนุญาตเดือนก่อนหน้า</label>
                    <input
                      type="number"
                      min="0"
                      placeholder={manualDischarges?(manualUnit?'กรอกยอดจำหน่ายเดือนก่อนหน้า':'กรอกยอดเดือนกันยายน'):'รอข้อมูลสถิติเดือนก่อนหน้า'}
                      readOnly={!manualDischarges}
                      disabled={loadingSummaryData}
                      value={prevMonthDischarges}
                      onChange={(e) => setPrevMonthDischarges(e.target.value)}
                      className="w-full px-3 py-2 border rounded-lg text-sm bg-white font-semibold focus:ring-2 focus:ring-teal-500"
                      required
                    />
                  </div>
                </div>

                <p className="text-xs text-gray-600">{manualDischarges?(manualUnit?'กรอกยอดจำหน่ายแพทย์อนุญาตของเดือนก่อนหน้าด้วยตนเอง (หน่วยงานนี้ไม่มีสถิติรายเวร)':'เดือนตุลาคม: กรอกยอดจำหน่ายแพทย์อนุญาตของเดือนกันยายนด้วยตนเอง'):'ดึงยอดจำหน่ายแพทย์อนุญาตจากสถิติหอผู้ป่วยเดือนก่อนหน้าอัตโนมัติ ไม่รวมย้ายไปและเสียชีวิต'}</p>
                {!manualDischarges && dischargeStats && !dischargeStats.complete && (
                  <div role="alert" className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
                    สถิติเดือน {dischargeStats.month} ยังไม่ครบ/ต้องแก้ไข {dischargeStats.valid}/{dischargeStats.expected} เวร
                    <details className="mt-1"><summary className="cursor-pointer">ดูวันที่และเวรที่ต้องตรวจสอบ</summary>
                      {dischargeStats.missing.length>0&&<p>ขาด: {dischargeStats.missing.join(', ')}</p>}
                      {dischargeStats.duplicate.length>0&&<p>ซ้ำ: {dischargeStats.duplicate.join(', ')}</p>}
                      {dischargeStats.invalid.length>0&&<p>ยอดไม่ถูกต้อง: {dischargeStats.invalid.join(', ')}</p>}
                    </details>
                  </div>
                )}
                {summaryError && <p role="alert" className="text-sm text-red-700">{summaryError}</p>}
                {/* กล่องแสดงผลจำนวนการ Re-admit ที่ดึงจากวันที่ Admit ในรายเคสโดยอัตโนมัติ */}
                <div className="bg-white p-3 rounded-lg border border-teal-200 text-center">
                  <span className="text-xs text-gray-500 block">จำนวนการ {term} ในเดือนนี้ (คำนวณจากวันที่ Admit ในระบบรายเคส)</span>
                  <span className="text-xl font-bold text-teal-800">
                    {loadingSummaryData ? 'กำลังโหลด...' : summaryError ? 'อ่านข้อมูลไม่สำเร็จ' : `${totalReadmits} ครั้ง`}
                  </span>
                </div>

                <p className="text-xs text-gray-500">* ข้อมูลจำนวนการ {term} ด้านบนจะถูกนำไปบันทึกพร้อมยอดจำหน่ายเดือนที่แล้ว เพื่อใช้คำนวณอัตราการกลับมารักษาซ้ำต่อไป</p>
              </div>

              <div className="flex justify-end gap-3 pt-4 border-t">
                <button type="button" onClick={onClose} className="px-5 py-2 border rounded-lg text-gray-700 hover:bg-gray-100 text-sm font-medium">ยกเลิก</button>
                <button type="submit" disabled={saving || loadingSummaryData || !!summaryError || (!manualDischarges && !dischargeStats?.complete) || prevMonthDischarges.trim()===''} className="px-6 py-2 bg-teal-700 hover:bg-teal-800 text-white rounded-lg text-sm font-bold shadow disabled:opacity-50">
                  {saving ? 'กำลังบันทึก...' : 'บันทึกข้อมูลรายเดือน'}
                </button>
              </div>
            </form>
          )}
        </div>

      </div>
    </div>,
    document.body
  );
}
