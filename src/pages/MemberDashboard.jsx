import { useState, useMemo } from 'react';
import { createPortal } from 'react-dom';
import { useSacco } from '../context/SaccoContext';
import {
  Wallet,
  Landmark,
  Calendar,
  Download,
  Eye,
  ShieldCheck,
  Shield,
  UserCheck,
  Award,
  Bell
} from 'lucide-react';
import { Link } from 'react-router-dom';
import classes from './Dashboard.module.css';
import {
  buildMemberStatementDoc,
  resizeImageToDataUrl,
  saveOrPreviewPdf
} from '../utils/pdfStatements';
import SavingsGrowthChart from '../components/SavingsGrowthChart';

const modalOverlayStyle = {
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

const MemberDashboard = () => {
  const {
    user,
    notifications,
    guarantorRequests,
    withdrawals,
    contingentFund,
    getMember,
    getMemberPersonalSavings,
    getMemberShareCapital,
    getMemberActiveLoan,
    getMemberLoans,
    getMemberLoanEligibilityDetails,
    getMemberRecentSavings,
    respondToGuarantorRequest,
    updateMemberKyc
  } = useSacco();

  const [isProcessing, setIsProcessing] = useState(false);
  const [showKycModal, setShowKycModal] = useState(false);
  const [guarantorNotes, setGuarantorNotes] = useState({});

  const memberRecord = getMember(user.id) || user;
  const personalSavings = getMemberPersonalSavings(user.id);
  const shareInfo = getMemberShareCapital(user.id);
  const activeLoan = getMemberActiveLoan(user.id);
  const allMemberLoans = getMemberLoans(user.id);
  const eligibilityDetails = getMemberLoanEligibilityDetails(user.id);
  const loanEligibility = eligibilityDetails.eligibleAmount;
  const recentSavings = getMemberRecentSavings(user.id);
  const memberWithdrawals = withdrawals.filter((w) => w.memberId === user.id);

  const [kycForm, setKycForm] = useState({
    phoneNumber: memberRecord?.phoneNumber || '',
    nationalId: memberRecord?.nationalId || '',
    dateOfBirth: memberRecord?.dateOfBirth || '',
    address: memberRecord?.address || '',
    occupation: memberRecord?.occupation || '',
    passportPhoto: memberRecord?.passportPhoto || '',
    nextOfKin: {
      fullName: memberRecord?.nextOfKin?.fullName || '',
      relationship: memberRecord?.nextOfKin?.relationship || '',
      phoneNumber: memberRecord?.nextOfKin?.phoneNumber || '',
      nationalId: memberRecord?.nextOfKin?.nationalId || '',
      address: memberRecord?.nextOfKin?.address || ''
    }
  });

  const openKycModal = () => {
    setKycForm({
      phoneNumber: memberRecord?.phoneNumber || '',
      nationalId: memberRecord?.nationalId || '',
      dateOfBirth: memberRecord?.dateOfBirth || '',
      address: memberRecord?.address || '',
      occupation: memberRecord?.occupation || '',
      passportPhoto: memberRecord?.passportPhoto || '',
      nextOfKin: {
        fullName: memberRecord?.nextOfKin?.fullName || '',
        relationship: memberRecord?.nextOfKin?.relationship || '',
        phoneNumber: memberRecord?.nextOfKin?.phoneNumber || '',
        nationalId: memberRecord?.nextOfKin?.nationalId || '',
        address: memberRecord?.nextOfKin?.address || ''
      }
    });
    setShowKycModal(true);
  };

  const pendingGuarantorTasks = useMemo(
    () =>
      guarantorRequests.filter((req) => {
        const myEntry = (req.guarantors || []).find((g) => g.memberId === user.id);
        return req.status === 'AwaitingGuarantors' && myEntry?.status === 'Pending';
      }),
    [guarantorRequests, user.id]
  );

  const pastGuarantorDecisions = useMemo(
    () =>
      guarantorRequests
        .map((req) => {
          const myEntry = (req.guarantors || []).find((g) => g.memberId === user.id);
          return myEntry && myEntry.status !== 'Pending' ? { ...req, myDecision: myEntry } : null;
        })
        .filter(Boolean),
    [guarantorRequests, user.id]
  );

  let loanBalance = 0;
  if (activeLoan) {
    loanBalance = Number(
      activeLoan.remainingBalance ??
      Math.max(
        0,
        activeLoan.principal +
        (activeLoan.principal * activeLoan.interestRate / 100) +
        (activeLoan.totalPenalties || 0) -
        (activeLoan.amountPaid || 0)
      )
    );
  }

  const handleDownloadStatement = async (preview = false) => {
    setIsProcessing(true);
    try {
      const doc = buildMemberStatementDoc({
        member: memberRecord,
        savings: recentSavings,
        withdrawals: memberWithdrawals,
        loans: allMemberLoans,
        totalSavings: personalSavings,
        shareInfo
      });
      const safeName = (memberRecord?.name || 'member').replace(/[^a-z0-9]/gi, '_').toLowerCase();
      await saveOrPreviewPdf(doc, `${safeName}_statement.pdf`, preview);
    } catch (err) {
      alert('Failed to generate statement: ' + err.message);
    } finally {
      setIsProcessing(false);
    }
  };

  const handleGuarantorDecision = async (loanId, decision) => {
    if (decision === 'Declined' && !window.confirm('Are you sure you want to decline this guarantor request?')) {
      return;
    }
    setIsProcessing(true);
    try {
      await respondToGuarantorRequest(loanId, decision, guarantorNotes[loanId] || '');
      setGuarantorNotes((prev) => {
        const next = { ...prev };
        delete next[loanId];
        return next;
      });
      alert(
        decision === 'Accepted'
          ? 'You have accepted to guarantee this loan.'
          : 'You have declined the guarantor request.'
      );
    } catch (err) {
      alert('Failed to respond: ' + err.message);
    } finally {
      setIsProcessing(false);
    }
  };

  const handlePhotoUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const dataUrl = await resizeImageToDataUrl(file, 240);
      setKycForm((prev) => ({ ...prev, passportPhoto: dataUrl }));
    } catch (err) {
      alert('Could not process photo: ' + err.message);
    }
  };

  const handleSaveKyc = async (e) => {
    e.preventDefault();
    setIsProcessing(true);
    try {
      await updateMemberKyc(user.id, kycForm);
      setShowKycModal(false);
      alert('Profile & Next-of-Kin KYC updated successfully.');
    } catch (err) {
      alert('Failed to save KYC profile: ' + err.message);
    } finally {
      setIsProcessing(false);
    }
  };

  return (
    <div className={`animate-fade-in ${classes.dashboard}`}>
      <div className="flex-between">
        <div style={{ display: 'flex', alignItems: 'center', gap: '1rem' }}>
          {memberRecord?.passportPhoto && (
            <img
              src={memberRecord.passportPhoto}
              alt={memberRecord.name}
              style={{ width: '56px', height: '56px', borderRadius: '50%', objectFit: 'cover', border: '2px solid var(--primary)' }}
            />
          )}
          <div>
            <h1>Welcome, {memberRecord?.name || user.name}</h1>
            <p className="text-muted">
              Member Portal · KYC:{' '}
              <strong style={{ color: memberRecord?.kycStatus === 'Verified' ? 'var(--success)' : 'var(--warning)' }}>
                {memberRecord?.kycStatus || 'Incomplete'}
              </strong>
            </p>
          </div>
        </div>
        <div style={{ display: 'flex', gap: '0.6rem', flexWrap: 'wrap' }}>
          <button className="btn" onClick={openKycModal} disabled={isProcessing}>
            <UserCheck size={18} />
            KYC & Next-of-Kin
          </button>
          <button className="btn" onClick={() => handleDownloadStatement(true)} disabled={isProcessing}>
            <Eye size={18} />
            View Statement
          </button>
          <button className="btn btn-primary" onClick={() => handleDownloadStatement(false)} disabled={isProcessing}>
            <Download size={18} />
            Download Statement (PDF)
          </button>
        </div>
      </div>

      <div className={classes.statsGrid}>
        <div className={`glass-panel card ${classes.statCard}`}>
          <div className={classes.statIconWrapper} style={{ background: 'rgba(16, 185, 129, 0.2)', color: 'var(--success)' }}>
            <Wallet size={24} />
          </div>
          <div>
            <p className="text-muted">Total Savings</p>
            <h3>UGX {personalSavings.toLocaleString()}</h3>
          </div>
        </div>

        <div className={`glass-panel card ${classes.statCard}`}>
          <div className={classes.statIconWrapper} style={{ background: 'rgba(139, 92, 246, 0.2)', color: '#8b5cf6' }}>
            <Award size={24} />
          </div>
          <div>
            <p className="text-muted">Shares ({shareInfo.shares} units)</p>
            <h3>UGX {shareInfo.shareCapital.toLocaleString()}</h3>
          </div>
        </div>

        <div className={`glass-panel card ${classes.statCard}`}>
          <div className={classes.statIconWrapper} style={{ background: 'rgba(239, 68, 68, 0.2)', color: 'var(--danger)' }}>
            <Landmark size={24} />
          </div>
          <div>
            <p className="text-muted">Active Loan Balance</p>
            <h3>UGX {loanBalance.toLocaleString()}</h3>
            {activeLoan?.status === 'Active' && (
              <span style={{ fontSize: '0.75rem', color: activeLoan.isOverdue ? 'var(--danger)' : 'var(--text-secondary)' }}>
                Due: {activeLoan.nextDueDate}
                {activeLoan.totalPenalties > 0 && ` · Penalties: UGX ${Number(activeLoan.totalPenalties).toLocaleString()}`}
              </span>
            )}
          </div>
        </div>

        <div className={`glass-panel card ${classes.statCard}`}>
          <div className={classes.statIconWrapper} style={{ background: 'rgba(59, 130, 246, 0.2)', color: 'var(--primary)' }}>
            <Calendar size={24} />
          </div>
          <div>
            <p className="text-muted">Loan Eligibility (3x Savings)</p>
            <h3>UGX {loanEligibility.toLocaleString()}</h3>
            {loanEligibility === 0 && !activeLoan && (
              <span style={{ fontSize: '0.75rem', color: 'var(--warning)' }}>
                {eligibilityDetails.reasons[0] || '* Min 3 monthly contributions, UGX 200,000 savings & 2 guarantors (≥150k each)'}
              </span>
            )}
            {activeLoan?.status === 'AwaitingGuarantors' && (
              <span style={{ fontSize: '0.75rem', color: 'var(--warning)' }}>
                * Waiting for guarantors ({(activeLoan.guarantors || []).filter((g) => g.status === 'Accepted').length}/{activeLoan.requiredGuarantors || activeLoan.guarantors?.length || 0} accepted)
              </span>
            )}
            {activeLoan?.status === 'Pending' && (
              <span style={{ fontSize: '0.75rem', color: 'var(--primary)' }}>
                * Guarantors approved — Loan Officer reviewing
              </span>
            )}
          </div>
        </div>

        <Link to="/contingent-fund" style={{ textDecoration: 'none', color: 'inherit' }}>
          <div className={`glass-panel card ${classes.statCard}`} style={{ height: '100%' }}>
            <div className={classes.statIconWrapper} style={{ background: 'rgba(139, 92, 246, 0.2)', color: '#8b5cf6' }}>
              <Shield size={24} />
            </div>
            <div>
              <p className="text-muted">Contingent Fund Account</p>
              <h3>UGX {Number(contingentFund.balance || 0).toLocaleString()}</h3>
              <span style={{ fontSize: '0.75rem', color: 'var(--primary)' }}>View full statement →</span>
            </div>
          </div>
        </Link>
      </div>

      {/* ── Loan Eligibility Checklist ── */}
      {!activeLoan && (
        <div className="glass-panel card" style={{ padding: '1rem 1.25rem' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem', marginBottom: '0.6rem' }}>
            <strong style={{ fontSize: '0.95rem' }}>Loan Eligibility Requirements</strong>
            <span style={{
              fontSize: '0.78rem',
              fontWeight: '700',
              padding: '0.2rem 0.65rem',
              borderRadius: '999px',
              background: eligibilityDetails.eligible ? 'rgba(16,185,129,0.2)' : 'rgba(245,158,11,0.2)',
              color: eligibilityDetails.eligible ? 'var(--success)' : 'var(--warning)'
            }}>
              {eligibilityDetails.eligible ? 'Eligible to Apply' : 'Not Yet Eligible'}
            </span>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 210px), 1fr))', gap: '0.65rem', fontSize: '0.84rem' }}>
            <div style={{ color: eligibilityDetails.contributionMonths >= eligibilityDetails.minMonths ? 'var(--success)' : 'var(--text-secondary)' }}>
              {eligibilityDetails.contributionMonths >= eligibilityDetails.minMonths ? '✓' : '○'} Monthly Contributions:{' '}
              <strong>{eligibilityDetails.contributionMonths}/{eligibilityDetails.minMonths}</strong>
            </div>
            <div style={{ color: eligibilityDetails.currentSavings >= eligibilityDetails.minSavings ? 'var(--success)' : 'var(--text-secondary)' }}>
              {eligibilityDetails.currentSavings >= eligibilityDetails.minSavings ? '✓' : '○'} Minimum Savings:{' '}
              <strong>UGX {Number(eligibilityDetails.currentSavings).toLocaleString()} / {Number(eligibilityDetails.minSavings).toLocaleString()}</strong>
            </div>
            <div style={{ color: eligibilityDetails.eligibleGuarantorsCount >= eligibilityDetails.minGuarantors ? 'var(--success)' : 'var(--text-secondary)' }}>
              {eligibilityDetails.eligibleGuarantorsCount >= eligibilityDetails.minGuarantors ? '✓' : '○'} Eligible Guarantors (≥150k each):{' '}
              <strong>{eligibilityDetails.eligibleGuarantorsCount}/{eligibilityDetails.minGuarantors}+ available</strong>
            </div>
          </div>
        </div>
      )}

      {/* ── Incoming Digital Guarantor Requests ── */}
      {pendingGuarantorTasks.length > 0 && (
        <div className="glass-panel card" style={{ border: '1px solid rgba(245, 158, 11, 0.45)' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
            <ShieldCheck size={22} color="var(--warning)" />
            <h2 style={{ margin: 0 }}>Guarantor Approval Requests ({pendingGuarantorTasks.length})</h2>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
            {pendingGuarantorTasks.map((req) => (
              <div
                key={req.id}
                style={{
                  padding: '1rem',
                  borderRadius: '10px',
                  background: 'rgba(255,255,255,0.6)',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '0.5rem'
                }}
              >
                <div className="flex-between">
                  <div>
                    <strong>{req.applicantName}</strong> requests you as guarantor for{' '}
                    <strong>{req.productName}</strong> —{' '}
                    <span className="text-primary" style={{ fontWeight: '700' }}>
                      UGX {Number(req.principal).toLocaleString()}
                    </span>{' '}
                    ({req.repaymentMonths} mo @ {req.interestRate}%)
                  </div>
                </div>
                {req.reason && <p className="text-muted" style={{ fontSize: '0.85rem', margin: 0 }}>Reason: {req.reason}</p>}
                <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', alignItems: 'center', marginTop: '0.25rem' }}>
                  <input
                    type="text"
                    className="form-control"
                    placeholder="Optional note..."
                    value={guarantorNotes[req.id] || ''}
                    onChange={(e) => setGuarantorNotes((prev) => ({ ...prev, [req.id]: e.target.value }))}
                    style={{ flex: 1, minWidth: '180px', minHeight: '38px', padding: '0.4rem 0.75rem' }}
                  />
                  <button
                    className="btn btn-success"
                    style={{ padding: '0.45rem 1rem', minHeight: '38px' }}
                    disabled={isProcessing}
                    onClick={() => handleGuarantorDecision(req.id, 'Accepted')}
                  >
                    Accept
                  </button>
                  <button
                    className="btn btn-danger"
                    style={{ padding: '0.45rem 1rem', minHeight: '38px' }}
                    disabled={isProcessing}
                    onClick={() => handleGuarantorDecision(req.id, 'Declined')}
                  >
                    Decline
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* ── Guarantor Decision History ── */}
      {pastGuarantorDecisions.length > 0 && (
        <div className="glass-panel card">
          <h2 style={{ marginBottom: '0.5rem' }}>Loans I Have Guaranteed / Responded To</h2>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
            {pastGuarantorDecisions.map((req) => (
              <div
                key={req.id}
                style={{
                  padding: '0.7rem 0.95rem',
                  borderRadius: '8px',
                  background: 'rgba(255,255,255,0.45)',
                  border: '1px solid var(--glass-border)',
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  flexWrap: 'wrap',
                  gap: '0.5rem',
                  fontSize: '0.85rem'
                }}
              >
                <div>
                  <strong>{req.applicantName}</strong> — {req.productName} (UGX {Number(req.principal).toLocaleString()}) · Loan status: <strong>{req.status}</strong>
                  {req.myDecision?.note && <span className="text-muted"> · Note: {req.myDecision.note}</span>}
                </div>
                <span style={{
                  fontSize: '0.75rem',
                  fontWeight: '700',
                  padding: '0.15rem 0.55rem',
                  borderRadius: '999px',
                  background: req.myDecision?.status === 'Accepted' ? 'rgba(16,185,129,0.2)' : 'rgba(239,68,68,0.2)',
                  color: req.myDecision?.status === 'Accepted' ? 'var(--success)' : 'var(--danger)'
                }}>
                  {req.myDecision?.status}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* ── Active / Pending Loan Guarantor Progress ── */}
      {activeLoan && (activeLoan.guarantors || []).length > 0 && (
        <div className="glass-panel card">
          <h2 style={{ marginBottom: '0.5rem' }}>My Loan Application & Guarantors ({activeLoan.status})</h2>
          <div style={{ display: 'flex', gap: '0.75rem', flexWrap: 'wrap' }}>
            {activeLoan.guarantors.map((g) => (
              <div
                key={g.memberId}
                style={{
                  padding: '0.65rem 1rem',
                  borderRadius: '10px',
                  background: 'rgba(255,255,255,0.55)',
                  border: '1px solid var(--glass-border)',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.5rem'
                }}
              >
                <strong>{g.name}</strong>
                <span style={{
                  fontSize: '0.78rem',
                  fontWeight: '700',
                  padding: '0.15rem 0.55rem',
                  borderRadius: '999px',
                  background: g.status === 'Accepted' ? 'rgba(16,185,129,0.2)' : g.status === 'Declined' ? 'rgba(239,68,68,0.2)' : 'rgba(245,158,11,0.2)',
                  color: g.status === 'Accepted' ? 'var(--success)' : g.status === 'Declined' ? 'var(--danger)' : 'var(--warning)'
                }}>
                  {g.status}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* ── Recent Notifications Preview ── */}
      {notifications.length > 0 && (
        <div className="glass-panel card">
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            <Bell size={20} color="var(--primary)" />
            <h2 style={{ margin: 0 }}>Recent SMS & App Alerts</h2>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
            {notifications.slice(0, 3).map((n) => (
              <div key={n.id} style={{ padding: '0.75rem', borderRadius: '8px', background: 'rgba(255,255,255,0.45)', fontSize: '0.88rem' }}>
                <strong>{n.title}</strong> — {n.message}
              </div>
            ))}
          </div>
        </div>
      )}

      <div className={classes.contentGrid} style={{ gridTemplateColumns: '1fr' }}>
        <SavingsGrowthChart member={memberRecord} savings={recentSavings} />

        {memberWithdrawals.length > 0 && (
          <div className="glass-panel card">
            <h2>My Savings Withdrawals (10% Contingent Fund Deduction)</h2>
            <div className="table-container">
              <table>
                <thead>
                  <tr>
                    <th>Requested</th>
                    <th>Gross Amount</th>
                    <th>10% Contingent Fee</th>
                    <th>Net Payout</th>
                    <th>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {memberWithdrawals.map((w) => (
                    <tr key={w.id}>
                      <td data-label="Requested">{w.requestedAt}</td>
                      <td data-label="Gross">UGX {Number(w.grossAmount).toLocaleString()}</td>
                      <td data-label="10% Fee" style={{ color: '#8b5cf6' }}>UGX {Number(w.contingentFee).toLocaleString()}</td>
                      <td data-label="Net Payout" className="text-success" style={{ fontWeight: '600' }}>UGX {Number(w.netAmount).toLocaleString()}</td>
                      <td data-label="Status">
                        <span style={{
                          padding: '0.2rem 0.65rem',
                          borderRadius: '999px',
                          fontSize: '0.78rem',
                          fontWeight: '600',
                          background: w.status === 'Approved' ? 'rgba(16,185,129,0.2)' : w.status === 'Rejected' ? 'rgba(239,68,68,0.2)' : 'rgba(245,158,11,0.2)',
                          color: w.status === 'Approved' ? 'var(--success)' : w.status === 'Rejected' ? 'var(--danger)' : 'var(--warning)'
                        }}>
                          {w.status}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        <div className="glass-panel card">
          <h2>Savings, Shares & Dividends History</h2>
          {recentSavings.length > 0 ? (
            <div className="table-container">
              <table>
                <thead>
                  <tr>
                    <th>Date</th>
                    <th>Category</th>
                    <th>Method / Ref</th>
                    <th>Status</th>
                    <th>Amount</th>
                  </tr>
                </thead>
                <tbody>
                  {recentSavings.map((saving) => (
                    <tr key={saving.id}>
                      <td data-label="Date">{saving.date}</td>
                      <td data-label="Category">{saving.category || 'Savings'}</td>
                      <td data-label="Method / Ref">
                        <div>{saving.paymentMethod || 'Cash'}</div>
                        {saving.transactionId && <div className="text-muted" style={{ fontSize: '0.75rem' }}>{saving.transactionId}</div>}
                      </td>
                      <td data-label="Status">
                        <span style={{
                          background: saving.status === 'Verified' ? 'rgba(16, 185, 129, 0.2)' : 'rgba(245, 158, 11, 0.2)',
                          color: saving.status === 'Verified' ? 'var(--success)' : 'var(--warning)',
                          padding: '0.25rem 0.75rem',
                          borderRadius: '999px',
                          fontSize: '0.8rem',
                          fontWeight: '600'
                        }}>
                          {saving.status || 'Verified'}
                        </span>
                      </td>
                      <td data-label="Amount" className="text-success">+ UGX {Number(saving.amount).toLocaleString()}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div style={{ textAlign: 'center', padding: '3rem', color: 'var(--text-secondary)' }}>
              <p>No savings records found.</p>
            </div>
          )}
        </div>
      </div>

      {/* ── Member KYC & Next-of-Kin Modal ── */}
      {showKycModal && createPortal(
        <div style={modalOverlayStyle}>
          <div className="glass-panel" style={{ width: '100%', maxWidth: '540px', maxHeight: 'calc(100dvh - 2rem)', overflowY: 'auto', padding: '1.75rem' }}>
            <h2>My KYC & Next-of-Kin Profile</h2>
            <form onSubmit={handleSaveKyc}>
              <div className="form-group">
                <label>Passport Photo</label>
                <div style={{ display: 'flex', alignItems: 'center', gap: '1rem' }}>
                  {kycForm.passportPhoto && (
                    <img src={kycForm.passportPhoto} alt="Passport" style={{ width: '64px', height: '64px', borderRadius: '8px', objectFit: 'cover' }} />
                  )}
                  <input type="file" accept="image/*" className="form-control" onChange={handlePhotoUpload} />
                </div>
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 200px), 1fr))', gap: '0.75rem' }}>
                <div className="form-group">
                  <label>National ID (NIN)</label>
                  <input
                    type="text"
                    className="form-control"
                    value={kycForm.nationalId}
                    onChange={(e) => setKycForm({ ...kycForm, nationalId: e.target.value })}
                    placeholder="e.g. CM90012345678X"
                  />
                </div>
                <div className="form-group">
                  <label>Phone Number</label>
                  <input
                    type="text"
                    className="form-control"
                    value={kycForm.phoneNumber}
                    onChange={(e) => setKycForm({ ...kycForm, phoneNumber: e.target.value })}
                  />
                </div>
                <div className="form-group">
                  <label>Date of Birth</label>
                  <input
                    type="date"
                    className="form-control"
                    value={kycForm.dateOfBirth}
                    onChange={(e) => setKycForm({ ...kycForm, dateOfBirth: e.target.value })}
                  />
                </div>
                <div className="form-group">
                  <label>Occupation</label>
                  <input
                    type="text"
                    className="form-control"
                    value={kycForm.occupation}
                    onChange={(e) => setKycForm({ ...kycForm, occupation: e.target.value })}
                  />
                </div>
              </div>
              <div className="form-group">
                <label>Residential Address</label>
                <input
                  type="text"
                  className="form-control"
                  value={kycForm.address}
                  onChange={(e) => setKycForm({ ...kycForm, address: e.target.value })}
                />
              </div>

              <h3 style={{ marginTop: '1rem', marginBottom: '0.75rem' }}>Next-of-Kin Beneficiary</h3>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 200px), 1fr))', gap: '0.75rem' }}>
                <div className="form-group">
                  <label>Full Name</label>
                  <input
                    type="text"
                    className="form-control"
                    value={kycForm.nextOfKin.fullName}
                    onChange={(e) => setKycForm({ ...kycForm, nextOfKin: { ...kycForm.nextOfKin, fullName: e.target.value } })}
                    required
                  />
                </div>
                <div className="form-group">
                  <label>Relationship</label>
                  <input
                    type="text"
                    className="form-control"
                    value={kycForm.nextOfKin.relationship}
                    onChange={(e) => setKycForm({ ...kycForm, nextOfKin: { ...kycForm.nextOfKin, relationship: e.target.value } })}
                    placeholder="Spouse, Sibling, Parent..."
                    required
                  />
                </div>
                <div className="form-group">
                  <label>Next-of-Kin Phone</label>
                  <input
                    type="text"
                    className="form-control"
                    value={kycForm.nextOfKin.phoneNumber}
                    onChange={(e) => setKycForm({ ...kycForm, nextOfKin: { ...kycForm.nextOfKin, phoneNumber: e.target.value } })}
                    required
                  />
                </div>
                <div className="form-group">
                  <label>Next-of-Kin National ID</label>
                  <input
                    type="text"
                    className="form-control"
                    value={kycForm.nextOfKin.nationalId}
                    onChange={(e) => setKycForm({ ...kycForm, nextOfKin: { ...kycForm.nextOfKin, nationalId: e.target.value } })}
                  />
                </div>
              </div>
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.75rem', marginTop: '1.25rem' }}>
                <button type="button" className="btn" onClick={() => setShowKycModal(false)} disabled={isProcessing}>Cancel</button>
                <button type="submit" className="btn btn-primary" disabled={isProcessing}>
                  {isProcessing ? 'Saving...' : 'Save KYC Profile'}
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

export default MemberDashboard;
