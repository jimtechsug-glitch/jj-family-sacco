import { useState } from 'react';
import { createPortal } from 'react-dom';
import { useSacco } from '../context/SaccoContext';
import { UserPlus, Search, Trash2, Edit2, Eye, EyeOff, FileText, UserCheck, TrendingUp } from 'lucide-react';
import classes from './Members.module.css';
import {
  buildMemberStatementDoc,
  resizeImageToDataUrl,
  saveOrPreviewPdf
} from '../utils/pdfStatements';
import SavingsGrowthChart from '../components/SavingsGrowthChart';

const Members = () => {
  const {
    members,
    addMember,
    editMember,
    updateMemberKyc,
    approveMember,
    rejectMember,
    removeMember,
    withdrawals,
    loans,
    getMemberPersonalSavings,
    getMemberShareCapital,
    getMemberLoans,
    getMemberRecentSavings,
    resetAllData
  } = useSacco();

  const [activeTab, setActiveTab] = useState('active'); // 'active' | 'pending'
  const [showModal, setShowModal] = useState(false);
  const [showEditModal, setShowEditModal] = useState(false);
  const [kycMember, setKycMember] = useState(null);
  const [projectionMember, setProjectionMember] = useState(null);
  const [newMember, setNewMember] = useState({ name: '', role: 'Member', phoneNumber: '', nationalId: '', shares: 0 });
  const [editingMember, setEditingMember] = useState(null);
  const [searchTerm, setSearchTerm] = useState('');
  const [newCredentials, setNewCredentials] = useState(null);
  const [confirmDelete, setConfirmDelete] = useState(null);
  const [isLoading, setIsLoading] = useState(false);
  const [showPassword, setShowPassword] = useState(false);

  const handleEditMember = async (e) => {
    e.preventDefault();
    if (editingMember.name) {
      setIsLoading(true);
      try {
        await editMember(editingMember);
        setShowEditModal(false);
        setEditingMember(null);
      } catch (err) {
        alert('Failed to update member: ' + err.message);
      } finally {
        setIsLoading(false);
      }
    }
  };

  const handleAddMember = async (e) => {
    e.preventDefault();
    if (newMember.name) {
      setIsLoading(true);
      try {
        const addedMember = await addMember(newMember);
        setNewCredentials({ username: addedMember.username, password: addedMember.password, name: addedMember.name });
        setNewMember({ name: '', role: 'Member', phoneNumber: '', nationalId: '', shares: 0 });
        setShowModal(false);
      } catch (err) {
        alert('Failed to add member: ' + err.message);
      } finally {
        setIsLoading(false);
      }
    }
  };

  const openKycEditor = (member) => {
    setKycMember({
      id: member.id,
      name: member.name,
      phoneNumber: member.phoneNumber || '',
      nationalId: member.nationalId || '',
      dateOfBirth: member.dateOfBirth || '',
      address: member.address || '',
      occupation: member.occupation || '',
      passportPhoto: member.passportPhoto || '',
      shares: member.shares || 0,
      kycStatus: member.kycStatus || 'Incomplete',
      nextOfKin: {
        fullName: member.nextOfKin?.fullName || '',
        relationship: member.nextOfKin?.relationship || '',
        phoneNumber: member.nextOfKin?.phoneNumber || '',
        nationalId: member.nextOfKin?.nationalId || '',
        address: member.nextOfKin?.address || ''
      }
    });
  };

  const handleSaveKyc = async (e) => {
    e.preventDefault();
    if (!kycMember) return;
    setIsLoading(true);
    try {
      await updateMemberKyc(kycMember.id, {
        phoneNumber: kycMember.phoneNumber,
        nationalId: kycMember.nationalId,
        dateOfBirth: kycMember.dateOfBirth,
        address: kycMember.address,
        occupation: kycMember.occupation,
        passportPhoto: kycMember.passportPhoto,
        shares: Number(kycMember.shares) || 0,
        nextOfKin: kycMember.nextOfKin,
        kycStatus: kycMember.kycStatus
      });
      setKycMember(null);
    } catch (err) {
      alert('Failed to save KYC profile: ' + err.message);
    } finally {
      setIsLoading(false);
    }
  };

  const handleKycPhoto = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const dataUrl = await resizeImageToDataUrl(file, 240);
      setKycMember((prev) => ({ ...prev, passportPhoto: dataUrl }));
    } catch (err) {
      alert('Invalid image: ' + err.message);
    }
  };

  const handleMemberStatement = async (member) => {
    try {
      const doc = buildMemberStatementDoc({
        member,
        savings: getMemberRecentSavings(member.id),
        withdrawals: withdrawals.filter((w) => w.memberId === member.id),
        loans: getMemberLoans(member.id),
        totalSavings: getMemberPersonalSavings(member.id),
        shareInfo: getMemberShareCapital(member.id)
      });
      const safeName = member.name.replace(/[^a-z0-9]/gi, '_').toLowerCase();
      await saveOrPreviewPdf(doc, `${safeName}_statement.pdf`, false);
    } catch (err) {
      alert('Failed to export member statement: ' + err.message);
    }
  };

  const handleConfirmDelete = async () => {
    if (confirmDelete) {
      setIsLoading(true);
      try {
        await removeMember(confirmDelete.id);
        setConfirmDelete(null);
      } catch (err) {
        alert('Failed to remove member: ' + err.message);
      } finally {
        setIsLoading(false);
      }
    }
  };

  const handleApproveMember = async (member) => {
    if (!window.confirm(`Approve ${member.name}'s membership application?\n\nThey will be able to log in using username "${member.username}".`)) {
      return;
    }
    setIsLoading(true);
    try {
      await approveMember(member.id);
      alert(`${member.name} has been approved and notified.`);
    } catch (err) {
      alert('Approval failed: ' + err.message);
    } finally {
      setIsLoading(false);
    }
  };

  const handleRejectMember = async (member) => {
    if (!window.confirm(`Decline ${member.name}'s membership application?`)) {
      return;
    }
    setIsLoading(true);
    try {
      await rejectMember(member.id);
      alert(`${member.name}'s application has been declined.`);
    } catch (err) {
      alert('Decline failed: ' + err.message);
    } finally {
      setIsLoading(false);
    }
  };

  const getMemberSavings = (id) => getMemberPersonalSavings(id);

  const getMemberLoansBalance = (id) => {
    const activeLoans = loans.filter((l) => l.memberId === id && l.status === 'Active');
    return activeLoans.reduce((acc, curr) => {
      const bal = curr.remainingBalance ?? (curr.principal + (curr.principal * curr.interestRate / 100) - (curr.amountPaid || 0));
      return acc + bal;
    }, 0);
  };

  const approvedMembers = members.filter((m) => (m.membershipStatus || 'Approved') === 'Approved');
  const pendingMembers = members.filter((m) => m.membershipStatus === 'Pending');
  const rejectedMembers = members.filter((m) => m.membershipStatus === 'Rejected');

  const filteredMembers = (activeTab === 'pending' ? [...pendingMembers, ...rejectedMembers] : approvedMembers).filter((m) =>
    m.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
    (m.nationalId || '').toLowerCase().includes(searchTerm.toLowerCase()) ||
    (m.phoneNumber || '').toLowerCase().includes(searchTerm.toLowerCase())
  );

  return (
    <div className={`animate-fade-in ${classes.membersPage}`}>
      <div className="flex-between">
        <div>
          <h1>Members & KYC Profiles</h1>
          <p className="text-muted">Manage sacco members, self-registrations, shares, national IDs, and next-of-kin beneficiaries</p>
        </div>
        <div style={{ display: 'flex', gap: '0.75rem', flexWrap: 'wrap' }}>
          <button
            className="btn btn-danger"
            disabled={isLoading}
            onClick={() => {
              if (window.confirm('Delete all members, savings, and loans? This cannot be undone.')) {
                resetAllData();
              }
            }}
          >
            Delete All
          </button>
          <button
            className="btn btn-primary"
            onClick={() => setShowModal(true)}
            disabled={isLoading}
          >
            <UserPlus size={18} />
            Add Member
          </button>
        </div>
      </div>

      <div style={{ display: 'flex', gap: '0.75rem', borderBottom: '1px solid rgba(15,23,42,0.1)', paddingBottom: '0.5rem', flexWrap: 'wrap' }}>
        <button
          onClick={() => setActiveTab('active')}
          style={{
            background: 'none',
            border: 'none',
            color: activeTab === 'active' ? 'var(--primary)' : 'var(--text-secondary)',
            fontWeight: activeTab === 'active' ? '700' : '500',
            cursor: 'pointer',
            padding: '0.5rem 1rem',
            borderBottom: activeTab === 'active' ? '2px solid var(--primary)' : 'none',
            fontFamily: 'inherit'
          }}
        >
          Active Members ({approvedMembers.length})
        </button>
        <button
          onClick={() => setActiveTab('pending')}
          style={{
            background: 'none',
            border: 'none',
            color: activeTab === 'pending' ? 'var(--warning)' : 'var(--text-secondary)',
            fontWeight: activeTab === 'pending' ? '700' : '500',
            cursor: 'pointer',
            padding: '0.5rem 1rem',
            borderBottom: activeTab === 'pending' ? '2px solid var(--warning)' : 'none',
            display: 'inline-flex',
            alignItems: 'center',
            gap: '0.5rem',
            fontFamily: 'inherit'
          }}
        >
          Pending Approvals
          {pendingMembers.length > 0 && (
            <span style={{
              background: 'var(--danger)',
              color: 'white',
              borderRadius: '999px',
              minWidth: '20px',
              height: '20px',
              padding: '0 6px',
              fontSize: '0.72rem',
              fontWeight: '700',
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center'
            }}>
              {pendingMembers.length}
            </span>
          )}
        </button>
      </div>

      <div className="glass-panel card">
        <div className={classes.searchBar}>
          <Search size={20} className="text-muted" />
          <input
            type="text"
            className="form-control"
            placeholder="Search members by name, phone, or NIN..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            style={{ width: '100%', maxWidth: '400px' }}
          />
        </div>

        {activeTab === 'pending' ? (
          <div className="table-container">
            <table>
              <thead>
                <tr>
                  <th>Applicant</th>
                  <th>NIN & Phone</th>
                  <th>Next of Kin</th>
                  <th>Applied</th>
                  <th>Status</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {filteredMembers.map((applicant) => (
                  <tr key={applicant.id}>
                    <td data-label="Applicant">
                      <div>
                        <div style={{ fontWeight: '600' }}>{applicant.name}</div>
                        <div className="text-muted" style={{ fontSize: '0.76rem' }}>Username: {applicant.username}</div>
                      </div>
                    </td>
                    <td data-label="NIN & Phone" style={{ fontSize: '0.84rem' }}>
                      <div>NIN: <strong>{applicant.nationalId || '—'}</strong></div>
                      <div className="text-muted">{applicant.phoneNumber || '—'}</div>
                    </td>
                    <td data-label="Next of Kin" style={{ fontSize: '0.84rem' }}>
                      <div><strong>{applicant.nextOfKin?.fullName || '—'}</strong>{applicant.nextOfKin?.relationship ? ` (${applicant.nextOfKin.relationship})` : ''}</div>
                      <div className="text-muted">{applicant.nextOfKin?.phoneNumber || '—'}</div>
                    </td>
                    <td data-label="Applied">{applicant.joinedAt}</td>
                    <td data-label="Status">
                      <span style={{
                        padding: '0.2rem 0.65rem',
                        borderRadius: '999px',
                        fontSize: '0.78rem',
                        fontWeight: '600',
                        background: applicant.membershipStatus === 'Rejected' ? 'rgba(239,68,68,0.2)' : 'rgba(245,158,11,0.2)',
                        color: applicant.membershipStatus === 'Rejected' ? 'var(--danger)' : 'var(--warning)'
                      }}>
                        {applicant.membershipStatus}
                      </span>
                    </td>
                    <td data-label="Actions">
                      <div style={{ display: 'flex', gap: '0.45rem', flexWrap: 'wrap', justifyContent: 'flex-end' }}>
                        <button
                          className="btn btn-success"
                          style={{ padding: '0.4rem 0.85rem', minHeight: '36px', fontSize: '0.82rem' }}
                          onClick={() => handleApproveMember(applicant)}
                          disabled={isLoading}
                        >
                          Approve
                        </button>
                        {applicant.membershipStatus === 'Pending' && (
                          <button
                            className="btn btn-danger"
                            style={{ padding: '0.4rem 0.85rem', minHeight: '36px', fontSize: '0.82rem' }}
                            onClick={() => handleRejectMember(applicant)}
                            disabled={isLoading}
                          >
                            Decline
                          </button>
                        )}
                        <button
                          className="btn"
                          style={{ padding: '0.4rem', minWidth: '36px', minHeight: '36px', background: 'rgba(239,68,68,0.1)', color: 'var(--danger)' }}
                          onClick={() => setConfirmDelete(applicant)}
                          title="Delete Application"
                        >
                          <Trash2 size={16} />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
                {filteredMembers.length === 0 && (
                  <tr>
                    <td colSpan="6" style={{ textAlign: 'center', padding: '2rem' }}>No pending membership registrations.</td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        ) : (
        <div className="table-container">
          <table>
            <thead>
              <tr>
                <th>Member</th>
                <th>KYC & Next of Kin</th>
                <th>Shares</th>
                <th>Total Savings</th>
                <th>Active Loan Bal</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {filteredMembers.map((member) => (
                <tr key={member.id}>
                  <td data-label="Member">
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
                      {member.passportPhoto && (
                        <img src={member.passportPhoto} alt={member.name} style={{ width: '34px', height: '34px', borderRadius: '50%', objectFit: 'cover' }} />
                      )}
                      <div>
                        <div style={{ fontWeight: '600' }}>{member.name}</div>
                        <div className="text-muted" style={{ fontSize: '0.76rem' }}>{member.role} · {member.phoneNumber || 'No phone'}</div>
                      </div>
                    </div>
                  </td>
                  <td data-label="KYC & Kin" style={{ fontSize: '0.82rem' }}>
                    <span style={{
                      background: member.kycStatus === 'Verified' ? 'rgba(16,185,129,0.2)' : member.kycStatus === 'Submitted' ? 'rgba(59,130,246,0.2)' : 'rgba(245,158,11,0.2)',
                      color: member.kycStatus === 'Verified' ? 'var(--success)' : member.kycStatus === 'Submitted' ? 'var(--primary)' : 'var(--warning)',
                      padding: '0.15rem 0.5rem',
                      borderRadius: '999px',
                      fontWeight: '600',
                      fontSize: '0.75rem'
                    }}>
                      {member.kycStatus || 'Incomplete'}
                    </span>
                    <div className="text-muted" style={{ fontSize: '0.75rem', marginTop: '0.2rem' }}>
                      NIN: {member.nationalId || '—'} · Kin: {member.nextOfKin?.fullName || '—'}
                    </div>
                  </td>
                  <td data-label="Shares">
                    <div style={{ fontWeight: '600' }}>{member.shares || 0}</div>
                    <div className="text-muted" style={{ fontSize: '0.74rem' }}>UGX {Number(member.shareCapital || (member.shares || 0) * 50000).toLocaleString()}</div>
                  </td>
                  <td data-label="Total Savings" className="text-success">UGX {getMemberSavings(member.id).toLocaleString()}</td>
                  <td data-label="Active Loan Bal" className="text-danger">UGX {getMemberLoansBalance(member.id).toLocaleString()}</td>
                  <td data-label="Actions">
                    <div style={{ display: 'flex', gap: '0.4rem', flexWrap: 'wrap', justifyContent: 'flex-end' }}>
                      <button
                        className="btn"
                        style={{ padding: '0.4rem', minWidth: '36px', minHeight: '36px', background: 'rgba(16,185,129,0.12)', color: 'var(--success)' }}
                        onClick={() => openKycEditor(member)}
                        title="KYC & Next-of-Kin Profile"
                      >
                        <UserCheck size={16} />
                      </button>
                      <button
                        className="btn"
                        style={{ padding: '0.4rem', minWidth: '36px', minHeight: '36px', background: 'rgba(59,130,246,0.12)', color: 'var(--primary)' }}
                        onClick={() => setProjectionMember(member)}
                        title="2-Year Savings Growth Projection"
                      >
                        <TrendingUp size={16} />
                      </button>
                      <button
                        className="btn"
                        style={{ padding: '0.4rem', minWidth: '36px', minHeight: '36px', background: 'rgba(139,92,246,0.12)', color: '#8b5cf6' }}
                        onClick={() => handleMemberStatement(member)}
                        title="Download Member PDF Statement"
                      >
                        <FileText size={16} />
                      </button>
                      <button
                        className="btn"
                        style={{ padding: '0.4rem', minWidth: '36px', minHeight: '36px', background: 'rgba(59,130,246,0.1)', color: 'var(--primary)' }}
                        onClick={() => { setEditingMember({ ...member }); setShowEditModal(true); }}
                        title="Edit Member"
                      >
                        <Edit2 size={16} />
                      </button>
                      <button
                        className="btn"
                        style={{ padding: '0.4rem', minWidth: '36px', minHeight: '36px', background: 'rgba(239,68,68,0.1)', color: 'var(--danger)' }}
                        onClick={() => setConfirmDelete(member)}
                        title="Remove Member"
                      >
                        <Trash2 size={16} />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
              {filteredMembers.length === 0 && (
                <tr>
                  <td colSpan="6" style={{ textAlign: 'center', padding: '2rem' }}>No members found.</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
        )}
      </div>

      {/* ── Add Member Modal ── */}
      {showModal && createPortal(
        <div className={classes.modalOverlay}>
          <div className={`glass-panel ${classes.modal}`}>
            <h2>Add New Member</h2>
            <form onSubmit={handleAddMember}>
              <div className="form-group">
                <label>Full Name</label>
                <input
                  type="text" className="form-control"
                  value={newMember.name}
                  onChange={(e) => setNewMember({ ...newMember, name: e.target.value })}
                  required
                />
              </div>
              <div className="form-group">
                <label>Role</label>
                <select
                  className="form-control"
                  value={newMember.role}
                  onChange={(e) => setNewMember({ ...newMember, role: e.target.value })}
                >
                  <option value="Member">Member</option>
                  <option value="Chairman">Chairman</option>
                  <option value="Treasurer">Treasurer</option>
                  <option value="Secretary">Secretary</option>
                </select>
              </div>
              <div className="form-group">
                <label>Phone Number (Registered Mobile Money Number)</label>
                <input
                  type="text" className="form-control"
                  value={newMember.phoneNumber}
                  onChange={(e) => setNewMember({ ...newMember, phoneNumber: e.target.value })}
                  placeholder="e.g. 075XXXXXXX"
                  required
                />
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 180px), 1fr))', gap: '0.75rem' }}>
                <div className="form-group">
                  <label>National ID (NIN)</label>
                  <input
                    type="text" className="form-control"
                    value={newMember.nationalId}
                    onChange={(e) => setNewMember({ ...newMember, nationalId: e.target.value })}
                    placeholder="Optional"
                  />
                </div>
                <div className="form-group">
                  <label>Initial Shares (50k ea)</label>
                  <input
                    type="number" min="0" className="form-control"
                    value={newMember.shares}
                    onChange={(e) => setNewMember({ ...newMember, shares: e.target.value })}
                  />
                </div>
              </div>
              <div className={classes.modalActions}>
                <button type="button" className="btn" onClick={() => setShowModal(false)}>Cancel</button>
                <button type="submit" className="btn btn-primary">Save Member</button>
              </div>
            </form>
          </div>
        </div>,
        document.body
      )}

      {/* ── KYC & Next-of-Kin Modal ── */}
      {kycMember && createPortal(
        <div className={classes.modalOverlay}>
          <div className={`glass-panel ${classes.modal}`} style={{ maxWidth: '540px' }}>
            <h2>KYC & Next-of-Kin — {kycMember.name}</h2>
            <form onSubmit={handleSaveKyc}>
              <div className="form-group">
                <label>Passport Photo</label>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                  {kycMember.passportPhoto && (
                    <img src={kycMember.passportPhoto} alt="Passport" style={{ width: '56px', height: '56px', borderRadius: '8px', objectFit: 'cover' }} />
                  )}
                  <input type="file" accept="image/*" className="form-control" onChange={handleKycPhoto} />
                </div>
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 180px), 1fr))', gap: '0.75rem' }}>
                <div className="form-group">
                  <label>National ID (NIN)</label>
                  <input type="text" className="form-control" value={kycMember.nationalId} onChange={(e) => setKycMember({ ...kycMember, nationalId: e.target.value })} />
                </div>
                <div className="form-group">
                  <label>Date of Birth</label>
                  <input type="date" className="form-control" value={kycMember.dateOfBirth} onChange={(e) => setKycMember({ ...kycMember, dateOfBirth: e.target.value })} />
                </div>
                <div className="form-group">
                  <label>Phone Number</label>
                  <input type="text" className="form-control" value={kycMember.phoneNumber} onChange={(e) => setKycMember({ ...kycMember, phoneNumber: e.target.value })} />
                </div>
                <div className="form-group">
                  <label>Shares Held (UGX 50,000/share)</label>
                  <input type="number" min="0" className="form-control" value={kycMember.shares} onChange={(e) => setKycMember({ ...kycMember, shares: e.target.value })} />
                </div>
                <div className="form-group">
                  <label>Occupation</label>
                  <input type="text" className="form-control" value={kycMember.occupation} onChange={(e) => setKycMember({ ...kycMember, occupation: e.target.value })} />
                </div>
                <div className="form-group">
                  <label>KYC Verification Status</label>
                  <select className="form-control" value={kycMember.kycStatus} onChange={(e) => setKycMember({ ...kycMember, kycStatus: e.target.value })}>
                    <option value="Incomplete">Incomplete</option>
                    <option value="Submitted">Submitted</option>
                    <option value="Verified">Verified</option>
                  </select>
                </div>
              </div>
              <div className="form-group">
                <label>Address</label>
                <input type="text" className="form-control" value={kycMember.address} onChange={(e) => setKycMember({ ...kycMember, address: e.target.value })} />
              </div>
              <h3 style={{ marginTop: '0.75rem', marginBottom: '0.5rem' }}>Next-of-Kin Beneficiary</h3>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 180px), 1fr))', gap: '0.75rem' }}>
                <div className="form-group">
                  <label>Full Name</label>
                  <input type="text" className="form-control" value={kycMember.nextOfKin.fullName} onChange={(e) => setKycMember({ ...kycMember, nextOfKin: { ...kycMember.nextOfKin, fullName: e.target.value } })} />
                </div>
                <div className="form-group">
                  <label>Relationship</label>
                  <input type="text" className="form-control" value={kycMember.nextOfKin.relationship} onChange={(e) => setKycMember({ ...kycMember, nextOfKin: { ...kycMember.nextOfKin, relationship: e.target.value } })} />
                </div>
                <div className="form-group">
                  <label>Phone Number</label>
                  <input type="text" className="form-control" value={kycMember.nextOfKin.phoneNumber} onChange={(e) => setKycMember({ ...kycMember, nextOfKin: { ...kycMember.nextOfKin, phoneNumber: e.target.value } })} />
                </div>
                <div className="form-group">
                  <label>National ID</label>
                  <input type="text" className="form-control" value={kycMember.nextOfKin.nationalId} onChange={(e) => setKycMember({ ...kycMember, nextOfKin: { ...kycMember.nextOfKin, nationalId: e.target.value } })} />
                </div>
              </div>
              <div className={classes.modalActions}>
                <button type="button" className="btn" onClick={() => setKycMember(null)}>Cancel</button>
                <button type="submit" className="btn btn-success" disabled={isLoading}>Save KYC Profile</button>
              </div>
            </form>
          </div>
        </div>,
        document.body
      )}

      {/* ── Edit Member Modal ── */}
      {showEditModal && editingMember && createPortal(
        <div className={classes.modalOverlay}>
          <div className={`glass-panel ${classes.modal}`}>
            <h2>Edit Member Details</h2>
            <form onSubmit={handleEditMember}>
              <div className="form-group">
                <label>Full Name</label>
                <input
                  type="text" className="form-control"
                  value={editingMember.name}
                  onChange={(e) => setEditingMember({ ...editingMember, name: e.target.value })}
                  required
                />
              </div>
              <div className="form-group">
                <label>Role</label>
                <select
                  className="form-control"
                  value={editingMember.role}
                  onChange={(e) => setEditingMember({ ...editingMember, role: e.target.value })}
                >
                  <option value="Member">Member</option>
                  <option value="Chairman">Chairman</option>
                  <option value="Treasurer">Treasurer</option>
                  <option value="Secretary">Secretary</option>
                </select>
              </div>
              <div className="form-group">
                <label>Phone Number (Registered Airtel/MTN Number)</label>
                <input
                  type="text" className="form-control"
                  value={editingMember.phoneNumber}
                  onChange={(e) => setEditingMember({ ...editingMember, phoneNumber: e.target.value })}
                  placeholder="e.g. 075XXXXXXX"
                  required
                />
              </div>
              <div className="form-group">
                <label>Username</label>
                <input
                  type="text" className="form-control"
                  value={editingMember.username}
                  onChange={(e) => setEditingMember({ ...editingMember, username: e.target.value })}
                  required
                />
              </div>
              <div className="form-group">
                <label>Password</label>
                <div className={classes.passwordWrapper}>
                  <input
                    type={showPassword ? 'text' : 'password'}
                    className="form-control"
                    value={editingMember.password}
                    onChange={(e) => setEditingMember({ ...editingMember, password: e.target.value })}
                    required
                    placeholder="Enter new password or keep existing"
                  />
                  <button
                    type="button"
                    className={classes.visibilityToggle}
                    onClick={() => setShowPassword(!showPassword)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                  >
                    {showPassword ? <EyeOff size={20} /> : <Eye size={20} />}
                  </button>
                </div>
              </div>
              <div className={classes.modalActions}>
                <button type="button" className="btn" onClick={() => { setShowEditModal(false); setEditingMember(null); }}>Cancel</button>
                <button type="submit" className="btn btn-primary">Update Member</button>
              </div>
            </form>
          </div>
        </div>,
        document.body
      )}

      {/* ── Delete Confirmation Modal ── */}
      {confirmDelete && createPortal(
        <div className={classes.modalOverlay}>
          <div className={`glass-panel ${classes.modal}`} style={{ textAlign: 'center' }}>
            <div style={{ fontSize: '3rem', marginBottom: '0.5rem' }}>⚠️</div>
            <h2 style={{ color: 'var(--danger)', marginBottom: '0.75rem' }}>Remove Member?</h2>
            <p style={{ marginBottom: '0.5rem' }}>
              You are about to permanently remove <strong>{confirmDelete.name}</strong>.
            </p>
            <p className="text-muted" style={{ fontSize: '0.9rem', marginBottom: '1.5rem' }}>
              All their savings and loan records will also be deleted. This cannot be undone.
            </p>
            <div className={classes.modalActions}>
              <button className="btn" onClick={() => setConfirmDelete(null)}>Cancel</button>
              <button
                className="btn"
                style={{ background: 'var(--danger)', color: '#fff' }}
                onClick={handleConfirmDelete}
              >
                Yes, Remove
              </button>
            </div>
          </div>
        </div>,
        document.body
      )}

      {/* ── 2-Year Savings Growth Projection Modal ── */}
      {projectionMember && createPortal(
        <div className={classes.modalOverlay}>
          <div className={`glass-panel ${classes.modal}`} style={{ maxWidth: '820px' }}>
            <div className="flex-between" style={{ marginBottom: '0.75rem' }}>
              <h2 style={{ margin: 0 }}>{projectionMember.name} — Savings Projection</h2>
              <button type="button" className="btn" onClick={() => setProjectionMember(null)}>Close</button>
            </div>
            <SavingsGrowthChart
              member={projectionMember}
              savings={getMemberRecentSavings(projectionMember.id)}
            />
          </div>
        </div>,
        document.body
      )}

      {/* ── New Member Credentials Modal ── */}
      {newCredentials && createPortal(
        <div className={classes.modalOverlay}>
          <div className={`glass-panel ${classes.modal}`} style={{ textAlign: 'center' }}>
            <h2 style={{ color: 'var(--success)', marginBottom: '1rem' }}>Member Added!</h2>
            <p>Please share these credentials with <strong>{newCredentials.name}</strong> securely:</p>
            <div style={{ background: 'rgba(0,0,0,0.3)', padding: '1.5rem', borderRadius: '8px', margin: '1.5rem 0' }}>
              <p style={{ margin: '0.5rem 0', fontSize: '1.1rem' }}>
                Username: <strong style={{ color: 'var(--primary)', letterSpacing: '1px' }}>{newCredentials.username}</strong>
              </p>
              <p style={{ margin: '0.5rem 0', fontSize: '1.1rem' }}>
                Password: <strong style={{ color: 'var(--primary)', letterSpacing: '1px' }}>{newCredentials.password}</strong>
              </p>
            </div>
            <button className="btn btn-primary" onClick={() => setNewCredentials(null)} style={{ width: '100%' }}>
              I have copied them
            </button>
          </div>
        </div>,
        document.body
      )}
    </div>
  );
};

export default Members;
