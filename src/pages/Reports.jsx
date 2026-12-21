import { useState, useEffect, useMemo } from 'react';
import { useSacco } from '../context/SaccoContext';
import {
  FileText,
  Download,
  Wallet,
  Landmark,
  Eye,
  FileSpreadsheet,
  Award,
  AlertTriangle,
  Scale,
  TrendingUp
} from 'lucide-react';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import {
  addBrandedPdfHeader,
  downloadExcelWorkbook,
  saveOrPreviewPdf
} from '../utils/pdfStatements';

const Reports = () => {
  const {
    savings,
    loans,
    getTotalSavings,
    getTotalShareCapital,
    getTotalLoansIssued,
    getTotalLoanRepayments,
    getAvailableCash,
    getMemberName,
    getAgmReport,
    distributeDividends
  } = useSacco();

  const currentYear = String(new Date().getFullYear());
  const [activeTab, setActiveTab] = useState('agm'); // 'agm' | 'dividends' | 'classic'
  const [selectedYear, setSelectedYear] = useState(currentYear);
  const [payoutRatio, setPayoutRatio] = useState(70);
  const [customNetSurplus, setCustomNetSurplus] = useState('');
  const [agmData, setAgmData] = useState(null);
  const [loadingAgm, setLoadingAgm] = useState(false);

  const totalSavings = getTotalSavings();
  const totalShareCapital = getTotalShareCapital();
  const totalLoansIssued = getTotalLoansIssued();
  const totalRepayments = getTotalLoanRepayments();
  const outstandingLoans = totalLoansIssued - totalRepayments;
  const availableCash = getAvailableCash();

  useEffect(() => {
    let active = true;
    const loadAgm = async () => {
      setLoadingAgm(true);
      try {
        const data = await getAgmReport(selectedYear, payoutRatio);
        if (active) {
          setAgmData(data);
          setCustomNetSurplus(String(data?.incomeStatement?.netSurplus ?? 0));
        }
      } catch (err) {
        console.error('Failed to load AGM data:', err);
      } finally {
        if (active) setLoadingAgm(false);
      }
    };
    loadAgm();
    return () => { active = false; };
  }, [selectedYear, payoutRatio, getAgmReport]);

  // Live dividend recalculation when Treasurer adjusts Net Surplus or Payout Ratio
  const computedDividends = useMemo(() => {
    if (!agmData) return { rows: [], distributable: 0, retained: 0, surplus: 0 };
    const surplus = Math.max(0, Number(customNetSurplus === '' ? agmData.incomeStatement.netSurplus : customNetSurplus) || 0);
    const ratio = Math.min(100, Math.max(0, Number(payoutRatio) || 0));
    const distributable = Math.round(surplus * (ratio / 100));
    const retained = Math.max(0, surplus - distributable);

    const rows = (agmData.shareRegister || []).map((r) => ({
      ...r,
      dividendAmount: Math.round(distributable * ((r.ownershipPercent || 0) / 100))
    }));
    return { rows, distributable, retained, surplus };
  }, [agmData, customNetSurplus, payoutRatio]);

  // ==================== CLASSIC PDF REPORTS ====================

  const getGeneralReportDoc = () => {
    const doc = new jsPDF();
    addBrandedPdfHeader(doc, 'Monthly Financial Report');
    autoTable(doc, {
      startY: 44,
      head: [['Category', 'Amount (UGX)']],
      body: [
        ['Total Member Savings', totalSavings.toLocaleString()],
        ['Total Member Share Capital', totalShareCapital.toLocaleString()],
        ['Total Loan Repayments', totalRepayments.toLocaleString()],
        ['Total Inflows', (totalSavings + totalShareCapital + totalRepayments).toLocaleString()],
        ['Total Loans Issued (Outflows)', totalLoansIssued.toLocaleString()],
        ['Available Cash at Hand', availableCash.toLocaleString()],
        ['Total Outstanding Loans (Principal - Paid)', Math.max(0, outstandingLoans).toLocaleString()],
      ],
      theme: 'grid',
      headStyles: { fillColor: [59, 130, 246] },
    });
    return doc;
  };

  const getSavingsReportDoc = () => {
    const doc = new jsPDF();
    addBrandedPdfHeader(doc, 'Comprehensive Savings & Shares Report');
    const tableData = [...savings]
      .filter((s) => s.status === 'Verified')
      .sort((a, b) => new Date(b.date) - new Date(a.date))
      .map((s) => [
        s.date,
        getMemberName(s.memberId),
        s.category || 'Savings',
        s.paymentMethod || 'Cash',
        `UGX ${Number(s.amount).toLocaleString()}`
      ]);

    autoTable(doc, {
      startY: 44,
      head: [['Date', 'Member Name', 'Category', 'Method', 'Amount']],
      body: tableData,
      theme: 'striped',
      headStyles: { fillColor: [16, 185, 129] },
      foot: [['', '', '', 'Total Verified Savings:', `UGX ${totalSavings.toLocaleString()}`]],
      footStyles: { fillColor: [241, 245, 249], textColor: [15, 23, 42], fontStyle: 'bold' }
    });
    return doc;
  };

  const getLoansReportDoc = () => {
    const doc = new jsPDF();
    addBrandedPdfHeader(doc, 'Comprehensive Loans Report');
    const tableData = [...loans]
      .sort((a, b) => new Date(b.dateIssued) - new Date(a.dateIssued))
      .map((l) => {
        const principal = Number(l.principal);
        const bal = Number(l.remainingBalance ?? Math.max(0, principal + (principal * Number(l.interestRate) / 100) + Number(l.totalPenalties || 0) - Number(l.amountPaid || 0)));
        return [
          l.dateIssued,
          getMemberName(l.memberId),
          l.productName || 'Standard Loan',
          `UGX ${principal.toLocaleString()}`,
          `${l.interestRate}%`,
          `UGX ${Number(l.totalPenalties || 0).toLocaleString()}`,
          `UGX ${bal.toLocaleString()}`,
          l.status
        ];
      });

    autoTable(doc, {
      startY: 44,
      head: [['Date', 'Member', 'Product', 'Principal', 'Rate', 'Penalties', 'Balance', 'Status']],
      body: tableData,
      theme: 'striped',
      headStyles: { fillColor: [239, 68, 68] },
      styles: { fontSize: 8 }
    });
    return doc;
  };

  // ==================== AGM & YEAR-END PDF REPORTS ====================

  const getIncomeStatementDoc = () => {
    const doc = new jsPDF();
    const inc = agmData?.incomeStatement || {};
    addBrandedPdfHeader(doc, `AGM Income Statement (FY ${selectedYear})`);
    autoTable(doc, {
      startY: 44,
      head: [['Income / Surplus Line Item', 'Amount (UGX)']],
      body: [
        ['Loan Interest Collected', Number(inc.interestCollected || 0).toLocaleString()],
        ['Late Payment Penalty Fees Collected', Number(inc.penaltiesCollected || 0).toLocaleString()],
        ['Total Operating Income', Number(inc.totalOperatingIncome || 0).toLocaleString()],
        ['Less: Annual Dividends Distributed', Number(inc.dividendsDistributed || 0).toLocaleString()],
        ['Net Operating Surplus', Number(inc.netSurplus || 0).toLocaleString()],
        ['Memo: Loan Principal Recovered', Number(inc.principalRecovered || 0).toLocaleString()],
      ],
      theme: 'grid',
      headStyles: { fillColor: [37, 99, 235] },
      didParseCell: (data) => {
        if (data.row.index === 2 || data.row.index === 4) {
          data.cell.styles.fontStyle = 'bold';
        }
      }
    });
    return doc;
  };

  const getBalanceSheetDoc = () => {
    const doc = new jsPDF();
    const bs = agmData?.balanceSheet || { assets: {}, liabilitiesAndEquity: {} };
    addBrandedPdfHeader(doc, `AGM Balance Sheet (As of FY ${selectedYear})`);
    autoTable(doc, {
      startY: 44,
      head: [['Assets', 'UGX', 'Liabilities & Member Equity', 'UGX']],
      body: [
        ['Cash at Hand & Bank/MoMo', Number(bs.assets.cashAtHand || 0).toLocaleString(), 'Member Savings Deposits', Number(bs.liabilitiesAndEquity.memberSavingsDeposits || 0).toLocaleString()],
        ['Loans Principal Receivable', Number(bs.assets.loansPrincipalReceivable || 0).toLocaleString(), 'Member Share Capital', Number(bs.liabilitiesAndEquity.memberShareCapital || 0).toLocaleString()],
        ['Accrued Interest Receivable', Number(bs.assets.accruedInterestReceivable || 0).toLocaleString(), 'Contingent Fund Reserve', Number(bs.liabilitiesAndEquity.contingentFundBalance || 0).toLocaleString()],
        ['Accrued Penalties Receivable', Number(bs.assets.accruedPenaltiesReceivable || 0).toLocaleString(), 'Retained & Current Surplus', Number(bs.liabilitiesAndEquity.retainedAndCurrentSurplus || 0).toLocaleString()],
        ['TOTAL ASSETS', Number(bs.assets.totalAssets || 0).toLocaleString(), 'TOTAL LIABILITIES & EQUITY', Number(bs.liabilitiesAndEquity.totalLiabilitiesAndEquity || 0).toLocaleString()],
      ],
      theme: 'grid',
      headStyles: { fillColor: [16, 185, 129] },
      styles: { fontSize: 9 }
    });
    return doc;
  };

  const getShareRegisterDoc = () => {
    const doc = new jsPDF();
    addBrandedPdfHeader(doc, `AGM Share Register (FY ${selectedYear})`);
    autoTable(doc, {
      startY: 44,
      head: [['Member', 'NIN', 'KYC', 'Shares', 'Share Capital (UGX)', 'Ownership %', 'Savings (UGX)']],
      body: (agmData?.shareRegister || []).map((r) => [
        r.name,
        r.nationalId || '-',
        r.kycStatus,
        r.shares,
        Number(r.shareCapital).toLocaleString(),
        `${r.ownershipPercent}%`,
        Number(r.savingsBalance).toLocaleString()
      ]),
      theme: 'striped',
      headStyles: { fillColor: [139, 92, 246] },
      styles: { fontSize: 8.5 }
    });
    return doc;
  };

  const getArrearsDoc = () => {
    const doc = new jsPDF();
    addBrandedPdfHeader(doc, `Loan Arrears & Overdue Report (FY ${selectedYear})`);
    const rows = agmData?.arrearsReport || [];
    autoTable(doc, {
      startY: 44,
      head: [['Member', 'Phone', 'Due Date', 'Days Late', 'Penalties', 'Total Balance', 'Guarantors']],
      body: rows.length > 0
        ? rows.map((r) => [
          r.memberName,
          r.memberPhone || '-',
          r.nextDueDate,
          r.daysOverdue,
          Number(r.remainingPenalty).toLocaleString(),
          Number(r.remainingBalance).toLocaleString(),
          r.guarantors || '-'
        ])
        : [['No overdue loans', '-', '-', '0', '0', '0', '-']],
      theme: 'grid',
      headStyles: { fillColor: [239, 68, 68] },
      styles: { fontSize: 8 }
    });
    return doc;
  };

  const getDividendScheduleDoc = () => {
    const doc = new jsPDF();
    addBrandedPdfHeader(doc, `Annual Dividend Schedule (FY ${selectedYear})`, `Payout Ratio: ${payoutRatio}%`);
    autoTable(doc, {
      startY: 44,
      head: [['Member', 'Shares', 'Share Capital', 'Ownership %', 'Savings (UGX)', 'Dividend (UGX)']],
      body: computedDividends.rows.map((r) => [
        r.name,
        r.shares,
        Number(r.shareCapital).toLocaleString(),
        `${r.ownershipPercent}%`,
        Number(r.savingsBalance).toLocaleString(),
        Number(r.dividendAmount).toLocaleString()
      ]),
      theme: 'striped',
      headStyles: { fillColor: [16, 185, 129] },
      foot: [['', '', '', '', 'Total Distributable:', `UGX ${computedDividends.distributable.toLocaleString()}`]],
      footStyles: { fillColor: [241, 245, 249], textColor: [15, 23, 42], fontStyle: 'bold' }
    });
    return doc;
  };

  const handleExportFullAgmExcel = async () => {
    if (!agmData) return;
    const inc = agmData.incomeStatement;
    const bs = agmData.balanceSheet;

    const sheets = [
      {
        name: 'Income Statement',
        rows: [
          [`J&J Family SACCO — Income Statement (FY ${selectedYear})`, ''],
          ['Line Item', 'Amount (UGX)'],
          ['Loan Interest Collected', inc.interestCollected],
          ['Late Penalty Fees Collected', inc.penaltiesCollected],
          ['Total Operating Income', inc.totalOperatingIncome],
          ['Dividends Distributed', inc.dividendsDistributed],
          ['Net Surplus', inc.netSurplus],
          ['Loan Principal Recovered (Memo)', inc.principalRecovered],
        ]
      },
      {
        name: 'Balance Sheet',
        rows: [
          [`J&J Family SACCO — Balance Sheet (FY ${selectedYear})`, ''],
          ['Assets', 'Amount (UGX)'],
          ['Cash at Hand', bs.assets.cashAtHand],
          ['Loans Principal Receivable', bs.assets.loansPrincipalReceivable],
          ['Accrued Interest Receivable', bs.assets.accruedInterestReceivable],
          ['Accrued Penalties Receivable', bs.assets.accruedPenaltiesReceivable],
          ['Total Assets', bs.assets.totalAssets],
          ['', ''],
          ['Liabilities & Equity', 'Amount (UGX)'],
          ['Member Savings Deposits', bs.liabilitiesAndEquity.memberSavingsDeposits],
          ['Member Share Capital', bs.liabilitiesAndEquity.memberShareCapital],
          ['Contingent Fund Reserve', bs.liabilitiesAndEquity.contingentFundBalance || 0],
          ['Retained & Current Surplus', bs.liabilitiesAndEquity.retainedAndCurrentSurplus],
          ['Total Liabilities & Equity', bs.liabilitiesAndEquity.totalLiabilitiesAndEquity],
        ]
      },
      {
        name: 'Share Register',
        rows: [
          ['Member Name', 'Phone', 'National ID', 'KYC Status', 'Joined Date', 'Shares', 'Share Capital (UGX)', 'Ownership (%)', 'Savings Balance (UGX)'],
          ...(agmData.shareRegister || []).map((r) => [
            r.name, r.phoneNumber, r.nationalId, r.kycStatus, r.joinedAt, r.shares, r.shareCapital, r.ownershipPercent, r.savingsBalance
          ])
        ]
      },
      {
        name: 'Loan Portfolio',
        rows: [
          ['Date Issued', 'Member', 'Product', 'Principal', 'Interest Rate (%)', 'Penalties', 'Amount Paid', 'Balance Remaining', 'Status'],
          ...(agmData.loanPortfolio || []).map((l) => [
            l.dateIssued, l.memberName, l.productName, l.principal, l.interestRate, l.totalPenalties || 0, l.amountPaid || 0, l.remainingBalance || 0, l.status
          ])
        ]
      },
      {
        name: 'Arrears Report',
        rows: [
          ['Member', 'Phone', 'Product', 'Next Due Date', 'Days Overdue', 'Remaining Penalties', 'Remaining Balance', 'Guarantors'],
          ...(agmData.arrearsReport || []).map((a) => [
            a.memberName, a.memberPhone, a.productName, a.nextDueDate, a.daysOverdue, a.remainingPenalty, a.remainingBalance, a.guarantors
          ])
        ]
      },
      {
        name: 'Dividend Schedule',
        rows: [
          ['Member', 'Shares', 'Share Capital (UGX)', 'Ownership (%)', 'Verified Savings (UGX)', 'Dividend (UGX)'],
          ...computedDividends.rows.map((r) => [
            r.name, r.shares, r.shareCapital, r.ownershipPercent, r.savingsBalance, r.dividendAmount
          ])
        ]
      }
    ];

    await downloadExcelWorkbook(sheets, `JJ_SACCO_AGM_Pack_${selectedYear}.xls`);
  };

  const handleDistributeDividends = async () => {
    const validRows = computedDividends.rows.filter((r) => r.dividendAmount > 0);
    if (validRows.length === 0) {
      alert('No positive dividend amounts to distribute. Ensure Net Surplus > 0.');
      return;
    }
    if (!window.confirm(`Credit FY ${selectedYear} dividends totaling UGX ${computedDividends.distributable.toLocaleString()} across ${validRows.length} member(s)?`)) {
      return;
    }
    try {
      const res = await distributeDividends(selectedYear, validRows);
      alert(res.message);
      const refreshed = await getAgmReport(selectedYear, payoutRatio);
      setAgmData(refreshed);
    } catch (err) {
      alert('Failed to distribute dividends: ' + err.message);
    }
  };

  const runPdf = async (builder, filename, preview) => {
    try {
      await saveOrPreviewPdf(builder(), filename, preview);
    } catch (err) {
      alert('PDF error: ' + err.message);
    }
  };

  return (
    <div className="animate-fade-in" style={{ display: 'flex', flexDirection: 'column', gap: '1.75rem' }}>
      <div className="flex-between">
        <div>
          <h1>AGM Reports & Dividend Calculator</h1>
          <p className="text-muted">One-click PDF & Excel exports for AGM, financial statements, arrears, and dividends</p>
        </div>
        <div style={{ display: 'flex', gap: '0.75rem', alignItems: 'center', flexWrap: 'wrap' }}>
          <select
            className="form-control"
            value={selectedYear}
            onChange={(e) => setSelectedYear(e.target.value)}
            style={{ width: 'auto', minHeight: '40px' }}
          >
            <option value={currentYear}>FY {currentYear}</option>
            <option value={String(Number(currentYear) - 1)}>FY {Number(currentYear) - 1}</option>
            <option value="all">All Years</option>
          </select>
          <button className="btn btn-success" onClick={handleExportFullAgmExcel} disabled={!agmData || loadingAgm}>
            <FileSpreadsheet size={18} />
            Export AGM Pack (Excel)
          </button>
        </div>
      </div>

      <div style={{ display: 'flex', gap: '0.75rem', borderBottom: '1px solid rgba(255,255,255,0.1)', paddingBottom: '0.5rem', flexWrap: 'wrap' }}>
        {[
          { id: 'agm', label: 'AGM & Year-End Pack' },
          { id: 'dividends', label: 'Annual Dividend Calculator' },
          { id: 'classic', label: 'General, Savings & Loan PDFs' }
        ].map((t) => (
          <button
            key={t.id}
            onClick={() => setActiveTab(t.id)}
            style={{
              background: 'none',
              border: 'none',
              color: activeTab === t.id ? 'var(--primary)' : 'var(--text-secondary)',
              fontWeight: activeTab === t.id ? '700' : '500',
              cursor: 'pointer',
              padding: '0.5rem 1rem',
              borderBottom: activeTab === t.id ? '2px solid var(--primary)' : 'none'
            }}
          >
            {t.label}
          </button>
        ))}
      </div>

      {activeTab === 'agm' && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 270px), 1fr))', gap: '1.25rem' }}>
          <div className="glass-panel card">
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
              <TrendingUp size={26} color="var(--primary)" />
              <h3 style={{ margin: 0 }}>Income Statement</h3>
            </div>
            <div style={{ fontSize: '0.9rem' }}>
              <div>Interest Collected: <strong>UGX {Number(agmData?.incomeStatement?.interestCollected || 0).toLocaleString()}</strong></div>
              <div>Penalties Collected: <strong>UGX {Number(agmData?.incomeStatement?.penaltiesCollected || 0).toLocaleString()}</strong></div>
              <div className="text-success">Net Surplus: <strong>UGX {Number(agmData?.incomeStatement?.netSurplus || 0).toLocaleString()}</strong></div>
            </div>
            <div style={{ display: 'flex', gap: '0.6rem', marginTop: 'auto' }}>
              <button className="btn" style={{ flex: 1 }} onClick={() => runPdf(getIncomeStatementDoc, `income-statement-${selectedYear}.pdf`, true)}><Eye size={16} /> View</button>
              <button className="btn btn-primary" style={{ flex: 1 }} onClick={() => runPdf(getIncomeStatementDoc, `income-statement-${selectedYear}.pdf`, false)}><Download size={16} /> PDF</button>
            </div>
          </div>

          <div className="glass-panel card">
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
              <Scale size={26} color="var(--success)" />
              <h3 style={{ margin: 0 }}>Balance Sheet</h3>
            </div>
            <div style={{ fontSize: '0.9rem' }}>
              <div>Cash at Hand: <strong>UGX {Number(agmData?.balanceSheet?.assets?.cashAtHand || 0).toLocaleString()}</strong></div>
              <div>Total Assets: <strong>UGX {Number(agmData?.balanceSheet?.assets?.totalAssets || 0).toLocaleString()}</strong></div>
              <div>Share Capital: <strong>UGX {Number(agmData?.balanceSheet?.liabilitiesAndEquity?.memberShareCapital || 0).toLocaleString()}</strong></div>
              <div>Contingent Fund: <strong>UGX {Number(agmData?.balanceSheet?.liabilitiesAndEquity?.contingentFundBalance || 0).toLocaleString()}</strong></div>
            </div>
            <div style={{ display: 'flex', gap: '0.6rem', marginTop: 'auto' }}>
              <button className="btn" style={{ flex: 1 }} onClick={() => runPdf(getBalanceSheetDoc, `balance-sheet-${selectedYear}.pdf`, true)}><Eye size={16} /> View</button>
              <button className="btn btn-success" style={{ flex: 1 }} onClick={() => runPdf(getBalanceSheetDoc, `balance-sheet-${selectedYear}.pdf`, false)}><Download size={16} /> PDF</button>
            </div>
          </div>

          <div className="glass-panel card">
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
              <Award size={26} color="#8b5cf6" />
              <h3 style={{ margin: 0 }}>Share Register</h3>
            </div>
            <p className="text-muted" style={{ margin: 0 }}>
              {(agmData?.shareRegister || []).length} member(s) · Share capital, ownership %, NIN & KYC status.
            </p>
            <div style={{ display: 'flex', gap: '0.6rem', marginTop: 'auto' }}>
              <button className="btn" style={{ flex: 1 }} onClick={() => runPdf(getShareRegisterDoc, `share-register-${selectedYear}.pdf`, true)}><Eye size={16} /> View</button>
              <button className="btn btn-primary" style={{ flex: 1 }} onClick={() => runPdf(getShareRegisterDoc, `share-register-${selectedYear}.pdf`, false)}><Download size={16} /> PDF</button>
            </div>
          </div>

          <div className="glass-panel card">
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
              <Landmark size={26} color="var(--primary)" />
              <h3 style={{ margin: 0 }}>Loan Portfolio</h3>
            </div>
            <p className="text-muted" style={{ margin: 0 }}>
              {(agmData?.loanPortfolio || []).length} loan(s) · Principals, rates, penalties, repayments & balances.
            </p>
            <div style={{ display: 'flex', gap: '0.6rem', marginTop: 'auto' }}>
              <button className="btn" style={{ flex: 1 }} onClick={() => runPdf(getLoansReportDoc, `loan-portfolio-${selectedYear}.pdf`, true)}><Eye size={16} /> View</button>
              <button className="btn btn-primary" style={{ flex: 1 }} onClick={() => runPdf(getLoansReportDoc, `loan-portfolio-${selectedYear}.pdf`, false)}><Download size={16} /> PDF</button>
            </div>
          </div>

          <div className="glass-panel card">
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
              <AlertTriangle size={26} color="var(--danger)" />
              <h3 style={{ margin: 0 }}>Arrears / Overdue Report</h3>
            </div>
            <p className="text-muted" style={{ margin: 0 }}>
              <strong className="text-danger">{(agmData?.arrearsReport || []).length}</strong> overdue account(s) with days late, penalties & guarantors.
            </p>
            <div style={{ display: 'flex', gap: '0.6rem', marginTop: 'auto' }}>
              <button className="btn" style={{ flex: 1 }} onClick={() => runPdf(getArrearsDoc, `arrears-report-${selectedYear}.pdf`, true)}><Eye size={16} /> View</button>
              <button className="btn btn-danger" style={{ flex: 1 }} onClick={() => runPdf(getArrearsDoc, `arrears-report-${selectedYear}.pdf`, false)}><Download size={16} /> PDF</button>
            </div>
          </div>
        </div>
      )}

      {activeTab === 'dividends' && (
        <div className="glass-panel card" style={{ gap: '1.25rem' }}>
          <div className="flex-between">
            <div>
              <h2 style={{ marginBottom: '0.25rem' }}>Annual Dividend Calculator (FY {selectedYear})</h2>
              <p className="text-muted">Basis: {agmData?.dividendSummary?.basis || 'Shares Held'}</p>
            </div>
            <div style={{ display: 'flex', gap: '0.6rem', flexWrap: 'wrap' }}>
              <button className="btn" onClick={() => runPdf(getDividendScheduleDoc, `dividend-schedule-${selectedYear}.pdf`, false)}>
                <Download size={16} /> Export PDF
              </button>
              <button className="btn btn-success" onClick={handleDistributeDividends}>
                Post Dividends to Savings
              </button>
            </div>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 190px), 1fr))', gap: '1rem' }}>
            <div className="form-group" style={{ margin: 0 }}>
              <label>Net Surplus for FY {selectedYear} (UGX)</label>
              <input
                type="number"
                className="form-control"
                value={customNetSurplus}
                onChange={(e) => setCustomNetSurplus(e.target.value)}
                min="0"
              />
            </div>
            <div className="form-group" style={{ margin: 0 }}>
              <label>Dividend Payout Ratio (%)</label>
              <input
                type="number"
                className="form-control"
                value={payoutRatio}
                onChange={(e) => setPayoutRatio(Number(e.target.value))}
                min="0"
                max="100"
              />
            </div>
            <div style={{ background: 'rgba(16,185,129,0.12)', padding: '0.75rem 1rem', borderRadius: '10px' }}>
              <div className="text-muted" style={{ fontSize: '0.8rem' }}>Distributable Pool ({payoutRatio}%)</div>
              <strong className="text-success" style={{ fontSize: '1.15rem' }}>UGX {computedDividends.distributable.toLocaleString()}</strong>
            </div>
            <div style={{ background: 'rgba(59,130,246,0.12)', padding: '0.75rem 1rem', borderRadius: '10px' }}>
              <div className="text-muted" style={{ fontSize: '0.8rem' }}>Retained Reserve</div>
              <strong style={{ fontSize: '1.15rem', color: 'var(--primary)' }}>UGX {computedDividends.retained.toLocaleString()}</strong>
            </div>
          </div>

          <div className="table-container">
            <table>
              <thead>
                <tr>
                  <th>Member</th>
                  <th>Shares</th>
                  <th>Share Capital</th>
                  <th>Ownership %</th>
                  <th>Verified Savings</th>
                  <th>Computed Dividend</th>
                </tr>
              </thead>
              <tbody>
                {computedDividends.rows.map((r) => (
                  <tr key={r.memberId}>
                    <td data-label="Member" style={{ fontWeight: '600' }}>{r.name}</td>
                    <td data-label="Shares">{r.shares}</td>
                    <td data-label="Share Capital">UGX {Number(r.shareCapital).toLocaleString()}</td>
                    <td data-label="Ownership">{r.ownershipPercent}%</td>
                    <td data-label="Verified Savings">UGX {Number(r.savingsBalance).toLocaleString()}</td>
                    <td data-label="Dividend" className="text-success" style={{ fontWeight: '700' }}>UGX {Number(r.dividendAmount).toLocaleString()}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {activeTab === 'classic' && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 270px), 1fr))', gap: '1.5rem' }}>
          <div className="glass-panel card" style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', textAlign: 'center', padding: '2rem' }}>
            <div style={{ background: 'rgba(59, 130, 246, 0.1)', color: 'var(--primary)', padding: '1rem', borderRadius: '50%', marginBottom: '1rem' }}>
              <FileText size={32} />
            </div>
            <h3>General Report</h3>
            <p className="text-muted" style={{ marginBottom: '1.5rem' }}>Summary of all inflows, outflows, shares, and available cash.</p>
            <div style={{ display: 'flex', gap: '1rem', width: '100%' }}>
              <button className="btn" onClick={() => runPdf(getGeneralReportDoc, 'general-report.pdf', true)} style={{ flex: 1 }}>
                <Eye size={18} /> View
              </button>
              <button className="btn btn-primary" onClick={() => runPdf(getGeneralReportDoc, 'general-report.pdf', false)} style={{ flex: 1 }}>
                <Download size={18} /> Download
              </button>
            </div>
          </div>

          <div className="glass-panel card" style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', textAlign: 'center', padding: '2rem' }}>
            <div style={{ background: 'rgba(16, 185, 129, 0.1)', color: 'var(--success)', padding: '1rem', borderRadius: '50%', marginBottom: '1rem' }}>
              <Wallet size={32} />
            </div>
            <h3>Savings & Shares Report</h3>
            <p className="text-muted" style={{ marginBottom: '1.5rem' }}>Detailed breakdown of all member deposits and share purchases.</p>
            <div style={{ display: 'flex', gap: '1rem', width: '100%' }}>
              <button className="btn" onClick={() => runPdf(getSavingsReportDoc, 'savings-report.pdf', true)} style={{ flex: 1 }}>
                <Eye size={18} /> View
              </button>
              <button className="btn btn-success" onClick={() => runPdf(getSavingsReportDoc, 'savings-report.pdf', false)} style={{ flex: 1 }}>
                <Download size={18} /> Download
              </button>
            </div>
          </div>

          <div className="glass-panel card" style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', textAlign: 'center', padding: '2rem' }}>
            <div style={{ background: 'rgba(239, 68, 68, 0.1)', color: 'var(--danger)', padding: '1rem', borderRadius: '50%', marginBottom: '1rem' }}>
              <Landmark size={32} />
            </div>
            <h3>Loans Report</h3>
            <p className="text-muted" style={{ marginBottom: '1.5rem' }}>Comprehensive view of issued loans, penalties, balances, and status.</p>
            <div style={{ display: 'flex', gap: '1rem', width: '100%' }}>
              <button className="btn" onClick={() => runPdf(getLoansReportDoc, 'loans-report.pdf', true)} style={{ flex: 1 }}>
                <Eye size={18} /> View
              </button>
              <button className="btn btn-danger" onClick={() => runPdf(getLoansReportDoc, 'loans-report.pdf', false)} style={{ flex: 1 }}>
                <Download size={18} /> Download
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default Reports;
