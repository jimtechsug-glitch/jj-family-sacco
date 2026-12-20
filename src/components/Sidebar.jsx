import { useState, useMemo } from 'react';
import { createPortal } from 'react-dom';
import { NavLink } from 'react-router-dom';
import {
  LayoutDashboard,
  Users,
  Wallet,
  Landmark,
  FileText,
  LogOut,
  Settings,
  Send,
  Eye,
  EyeOff,
  Bell,
  Smartphone,
  ShieldCheck,
  CheckCheck,
  ExternalLink
} from 'lucide-react';
import { useSacco } from '../context/SaccoContext';
import classes from './Sidebar.module.css';
import AirtelMoneyLogo from '../assets/airtel-money-logo.png';
import AppLogo from '../assets/logo.png';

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

const modalCardStyle = {
  width: '100%',
  maxWidth: '470px',
  maxHeight: 'calc(100dvh - 2rem)',
  overflowY: 'auto',
  padding: '1.75rem'
};

const Sidebar = () => {
  const {
    user,
    logout,
    changePassword,
    members,
    loanProducts,
    notifications,
    getMemberLoanEligibility,
    getMemberActiveLoan,
    processAirtelPayment,
    initiateFlutterwavePayment,
    verifyFlutterwavePayment,
    addLoan,
    markNotificationRead,
    markAllNotificationsRead,
    runDueReminders
  } = useSacco();

  const [showPasswordModal, setShowPasswordModal] = useState(false);
  const [showNotificationsModal, setShowNotificationsModal] = useState(false);
  const [passwordData, setPasswordData] = useState({ current: '', new: '', confirm: '' });
  const [passwordError, setPasswordError] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  const [isOpen, setIsOpen] = useState(false);

  // Member payment modal state (Flutterwave + Manual Airtel fallback)
  const [showPayModal, setShowPayModal] = useState(false);
  const [payMode, setPayMode] = useState('flutterwave'); // 'flutterwave' | 'manual'
  const [payPurpose, setPayPurpose] = useState('Savings'); // 'Savings' | 'Shares' | 'LoanRepayment'
  const [payNetwork, setPayNetwork] = useState('AIRTEL');
  const [payPhone, setPayPhone] = useState('');
  const [payAmount, setPayAmount] = useState('');
  const [transactionId, setTransactionId] = useState('');
  const [activeFlwTx, setActiveFlwTx] = useState(null);

  // Loan application + digital guarantor state
  const [showLoanModal, setShowLoanModal] = useState(false);
  const defaultProduct = loanProducts[0] || null;
  const [loanRequest, setLoanRequest] = useState({
    productId: '',
    principal: '',
    repaymentMonths: 3,
    reason: '',
    guarantorIds: []
  });
  const [isProcessing, setIsProcessing] = useState(false);

  const activeLoan = user?.role === 'Member' ? getMemberActiveLoan(user.id) : null;
  const loanEligibility = user?.role === 'Member' ? getMemberLoanEligibility(user.id) : 0;
  const unreadCount = useMemo(
    () => notifications.filter((n) => !n.read).length,
    [notifications]
  );

  const selectedProduct = useMemo(() => {
    if (!loanProducts.length) return null;
    return loanProducts.find((p) => p.id === loanRequest.productId) || defaultProduct;
  }, [loanProducts, loanRequest.productId, defaultProduct]);

  const eligibleGuarantors = useMemo(
    () => members.filter((m) => m.id !== user?.id && m.role !== 'Admin'),
    [members, user?.id]
  );

  const toggleSidebar = () => setIsOpen(!isOpen);
  const closeSidebar = () => setIsOpen(false);

  const openPayModal = () => {
    setPayPhone(user?.phoneNumber || '');
    setPayAmount('');
    setTransactionId('');
    setActiveFlwTx(null);
    setPayPurpose('Savings');
    setShowPayModal(true);
  };

  const openLoanModal = () => {
    setLoanRequest({
      productId: defaultProduct?.id || '',
      principal: '',
      repaymentMonths: Math.min(3, defaultProduct?.maxMonths || 6),
      reason: '',
      guarantorIds: []
    });
    setShowLoanModal(true);
  };

  const toggleGuarantor = (memberId) => {
    setLoanRequest((prev) => {
      const exists = prev.guarantorIds.includes(memberId);
      return {
        ...prev,
        guarantorIds: exists
          ? prev.guarantorIds.filter((id) => id !== memberId)
          : [...prev.guarantorIds, memberId]
      };
    });
  };

  const handleLoanApplication = async (e) => {
    e.preventDefault();
    if (!loanRequest.principal || Number(loanRequest.principal) <= 0) return;
    if (Number(loanRequest.principal) > loanEligibility) {
      alert(`Your maximum loan eligibility is UGX ${loanEligibility.toLocaleString()}.`);
      return;
    }

    const reqGuarantors = Number(selectedProduct?.requiredGuarantors ?? 0);
    if (reqGuarantors > 0 && loanRequest.guarantorIds.length < reqGuarantors) {
      alert(`Please select at least ${reqGuarantors} guarantor(s) for ${selectedProduct?.name || 'this loan'}.`);
      return;
    }

    setIsProcessing(true);
    try {
      const created = await addLoan({
        memberId: user.id,
        productId: selectedProduct?.id || null,
        principal: Number(loanRequest.principal),
        interestRate: Number(selectedProduct?.interestRate ?? 10),
        repaymentMonths: Number(loanRequest.repaymentMonths),
        reason: loanRequest.reason,
        status: loanRequest.guarantorIds.length > 0 ? 'AwaitingGuarantors' : 'Pending',
        guarantorIds: loanRequest.guarantorIds
      });
      alert(
        created.status === 'AwaitingGuarantors'
          ? 'Loan submitted! Your selected guarantors have been notified to Accept or Decline before the Loan Officer reviews it.'
          : 'Loan application submitted successfully! Please wait for admin approval.'
      );
      setShowLoanModal(false);
      closeSidebar();
    } catch (err) {
      alert('Failed to apply for loan: ' + err.message);
    } finally {
      setIsProcessing(false);
    }
  };

  const handleFlutterwaveInitiate = async (e) => {
    e.preventDefault();
    if (!payAmount || Number(payAmount) <= 0) return;
    if (!payPhone) {
      alert('Please enter your Mobile Money phone number.');
      return;
    }
    if (payPurpose === 'LoanRepayment' && (!activeLoan || activeLoan.status !== 'Active')) {
      alert('You do not have an active loan to repay.');
      return;
    }

    setIsProcessing(true);
    try {
      const res = await initiateFlutterwavePayment({
        amount: Number(payAmount),
        phoneNumber: payPhone,
        network: payNetwork,
        purpose: payPurpose,
        loanId: payPurpose === 'LoanRepayment' ? activeLoan?.id : null
      });
      setActiveFlwTx(res);
      if (res.paymentLink) {
        window.open(res.paymentLink, '_blank');
      }
    } catch (err) {
      alert('Mobile Money initiation failed: ' + err.message);
    } finally {
      setIsProcessing(false);
    }
  };

  const handleFlutterwaveVerify = async () => {
    if (!activeFlwTx?.txRef) return;
    setIsProcessing(true);
    try {
      const res = await verifyFlutterwavePayment(activeFlwTx.txRef);
      if (res.settled) {
        alert('Payment confirmed and credited to your SACCO account! A receipt notification has been sent.');
        setShowPayModal(false);
        setActiveFlwTx(null);
        closeSidebar();
      } else {
        alert(res.message || 'Still awaiting Mobile Money PIN approval. Please try again in a few seconds.');
      }
    } catch (err) {
      alert('Verification failed: ' + err.message);
    } finally {
      setIsProcessing(false);
    }
  };

  const handleAirtelPayment = async (e) => {
    e.preventDefault();
    if (!payAmount || Number(payAmount) <= 0) return;
    if (!transactionId) {
      alert('Please enter the Transaction ID from your Airtel Money message.');
      return;
    }

    setIsProcessing(true);
    try {
      await processAirtelPayment(Number(payAmount), transactionId, payPurpose === 'Shares' ? 'Shares' : 'Savings');
      alert('Payment details submitted successfully! The admin will verify your transaction shortly.');
      setShowPayModal(false);
      setPayAmount('');
      setTransactionId('');
      closeSidebar();
    } catch (err) {
      alert('Failed to process Airtel payment: ' + err.message);
    } finally {
      setIsProcessing(false);
    }
  };

  const handlePasswordChange = async (e) => {
    e.preventDefault();
    setPasswordError('');

    if (passwordData.new !== passwordData.confirm) {
      setPasswordError('New passwords do not match');
      return;
    }

    if (passwordData.new.length < 4) {
      setPasswordError('Password must be at least 4 characters');
      return;
    }

    setIsProcessing(true);
    try {
      await changePassword(passwordData.current, passwordData.new);
      setShowPasswordModal(false);
      setPasswordData({ current: '', new: '', confirm: '' });
      alert('Password changed successfully!');
      closeSidebar();
    } catch (err) {
      setPasswordError(err.message);
    } finally {
      setIsProcessing(false);
    }
  };

  const handleTriggerReminders = async () => {
    setIsProcessing(true);
    try {
      const res = await runDueReminders();
      alert(res.message);
    } catch (err) {
      alert('Failed to run reminders: ' + err.message);
    } finally {
      setIsProcessing(false);
    }
  };

  const navItems = user?.role === 'Admin' ? [
    { path: '/', name: 'Dashboard', icon: <LayoutDashboard size={20} /> },
    { path: '/members', name: 'Members & KYC', icon: <Users size={20} /> },
    { path: '/savings', name: 'Savings & Shares', icon: <Wallet size={20} /> },
    { path: '/loans', name: 'Loans & Products', icon: <Landmark size={20} /> },
    { path: '/reports', name: 'AGM & Reports', icon: <FileText size={20} /> },
  ] : [
    { path: '/', name: 'My Dashboard', icon: <LayoutDashboard size={20} /> }
  ];

  const requiredGuarantorsCount = Number(selectedProduct?.requiredGuarantors ?? 0);
  const interestRatePreview = Number(selectedProduct?.interestRate ?? 10);
  const totalRepayablePreview = Number(loanRequest.principal || 0) * (1 + interestRatePreview / 100);

  return (
    <>
      <button className={classes.hamburger} onClick={toggleSidebar}>
        {isOpen ? <LogOut size={24} style={{ transform: 'rotate(90deg)' }} /> : <LayoutDashboard size={24} />}
      </button>

      <div
        className={`${classes.overlay} ${isOpen ? classes.visible : ''}`}
        onClick={closeSidebar}
      />

      <aside className={`${classes.sidebar} glass-panel ${isOpen ? classes.open : ''}`}>
        <div className={classes.logo}>
          <img src={AppLogo} alt="J&J Family SACCO" className={classes.logoIcon} />
          <h2>Family Sacco</h2>
        </div>

        <nav className={classes.nav}>
          {navItems.map((item) => (
            <NavLink
              key={item.path}
              to={item.path}
              className={({ isActive }) =>
                `${classes.navItem} ${isActive ? classes.active : ''}`
              }
              onClick={closeSidebar}
            >
              {item.icon}
              <span>{item.name}</span>
            </NavLink>
          ))}
        </nav>

        <div className={classes.footer}>
          {user?.role === 'Member' && (
            <div style={{ marginBottom: '1rem', display: 'flex', flexDirection: 'column', gap: '0.6rem' }}>
              <button
                className="btn"
                style={{
                  background: 'linear-gradient(135deg, #f59e0b, #ea580c)',
                  color: 'white',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.5rem',
                  fontWeight: '600',
                  fontSize: '0.88rem',
                  justifyContent: 'center',
                  width: '100%'
                }}
                onClick={openPayModal}
              >
                <Smartphone size={16} />
                Mobile Money Pay
              </button>
              <button
                className="btn btn-primary"
                style={{ fontSize: '0.88rem', display: 'flex', alignItems: 'center', gap: '0.5rem', justifyContent: 'center', width: '100%' }}
                onClick={openLoanModal}
                disabled={Boolean(activeLoan) || loanEligibility === 0}
                title={activeLoan ? 'You already have an active or pending loan' : (loanEligibility === 0 ? 'You need 6 months membership & verified savings to be eligible' : '')}
              >
                <Send size={16} />
                {activeLoan?.status === 'AwaitingGuarantors'
                  ? 'Awaiting Guarantors...'
                  : activeLoan?.status === 'Pending'
                    ? 'Loan Pending...'
                    : 'Apply for Loan'}
              </button>
            </div>
          )}

          <button
            className="btn"
            style={{
              width: '100%',
              marginBottom: '0.5rem',
              background: 'rgba(59, 130, 246, 0.12)',
              color: 'var(--primary)',
              display: 'flex',
              alignItems: 'center',
              gap: '0.5rem',
              justifyContent: 'center',
              position: 'relative'
            }}
            onClick={() => setShowNotificationsModal(true)}
          >
            <Bell size={18} />
            Notifications
            {unreadCount > 0 && (
              <span style={{
                background: 'var(--danger)',
                color: '#fff',
                borderRadius: '999px',
                fontSize: '0.7rem',
                fontWeight: '700',
                padding: '0.1rem 0.45rem'
              }}>
                {unreadCount}
              </span>
            )}
          </button>

          <p style={{ marginBottom: '0.75rem', fontSize: '0.82rem', color: 'var(--text-secondary)' }}>
            Logged in as <strong>{user?.username || user?.name}</strong>
          </p>

          <button
            className="btn"
            style={{ width: '100%', marginBottom: '0.5rem', background: 'rgba(255,255,255,0.1)', color: 'var(--text-primary)', display: 'flex', alignItems: 'center', gap: '0.5rem', justifyContent: 'center' }}
            onClick={() => setShowPasswordModal(true)}
          >
            <Settings size={18} />
            Change Password
          </button>

          <button className={`btn ${classes.logoutBtn}`} onClick={logout}>
            <LogOut size={18} />
            Logout
          </button>
        </div>
      </aside>

      {/* ── Mobile Money (Flutterwave + Airtel Manual) Modal ── */}
      {showPayModal && createPortal(
        <div style={modalOverlayStyle}>
          <div className="glass-panel" style={modalCardStyle}>
            <div style={{ textAlign: 'center', marginBottom: '1.25rem' }}>
              <div style={{ display: 'flex', justifyContent: 'center', gap: '0.75rem', alignItems: 'center', marginBottom: '0.5rem' }}>
                <Smartphone size={28} style={{ color: '#ea580c' }} />
                <img src={AirtelMoneyLogo} alt="Mobile Money" style={{ height: '28px' }} />
              </div>
              <h2 style={{ marginBottom: '0.25rem' }}>Mobile Money Payment</h2>
              <p className="text-muted" style={{ fontSize: '0.85rem' }}>Instant deposit, share purchase, or loan repayment</p>
            </div>

            <div style={{ display: 'flex', gap: '0.5rem', marginBottom: '1rem' }}>
              <button
                type="button"
                className={`btn ${payMode === 'flutterwave' ? 'btn-primary' : ''}`}
                style={{ flex: 1, fontSize: '0.85rem', padding: '0.5rem' }}
                onClick={() => setPayMode('flutterwave')}
              >
                Flutterwave (MTN/Airtel)
              </button>
              <button
                type="button"
                className={`btn ${payMode === 'manual' ? 'btn-primary' : ''}`}
                style={{ flex: 1, fontSize: '0.85rem', padding: '0.5rem' }}
                onClick={() => setPayMode('manual')}
              >
                Manual Airtel TX ID
              </button>
            </div>

            {payMode === 'flutterwave' ? (
              !activeFlwTx ? (
                <form onSubmit={handleFlutterwaveInitiate}>
                  <div className="form-group">
                    <label>Payment Purpose</label>
                    <select className="form-control" value={payPurpose} onChange={(e) => setPayPurpose(e.target.value)}>
                      <option value="Savings">Savings Deposit</option>
                      <option value="Shares">Buy Shares (UGX 50,000 / share)</option>
                      {activeLoan?.status === 'Active' && (
                        <option value="LoanRepayment">
                          Loan Repayment (Bal: UGX {Number(activeLoan.remainingBalance || 0).toLocaleString()})
                        </option>
                      )}
                    </select>
                  </div>
                  <div className="form-group">
                    <label>Mobile Network</label>
                    <select className="form-control" value={payNetwork} onChange={(e) => setPayNetwork(e.target.value)}>
                      <option value="AIRTEL">Airtel Money (Uganda)</option>
                      <option value="MTN">MTN Mobile Money (Uganda)</option>
                    </select>
                  </div>
                  <div className="form-group">
                    <label>Mobile Money Number</label>
                    <input
                      type="tel"
                      className="form-control"
                      value={payPhone}
                      onChange={(e) => setPayPhone(e.target.value)}
                      required
                      placeholder="e.g. 075XXXXXXX or 077XXXXXXX"
                    />
                  </div>
                  <div className="form-group">
                    <label>Amount (UGX)</label>
                    <input
                      type="number"
                      className="form-control"
                      value={payAmount}
                      onChange={(e) => setPayAmount(e.target.value)}
                      required
                      min="500"
                      placeholder="e.g. 50000"
                    />
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.75rem', marginTop: '1.5rem' }}>
                    <button type="button" className="btn" onClick={() => setShowPayModal(false)} disabled={isProcessing}>Cancel</button>
                    <button type="submit" className="btn btn-success" disabled={isProcessing}>
                      {isProcessing ? 'Initiating...' : 'Send Prompt'}
                    </button>
                  </div>
                </form>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
                  <div style={{ background: 'rgba(59, 130, 246, 0.1)', padding: '1rem', borderRadius: '10px', fontSize: '0.88rem' }}>
                    <p style={{ margin: '0 0 0.4rem 0' }}><strong>Reference:</strong> {activeFlwTx.txRef}</p>
                    <p style={{ margin: '0 0 0.4rem 0' }}><strong>Amount:</strong> UGX {Number(activeFlwTx.amount).toLocaleString()} ({activeFlwTx.network})</p>
                    <p style={{ margin: 0 }}>{activeFlwTx.message}</p>
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.75rem' }}>
                    <button type="button" className="btn" onClick={() => setShowPayModal(false)} disabled={isProcessing}>Close</button>
                    <button type="button" className="btn btn-success" onClick={handleFlutterwaveVerify} disabled={isProcessing}>
                      {isProcessing ? 'Verifying...' : 'Confirm & Verify Payment'}
                    </button>
                  </div>
                </div>
              )
            ) : (
              <form onSubmit={handleAirtelPayment}>
                <p className="text-muted" style={{ fontSize: '0.85rem', marginBottom: '0.75rem' }}>
                  Send to <strong style={{ color: '#ff0000' }}>0754591456</strong>, then enter your Transaction ID:
                </p>
                <div className="form-group">
                  <label>Category</label>
                  <select className="form-control" value={payPurpose} onChange={(e) => setPayPurpose(e.target.value)}>
                    <option value="Savings">Savings Deposit</option>
                    <option value="Shares">Buy Shares</option>
                  </select>
                </div>
                <div className="form-group">
                  <label>Amount (UGX)</label>
                  <input type="number" className="form-control" value={payAmount} onChange={(e) => setPayAmount(e.target.value)} required min="500" placeholder="e.g. 50000" />
                </div>
                <div className="form-group">
                  <label>Transaction ID (from Airtel SMS)</label>
                  <input type="text" className="form-control" value={transactionId} onChange={(e) => setTransactionId(e.target.value)} required placeholder="e.g. MP230101.1234.H12345" />
                </div>
                <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.75rem', marginTop: '1.5rem' }}>
                  <button type="button" className="btn" onClick={() => setShowPayModal(false)} disabled={isProcessing}>Cancel</button>
                  <button type="submit" className="btn" style={{ background: '#ff0000', color: 'white' }} disabled={isProcessing}>
                    {isProcessing ? 'Submitting...' : 'Submit Details'}
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>,
        document.body
      )}

      {/* ── Loan Application + Digital Guarantor Selection Modal ── */}
      {showLoanModal && createPortal(
        <div style={modalOverlayStyle}>
          <div className="glass-panel" style={modalCardStyle}>
            <div style={{ textAlign: 'center', marginBottom: '1.25rem' }}>
              <Landmark size={36} style={{ color: 'var(--primary)', marginBottom: '0.5rem' }} />
              <h2 style={{ marginBottom: '0.25rem' }}>Apply for a Loan</h2>
              <p className="text-muted">Max Eligibility: <strong>UGX {loanEligibility.toLocaleString()}</strong></p>
            </div>
            <form onSubmit={handleLoanApplication}>
              {loanProducts.length > 0 && (
                <div className="form-group">
                  <label>Loan Product</label>
                  <select
                    className="form-control"
                    value={selectedProduct?.id || ''}
                    onChange={(e) => {
                      const prod = loanProducts.find((p) => p.id === e.target.value);
                      setLoanRequest((prev) => ({
                        ...prev,
                        productId: e.target.value,
                        repaymentMonths: Math.min(prev.repaymentMonths, prod?.maxMonths || 12)
                      }));
                    }}
                  >
                    {loanProducts.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name} ({p.interestRate}% int, {p.gracePeriodDays}d grace, {p.requiredGuarantors} guar.)
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div className="form-group">
                <label>Requested Amount (UGX)</label>
                <input
                  type="number"
                  className="form-control"
                  value={loanRequest.principal}
                  onChange={(e) => setLoanRequest({ ...loanRequest, principal: e.target.value })}
                  required
                  min="10000"
                  max={loanEligibility}
                  placeholder="e.g. 500000"
                />
              </div>

              <div className="form-group">
                <label>Repayment Period (Max {selectedProduct?.maxMonths || 12} Months)</label>
                <select
                  className="form-control"
                  value={loanRequest.repaymentMonths}
                  onChange={(e) => setLoanRequest({ ...loanRequest, repaymentMonths: Number(e.target.value) })}
                  required
                >
                  {Array.from({ length: selectedProduct?.maxMonths || 6 }, (_, i) => i + 1).map((m) => (
                    <option key={m} value={m}>{m} Month{m > 1 ? 's' : ''}</option>
                  ))}
                </select>
              </div>

              <div className="form-group">
                <label style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                  <ShieldCheck size={16} color="var(--primary)" />
                  Select Guarantors ({loanRequest.guarantorIds.length}/{requiredGuarantorsCount} required)
                </label>
                <div style={{
                  maxHeight: '130px',
                  overflowY: 'auto',
                  border: '1px solid var(--glass-border)',
                  borderRadius: '8px',
                  padding: '0.5rem',
                  background: 'rgba(255,255,255,0.45)',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '0.35rem'
                }}>
                  {eligibleGuarantors.map((gm) => {
                    const checked = loanRequest.guarantorIds.includes(gm.id);
                    return (
                      <label key={gm.id} style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', fontSize: '0.88rem', cursor: 'pointer', margin: 0 }}>
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleGuarantor(gm.id)}
                        />
                        <span>{gm.name}</span>
                      </label>
                    );
                  })}
                  {eligibleGuarantors.length === 0 && (
                    <span className="text-muted" style={{ fontSize: '0.8rem' }}>No other members available to guarantee.</span>
                  )}
                </div>
              </div>

              <div className="form-group">
                <label>Reason</label>
                <textarea
                  className="form-control"
                  value={loanRequest.reason}
                  onChange={(e) => setLoanRequest({ ...loanRequest, reason: e.target.value })}
                  required
                  placeholder="e.g. Business expansion"
                  style={{ minHeight: '56px' }}
                />
              </div>

              <div style={{ background: 'rgba(59, 130, 246, 0.1)', padding: '0.85rem', borderRadius: '8px', marginBottom: '1.25rem', fontSize: '0.82rem' }}>
                <p style={{ margin: '0 0 0.25rem 0' }}>
                  <strong>Total Repayable ({interestRatePreview}%):</strong> UGX {Math.round(totalRepayablePreview).toLocaleString()}
                </p>
                <p style={{ margin: 0, color: 'var(--text-secondary)' }}>
                  Grace period: {selectedProduct?.gracePeriodDays ?? 7} days · Late penalty: {selectedProduct?.penaltyRatePercent ?? 5}%
                  {requiredGuarantorsCount > 0 && ' · Loan Officer notified after all guarantors accept'}
                </p>
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.75rem' }}>
                <button type="button" className="btn" onClick={() => setShowLoanModal(false)} disabled={isProcessing}>Cancel</button>
                <button type="submit" className="btn btn-primary" disabled={isProcessing}>
                  {isProcessing ? 'Submitting...' : 'Submit Application'}
                </button>
              </div>
            </form>
          </div>
        </div>,
        document.body
      )}

      {/* ── Notifications Inbox Modal ── */}
      {showNotificationsModal && createPortal(
        <div style={modalOverlayStyle}>
          <div className="glass-panel" style={{ ...modalCardStyle, maxWidth: '560px' }}>
            <div className="flex-between" style={{ marginBottom: '1rem' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                <Bell size={22} color="var(--primary)" />
                <h2 style={{ margin: 0 }}>Alerts & Receipts</h2>
              </div>
              <div style={{ display: 'flex', gap: '0.5rem' }}>
                {user?.role === 'Admin' && (
                  <button type="button" className="btn btn-primary" style={{ padding: '0.4rem 0.75rem', fontSize: '0.8rem' }} onClick={handleTriggerReminders} disabled={isProcessing}>
                    Run Reminders
                  </button>
                )}
                {unreadCount > 0 && (
                  <button type="button" className="btn" style={{ padding: '0.4rem 0.75rem', fontSize: '0.8rem' }} onClick={markAllNotificationsRead}>
                    <CheckCheck size={15} /> Read All
                  </button>
                )}
              </div>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem', maxHeight: '55dvh', overflowY: 'auto' }}>
              {notifications.length === 0 && (
                <p className="text-muted" style={{ textAlign: 'center', padding: '2rem 0' }}>
                  No notifications yet. Deposit receipts, guarantor alerts, and due-date reminders appear here.
                </p>
              )}
              {notifications.map((n) => (
                <div
                  key={n.id}
                  onClick={() => !n.read && markNotificationRead(n.id)}
                  style={{
                    padding: '0.85rem 1rem',
                    borderRadius: '10px',
                    background: n.read ? 'rgba(255,255,255,0.45)' : 'rgba(59, 130, 246, 0.12)',
                    border: `1px solid ${n.read ? 'var(--glass-border)' : 'rgba(59, 130, 246, 0.35)'}`,
                    cursor: n.read ? 'default' : 'pointer'
                  }}
                >
                  <div className="flex-between" style={{ marginBottom: '0.25rem' }}>
                    <strong style={{ fontSize: '0.92rem' }}>{n.title}</strong>
                    <span className="text-muted" style={{ fontSize: '0.75rem' }}>
                      {new Date(n.createdAt).toLocaleDateString()}
                    </span>
                  </div>
                  <p style={{ fontSize: '0.85rem', margin: '0 0 0.45rem 0' }}>{n.message}</p>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '0.74rem', color: 'var(--text-secondary)' }}>
                    <span>SMS: {n.channels?.sms || 'queued'} · Push: {n.channels?.push || 'sent'}</span>
                    {n.whatsappLink && user?.role === 'Admin' && (
                      <a
                        href={n.whatsappLink}
                        target="_blank"
                        rel="noreferrer"
                        onClick={(e) => e.stopPropagation()}
                        style={{ color: '#059669', fontWeight: '600', display: 'inline-flex', alignItems: 'center', gap: '0.25rem', minHeight: 'auto' }}
                      >
                        WhatsApp <ExternalLink size={12} />
                      </a>
                    )}
                  </div>
                </div>
              ))}
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: '1.25rem' }}>
              <button type="button" className="btn btn-primary" onClick={() => setShowNotificationsModal(false)}>
                Close
              </button>
            </div>
          </div>
        </div>,
        document.body
      )}

      {/* ── Change Password Modal ── */}
      {showPasswordModal && createPortal(
        <div style={modalOverlayStyle}>
          <div className="glass-panel" style={{ ...modalCardStyle, maxWidth: '400px' }}>
            <h2 style={{ marginBottom: '1.5rem' }}>Change Password</h2>
            <form onSubmit={handlePasswordChange}>
              <div className="form-group" style={{ textAlign: 'left' }}>
                <label>Current Password</label>
                <div className={classes.passwordWrapper}>
                  <input
                    type={showPassword ? 'text' : 'password'}
                    className="form-control"
                    value={passwordData.current}
                    onChange={(e) => setPasswordData({ ...passwordData, current: e.target.value })}
                    required
                    style={{ width: '100%' }}
                  />
                  <button type="button" className={classes.visibilityToggle} onClick={() => setShowPassword(!showPassword)}>
                    {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                  </button>
                </div>
              </div>

              <div className="form-group" style={{ textAlign: 'left', marginTop: '1rem' }}>
                <label>New Password</label>
                <div className={classes.passwordWrapper}>
                  <input
                    type={showPassword ? 'text' : 'password'}
                    className="form-control"
                    value={passwordData.new}
                    onChange={(e) => setPasswordData({ ...passwordData, new: e.target.value })}
                    required
                    style={{ width: '100%' }}
                  />
                  <button type="button" className={classes.visibilityToggle} onClick={() => setShowPassword(!showPassword)}>
                    {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                  </button>
                </div>
              </div>

              <div className="form-group" style={{ textAlign: 'left', marginTop: '1rem' }}>
                <label>Confirm New Password</label>
                <div className={classes.passwordWrapper}>
                  <input
                    type={showPassword ? 'text' : 'password'}
                    className="form-control"
                    value={passwordData.confirm}
                    onChange={(e) => setPasswordData({ ...passwordData, confirm: e.target.value })}
                    required
                    style={{ width: '100%' }}
                  />
                  <button type="button" className={classes.visibilityToggle} onClick={() => setShowPassword(!showPassword)}>
                    {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                  </button>
                </div>
              </div>

              {passwordError && (
                <div style={{ color: 'var(--danger)', fontSize: '0.85rem', marginTop: '0.75rem' }}>
                  {passwordError}
                </div>
              )}

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '1rem', marginTop: '2rem' }}>
                <button type="button" className="btn" onClick={() => { setShowPasswordModal(false); setPasswordError(''); }} disabled={isProcessing}>
                  Cancel
                </button>
                <button type="submit" className="btn btn-primary" disabled={isProcessing}>
                  {isProcessing ? 'Updating...' : 'Update Password'}
                </button>
              </div>
            </form>
          </div>
        </div>,
        document.body
      )}
    </>
  );
};

export default Sidebar;
