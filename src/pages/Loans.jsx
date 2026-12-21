import { useState, useMemo } from 'react';
import { createPortal } from 'react-dom';
import { useSacco } from '../context/SaccoContext';
import { Plus, Settings2, ShieldAlert } from 'lucide-react';

const overlayStyle = {
  position: 'fixed',
  inset: 0,
  background: 'rgba(0,0,0,0.5)',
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
  maxWidth: '470px',
  maxHeight: 'calc(100dvh - 2rem)',
  overflowY: 'auto',
  padding: '1.75rem'
};

const Loans = () => {
  const {
    loans,
    loanProducts,
    members,
    getMemberName,
    addLoan,
    createLoanProduct,
    updateLoanProduct,
    approveLoan,
    rejectLoan,
    recordLoanRepayment
  } = useSacco();

  const [showIssueModal, setShowIssueModal] = useState(false);
  const [showRepayModal, setShowRepayModal] = useState(false);
  const [showProductsModal, setShowProductsModal] = useState(false);
  const [selectedLoan, setSelectedLoan] = useState(null);
  const [activeTab, setActiveTab] = useState('active'); // 'active' | 'pending' | 'guarantors'
  const [isLoading, setIsLoading] = useState(false);

  const [newLoan, setNewLoan] = useState({
    memberId: '',
    productId: '',
    principal: '',
    interestRate: '10',
    repaymentMonths: '6',
    reason: 'Admin issued'
  });
  const [repayAmount, setRepayAmount] = useState('');
  const [newProduct, setNewProduct] = useState({
    name: '',
    interestRate: 10,
    maxMonths: 12,
    gracePeriodDays: 7,
    penaltyRatePercent: 5,
    penaltyFlatFee: 0,
    requiredGuarantors: 2
  });

  const handleIssueLoan = async (e) => {
    e.preventDefault();
    if (newLoan.memberId && newLoan.principal) {
      setIsLoading(true);
      try {
        await addLoan({
          memberId: newLoan.memberId,
          productId: newLoan.productId || null,
          principal: Number(newLoan.principal),
          interestRate: Number(newLoan.interestRate),
          repaymentMonths: Number(newLoan.repaymentMonths),
          reason: newLoan.reason,
          status: 'Active'
        });
        setNewLoan({ memberId: '', productId: '', principal: '', interestRate: '10', repaymentMonths: '6', reason: 'Admin issued' });
        setShowIssueModal(false);
      } catch (err) {
        alert('Failed to issue loan: ' + err.message);
      } finally {
        setIsLoading(false);
      }
    }
  };

  const handleApprove = async (id) => {
    if (window.confirm('Approve this loan? Funds will be disbursed from the Sacco balance.')) {
      setIsLoading(true);
      try {
        await approveLoan(id);
      } catch (err) {
        alert('Approval failed: ' + err.message);
      } finally {
        setIsLoading(false);
      }
    }
  };

  const handleReject = async (id) => {
    if (window.confirm('Are you sure you want to reject this loan application?')) {
      setIsLoading(true);
      try {
        await rejectLoan(id);
      } catch (err) {
        alert('Rejection failed: ' + err.message);
      } finally {
        setIsLoading(false);
      }
    }
  };

  const handleRepayLoan = async (e) => {
    e.preventDefault();
    if (selectedLoan && repayAmount) {
      setIsLoading(true);
      try {
        await recordLoanRepayment(selectedLoan.id, Number(repayAmount), 'Cash');
        setRepayAmount('');
        setShowRepayModal(false);
        setSelectedLoan(null);
      } catch (err) {
        alert('Failed to record repayment: ' + err.message);
      } finally {
        setIsLoading(false);
      }
    }
  };

  const handleCreateProduct = async (e) => {
    e.preventDefault();
    if (!newProduct.name) return;
    setIsLoading(true);
    try {
      await createLoanProduct(newProduct);
      setNewProduct({
        name: '',
        interestRate: 10,
        maxMonths: 12,
        gracePeriodDays: 7,
        penaltyRatePercent: 5,
        penaltyFlatFee: 0,
        requiredGuarantors: 2
      });
    } catch (err) {
      alert('Failed to create loan product: ' + err.message);
    } finally {
      setIsLoading(false);
    }
  };

  const handleToggleProductGrace = async (prod, delta) => {
    setIsLoading(true);
    try {
      await updateLoanProduct(prod.id, { gracePeriodDays: Math.max(0, Number(prod.gracePeriodDays) + delta) });
    } catch (err) {
      alert('Update failed: ' + err.message);
    } finally {
      setIsLoading(false);
    }
  };

  const openRepayModal = (loan) => {
    setSelectedLoan(loan);
    setRepayAmount('');
    setShowRepayModal(true);
  };

  const waterfallPreview = useMemo(() => {
    if (!selectedLoan || !repayAmount || Number(repayAmount) <= 0) return null;
    let rem = Number(repayAmount);
    const remPen = Number(selectedLoan.remainingPenalty ?? 0);
    const remInt = Number(selectedLoan.remainingInterest ?? Math.max(0, selectedLoan.principal * (selectedLoan.interestRate / 100) - (selectedLoan.interestPaid || 0)));
    const remPrin = Number(selectedLoan.remainingPrincipal ?? Math.max(0, selectedLoan.principal - (selectedLoan.principalPaid || 0)));

    const penaltyPaid = Math.min(rem, remPen);
    rem -= penaltyPaid;
    const interestPaid = Math.min(rem, remInt);
    rem -= interestPaid;
    const principalPaid = Math.min(rem, remPrin);
    return { penaltyPaid, interestPaid, principalPaid };
  }, [selectedLoan, repayAmount]);

  const pendingCount = loans.filter((l) => l.status === 'Pending').length;
  const awaitingGuarantorsCount = loans.filter((l) => l.status === 'AwaitingGuarantors').length;

  const filteredLoans =
    activeTab === 'pending'
      ? loans.filter((l) => l.status === 'Pending')
      : activeTab === 'guarantors'
        ? loans.filter((l) => l.status === 'AwaitingGuarantors')
        : loans.filter((l) => l.status !== 'Pending' && l.status !== 'AwaitingGuarantors');

  return (
    <div className="animate-fade-in" style={{ display: 'flex', flexDirection: 'column', gap: '2rem' }}>
      <div className="flex-between">
        <div>
          <h1>Loan Management & Products</h1>
          <p className="text-muted">Automated grace periods, late penalties, waterfall repayments, and guarantor approvals</p>
        </div>
        <div style={{ display: 'flex', gap: '0.75rem', flexWrap: 'wrap' }}>
          <button className="btn" onClick={() => setShowProductsModal(true)} disabled={isLoading}>
            <Settings2 size={18} />
            Loan Products ({loanProducts.length})
          </button>
          <button className="btn btn-primary" onClick={() => setShowIssueModal(true)} disabled={isLoading}>
            <Plus size={18} />
            Issue Loan
          </button>
        </div>
      </div>

      <div style={{ display: 'flex', gap: '0.75rem', borderBottom: '1px solid rgba(255,255,255,0.1)', paddingBottom: '0.5rem', flexWrap: 'wrap' }}>
        <button
          onClick={() => setActiveTab('active')}
          style={{
            background: 'none', border: 'none', color: activeTab === 'active' ? 'var(--primary)' : 'var(--text-secondary)',
            fontWeight: activeTab === 'active' ? '700' : '500', cursor: 'pointer', padding: '0.5rem 1rem',
            borderBottom: activeTab === 'active' ? '2px solid var(--primary)' : 'none'
          }}
        >
          Active / Paid / Rejected
        </button>
        <button
          onClick={() => setActiveTab('pending')}
          style={{
            background: 'none', border: 'none', color: activeTab === 'pending' ? 'var(--warning)' : 'var(--text-secondary)',
            fontWeight: activeTab === 'pending' ? '700' : '500', cursor: 'pointer', padding: '0.5rem 1rem',
            borderBottom: activeTab === 'pending' ? '2px solid var(--warning)' : 'none',
            display: 'flex', alignItems: 'center', gap: '0.5rem'
          }}
        >
          Ready for Review {pendingCount > 0 && <span style={{ background: 'var(--danger)', color: 'white', borderRadius: '50%', width: '20px', height: '20px', fontSize: '0.7rem', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>{pendingCount}</span>}
        </button>
        <button
          onClick={() => setActiveTab('guarantors')}
          style={{
            background: 'none', border: 'none', color: activeTab === 'guarantors' ? '#8b5cf6' : 'var(--text-secondary)',
            fontWeight: activeTab === 'guarantors' ? '700' : '500', cursor: 'pointer', padding: '0.5rem 1rem',
            borderBottom: activeTab === 'guarantors' ? '2px solid #8b5cf6' : 'none',
            display: 'flex', alignItems: 'center', gap: '0.5rem'
          }}
        >
          Awaiting Guarantors {awaitingGuarantorsCount > 0 && <span style={{ background: '#8b5cf6', color: 'white', borderRadius: '50%', width: '20px', height: '20px', fontSize: '0.7rem', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>{awaitingGuarantorsCount}</span>}
        </button>
      </div>

      <div className="glass-panel card">
        <div className="table-container">
          <table>
            <thead>
              <tr>
                <th>Date</th>
                <th>Member</th>
                <th>Product & Terms</th>
                <th>Penalties / Due</th>
                <th>Status</th>
                <th>Balance & Breakdown</th>
                <th>Action</th>
              </tr>
            </thead>
            <tbody>
              {filteredLoans.slice().reverse().map((loan) => {
                const totalDue = Number(loan.totalDue ?? (loan.principal + (loan.principal * loan.interestRate / 100) + (loan.totalPenalties || 0)));
                const balance = Number(loan.remainingBalance ?? Math.max(0, totalDue - (loan.amountPaid || 0)));

                return (
                  <tr key={loan.id}>
                    <td data-label="Date">{loan.dateIssued}</td>
                    <td data-label="Member" style={{ fontWeight: '500' }}>{getMemberName(loan.memberId)}</td>
                    <td data-label="Product & Terms">
                      <div style={{ fontWeight: '600' }}>UGX {Number(loan.principal).toLocaleString()}</div>
                      <div className="text-muted" style={{ fontSize: '0.76rem' }}>
                        {loan.productName || 'Standard Loan'} · {loan.interestRate}% · {loan.repaymentMonths} Mo
                      </div>
                    </td>
                    <td data-label="Penalties / Due" style={{ fontSize: '0.8rem' }}>
                      {loan.totalPenalties > 0 ? (
                        <div className="text-danger" style={{ fontWeight: '600', display: 'flex', alignItems: 'center', gap: '0.25rem', justifyContent: 'flex-end' }}>
                          <ShieldAlert size={14} /> UGX {Number(loan.totalPenalties).toLocaleString()}
                        </div>
                      ) : (
                        <span className="text-muted">UGX 0</span>
                      )}
                      {loan.status === 'Active' && (
                        <div style={{ color: loan.isOverdue ? 'var(--danger)' : 'var(--text-secondary)', fontSize: '0.74rem' }}>
                          Due: {loan.nextDueDate} ({loan.gracePeriodDays ?? 7}d grace)
                        </div>
                      )}
                    </td>
                    <td data-label="Status">
                      <span style={{
                        background:
                          loan.status === 'Active' ? 'rgba(239, 68, 68, 0.2)' :
                            loan.status === 'Pending' || loan.status === 'AwaitingGuarantors' ? 'rgba(245, 158, 11, 0.2)' :
                              'rgba(16, 185, 129, 0.2)',
                        color:
                          loan.status === 'Active' ? 'var(--danger)' :
                            loan.status === 'Pending' || loan.status === 'AwaitingGuarantors' ? 'var(--warning)' :
                              'var(--success)',
                        padding: '0.25rem 0.75rem',
                        borderRadius: '999px',
                        fontSize: '0.78rem',
                        fontWeight: '600'
                      }}>
                        {loan.status}
                      </span>
                    </td>
                    <td data-label="Balance & Details" style={{ fontSize: '0.82rem' }}>
                      <div className="text-muted">{loan.reason}</div>
                      {loan.status === 'Active' && (
                        <>
                          <div className="text-danger" style={{ fontWeight: '600' }}>Bal: UGX {balance.toLocaleString()}</div>
                          <div className="text-muted" style={{ fontSize: '0.72rem' }}>
                            Paid: Pen {Number(loan.penaltyPaid || 0).toLocaleString()} / Int {Number(loan.interestPaid || 0).toLocaleString()} / Prin {Number(loan.principalPaid || 0).toLocaleString()}
                          </div>
                        </>
                      )}
                      {(loan.guarantors || []).length > 0 && (
                        <div className="text-muted" style={{ fontSize: '0.74rem', marginTop: '0.2rem' }}>
                          Guarantors: {loan.guarantors.map((g) => `${g.name} (${g.status})`).join(', ')}
                        </div>
                      )}
                    </td>
                    <td data-label="Action">
                      {loan.status === 'Active' && (
                        <button
                          className="btn btn-sm btn-primary"
                          onClick={() => openRepayModal(loan)}
                          disabled={isLoading}
                        >
                          Repay
                        </button>
                      )}
                      {loan.status === 'Pending' && (
                        <div style={{ display: 'flex', gap: '0.5rem' }}>
                          <button
                            className="btn btn-sm btn-success"
                            onClick={() => handleApprove(loan.id)}
                            disabled={isLoading}
                          >
                            Approve
                          </button>
                          <button
                            className="btn btn-sm btn-danger"
                            onClick={() => handleReject(loan.id)}
                            disabled={isLoading}
                          >
                            Reject
                          </button>
                        </div>
                      )}
                      {loan.status === 'AwaitingGuarantors' && (
                        <span className="text-muted" style={{ fontSize: '0.78rem' }}>
                          Waiting guarantors
                        </span>
                      )}
                    </td>
                  </tr>
                );
              })}
              {filteredLoans.length === 0 && (
                <tr>
                  <td colSpan="7" style={{ textAlign: 'center', padding: '3rem' }}>No loans found in this tab.</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* ── Issue Loan Modal ── */}
      {showIssueModal && createPortal(
        <div style={overlayStyle}>
          <div className="glass-panel" style={cardStyle}>
            <h2>Issue New Loan</h2>
            <form onSubmit={handleIssueLoan}>
              <div className="form-group">
                <label>Member</label>
                <select
                  className="form-control"
                  value={newLoan.memberId}
                  onChange={(e) => setNewLoan({ ...newLoan, memberId: e.target.value })}
                  required
                >
                  <option value="" disabled>Select Member</option>
                  {members.filter((m) => (m.membershipStatus || 'Approved') === 'Approved').map((m) => (
                    <option key={m.id} value={m.id}>{m.name}</option>
                  ))}
                </select>
              </div>
              {loanProducts.length > 0 && (
                <div className="form-group">
                  <label>Loan Product</label>
                  <select
                    className="form-control"
                    value={newLoan.productId}
                    onChange={(e) => {
                      const prod = loanProducts.find((p) => p.id === e.target.value);
                      setNewLoan({
                        ...newLoan,
                        productId: e.target.value,
                        interestRate: prod ? String(prod.interestRate) : newLoan.interestRate
                      });
                    }}
                  >
                    <option value="">Default Product</option>
                    {loanProducts.map((p) => (
                      <option key={p.id} value={p.id}>{p.name} ({p.interestRate}%, {p.gracePeriodDays}d grace)</option>
                    ))}
                  </select>
                </div>
              )}
              <div className="form-group">
                <label>Principal Amount (UGX)</label>
                <input
                  type="number"
                  className="form-control"
                  value={newLoan.principal}
                  onChange={(e) => setNewLoan({ ...newLoan, principal: e.target.value })}
                  required
                  min="10000"
                />
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 180px), 1fr))', gap: '0.75rem' }}>
                <div className="form-group">
                  <label>Interest Rate (%)</label>
                  <input
                    type="number"
                    className="form-control"
                    value={newLoan.interestRate}
                    onChange={(e) => setNewLoan({ ...newLoan, interestRate: e.target.value })}
                    required
                    min="0"
                  />
                </div>
                <div className="form-group">
                  <label>Period (Months)</label>
                  <input
                    type="number"
                    className="form-control"
                    value={newLoan.repaymentMonths}
                    onChange={(e) => setNewLoan({ ...newLoan, repaymentMonths: e.target.value })}
                    required
                    min="1"
                  />
                </div>
              </div>
              <div className="form-group">
                <label>Reason / Note</label>
                <textarea
                  className="form-control"
                  value={newLoan.reason}
                  onChange={(e) => setNewLoan({ ...newLoan, reason: e.target.value })}
                  required
                  style={{ minHeight: '60px' }}
                />
              </div>
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '1rem', marginTop: '1.5rem' }}>
                <button type="button" className="btn" onClick={() => setShowIssueModal(false)} disabled={isLoading}>Cancel</button>
                <button type="submit" className="btn btn-primary" disabled={isLoading}>
                  {isLoading ? 'Issuing...' : 'Issue Loan'}
                </button>
              </div>
            </form>
          </div>
        </div>,
        document.body
      )}

      {/* ── Record Repayment Modal (with Penalties -> Interest -> Principal Waterfall Preview) ── */}
      {showRepayModal && selectedLoan && createPortal(
        <div style={overlayStyle}>
          <div className="glass-panel" style={cardStyle}>
            <h2>Record Repayment</h2>
            <p className="text-muted" style={{ marginBottom: '0.75rem' }}>
              Member: <strong>{getMemberName(selectedLoan.memberId)}</strong> · Balance:{' '}
              <strong>UGX {Number(selectedLoan.remainingBalance || 0).toLocaleString()}</strong>
            </p>
            <div style={{ fontSize: '0.82rem', background: 'rgba(255,255,255,0.5)', padding: '0.75rem', borderRadius: '8px', marginBottom: '1rem' }}>
              <div>Remaining Penalties: <strong>UGX {Number(selectedLoan.remainingPenalty || 0).toLocaleString()}</strong></div>
              <div>Remaining Interest: <strong>UGX {Number(selectedLoan.remainingInterest || 0).toLocaleString()}</strong></div>
              <div>Remaining Principal: <strong>UGX {Number(selectedLoan.remainingPrincipal || 0).toLocaleString()}</strong></div>
            </div>
            <form onSubmit={handleRepayLoan}>
              <div className="form-group">
                <label>Amount (UGX)</label>
                <input
                  type="number"
                  className="form-control"
                  value={repayAmount}
                  onChange={(e) => setRepayAmount(e.target.value)}
                  required
                  min="100"
                  max={Number(selectedLoan.remainingBalance || (selectedLoan.principal + (selectedLoan.principal * selectedLoan.interestRate / 100)))}
                />
              </div>
              {waterfallPreview && (
                <div style={{ fontSize: '0.82rem', background: 'rgba(16,185,129,0.12)', padding: '0.75rem', borderRadius: '8px', marginBottom: '1rem' }}>
                  <strong>Waterfall Split (Penalties → Interest → Principal):</strong>
                  <div>1. Penalties: UGX {waterfallPreview.penaltyPaid.toLocaleString()}</div>
                  <div>2. Interest: UGX {waterfallPreview.interestPaid.toLocaleString()}</div>
                  <div>3. Principal: UGX {waterfallPreview.principalPaid.toLocaleString()}</div>
                </div>
              )}
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '1rem', marginTop: '1.5rem' }}>
                <button type="button" className="btn" onClick={() => setShowRepayModal(false)} disabled={isLoading}>Cancel</button>
                <button type="submit" className="btn btn-success" disabled={isLoading}>
                  {isLoading ? 'Recording...' : 'Record Repayment'}
                </button>
              </div>
            </form>
          </div>
        </div>,
        document.body
      )}

      {/* ── Loan Products & Penalty Configuration Modal ── */}
      {showProductsModal && createPortal(
        <div style={overlayStyle}>
          <div className="glass-panel" style={{ ...cardStyle, maxWidth: '580px' }}>
            <h2>Loan Products, Grace Periods & Penalties</h2>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.6rem', marginBottom: '1.25rem' }}>
              {loanProducts.map((prod) => (
                <div key={prod.id} style={{ padding: '0.75rem', borderRadius: '8px', background: 'rgba(255,255,255,0.55)', fontSize: '0.85rem' }}>
                  <div className="flex-between">
                    <strong>{prod.name}</strong>
                    <span>{prod.interestRate}% int · {prod.requiredGuarantors} guarantors</span>
                  </div>
                  <div className="flex-between" style={{ marginTop: '0.35rem' }}>
                    <span className="text-muted">
                      Grace: <strong>{prod.gracePeriodDays}d</strong> · Late fee: {prod.penaltyRatePercent}% + UGX {Number(prod.penaltyFlatFee || 0).toLocaleString()}
                    </span>
                    <div style={{ display: 'flex', gap: '0.35rem' }}>
                      <button type="button" className="btn" style={{ padding: '0.2rem 0.55rem', minHeight: '28px', minWidth: '28px' }} onClick={() => handleToggleProductGrace(prod, -1)}>-1d</button>
                      <button type="button" className="btn" style={{ padding: '0.2rem 0.55rem', minHeight: '28px', minWidth: '28px' }} onClick={() => handleToggleProductGrace(prod, 1)}>+1d</button>
                    </div>
                  </div>
                </div>
              ))}
            </div>

            <h3 style={{ marginBottom: '0.6rem' }}>Add Loan Product</h3>
            <form onSubmit={handleCreateProduct}>
              <div className="form-group">
                <label>Product Name</label>
                <input type="text" className="form-control" value={newProduct.name} onChange={(e) => setNewProduct({ ...newProduct, name: e.target.value })} required placeholder="e.g. Agri-Business Loan" />
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 130px), 1fr))', gap: '0.6rem' }}>
                <div className="form-group">
                  <label>Interest (%)</label>
                  <input type="number" className="form-control" value={newProduct.interestRate} onChange={(e) => setNewProduct({ ...newProduct, interestRate: Number(e.target.value) })} />
                </div>
                <div className="form-group">
                  <label>Max Months</label>
                  <input type="number" className="form-control" value={newProduct.maxMonths} onChange={(e) => setNewProduct({ ...newProduct, maxMonths: Number(e.target.value) })} />
                </div>
                <div className="form-group">
                  <label>Grace (Days)</label>
                  <input type="number" className="form-control" value={newProduct.gracePeriodDays} onChange={(e) => setNewProduct({ ...newProduct, gracePeriodDays: Number(e.target.value) })} />
                </div>
                <div className="form-group">
                  <label>Penalty (%)</label>
                  <input type="number" className="form-control" value={newProduct.penaltyRatePercent} onChange={(e) => setNewProduct({ ...newProduct, penaltyRatePercent: Number(e.target.value) })} />
                </div>
                <div className="form-group">
                  <label>Flat Fee (UGX)</label>
                  <input type="number" className="form-control" value={newProduct.penaltyFlatFee} onChange={(e) => setNewProduct({ ...newProduct, penaltyFlatFee: Number(e.target.value) })} />
                </div>
                <div className="form-group">
                  <label>Guarantors (Min 2)</label>
                  <input type="number" min="2" className="form-control" value={newProduct.requiredGuarantors} onChange={(e) => setNewProduct({ ...newProduct, requiredGuarantors: Math.max(2, Number(e.target.value)) })} />
                </div>
              </div>
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.75rem', marginTop: '1rem' }}>
                <button type="button" className="btn" onClick={() => setShowProductsModal(false)}>Close</button>
                <button type="submit" className="btn btn-primary" disabled={isLoading}>Create Product</button>
              </div>
            </form>
          </div>
        </div>,
        document.body
      )}
    </div>
  );
};

export default Loans;
