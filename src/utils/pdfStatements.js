import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import { Capacitor } from '@capacitor/core';
import { Filesystem, Directory } from '@capacitor/filesystem';
import { FileOpener } from '@capacitor-community/file-opener';
import AppLogo from '../assets/logo.png';

const logoImage = new Image();
logoImage.src = AppLogo;

export const addBrandedPdfHeader = (doc, title, subtitle = '') => {
  const hasLogo = logoImage.complete && logoImage.naturalWidth > 0;
  const textX = hasLogo ? 42 : 14;

  if (hasLogo) {
    doc.addImage(logoImage, 'PNG', 14, 10, 24, 24);
  }

  doc.setFontSize(18);
  doc.setTextColor(37, 99, 235);
  doc.text('J&J Family SACCO', textX, 19);

  doc.setFontSize(13);
  doc.setTextColor(15, 23, 42);
  doc.text(title, textX, 27);

  doc.setFontSize(9.5);
  doc.setTextColor(71, 85, 105);
  const dateText = `Generated on: ${new Date().toLocaleString()}`;
  doc.text(subtitle ? `${subtitle}  |  ${dateText}` : dateText, textX, 34);
};

export const saveOrPreviewPdf = async (doc, filename, preview = false) => {
  if (Capacitor.isNativePlatform()) {
    const base64 = doc.output('datauristring').split(',')[1];
    const targetDir = preview ? Directory.Cache : Directory.Documents;
    const targetName = preview ? `preview_${Date.now()}_${filename}` : filename;
    const savedFile = await Filesystem.writeFile({
      path: targetName,
      data: base64,
      directory: targetDir,
    });
    if (preview || window.confirm(`Saved to Documents: ${targetName}. Open now?`)) {
      await FileOpener.open({
        filePath: savedFile.uri,
        contentType: 'application/pdf',
      });
    }
    return;
  }

  if (preview) {
    const url = doc.output('bloburl');
    window.open(url, '_blank');
  } else {
    doc.save(filename);
  }
};

export const buildContingentStatementDoc = (contingentFund) => {
  const doc = new jsPDF();
  addBrandedPdfHeader(doc, 'Contingent Fund Statement', `Monthly Fee: UGX ${Number(contingentFund?.monthlyFee || 5000).toLocaleString()} (Effective ${contingentFund?.effectiveDate || '2027-02-01'})`);

  autoTable(doc, {
    startY: 42,
    head: [['Contingent Fund Summary', 'Amount (UGX)']],
    body: [
      ['Total Credits (Monthly Fees + 10% Withdrawal Fees + Manual)', `UGX ${Number(contingentFund?.totalCredits || 0).toLocaleString()}`],
      ['  - Monthly Member Contributions (UGX 5,000/mo)', `UGX ${Number(contingentFund?.totalMonthlyContributions || 0).toLocaleString()}`],
      ['  - 10% Savings Withdrawal Deductions', `UGX ${Number(contingentFund?.totalWithdrawalFees || 0).toLocaleString()}`],
      ['Total Admin Withdrawals (Debits)', `UGX ${Number(contingentFund?.totalDebits || 0).toLocaleString()}`],
      ['Available Contingent Fund Balance', `UGX ${Number(contingentFund?.balance || 0).toLocaleString()}`],
    ],
    theme: 'grid',
    headStyles: { fillColor: [139, 92, 246], fontSize: 9 },
    styles: { fontSize: 8.5 }
  });

  const afterSummaryY = (doc.lastAutoTable?.finalY || 90) + 8;
  doc.setFontSize(11);
  doc.setTextColor(15, 23, 42);
  doc.text('Contingent Fund Account Ledger', 14, afterSummaryY);

  const typeLabels = {
    MonthlyContribution: 'Monthly Fee (5k)',
    WithdrawalFee: '10% Withdrawal Fee',
    ManualCredit: 'Manual Deposit',
    AdminWithdrawal: 'Admin Withdrawal'
  };

  const rows = (contingentFund?.entries || []).map((e) => [
    e.date,
    typeLabels[e.type] || e.type,
    e.memberName || '-',
    e.description || '-',
    e.direction === 'Credit' ? `+ UGX ${Number(e.amount).toLocaleString()}` : `- UGX ${Number(e.amount).toLocaleString()}`,
    `UGX ${Number(e.balanceAfter || 0).toLocaleString()}`
  ]);

  autoTable(doc, {
    startY: afterSummaryY + 3,
    head: [['Date', 'Type', 'Member / Actor', 'Description', 'Amount', 'Balance']],
    body: rows.length > 0 ? rows : [['-', '-', '-', 'No Contingent Fund entries yet', '-', 'UGX 0']],
    theme: 'striped',
    headStyles: { fillColor: [37, 99, 235], fontSize: 8.5 },
    styles: { fontSize: 8 }
  });

  return doc;
};

export const buildMemberStatementDoc = ({ member, savings = [], withdrawals = [], loans = [], totalSavings = 0, shareInfo = { shares: 0, shareCapital: 0 } }) => {
  const doc = new jsPDF();
  addBrandedPdfHeader(doc, 'Member Account Statement', member?.name || 'Member');

  const verifiedSavings = savings.filter((s) => s.status === 'Verified');
  const pendingSavings = savings.filter((s) => s.status === 'Pending');
  const totalPending = pendingSavings.reduce((sum, s) => sum + Number(s.amount || 0), 0);

  let activePrincipal = 0;
  let activeInterest = 0;
  let activePenalties = 0;
  let activePaid = 0;
  let activeBalance = 0;

  for (const l of loans) {
    if (l.status === 'Active' || l.status === 'Paid') {
      const interest = Number(l.totalInterest ?? Math.round(Number(l.principal) * (Number(l.interestRate) / 100)));
      const penalties = Number(l.totalPenalties ?? 0);
      const paid = Number(l.amountPaid || 0);
      const bal = Number(l.remainingBalance ?? Math.max(0, Number(l.principal) + interest + penalties - paid));
      if (l.status === 'Active') {
        activePrincipal += Number(l.principal || 0);
        activeInterest += interest;
        activePenalties += penalties;
        activePaid += paid;
        activeBalance += bal;
      }
    }
  }

  // Member & Balance Summary Table
  autoTable(doc, {
    startY: 42,
    head: [['Account Summary', 'Details', 'Financial Standing', 'Amount (UGX)']],
    body: [
      ['Member Name', member?.name || '-', 'Verified Savings', `UGX ${Number(totalSavings).toLocaleString()}`],
      ['Phone Number', member?.phoneNumber || '-', 'Share Capital', `UGX ${Number(shareInfo.shareCapital || 0).toLocaleString()} (${shareInfo.shares || 0} shares)`],
      ['National ID (NIN)', member?.nationalId || 'Not set', 'Pending Verification', `UGX ${totalPending.toLocaleString()}`],
      ['Next of Kin', member?.nextOfKin?.fullName ? `${member.nextOfKin.fullName} (${member.nextOfKin.relationship || 'Kin'})` : 'Not set', 'Active Loan Principal', `UGX ${activePrincipal.toLocaleString()}`],
      ['Joined Date', member?.joinedAt || '-', 'Loan Interest + Penalties', `UGX ${(activeInterest + activePenalties).toLocaleString()} (Penalties: ${activePenalties.toLocaleString()})`],
      ['KYC Status', member?.kycStatus || 'Incomplete', 'Net Loan Balance Due', `UGX ${activeBalance.toLocaleString()}`],
    ],
    theme: 'grid',
    headStyles: { fillColor: [37, 99, 235], fontSize: 9 },
    styles: { fontSize: 8.5, cellPadding: 2.5 },
    columnStyles: {
      0: { fontStyle: 'bold' },
      2: { fontStyle: 'bold' },
      3: { halign: 'right' },
    },
  });

  // Savings & Shares Ledger
  const afterSummaryY = (doc.lastAutoTable?.finalY || 95) + 8;
  doc.setFontSize(11);
  doc.setTextColor(15, 23, 42);
  doc.text('Deposits, Shares & Dividends Ledger', 14, afterSummaryY);

  const savingsRows = [...savings]
    .sort((a, b) => new Date(b.date) - new Date(a.date))
    .map((s) => [
      s.date,
      s.category || 'Savings',
      s.paymentMethod || 'Cash',
      s.transactionId || '-',
      s.status || 'Verified',
      `UGX ${Number(s.amount || 0).toLocaleString()}`,
    ]);

  autoTable(doc, {
    startY: afterSummaryY + 3,
    head: [['Date', 'Category', 'Method', 'Reference', 'Status', 'Amount']],
    body: savingsRows.length > 0 ? savingsRows : [['-', '-', '-', '-', 'No savings records', 'UGX 0']],
    theme: 'striped',
    headStyles: { fillColor: [16, 185, 129], fontSize: 8.5 },
    styles: { fontSize: 8 },
    foot: [['', '', '', '', 'Total Verified Deposits & Shares:', `UGX ${verifiedSavings.reduce((s, r) => s + Number(r.amount || 0), 0).toLocaleString()}`]],
    footStyles: { fillColor: [241, 245, 249], textColor: [15, 23, 42], fontStyle: 'bold', fontSize: 8.5 },
  });

  // Withdrawals Ledger (when present)
  if ((withdrawals || []).length > 0) {
    const afterSavingsForWdY = (doc.lastAutoTable?.finalY || 140) + 8;
    doc.setFontSize(11);
    doc.setTextColor(15, 23, 42);
    doc.text('Savings Withdrawals (10% Contingent Fund Deduction)', 14, afterSavingsForWdY);

    autoTable(doc, {
      startY: afterSavingsForWdY + 3,
      head: [['Date', 'Gross Withdrawn', '10% Contingent Fee', 'Net Payout', 'Method', 'Status']],
      body: withdrawals.map((w) => [
        w.requestedAt,
        `UGX ${Number(w.grossAmount || 0).toLocaleString()}`,
        `UGX ${Number(w.contingentFee || 0).toLocaleString()}`,
        `UGX ${Number(w.netAmount || 0).toLocaleString()}`,
        w.paymentMethod || 'Mobile Money',
        w.status
      ]),
      theme: 'striped',
      headStyles: { fillColor: [245, 158, 11], fontSize: 8.5 },
      styles: { fontSize: 8 }
    });
  }

  // Loans, Penalties & Repayments Ledger
  const afterSavingsY = (doc.lastAutoTable?.finalY || 150) + 10;
  doc.setFontSize(11);
  doc.setTextColor(15, 23, 42);
  doc.text('Loans, Penalties & Repayments', 14, afterSavingsY);

  const loanRows = [];
  for (const l of loans) {
    const interest = Number(l.totalInterest ?? Math.round(Number(l.principal) * (Number(l.interestRate) / 100)));
    const penalties = Number(l.totalPenalties ?? 0);
    const paid = Number(l.amountPaid || 0);
    const bal = Number(l.remainingBalance ?? Math.max(0, Number(l.principal) + interest + penalties - paid));
    loanRows.push([
      l.dateIssued,
      l.productName || 'Standard Loan',
      `UGX ${Number(l.principal).toLocaleString()}`,
      `UGX ${interest.toLocaleString()} (${l.interestRate}%)`,
      `UGX ${penalties.toLocaleString()}`,
      `UGX ${paid.toLocaleString()}`,
      `UGX ${bal.toLocaleString()}`,
      l.status,
    ]);

    for (const r of (l.repayments || [])) {
      loanRows.push([
        `  ↳ ${r.date || l.dateIssued}`,
        `Repayment (${r.paymentMethod || 'Cash'})`,
        '-',
        `Int: UGX ${Number(r.interestPaid || 0).toLocaleString()}`,
        `Pen: UGX ${Number(r.penaltyPaid || 0).toLocaleString()}`,
        `UGX ${Number(r.amount || 0).toLocaleString()}`,
        `Prin: UGX ${Number(r.principalPaid || 0).toLocaleString()}`,
        'Paid',
      ]);
    }
  }

  autoTable(doc, {
    startY: afterSavingsY + 3,
    head: [['Date', 'Loan / Entry', 'Principal', 'Interest', 'Penalties', 'Paid', 'Balance / Prin', 'Status']],
    body: loanRows.length > 0 ? loanRows : [['-', 'No loan records', '-', '-', '-', '-', '-', '-']],
    theme: 'grid',
    headStyles: { fillColor: [239, 68, 68], fontSize: 8 },
    styles: { fontSize: 7.5 },
  });

  if (activePaid > 0) {
    const footerY = (doc.lastAutoTable?.finalY || 220) + 6;
    doc.setFontSize(8.5);
    doc.setTextColor(71, 85, 105);
    doc.text(`Active Loan Repayments to Date: UGX ${activePaid.toLocaleString()}`, 14, Math.min(footerY, 285));
  }

  return doc;
};

const xmlEscape = (val) =>
  String(val ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

// Multi-sheet SpreadsheetML (.xls) export readable directly by Microsoft Excel / LibreOffice / Sheets
export const downloadExcelWorkbook = async (sheets, filename = 'sacco-report.xls') => {
  const worksheetXml = sheets
    .map((sheet) => {
      const safeName = xmlEscape(sheet.name.slice(0, 31));
      const rowsXml = (sheet.rows || [])
        .map((row) => {
          const cellsXml = row
            .map((cell) => {
              const isNum = typeof cell === 'number' && Number.isFinite(cell);
              const type = isNum ? 'Number' : 'String';
              return `<Cell><Data ss:Type="${type}">${xmlEscape(cell)}</Data></Cell>`;
            })
            .join('');
          return `<Row>${cellsXml}</Row>`;
        })
        .join('');
      return `<Worksheet ss:Name="${safeName}"><Table>${rowsXml}</Table></Worksheet>`;
    })
    .join('');

  const workbookXml = `<?xml version="1.0"?>
<?mso-application progid="Excel.Sheet"?>
<Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet"
 xmlns:o="urn:schemas-microsoft-com:office:office"
 xmlns:x="urn:schemas-microsoft-com:office:excel"
 xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet">
${worksheetXml}
</Workbook>`;

  if (Capacitor.isNativePlatform()) {
    const base64 = btoa(unescape(encodeURIComponent(workbookXml)));
    const saved = await Filesystem.writeFile({
      path: filename,
      data: base64,
      directory: Directory.Documents,
    });
    alert(`Excel file saved to Documents: ${filename}`);
    if (window.confirm('Would you like to open the spreadsheet now?')) {
      await FileOpener.open({
        filePath: saved.uri,
        contentType: 'application/vnd.ms-excel',
      });
    }
    return;
  }

  const blob = new Blob([workbookXml], { type: 'application/vnd.ms-excel;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
};

export const resizeImageToDataUrl = (file, maxSize = 240) =>
  new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Failed to read image file'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Invalid image file'));
      img.onload = () => {
        const scale = Math.min(1, maxSize / Math.max(img.width, img.height));
        const w = Math.max(1, Math.round(img.width * scale));
        const h = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0, w, h);
        resolve(canvas.toDataURL('image/jpeg', 0.8));
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  });
