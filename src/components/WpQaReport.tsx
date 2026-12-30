'use client';
import { ReportStatusIcon, ReportStatusLegend, ReportValue, MonthlyTableViewport } from '@/components/MonthlyReportStatus';
import { sortMonthlyDepartments } from '@/lib/monthlyReportDepartments';
import ReportMonthHeading from '@/components/ReportMonthHeading';
import {ExecutiveSummary,ReportViewSwitch,ReportViewTabs,type ReportView} from '@/components/ExecutiveSummary';
import WpTopFailing from '@/components/WpTopFailing';
import { resolveWpFormType } from '@/lib/wpFormType';

import React, { useState, useEffect, useMemo, useRef } from 'react';
import { useCanExport } from '@/lib/roleContext';

interface Department {
  id: number | string;
  name: string;
  group?: string | null;
}

interface WpRecord {
  id?: number;
  fiscal_year: number | string;
  department_id: number | string;
  month: number;
  name: string;
  wp: number | null;
  pending?: boolean;
  evaluated?: number;
  practiced?: number;
  reasons?: string[];
}

type IndicatorScore = { name: string; score: number; reasons?: string[] };

const MONTHS = ['OCT', 'NOV', 'DEC', 'JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP'];

interface TableRow {
  departmentId?: string;
  monthlyDetails: IndicatorScore[][];
  annualDetails: IndicatorScore[];
  labelName: string;
  months: (number | string)[];
  pendingMonths: Set<number>;
  average: number | string;
  ipd?: boolean;
  rawName?: string;
}

// ลำดับแสดง: IPD ทั่วไป → ไตเทียม → เวชศาสตร์ใต้น้ำ (ท้ายกลุ่ม IPD) → นอก IPD: OPD, OR, วิสัญญี, ER, ห้องคลอด
const NON_IPD_ORDER = ['opd', 'or', 'anesthesia', 'er', 'lr'];
function wpRowOrder(r: { ipd?: boolean; rawName?: string; labelName: string }): number {
  const name = r.rawName ?? r.labelName;
  if (r.ipd) return /ไตเทียม|dialysis|ฟอกเลือด/i.test(name) ? 1 : /เวชศา(?:สต|ส|ต)ร?์?ใต้น้ำ|hbot|hyperbaric/i.test(name) ? 2 : 0;
  return 10 + NON_IPD_ORDER.indexOf(resolveWpFormType(name));
}

type WpGroup = { key: 'ipd' | 'non'; label: string; rows: TableRow[]; pass: number; total: number; percent: number | null; monthly: (number | null)[] };
const OPD_ID = 'opd';
const WP_GROUPS: { key: WpGroup['key']; label: string }[] = [{ key: 'ipd', label: 'หน่วยงาน IPD' }, { key: 'non', label: 'หน่วยงานนอก IPD' }];

/** รายงาน WP/QA · initialDept = หน่วยงานที่เปิดไว้ก่อน (เช่น 'opd' ในหน้า OPD รวม) */
export default function WpQaReport({ initialDept = '' }: { initialDept?: string } = {}) {
  const canExport = useCanExport();
  const [selectedYear, setSelectedYear] = useState<string>('2570');
  const [exportMonth, setExportMonth] = useState(10);
  const [view, setView] = useState<ReportView>('summary');
  const [selectedDept, setSelectedDept] = useState<string>(initialDept); // ค่าว่าง = ภาพรวมทุกหน่วยงาน
  const [departments, setDepartments] = useState<Department[]>([]);
  const [rawData, setRawData] = useState<WpRecord[]>([]);
  const [opdUnits, setOpdUnits] = useState<Department[]>([]);
  const [opdItems, setOpdItems] = useState<WpRecord[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [loadError,setLoadError]=useState('');
  const [invalidRows,setInvalidRows]=useState(0);

  const [detail, setDetail] = useState<{ title: string; scores: IndicatorScore[] } | null>(null);
  const detailPanel = useRef<HTMLDivElement>(null);
  const closeTimer = useRef<number | undefined>(undefined);

  useEffect(() => () => window.clearTimeout(closeTimer.current), []);

  function closeDetail() {
    window.clearTimeout(closeTimer.current);
    detailPanel.current?.hidePopover();
  }

  function showDetail(anchor: HTMLButtonElement, title: string, scores: IndicatorScore[]) {
    window.clearTimeout(closeTimer.current);
    const panel = detailPanel.current;
    if (!panel) return;
    const rect = anchor.getBoundingClientRect();
    const width = Math.min(440, window.innerWidth - 16);
    const below = window.innerHeight - rect.bottom - 8;
    const above = rect.top - 8;
    const showBelow = below >= 240 || below >= above;
    panel.style.width = width + 'px';
    panel.style.left = Math.max(8, Math.min(rect.left, window.innerWidth - width - 8)) + 'px';
    panel.style.maxHeight = Math.min(340, showBelow ? below : above) + 'px';
    panel.style.top = showBelow ? rect.bottom + 'px' : 'auto';
    panel.style.bottom = showBelow ? 'auto' : window.innerHeight - rect.top + 'px';
    setDetail({ title, scores });
    if (!panel.matches(':popover-open')) panel.showPopover();
  }

  function scoreButton(row: TableRow, value: number | string, className: string, monthIndex?: number) {
    const title = row.labelName + ' · ' + (monthIndex === undefined ? 'เฉลี่ยทั้งปี' : MONTHS[monthIndex]);
    const month = monthIndex === undefined ? undefined : (monthIndex + 9) % 12 + 1;
    const scores = monthIndex === undefined ? row.annualDetails : row.monthlyDetails[monthIndex].map(score => ({
      ...score,
      reasons: [...rawData, ...opdItems].find(item => Number(item.fiscal_year) === Number(selectedYear) && item.month === month
        && String(item.department_id) === (row.departmentId ?? selectedDept) && item.name === score.name)?.reasons,
    }));
    const open = (event: React.SyntheticEvent<HTMLButtonElement>) => showDetail(event.currentTarget, title, scores);
    return <button type="button" className={className + ' cursor-pointer focus-visible:outline focus-visible:outline-purple-500'}
      aria-label={title + ' ' + Number(value).toFixed(1) + '% ดูรายละเอียด'}
      onClick={open}>
      {Number(value).toFixed(1)}
    </button>;
  }

  useEffect(() => {
    const controller=new AbortController();
    setLoading(true);setLoadError('');
    (async()=>{try{
      const response=await fetch('/api/wp-qa-report',{cache:'no-store',signal:controller.signal});
      const result=await response.json();
      if(!response.ok||!Array.isArray(result.items)||!Array.isArray(result.departments))throw new Error(result.error||'อ่านรายงาน WP/QA ไม่สำเร็จ');
      if(controller.signal.aborted)return;
      setRawData(result.items);setDepartments(result.departments);setOpdUnits(Array.isArray(result.opdUnits)?result.opdUnits:[]);setOpdItems(Array.isArray(result.opdItems)?result.opdItems:[]);setInvalidRows(result.invalid||0);
    }catch(error){if(!controller.signal.aborted){setRawData([]);setDepartments([]);setLoadError(error instanceof Error?error.message:'อ่านรายงาน WP/QA ไม่สำเร็จ');}}
    finally{if(!controller.signal.aborted)setLoading(false);}})();
    return()=>controller.abort();
  }, []);

  const availableYears = useMemo(() => {
    const years = rawData.map(item => String(item.fiscal_year));
    return Array.from(new Set([...years, '2567','2568','2569','2570'])).sort().reverse();
  }, [rawData]);

  // ฟังก์ชันแปลงชื่อหน่วยงานสำหรับปี 2567 และ 2568
  const getMappedDepartmentName = (originalName: string, year: number | string) => {
    const numericYear = Number(year);
    if (numericYear === 2566 || numericYear === 2567 || numericYear === 2568) {
      if (originalName === 'อายุรกรรม 4') return 'อายุรกรรมชาย 1';
      if (originalName === 'อายุรกรรม 2') return 'อายุรกรรมชาย 2';
      if (originalName === 'อายุรกรรม 5') return 'อายุรกรรมหญิง';
      if (originalName === 'อายุรกรรม 6') return 'ร่มไทร';
    }
    return originalName;
  };

  const departmentMapName = useMemo(() => {
    const map: { [key: string]: string } = {};
    departments.forEach((dept) => {
      map[String(dept.id).trim()] = dept.name;
    });
    return map;
  }, [departments]);

  const { tableData, passCount, failCount, summaryPercentage, totalItemsCount } = useMemo(() => {
    const monthsOrder = [10, 11, 12, 1, 2, 3, 4, 5, 6, 7, 8, 9];

    const filteredByYear = rawData.filter(item => {
      return String(item.fiscal_year || '').trim() === String(selectedYear).trim();
    });

    const isOverview = selectedDept === '';
    // หน้า OPD: ตารางรายหน่วย OPD (แต่ละ OPD แยกแถว)
    const opdView = selectedDept === OPD_ID && opdUnits.length > 0;
    const unitDepts = opdView ? opdUnits : departments;
    const unitItems = opdView ? opdItems.filter(item => String(item.fiscal_year || '').trim() === String(selectedYear).trim()) : filteredByYear;

    if (isOverview || opdView) {
      const deptGrouped: { [deptIdStr: string]: { [month: number]: { [indicatorName: string]: number } } } = {};
      const deptIndicatorScoresYear: { [deptIdStr: string]: { [indicatorName: string]: number[] } } = {};

      unitItems.forEach((item) => {
        const deptIdStr = String(item.department_id || '').trim();
        if (!deptIdStr || !item.name) return;

        if (!deptGrouped[deptIdStr]) {
          deptGrouped[deptIdStr] = {};
        }
        if (!deptGrouped[deptIdStr][item.month]) {
          deptGrouped[deptIdStr][item.month] = {};
        }

        const val = item.wp;
        if (val !== undefined && val !== null && val !== ("" as any)) {
          const numVal = Number(val);
          deptGrouped[deptIdStr][item.month][item.name] = numVal;

          if (!deptIndicatorScoresYear[deptIdStr]) {
            deptIndicatorScoresYear[deptIdStr] = {};
          }
          if (!deptIndicatorScoresYear[deptIdStr][item.name]) {
            deptIndicatorScoresYear[deptIdStr][item.name] = [];
          }
          deptIndicatorScoresYear[deptIdStr][item.name].push(numVal);
        }
      });

      let passedIndicators = 0;
      let totalIndicators = 0;

      const formatted: TableRow[] = sortMonthlyDepartments(unitDepts).map((department) => {
        const deptIdStr = String(department.id).trim();
        const monthlyDetails = monthsOrder.map(m =>
          Object.entries(deptGrouped[deptIdStr]?.[m] ?? {}).map(([name, score]) => ({ name, score }))
        );
        const monthValues = monthlyDetails.map((scores) => {
          if (scores.length === 0) return "ไม่มีข้อมูล";
          const passes = scores.filter(({ score }) => score >= 90).length;
          return Number(((passes / scores.length) * 100).toFixed(1));
        });

        const indicatorsMap = deptIndicatorScoresYear[deptIdStr] || {};
        const annualDetails = Object.entries(indicatorsMap).map(([name, scores]) => ({
          name,
          score: scores.reduce((a, b) => a + b, 0) / scores.length,
        }));
        let average: number | string = "ไม่มีข้อมูล";

        if (annualDetails.length > 0) {
          const passIndCount = annualDetails.filter(({ score }) => score >= 90).length;
          passedIndicators += passIndCount;
          totalIndicators += annualDetails.length;
          average = Number(((passIndCount / annualDetails.length) * 100).toFixed(1));
        }

        const rawDeptName = departmentMapName[deptIdStr] || department.name || `หน่วยงาน ID: ${deptIdStr}`;
        // ทำการแมปชื่อหน่วยงานตามปีที่เลือก
        const deptName = getMappedDepartmentName(rawDeptName, selectedYear);

        return {
          departmentId: deptIdStr,
          labelName: deptName,
          ipd: resolveWpFormType(rawDeptName) === 'ipd',
          rawName: rawDeptName,
          monthlyDetails,
          annualDetails,
          months: monthValues,
          pendingMonths: new Set(unitItems.filter(item => String(item.department_id) === deptIdStr && item.pending).map(item => Number(item.month))),
          average
        };
      });

      formatted.sort((a, b) => wpRowOrder(a) - wpRowOrder(b));
      const percent = totalIndicators > 0 ? Number(((passedIndicators / totalIndicators) * 100).toFixed(1)) : 0;

      return {
        tableData: formatted,
        passCount: passedIndicators,
        failCount: totalIndicators - passedIndicators,
        summaryPercentage: percent,
        totalItemsCount: totalIndicators
      };

    } else {
      const filteredByDept = filteredByYear.filter(item => {
        return String(item.department_id || '').trim() === String(selectedDept).trim();
      });

      const indicatorGrouped: { [name: string]: { [month: number]: number[] } } = {};

      filteredByDept.forEach((item) => {
        if (!item.name) return;
        if (!indicatorGrouped[item.name]) {
          indicatorGrouped[item.name] = {};
        }
        if (!indicatorGrouped[item.name][item.month]) {
          indicatorGrouped[item.name][item.month] = [];
        }

        const val = item.wp;
        if (val !== undefined && val !== null && val !== ("" as any)) {
          indicatorGrouped[item.name][item.month].push(Number(val));
        }
      });

      let passIndicatorsCount = 0;
      let failIndicatorsCount = 0;
      let totalIndicators = 0;

      const formatted: TableRow[] = Object.keys(indicatorGrouped).map((name) => {
        const monthMap = indicatorGrouped[name];

        const monthlyDetails = monthsOrder.map((m) => {
          const scores = monthMap[m];
          if (scores && scores.length > 0) {
            const sum = scores.reduce((a, b) => a + b, 0);
            const avg = sum / scores.length;
            return [{ name, score: avg }];
          }
          return [];
        });
        const monthValues = monthlyDetails.map(([item]) => item ? Number(item.score.toFixed(1)) : "ไม่มีข้อมูล");

        const allScoresFlat = Object.values(monthMap).flat();
        let indicatorYearAvg: number | string = "ไม่มีข้อมูล";
        if (allScoresFlat.length > 0) {
          indicatorYearAvg = allScoresFlat.reduce((a, b) => a + b, 0) / allScoresFlat.length;
        }

        totalIndicators += 1;
        const isPass = indicatorYearAvg !== "ไม่มีข้อมูล" && Number(indicatorYearAvg) >= 90;
        if (isPass) {
          passIndicatorsCount += 1;
        } else {
          failIndicatorsCount += 1;
        }

        return {
          labelName: name,
          monthlyDetails,
          annualDetails: typeof indicatorYearAvg === "number" ? [{ name, score: indicatorYearAvg }] : [],
          months: monthValues,
          pendingMonths: new Set(filteredByDept.filter(item => item.name === name && item.pending).map(item => Number(item.month))),
          average: typeof indicatorYearAvg === 'number' ? Number(indicatorYearAvg.toFixed(1)) : indicatorYearAvg,
        };
      });

      const summaryPercent = totalIndicators > 0 ? Number(((passIndicatorsCount / totalIndicators) * 100).toFixed(1)) : 0;

      return {
        tableData: formatted,
        passCount: passIndicatorsCount,
        failCount: failIndicatorsCount,
        summaryPercentage: summaryPercent,
        totalItemsCount: totalIndicators
      };
    }
  }, [rawData, selectedYear, selectedDept, departmentMapName, departments, opdUnits, opdItems]);

  const exportRows = useMemo(() => rawData.filter(item =>
    Number(item.fiscal_year) === Number(selectedYear) && item.month === exportMonth &&
    (!selectedDept || String(item.department_id) === selectedDept) && item.wp !== null
  ), [rawData, selectedYear, exportMonth, selectedDept]);

  function downloadMonthly() {
    const passed = exportRows.filter(item => item.wp! >= 90).length;
    const rows = [
      ['ปีงบประมาณ', selectedYear, 'เดือน', MONTHS[(exportMonth + 2) % 12]],
      ['ประเมิน', exportRows.length, 'ผ่าน', passed, 'ไม่ผ่าน', exportRows.length - passed, 'ร้อยละผ่าน', (passed / exportRows.length * 100).toFixed(1)],
      ['หน่วยงาน', 'ตัวชี้วัด', 'ประเมินแล้ว', 'ปฏิบัติได้', 'ปฏิบัติไม่ได้', 'คะแนน (%)', 'ผลประเมิน', 'สิ่งที่ปฏิบัติไม่ได้ / เหตุผล', 'สถานะ'],
      ...[...exportRows].sort((a, b) => a.wp! - b.wp!).map(item => [
        departments.find(dept => String(dept.id) === String(item.department_id))?.name ?? item.department_id,
        item.name, item.evaluated, item.practiced,
        item.evaluated === undefined || item.practiced === undefined ? undefined : item.evaluated - item.practiced,
        item.wp!.toFixed(1), item.wp! >= 90 ? 'ผ่าน' : 'ไม่ผ่าน',
        item.reasons?.join(' / ') || '—', item.pending ? 'รออนุมัติ' : 'ผลรายงาน',
      ]),
    ];
    const csv = rows.map(row => row.map(value => {
      const cell = String(value ?? '');
      const safeCell = /^[\s]*[=+@-]/.test(cell) ? "'" + cell : cell;
      return '"' + safeCell.replaceAll('"', '""') + '"';
    }).join(',')).join('\r\n');
    const url = URL.createObjectURL(new Blob(['\uFEFF', csv], {type: 'text/csv;charset=utf-8'}));
    const link = document.createElement('a');
    link.href = url;
    link.download = `WP-QA-${selectedYear}-${exportMonth}.csv`;
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  const allUnits=selectedDept==='';
  const opdPage=selectedDept===OPD_ID&&opdUnits.length>0;
  const overview=allUnits||opdPage; // ตารางรายหน่วยงาน
  // สรุปแยก 2 กลุ่ม: หน่วยงาน IPD และหน่วยงานนอก IPD (ER, OR, OPD, LR, วิสัญญี ตามแบบประเมิน WP)
  const wpGroups:WpGroup[]=allUnits?WP_GROUPS.map(g=>{
    const rows=tableData.filter(r=>(g.key==='ipd')===!!r.ipd);
    const details=rows.flatMap(r=>r.annualDetails);
    const pass=details.filter(d=>d.score>=90).length;
    const monthly=MONTHS.map((_,i)=>{const v=rows.map(r=>r.months[i]).filter((x):x is number=>typeof x==='number');return v.length?Number((v.reduce((a,b)=>a+b,0)/v.length).toFixed(1)):null;});
    return {...g,rows,pass,total:details.length,percent:details.length?Number((pass/details.length*100).toFixed(1)):null,monthly};
  }).filter(g=>g.rows.length>0):[];
  const groupCards=wpGroups.length>0&&<div className="grid gap-3 sm:grid-cols-2">{wpGroups.map(g=>(
    <div key={g.key} className={`rounded-xl border px-4 py-3 ${g.key==='ipd'?'border-indigo-200 bg-indigo-50/50':'border-teal-200 bg-teal-50/50'}`}>
      <div className="flex items-baseline justify-between gap-2">
        <span className="font-bold text-slate-800">{g.label} <span className="text-xs font-normal text-slate-500">({g.rows.length} หน่วยงาน)</span></span>
        <span className={`text-2xl font-extrabold tabular-nums ${g.percent===null?'text-slate-400':g.percent>=90?'text-emerald-700':'text-rose-600'}`}>{g.percent===null?'—':g.percent+'%'}</span>
      </div>
      <div className="mt-1 flex flex-wrap gap-x-3 text-xs text-slate-600">
        <span>ผ่าน <strong className="text-emerald-700">{g.pass}</strong></span>
        <span>ไม่ผ่าน <strong className="text-rose-600">{g.total-g.pass}</strong></span>
        <span>ประเมินทั้งหมด <strong>{g.total}</strong> ตัวชี้วัด</span>
      </div>
    </div>))}</div>;
  const execRows=tableData.map(r=>({name:r.labelName,months:r.months.map(v=>typeof v==='number'?v:null),annual:typeof r.average==='number'?r.average:null,pending:r.pendingMonths.size>0}));
  const execMonthly=MONTHS.map((_,i)=>{const v=execRows.map(r=>r.months[i]).filter((x):x is number=>x!==null);return v.length?v.reduce((a,b)=>a+b,0)/v.length:null;});
  const execPending=tableData.reduce((n,r)=>n+r.pendingMonths.size,0);
  return (
    <div className="p-4 bg-white rounded-xl shadow-xs space-y-4">
      <div className="space-y-2 rounded-2xl border border-purple-100 px-4 py-3">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <h2 className="whitespace-nowrap text-lg font-extrabold text-gray-900 xl:text-xl">ผลการประเมินแนวทางปฏิบัติ WP/QA</h2>
          <div className="ml-auto flex flex-wrap items-center justify-end gap-3">
            <div className="flex items-center gap-2">
              <label htmlFor="wp-year" className="whitespace-nowrap text-xs font-semibold text-gray-700">ปีงบประมาณ</label>
              <select
                id="wp-year" value={selectedYear}
                onChange={(e) => { closeDetail(); setSelectedYear(e.target.value); }}
                className="bg-white border border-purple-200 rounded-lg h-8 px-2 text-xs font-medium text-gray-800 focus:outline-none focus:ring-2 focus:ring-purple-500/20"
              >
                {availableYears.map((yr) => (
                  <option key={yr} value={yr}>{yr}</option>
                ))}
              </select>
            </div>

            <div className="flex items-center gap-2">
              <label htmlFor="wp-department" className="whitespace-nowrap text-xs font-semibold text-gray-700">หน่วยงาน</label>
              <select
                id="wp-department" value={selectedDept}
                onChange={(e) => { closeDetail(); setSelectedDept(e.target.value); }}
                className="bg-white border border-purple-200 rounded-lg h-8 px-2 text-xs font-medium text-gray-800 focus:outline-none focus:ring-2 focus:ring-purple-500/20 max-w-full w-40"
              >
                <option value="">ทุกหน่วยงาน</option>
                {sortMonthlyDepartments(departments).map((dept) => (
                  <option key={dept.id} value={dept.id}>
                    {dept.name}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-3 border-t border-purple-50 pt-2">
          <ReportViewTabs view={view} onChange={setView} tableLabel={overview?'ตารางรายหน่วยงาน':'ตารางรายตัวชี้วัด'}/>
          <div className="flex flex-1 justify-center"><ReportStatusLegend statuses={['pending','missing']}/></div>
          {!loadError && !loading && <div className="flex flex-wrap items-center gap-2 text-xs">
          {canExport && <><label htmlFor="wp-export-month" className="font-semibold text-gray-700">เลือกเดือน</label>
          <input type="month" id="wp-export-month"
            value={`${Number(selectedYear) - (exportMonth >= 10 ? 544 : 543)}-${String(exportMonth).padStart(2, '0')}`}
            min={`${Number(selectedYear) - 544}-10`}
            max={`${Number(selectedYear) - 543}-09`}
            onChange={event => {
              const input = event.currentTarget;
              if (input.value && input.validity.valid) setExportMonth(Number(input.value.slice(-2)));
            }}
            className="rounded-lg border border-purple-200 bg-white h-8 px-2"/>
          <button type="button" onClick={downloadMonthly} disabled={!exportRows.length}
            className="rounded-lg bg-purple-700 h-8 px-3 text-white disabled:opacity-50" aria-label="ดาวน์โหลดสรุปรายเดือน (CSV)">Download</button></>}
          </div>}
        </div>
      </div>

      {loadError&&<p role="alert" className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">{loadError}</p>}
      {!loadError&&invalidRows>0&&<p role="alert" className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">มีข้อมูลจำนวนประเมินหรือผลประเมินไม่ถูกต้อง {invalidRows} รายการ กรุณาตรวจข้อมูลต้นทาง</p>}

      {!loadError && loading && <p className="p-6 text-center text-sm text-gray-500">กำลังโหลดข้อมูล…</p>}
      {!loadError && !loading && <ReportViewSwitch view={view} tableLabel={overview?'ตารางรายหน่วยงาน':'ตารางรายตัวชี้วัด'} summary={<>{groupCards}<ExecutiveSummary metric={overview?'ร้อยละตัวชี้วัดที่ผ่านเกณฑ์':'คะแนนตัวชี้วัด'} unit="%" decimals={1} good={v=>v>=90} goodLabel="≥ 90%" badness={v=>-v} lines={[90]}
        overall={totalItemsCount>0?summaryPercentage:null} monthly={execMonthly} rows={execRows} rowLabel={overview?'หน่วยงาน':'ตัวชี้วัด'} pendingCount={execPending}
        note={overview?'แต่ละหน่วยงาน = ร้อยละของตัวชี้วัด WP/QA ที่ได้คะแนน ≥ 90 · แนวโน้มเป็นค่าเฉลี่ยของหน่วยงานที่มีข้อมูล':`ตัวชี้วัด WP/QA ของ ${departments.find(d=>String(d.id)===selectedDept)?.name??'หน่วยงานที่เลือก'} · ทั้งปีของหน่วยงาน = ร้อยละตัวชี้วัดที่ผ่านเกณฑ์`}/>
        <WpTopFailing year={Number(selectedYear)} records={rawData.filter(r=>String(r.fiscal_year).trim()===String(selectedYear).trim())} deptName={id=>getMappedDepartmentName(departmentMapName[id]||`หน่วยงาน ${id}`,selectedYear)}/></>}>
      {!loadError && !loading && <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 rounded-xl border border-purple-100 bg-purple-50/50 px-3 py-2 text-sm">
        <div className="flex items-center gap-2 font-semibold text-slate-700">
          <span>ผ่านเกณฑ์</span>
          <span className="text-lg font-bold tabular-nums text-purple-700">
            {totalItemsCount > 0 ? summaryPercentage + '%' : <ReportStatusIcon status="missing"/>}
          </span>
        </div>
        <div className="flex flex-wrap gap-x-3 gap-y-1 text-slate-600">
          <span>ผ่าน <strong className="text-emerald-700">{passCount}</strong></span>
          <span>ไม่ผ่าน <strong className="text-rose-600">{failCount}</strong></span>
          <span>ประเมินทั้งหมด <strong>{totalItemsCount}</strong> ตัวชี้วัด</span>
        </div>
      </div>}
      {!loadError && !loading && groupCards}
      {!loadError && !loading && opdPage && <div className="flex flex-wrap items-center gap-3 rounded-xl border border-teal-200 bg-teal-50/60 px-3 py-2 text-sm"><button type="button" onClick={() => { closeDetail(); setSelectedDept(''); }} className="rounded-lg border border-teal-300 bg-white px-2.5 py-1 text-xs font-semibold text-teal-800 hover:bg-teal-100">← ทุกหน่วยงาน</button><span className="font-semibold text-slate-700">OPD · ผลแยกรายหน่วย {opdUnits.length} หน่วย</span><span className="text-xs text-slate-500">ร้อยละผ่านเกณฑ์ด้านบนคิดจากทุกหน่วย OPD</span></div>}

      <div className="overflow-hidden border border-purple-100 rounded-xl shadow-xs" onScrollCapture={closeDetail}>
        <MonthlyTableViewport label="ตาราง WP/QA">
        <table className="min-w-full border-collapse text-center text-sm">
          <thead>
            <tr className="bg-purple-50/40 text-gray-700 border-b border-purple-100/80">
              <th className="px-3 py-1.5 text-left border-r border-purple-100/80 font-bold text-gray-800 w-auto">
                {overview ? 'ชื่อหน่วยงาน' : 'ชื่อแนวทาง (WP/QA)'}
              </th>
              {MONTHS.map((m) => (
                <ReportMonthHeading key={m} month={m} className="w-[62px]" />
              ))}
              <th className="py-2 px-1 font-bold text-amber-900 w-[72px] bg-amber-50/60 text-xs">เฉลี่ย</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr>
                <td colSpan={14} className="p-6 text-gray-400">กำลังโหลดข้อมูลทั้งหมด...</td>
              </tr>
            ) : loadError ? (
              <tr><td colSpan={14} className="p-6 text-red-700">ไม่สามารถอ่านข้อมูลรายงานได้</td></tr>
            ) : tableData.length > 0 ? (
              tableData.map((row, index) => {
                const group = overview && (index === 0 || !!tableData[index - 1].ipd !== !!row.ipd) ? wpGroups.find(g => (g.key === 'ipd') === !!row.ipd) : undefined;
                const rowBgClass = index % 2 === 0 ? "bg-white" : "bg-purple-50/10";

                let avgStyle = "bg-amber-50/90 text-amber-900 border-amber-200/70";
                if (row.average !== "ไม่มีข้อมูล") {
                  avgStyle = Number(row.average) >= 90
                    ? "bg-amber-50/90 text-emerald-700 border-amber-200/70"
                    : "bg-amber-50/90 text-rose-600 border-amber-200/70";
                } else {
                  avgStyle = "bg-gray-50/60 text-gray-400 border-gray-200/50";
                }

                return (
                  <React.Fragment key={index}>
                  {group && <tr className={`border-b ${group.key === 'ipd' ? 'border-indigo-200 bg-indigo-50' : 'border-teal-200 bg-teal-50'}`}>
                    <th scope="rowgroup" className="px-3 py-1.5 text-left font-bold text-slate-800">{group.label} <span className="text-xs font-normal text-slate-500">({group.rows.length} หน่วยงาน)</span></th>
                    {group.monthly.map((v, i) => <td key={i} className="px-1 py-1 text-right text-xs font-semibold tabular-nums">{v === null ? '' : <span className={v >= 90 ? 'text-emerald-700' : 'text-rose-600'}>{v.toFixed(1)}</span>}</td>)}
                    <td className="px-1 py-1 text-right text-xs font-extrabold tabular-nums">{group.percent === null ? '' : <span className={group.percent >= 90 ? 'text-emerald-700' : 'text-rose-600'}>{group.percent.toFixed(1)}</span>}</td>
                  </tr>}
                  <tr className={`border-b border-purple-100/60 ${rowBgClass} hover:bg-purple-50/30 transition-colors`}>
                    <td className="px-3 py-1.5 text-left border-r border-purple-100/60 font-medium text-gray-800 break-words leading-relaxed w-auto">
                      <span className="inline-flex items-center gap-2">
                        {overview && <span aria-hidden="true" className="shrink-0">🏢</span>}
                        {allUnits && row.departmentId === OPD_ID && opdUnits.length > 0
                          ? <button type="button" onClick={() => { closeDetail(); setSelectedDept(OPD_ID); }} title="ดูผลแยกรายหน่วย OPD" className="whitespace-nowrap text-indigo-600 underline decoration-dotted underline-offset-4 hover:text-indigo-800">{row.labelName} <span className="text-xs text-slate-500">({opdUnits.length} หน่วย) ›</span></button>
                          : <span title={row.labelName} className={overview ? 'whitespace-nowrap text-indigo-600' : 'max-w-80 truncate'}>{row.labelName}</span>}
                      </span>
                    </td>

                    {row.months.map((val, idx) => {
                      if (val === "ไม่มีข้อมูล") return <td key={idx} className="px-1 py-1 text-right"><ReportStatusIcon status="missing"/></td>;
                      const pending = row.pendingMonths.has((idx + 9) % 12 + 1);
                      const badgeStyle = Number(val) >= 90
                        ? "bg-emerald-50 text-emerald-700 border-emerald-200/80"
                        : "bg-rose-50 text-rose-700 border-rose-200/80";
                      return (
                        <td key={idx} className="px-1 py-1 text-right border-r border-purple-100/60">
                          <ReportValue align="right" warning={pending && <ReportStatusIcon status="pending"/>}>{scoreButton(row, val, `inline-block rounded-md border px-1.5 py-0.5 text-xs font-semibold ${badgeStyle}`, idx)}</ReportValue>
                        </td>
                      );
                    })}

                    <td className="px-1 py-1 text-right bg-amber-50/10">
                      <div className={`inline-block rounded-md border text-xs px-0.5 py-0.5 font-bold shadow-2xs ${avgStyle}`}>
                        {row.average !== "ไม่มีข้อมูล" ? <ReportValue align="right" warning={row.pendingMonths.size>0&&<ReportStatusIcon status="pending"/>}>{scoreButton(row, row.average, "rounded-sm")}</ReportValue> : <ReportStatusIcon status="missing"/>}
                      </div>
                    </td>
                  </tr>
                  </React.Fragment>
                );
              })
            ) : (
              <tr>
                <td colSpan={14} className="p-6 text-gray-400">ไม่พบข้อมูลผลการประเมิน WP/QA สำหรับเงื่อนไขที่เลือก</td>
              </tr>
            )}
          </tbody>
        </table>
        </MonthlyTableViewport>
      </div>
      </ReportViewSwitch>}

      <div ref={detailPanel} popover="auto" role="region" aria-label="รายละเอียดตัวชี้วัด WP/QA"
        className="fixed inset-auto m-0 overflow-auto rounded-lg border border-purple-200 bg-white p-3 text-left text-xs text-slate-700 shadow-lg"
      >
        {detail && <>
          <div className="mb-2 flex items-start justify-between gap-2">
            <h3 className="font-bold text-slate-900">{detail.title}</h3>
            <button type="button" onClick={closeDetail} aria-label="ปิดรายละเอียด" className="-mr-1 -mt-1 rounded px-1.5 text-base leading-none text-slate-400 hover:bg-slate-100 hover:text-slate-700">✕</button>
          </div>
          <table className="w-full">
            <thead>
              <tr className="border-b border-slate-200 text-slate-600">
                <th scope="col" className="py-1 text-left">ตัวชี้วัด</th>
                <th scope="col" className="py-1 text-right">คะแนน (%)</th>
                <th scope="col" className="py-1 text-right">ผลประเมิน</th>
              </tr>
            </thead>
            <tbody>
              {[...detail.scores].sort((a, b) => a.score - b.score).map(({ name, score, reasons }) => (
                <tr key={name} className="border-b border-slate-100">
                  <td className="py-1.5 pr-2">
                    {name}
                    {!!reasons?.length && <ul className="mt-1 list-disc space-y-1 pl-4 text-rose-700">
                      {reasons.map(reason => <li key={reason} className="whitespace-pre-wrap break-words">{reason}</li>)}
                    </ul>}
                    {score < 90 && !reasons?.length && <p className="mt-1 text-slate-500">ไม่มีรายละเอียดที่บันทึกไว้ในมุมมองนี้</p>}
                  </td>
                  <td className="py-1.5 text-right tabular-nums">{score.toFixed(1)}</td>
                  <td className={`whitespace-nowrap py-1.5 pl-2 text-right font-medium ${score >= 90 ? 'text-emerald-700' : 'text-rose-700'}`}>
                    {score >= 90 ? 'ผ่าน' : 'ไม่ผ่าน'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </>}
      </div>
    </div>
  );
}
