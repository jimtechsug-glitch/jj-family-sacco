import { useSacco } from '../context/SaccoContext';
import { Wallet, ArrowUpRight, ArrowDownRight, Users, Award, Bell } from 'lucide-react';
import classes from './Dashboard.module.css';

const Dashboard = () => {
  const { 
    members, 
    savings, 
    loans,
    getTotalSavings,
    getTotalShareCapital,
    getTotalLoansIssued, 
    getTotalLoanRepayments, 
    getAvailableCash,
    getMemberName,
    runDueReminders
  } = useSacco();

  const approvedMembers = members.filter(m => (m.membershipStatus || 'Approved') === 'Approved');
  const pendingMembersCount = members.filter(m => m.membershipStatus === 'Pending').length;
  const totalSavings = getTotalSavings();
  const totalShareCapital = getTotalShareCapital();
  const totalLoans = Math.max(0, getTotalLoansIssued() - getTotalLoanRepayments());
  const availableCash = getAvailableCash();
  const overdueLoansCount = loans.filter(l => l.status === 'Active' && l.isOverdue).length;

  const recentTransactions = [
    ...savings.filter(s => s.status === 'Verified' && members.some(m => m.id === s.memberId)).map(s => ({ ...s, txType: s.category || 'Deposit', amount: Number(s.amount) })),
    ...loans.filter(l => (l.status === 'Active' || l.status === 'Paid') && members.some(m => m.id === l.memberId)).map(l => ({ ...l, txType: 'Loan Issued', amount: Number(l.principal), date: l.dateIssued })),
  ].sort((a, b) => new Date(b.date) - new Date(a.date)).slice(0, 6);

  const handleRunReminders = async () => {
    try {
      const res = await runDueReminders();
      alert(res.message);
    } catch (err) {
      alert('Failed to run reminders: ' + err.message);
    }
  };

  return (
    <div className={`animate-fade-in ${classes.dashboard}`}>
      <div className="flex-between">
        <div>
          <h1>Dashboard Overview</h1>
          <p className="text-muted">
            Welcome back to J&J Family Sacco
            {overdueLoansCount > 0 && (
              <> · <strong className="text-danger">{overdueLoansCount} overdue loan(s)</strong></>
            )}
            {pendingMembersCount > 0 && (
              <> · <strong className="text-warning">{pendingMembersCount} pending member approval(s)</strong></>
            )}
          </p>
        </div>
        <button className="btn btn-primary" onClick={handleRunReminders}>
          <Bell size={18} />
          Send Due Reminders
        </button>
      </div>

      <div className={classes.statsGrid}>
        <div className={`glass-panel card ${classes.statCard}`}>
          <div className={classes.statIconWrapper} style={{ background: 'rgba(16, 185, 129, 0.2)', color: 'var(--success)' }}>
            <Wallet size={24} />
          </div>
          <div>
            <p className="text-muted">Available Cash</p>
            <h3>UGX {availableCash.toLocaleString()}</h3>
          </div>
        </div>

        <div className={`glass-panel card ${classes.statCard}`}>
          <div className={classes.statIconWrapper} style={{ background: 'rgba(59, 130, 246, 0.2)', color: 'var(--primary)' }}>
            <ArrowUpRight size={24} />
          </div>
          <div>
            <p className="text-muted">Total Savings</p>
            <h3>UGX {totalSavings.toLocaleString()}</h3>
          </div>
        </div>

        <div className={`glass-panel card ${classes.statCard}`}>
          <div className={classes.statIconWrapper} style={{ background: 'rgba(239, 68, 68, 0.2)', color: 'var(--danger)' }}>
            <ArrowDownRight size={24} />
          </div>
          <div>
            <p className="text-muted">Outstanding Loans</p>
            <h3>UGX {totalLoans.toLocaleString()}</h3>
          </div>
        </div>

        <div className={`glass-panel card ${classes.statCard}`}>
          <div className={classes.statIconWrapper} style={{ background: 'rgba(139, 92, 246, 0.2)', color: '#8b5cf6' }}>
            <Award size={24} />
          </div>
          <div>
            <p className="text-muted">Share Capital</p>
            <h3>UGX {totalShareCapital.toLocaleString()}</h3>
          </div>
        </div>

        <div className={`glass-panel card ${classes.statCard}`}>
          <div className={classes.statIconWrapper} style={{ background: 'rgba(245, 158, 11, 0.2)', color: 'var(--warning)' }}>
            <Users size={24} />
          </div>
          <div>
            <p className="text-muted">Total Members</p>
            <h3>{approvedMembers.length}</h3>
          </div>
        </div>
      </div>

      <div className={classes.contentGrid}>
        <div className={`glass-panel card ${classes.recentTx}`}>
          <h2>Recent Transactions</h2>
          <div className="table-container">
            <table>
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Member</th>
                  <th>Type</th>
                  <th>Amount</th>
                </tr>
              </thead>
              <tbody>
                {recentTransactions.map((tx, idx) => (
                  <tr key={idx}>
                    <td data-label="Date">{tx.date}</td>
                    <td data-label="Member">{getMemberName(tx.memberId)}</td>
                    <td data-label="Type">
                      <span className={`${classes.badge} ${tx.txType === 'Loan Issued' ? classes.badgeWarning : classes.badgeSuccess}`}>
                        {tx.txType}
                      </span>
                    </td>
                    <td data-label="Amount" className={tx.txType === 'Loan Issued' ? 'text-danger' : 'text-success'}>
                      {tx.txType === 'Loan Issued' ? '-' : '+'} UGX {tx.amount.toLocaleString()}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
};

export default Dashboard;
