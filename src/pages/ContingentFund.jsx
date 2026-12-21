import { useState } from 'react';
import { createPortal } from 'react-dom';
import { useSacco } from '../context/SaccoContext';
import { Shield, Download, Eye, PlusCircle, ArrowDownCircle, RefreshCw } from 'lucide-react';
import classes from './Dashboard.module.css';
import { buildContingentStatementDoc, saveOrPreviewPdf } from '../utils/pdfStatements';

const overlayStyle = {
  position: 'fixed',
  inset: 0,
  background: 'rgba(0,0,0,0.55)',
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  zIndex: 1100,
  backdropFilter: 'blur(4px)',
  WebkitBackdropFilter: 'blur(4px)',
  padding: '1rem',
  overflowY: 'auto'
};

const cardStyle = {
  width: '100%',
  maxWidth: '460px',
  maxHeight: 'calc(100dvh - 2rem)',
  overflowY: 'auto',
  padding: '1.75rem'
};

const ENTRY_TYPE_LABELS = {
  MonthlyContribution: 'Monthly Fee (5k)',
  WithdrawalFee: '10% Withdrawal Fee',
  ManualCredit: 'Manual Deposit',
  AdminWithdrawal: 'Admin Withdrawal'
};

const formatEntryType = (type) => ENTRY_TYPE_LABELS[type] || type;

const ContingentFund = () => {
  const {
    user,
    members,
    contingentFund,
    contributeContingentFund,
    withdrawContingentFund,
    runContingentDeductions
  } = useSacco();

  const isAdmin = user?.role === 'Admin';
  const [showWithdrawModal, setShowWithdrawModal] = useState(false);
  const [showContributeModal, setShowContributeModal] = useState(false);
  const [withdrawForm, setWithdrawForm] = useState({ amount: '', description: '' });
  const [contributeForm, setContributeForm] = useState({ memberId: '', amount: '5000', description: 'Manual Contingent Fund contribution' });
  const [isProcessing, setIsProcessing] = useState(false);

  const handleStatement = async (preview = false) => {
    try {
      const doc = buildContingentStatementDoc(contingentFund);
      await saveOrPreviewPdf(doc, 'contingent-fund-statement.pdf', preview);
    } catch (err) {
      alert('Failed to generate statement: ' + err.message);
    }
  };

  const handleAdminWithdraw = async (e) => {
    e.preventDefault();
    if (!withdrawForm.amount || Number(withdrawForm.amount) <= 0) return;
    setIsProcessing(true);
    try {
      await withdrawContingentFund(Number(withdrawForm.amount), withdrawForm.description);
      setShowWithdrawModal(false);
      setWithdrawForm({ amount: '', description: '' });
      alert('Contingent Fund withdrawal recorded.');
    } catch (err) {
      alert('Withdrawal failed: ' + err.message);
    } finally {
      setIsProcessing(false);
    }
  };

  const handleContribute = async (e) => {
    e.preventDefault();
    if (!contributeForm.amount || Number(contributeForm.amount) <= 0) return;
    setIsProcessing(true);
    try {
      await contributeContingentFund(
        Number(contributeForm.amount),
        contributeForm.description,
        contributeForm.memberId || null
      );
      setShowContributeModal(false);
      setContributeForm({ memberId: '', amount: '5000', description: 'Manual Contingent Fund contribution' });
      alert('Contingent Fund contribution recorded.');
    } catch (err) {
      alert('Contribution failed: ' + err.message);
    } finally {
      setIsProcessing(false);
    }
  };

  const handleRunMonthlyDeductions = async () => {
    setIsProcessing(true);
    try {
      const res = await runContingentDeductions();
      alert(res.message);
    } catch (err) {
      alert('Failed to run deductions: ' + err.message);
    } finally {
      setIsProcessing(false);
    }
  };

  return (
    <div className={`animate-fade-in ${classes.dashboard}`}>
      <div className="flex-between">
        <div>
          <h1>Contingent Fund Account</h1>
          <p className="text-muted">
            Mandatory UGX {Number(contingentFund.monthlyFee || 5000).toLocaleString()}/month (auto-deducted effective 1st Feb, 2027) + 10% savings withdrawal fees
          </p>
        </div>
        <div style={{ display: 'flex', gap: '0.6rem', flexWrap: 'wrap' }}>
          <button className="btn" onClick={() => handleStatement(true)} disabled={isProcessing}>
            <Eye size={17} /> View Statement
          </button>
          <button className="btn btn-primary" onClick={() => handleStatement(false)} disabled={isProcessing}>
            <Download size={17} /> Statement (PDF)
          </button>
          {isAdmin && (
            <>
              <button className="btn btn-success" onClick={() => setShowContributeModal(true)} disabled={isProcessing}>
                <PlusCircle size={17} /> Record Contribution
              </button>
              <button className="btn" onClick={handleRunMonthlyDeductions} disabled={isProcessing}>
                <RefreshCw size={17} /> Run 5,000/mo Sweep
              </button>
              <button
                className="btn btn-danger"
                onClick={() => setShowWithdrawModal(true)}
                disabled={isProcessing || Number(contingentFund.balance || 0) <= 0}
              >
                <ArrowDownCircle size={17} /> Admin Withdraw
              </button>
            </>
          )}
        </div>
      </div>

      <div className={classes.statsGrid}>
        <div className={`glass-panel card ${classes.statCard}`}>
          <div className={classes.statIconWrapper} style={{ background: 'rgba(139, 92, 246, 0.2)', color: '#8b5cf6' }}>
            <Shield size={24} />
          </div>
          <div>
            <p className="text-muted">Contingent Fund Balance</p>
            <h3>UGX {Number(contingentFund.balance || 0).toLocaleString()}</h3>
          </div>
        </div>

        <div className={`glass-panel card ${classes.statCard}`}>
          <div className={classes.statIconWrapper} style={{ background: 'rgba(16, 185, 129, 0.2)', color: 'var(--success)' }}>
            <PlusCircle size={24} />
          </div>
          <div>
            <p className="text-muted">Monthly Fees (5k/mo)</p>
            <h3>UGX {Number(contingentFund.totalMonthlyContributions || 0).toLocaleString()}</h3>
          </div>
        </div>

        <div className={`glass-panel card ${classes.statCard}`}>
          <div className={classes.statIconWrapper} style={{ background: 'rgba(245, 158, 11, 0.2)', color: 'var(--warning)' }}>
            <RefreshCw size={24} />
          </div>
          <div>
            <p className="text-muted">10% Withdrawal Levies</p>
            <h3>UGX {Number(contingentFund.totalWithdrawalFees || 0).toLocaleString()}</h3>
          </div>
        </div>

        <div className={`glass-panel card ${classes.statCard}`}>
          <div className={classes.statIconWrapper} style={{ background: 'rgba(239, 68, 68, 0.2)', color: 'var(--danger)' }}>
            <ArrowDownCircle size={24} />
          </div>
          <div>
            <p className="text-muted">Admin Withdrawals</p>
            <h3>UGX {Number(contingentFund.totalDebits || 0).toLocaleString()}</h3>
          </div>
        </div>
      </div>

      <div className="glass-panel card">
        <div className="flex-between">
          <h2 style={{ margin: 0 }}>Contingent Fund Statement</h2>
          <span className="text-muted" style={{ fontSize: '0.82rem' }}>
            {isAdmin ? 'Admin: Full view & withdrawal access' : 'Read-only member transparency view (Admin-only withdrawals)'}
          </span>
        </div>

        <div className="table-container">
          <table>
            <thead>
              <tr>
                <th>Date</th>
                <th>Type</th>
                <th>Member / Actor</th>
                <th>Description</th>
                <th>Amount</th>
                <th>Balance After</th>
              </tr>
            </thead>
            <tbody>
              {(contingentFund.entries || []).map((entry) => (
                <tr key={entry.id}>
                  <td data-label="Date">{entry.date}</td>
                  <td data-label="Type">
                    <span style={{
                      padding: '0.2rem 0.6rem',
                      borderRadius: '999px',
                      fontSize: '0.78rem',
                      fontWeight: '600',
                      background: entry.direction === 'Credit' ? 'rgba(16,185,129,0.2)' : 'rgba(239,68,68,0.2)',
                      color: entry.direction === 'Credit' ? 'var(--success)' : 'var(--danger)'
                    }}>
                      {formatEntryType(entry.type)}
                    </span>
                  </td>
                  <td data-label="Member / Actor">{entry.memberName || '-'}</td>
                  <td data-label="Description" style={{ fontSize: '0.85rem' }}>{entry.description}</td>
                  <td data-label="Amount" className={entry.direction === 'Credit' ? 'text-success' : 'text-danger'} style={{ fontWeight: '600' }}>
                    {entry.direction === 'Credit' ? '+' : '-'} UGX {Number(entry.amount).toLocaleString()}
                  </td>
                  <td data-label="Balance After" style={{ fontWeight: '600' }}>
                    UGX {Number(entry.balanceAfter || 0).toLocaleString()}
                  </td>
                </tr>
              ))}
              {(contingentFund.entries || []).length === 0 && (
                <tr>
                  <td colSpan="6" style={{ textAlign: 'center', padding: '2.5rem' }}>
                    No Contingent Fund transactions yet. Monthly UGX 5,000 auto-deductions begin on 1st Feb, 2027, and 10% withdrawal fees credit automatically.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* ── Admin Only Withdraw Modal ── */}
      {isAdmin && showWithdrawModal && createPortal(
        <div style={overlayStyle}>
          <div className="glass-panel" style={cardStyle}>
            <h2>Withdraw from Contingent Fund</h2>
            <p className="text-muted" style={{ marginBottom: '1rem' }}>
              Available balance: <strong>UGX {Number(contingentFund.balance || 0).toLocaleString()}</strong>
            </p>
            <form onSubmit={handleAdminWithdraw}>
              <div className="form-group">
                <label>Amount (UGX)</label>
                <input
                  type="number"
                  className="form-control"
                  value={withdrawForm.amount}
                  onChange={(e) => setWithdrawForm({ ...withdrawForm, amount: e.target.value })}
                  required
                  min="1000"
                  max={Number(contingentFund.balance || 0)}
                />
              </div>
              <div className="form-group">
                <label>Purpose / Authorization Note</label>
                <textarea
                  className="form-control"
                  value={withdrawForm.description}
                  onChange={(e) => setWithdrawForm({ ...withdrawForm, description: e.target.value })}
                  required
                  placeholder="e.g. Emergency medical support approved by committee"
                  style={{ minHeight: '70px' }}
                />
              </div>
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.75rem', marginTop: '1.25rem' }}>
                <button type="button" className="btn" onClick={() => setShowWithdrawModal(false)} disabled={isProcessing}>Cancel</button>
                <button type="submit" className="btn btn-danger" disabled={isProcessing}>
                  {isProcessing ? 'Processing...' : 'Confirm Withdrawal'}
                </button>
              </div>
            </form>
          </div>
        </div>,
        document.body
      )}

      {/* ── Admin Manual Contribution Modal ── */}
      {isAdmin && showContributeModal && createPortal(
        <div style={overlayStyle}>
          <div className="glass-panel" style={cardStyle}>
            <h2>Record Contingent Fund Contribution</h2>
            <p className="text-muted" style={{ fontSize: '0.84rem', marginBottom: '1rem' }}>
              Record a direct cash or bank deposit received into the Contingent Fund. Automatic UGX 5,000 monthly deductions from member savings begin on 1st Feb, 2027.
            </p>
            <form onSubmit={handleContribute}>
              <div className="form-group">
                <label>Member (Optional)</label>
                <select
                  className="form-control"
                  value={contributeForm.memberId}
                  onChange={(e) => setContributeForm({ ...contributeForm, memberId: e.target.value })}
                >
                  <option value="">General / Unassigned Fund Deposit</option>
                  {members.filter((m) => m.role !== 'Admin' && (m.membershipStatus || 'Approved') === 'Approved').map((m) => (
                    <option key={m.id} value={m.id}>{m.name}</option>
                  ))}
                </select>
              </div>
              <div className="form-group">
                <label>Amount (UGX)</label>
                <input
                  type="number"
                  className="form-control"
                  value={contributeForm.amount}
                  onChange={(e) => setContributeForm({ ...contributeForm, amount: e.target.value })}
                  required
                  min="1000"
                />
              </div>
              <div className="form-group">
                <label>Description</label>
                <input
                  type="text"
                  className="form-control"
                  value={contributeForm.description}
                  onChange={(e) => setContributeForm({ ...contributeForm, description: e.target.value })}
                  required
                />
              </div>
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.75rem', marginTop: '1.25rem' }}>
                <button type="button" className="btn" onClick={() => setShowContributeModal(false)} disabled={isProcessing}>Cancel</button>
                <button type="submit" className="btn btn-success" disabled={isProcessing}>
                  {isProcessing ? 'Saving...' : 'Record Contribution'}
                </button>
              </div>
            </form>
          </div>
        </div>,
        document.body
      )}
    </div>
  );
};

export default ContingentFund;
