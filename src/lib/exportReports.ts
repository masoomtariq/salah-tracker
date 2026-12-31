import * as XLSX from 'xlsx';
import html2canvas from 'html2canvas';
import { jsPDF } from 'jspdf';
import type { Language } from '../utils/salahLogic';

export interface ExportReportPayload {
  generatedAt: string;
  reportType: string;
  periodStart: string;
  periodEnd: string;
  academy: {
    nameEn: string;
    nameUr: string;
    logoUrl: string;
    taglineEn?: string;
    taglineUr?: string;
    phone1?: string;
    phone2?: string;
    address?: string;
  };
  program: {
    titleEn: string;
    titleUr: string;
    startDate: string;
    endDate: string;
  };
  rows: Array<{
    studentCode: string;
    fullName: string;
    status: string;
    performed: number;
    missed: number;
    notRecorded: number;
    notApplicable: number;
    applicableSlots: number;
    percentage: number | null;
  }>;
}

export function downloadCsvReport(payload: ExportReportPayload, lang: Language): void {
  const isUr = lang === 'ur';
  const academyName = payload.academy.nameEn || 'MIR ACADEMY';
  const tagline = payload.academy.taglineEn || 'We Build Confidence';
  const programTitle = isUr ? payload.program.titleUr : payload.program.titleEn;

  const metaLines = [
    [isUr ? 'اکیڈمی' : 'Academy', `${academyName} — ${tagline}`],
    ...(payload.academy.phone1
      ? [[isUr ? 'رابطہ نمبرز' : 'Contact Phones', `${payload.academy.phone1}${payload.academy.phone2 ? ` / ${payload.academy.phone2}` : ''}`]]
      : []),
    ...(payload.academy.address ? [[isUr ? 'پتہ' : 'Address', payload.academy.address]] : []),
    [isUr ? 'پروگرام' : 'Program', programTitle],
    [
      isUr ? 'رپورٹ کی مدت' : 'Reporting Period',
      `${payload.periodStart} to ${payload.periodEnd}`,
    ],
    [
      isUr ? 'تیاری کی تاریخ' : 'Generated Date',
      new Date(payload.generatedAt).toLocaleString(isUr ? 'ur-PK' : 'en-GB', {
        timeZone: 'Asia/Karachi',
      }),
    ],
    [],
  ];

  const headers = isUr
    ? [
        'اسٹوڈنٹ آئی ڈی',
        'نام',
        'حیثیت',
        'ادا کی گئیں',
        'قضا / چھوٹ گئیں',
        'غیر مندرج',
        'لاگو نہیں',
        'قابلِ ادائیگی',
        'فیصد',
      ]
    : [
        'Student ID',
        'Student Name',
        'Status',
        'Performed',
        'Missed',
        'Not Recorded',
        'Not Applicable',
        'Applicable Slots',
        'Completion %',
      ];

  const dataRows = payload.rows.map((r) => [
    r.studentCode,
    r.fullName,
    r.status,
    r.performed,
    r.missed,
    r.notRecorded,
    r.notApplicable,
    r.applicableSlots,
    r.percentage !== null ? `${r.percentage}%` : 'N/A',
  ]);

  const allRows = [...metaLines, headers, ...dataRows];
  const csvContent =
    '\uFEFF' +
    allRows
      .map((row) =>
        row
          .map((cell) => `"${String(cell ?? '').replace(/"/g, '""')}"`)
          .join(',')
      )
      .join('\r\n');

  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `mir-academy-salah-report-${payload.reportType}-${payload.periodStart}.csv`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export function downloadExcelReport(payload: ExportReportPayload, lang: Language): void {
  const isUr = lang === 'ur';
  const wb = XLSX.utils.book_new();
  const academyName = payload.academy.nameEn || 'MIR ACADEMY';
  const tagline = payload.academy.taglineEn || 'We Build Confidence';

  const summaryRows = [
    {
      Field: isUr ? 'اکیڈمی کا نام' : 'Academy Name',
      Value: `${academyName} — ${tagline}`,
    },
    ...(payload.academy.phone1
      ? [
          {
            Field: isUr ? 'رابطہ نمبرز' : 'Contact Phones',
            Value: `${payload.academy.phone1}${payload.academy.phone2 ? ` / ${payload.academy.phone2}` : ''}`,
          },
        ]
      : []),
    ...(payload.academy.address
      ? [
          {
            Field: isUr ? 'پتہ' : 'Address',
            Value: payload.academy.address,
          },
        ]
      : []),
    {
      Field: isUr ? 'پروگرام' : 'Program',
      Value: isUr ? payload.program.titleUr : payload.program.titleEn,
    },
    {
      Field: isUr ? 'رپورٹ کی قسم' : 'Report Type',
      Value: payload.reportType,
    },
    {
      Field: isUr ? 'مدت' : 'Reporting Period',
      Value: `${payload.periodStart} — ${payload.periodEnd}`,
    },
    {
      Field: isUr ? 'تاریخِ اجراء' : 'Generated At (PKT)',
      Value: new Date(payload.generatedAt).toLocaleString('en-GB', {
        timeZone: 'Asia/Karachi',
      }),
    },
  ];
  const summarySheet = XLSX.utils.json_to_sheet(summaryRows);
  XLSX.utils.book_append_sheet(wb, summarySheet, isUr ? 'خلاصہ' : 'Summary');

  const tableRows = payload.rows.map((r, idx) => ({
    [isUr ? 'نمبر شمار' : 'S.No']: idx + 1,
    [isUr ? 'اسٹوڈنٹ آئی ڈی' : 'Student ID']: r.studentCode,
    [isUr ? 'طالب علم کا نام' : 'Student Name']: r.fullName,
    [isUr ? 'حیثیت' : 'Status']: r.status,
    [isUr ? 'ادا کی گئیں' : 'Performed']: r.performed,
    [isUr ? 'قضا / چھوٹ گئیں' : 'Missed']: r.missed,
    [isUr ? 'غیر مندرج' : 'Not Recorded']: r.notRecorded,
    [isUr ? 'لاگو نہیں' : 'Not Applicable']: r.notApplicable,
    [isUr ? 'قابلِ ادائیگی' : 'Applicable']: r.applicableSlots,
    [isUr ? 'تکمیل فیصد' : 'Completion %']:
      r.percentage !== null ? `${r.percentage}%` : 'N/A',
  }));
  const dataSheet = XLSX.utils.json_to_sheet(tableRows);
  XLSX.utils.book_append_sheet(wb, dataSheet, isUr ? 'حاضری رپورٹ' : 'Attendance');

  XLSX.writeFile(wb, `mir-academy-salah-report-${payload.reportType}-${payload.periodStart}.xlsx`);
}

export async function downloadPdfFromElement(
  element: HTMLElement,
  filename: string
): Promise<void> {
  const canvas = await html2canvas(element, {
    scale: 2,
    useCORS: true,
    backgroundColor: '#FFFFFF',
  });
  const imgData = canvas.toDataURL('image/png');
  const pdf = new jsPDF({
    orientation: canvas.width > canvas.height ? 'landscape' : 'portrait',
    unit: 'pt',
    format: 'a4',
  });
  const pageWidth = pdf.internal.pageSize.getWidth();
  const pageHeight = pdf.internal.pageSize.getHeight();
  const ratio = Math.min((pageWidth - 40) / canvas.width, (pageHeight - 40) / canvas.height);
  const w = canvas.width * ratio;
  const h = canvas.height * ratio;
  pdf.addImage(imgData, 'PNG', (pageWidth - w) / 2, 20, w, h);
  pdf.save(filename);
}
