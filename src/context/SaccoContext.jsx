import { createContext, useContext, useState, useEffect, useCallback } from 'react';
import * as api from '../services/api.js';

const SaccoContext = createContext();

export const SaccoProvider = ({ children }) => {
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState(null);

  // Core data from backend
  const [members, setMembers] = useState([]);
  const [savings, setSavings] = useState([]);
  const [loans, setLoans] = useState([]);
  const [loanProducts, setLoanProducts] = useState([]);
  const [withdrawals, setWithdrawals] = useState([]);
  const [contingentFund, setContingentFund] = useState({
    balance: 0,
    totalCredits: 0,
    totalDebits: 0,
    totalMonthlyContributions: 0,
    totalWithdrawalFees: 0,
    monthlyFee: 5000,
    effectiveDate: '2027-02-01',
    entries: []
  });
  const [notifications, setNotifications] = useState([]);
  const [guarantorRequests, setGuarantorRequests] = useState([]);
  const [paymentTransactions, setPaymentTransactions] = useState([]);
  const [user, setUser] = useState(null);

  const loadUserScopedData = useCallback(async (currentUser) => {
    if (!currentUser) {
      setNotifications([]);
      setGuarantorRequests([]);
      setPaymentTransactions([]);
      return;
    }

    const recipientId = currentUser.role === 'Admin' ? 'admin' : currentUser.id;
    try {
      const promises = [
        api.notificationsAPI.getForRecipient(recipientId),
        currentUser.role === 'Admin'
          ? api.paymentsAPI.getAll()
          : api.paymentsAPI.getByMember(currentUser.id),
      ];
      if (currentUser.role !== 'Admin') {
        promises.push(api.loansAPI.getGuarantorRequests(currentUser.id));
      }

      const [notifList, txList, guarantorList] = await Promise.all(promises);
      setNotifications(notifList || []);
      setPaymentTransactions(txList || []);
      if (currentUser.role !== 'Admin') {
        setGuarantorRequests(guarantorList || []);
      }
    } catch (err) {
      console.error('Failed to load user-scoped data:', err);
    }
  }, []);

  const loadCoreData = useCallback(async () => {
    const [membersList, savingsList, loansList, productsList, withdrawalsList, contingentData] = await Promise.all([
      api.membersAPI.getAll(),
      api.savingsAPI.getAll(),
      api.loansAPI.getAll(),
      api.loansAPI.getProducts().catch(() => []),
      api.withdrawalsAPI.getAll().catch(() => []),
      api.contingentAPI.getSummary().catch(() => null),
    ]);
    setMembers(membersList);
    setSavings(savingsList);
    setLoans(loansList);
    setLoanProducts(productsList);
    setWithdrawals(withdrawalsList);
    if (contingentData) {
      setContingentFund(contingentData);
    }
  }, []);

  // Restore session and load initial data only when authenticated
  useEffect(() => {
    const loadInitialData = async () => {
      try {
        setError(null);
        const token = api.getToken();
        if (!token) {
          setIsLoading(false);
          return;
        }

        const { user: activeUser } = await api.authAPI.me();
        setUser(activeUser);
        await loadCoreData();
        await loadUserScopedData(activeUser);
      } catch (err) {
        console.error('SaccoContext: Session restore skipped:', err.message);
        api.clearToken();
        setUser(null);
      } finally {
        setIsLoading(false);
      }
    };
    loadInitialData();
  }, [loadCoreData, loadUserScopedData]);

  // Refresh data from backend
  const refreshData = useCallback(async (overrideUser = undefined) => {
    const targetUser = overrideUser !== undefined ? overrideUser : user;
    if (!targetUser || !api.getToken()) return;
    try {
      await loadCoreData();
      await loadUserScopedData(targetUser);
    } catch (err) {
      console.error('Failed to refresh data:', err);
      setError(err.message);
    }
  }, [user, loadCoreData, loadUserScopedData]);

  // API-based authentication
  const login = async (username, password) => {
    try {
      setError(null);
      const userData = await api.authAPI.login(username, password);
      setUser(userData);
      await refreshData(userData);
      return true;
    } catch (err) {
      console.error('Login failed:', err);
      setError(err.message);
      return false;
    }
  };

  const registerMember = async (payload) => {
    return api.authAPI.register(payload);
  };

  const logout = async () => {
    try {
      await api.authAPI.logout();
    } catch (err) {
      console.error('Logout failed:', err);
    } finally {
      setUser(null);
      setMembers([]);
      setSavings([]);
      setLoans([]);
      setLoanProducts([]);
      setWithdrawals([]);
      setContingentFund({
        balance: 0,
        totalCredits: 0,
        totalDebits: 0,
        totalMonthlyContributions: 0,
        totalWithdrawalFees: 0,
        monthlyFee: 5000,
        effectiveDate: '2027-02-01',
        entries: []
      });
      setNotifications([]);
      setGuarantorRequests([]);
      setPaymentTransactions([]);
      api.clearToken();
    }
  };

  // Members & KYC operations
  const addMember = async (memberData) => {
    const newMember = await api.membersAPI.create(
      memberData.name,
      memberData.role,
      memberData.phoneNumber,
      {
        nationalId: memberData.nationalId || '',
        dateOfBirth: memberData.dateOfBirth || '',
        address: memberData.address || '',
        occupation: memberData.occupation || '',
        passportPhoto: memberData.passportPhoto || '',
        nextOfKin: memberData.nextOfKin || {},
        shares: memberData.shares || 0,
      }
    );
    await refreshData();
    return newMember;
  };

  const editMember = async (updatedMember) => {
    const result = await api.membersAPI.update(updatedMember.id, updatedMember);
    await refreshData();
    return result;
  };

  const updateMemberKyc = async (memberId, kycData) => {
    const updated = await api.membersAPI.updateKyc(memberId, kycData);
    await refreshData();
    return updated;
  };

  const approveMember = async (memberId) => {
    const updated = await api.membersAPI.approve(memberId);
    await refreshData();
    return updated;
  };

  const rejectMember = async (memberId) => {
    const updated = await api.membersAPI.reject(memberId);
    await refreshData();
    return updated;
  };

  const removeMember = async (id) => {
    await api.membersAPI.delete(id);
    setMembers((prev) => prev.filter((m) => m.id !== id));
    setSavings((prev) => prev.filter((s) => s.memberId !== id));
    setLoans((prev) => prev.filter((l) => l.memberId !== id));
    return true;
  };

  // Airtel Money & Flutterwave Mobile Money operations
  const processAirtelPayment = async (amount, transactionId, category = 'Savings') => {
    if (!user) throw new Error('User must be logged in');
    const result = await api.airtelMoneyAPI.processPayment(
      user.id,
      amount,
      user.phoneNumber,
      transactionId,
      category
    );
    await refreshData();
    return result;
  };

  const initiateFlutterwavePayment = async ({ amount, phoneNumber, network = 'AIRTEL', purpose = 'Savings', loanId = null }) => {
    if (!user) throw new Error('User must be logged in');
    const result = await api.paymentsAPI.initiateFlutterwave({
      memberId: user.id,
      amount: Number(amount),
      phoneNumber: phoneNumber || user.phoneNumber,
      network,
      purpose,
      loanId,
    });
    await loadUserScopedData(user);
    return result;
  };

  const verifyFlutterwavePayment = async (txRef) => {
    const result = await api.paymentsAPI.verifyFlutterwave(txRef);
    await refreshData();
    return result;
  };

  // Savings & Withdrawals operations
  const addSaving = async (savingData) => {
    const newSaving = await api.savingsAPI.create(
      savingData.memberId,
      savingData.amount,
      savingData.date,
      savingData.category || 'Savings'
    );
    await refreshData();
    return newSaving;
  };

  const verifySaving = async (id) => {
    const updated = await api.savingsAPI.verify(id);
    await refreshData();
    return updated;
  };

  const requestWithdrawal = async (payload) => {
    const created = await api.withdrawalsAPI.create(payload);
    await refreshData();
    return created;
  };

  const approveWithdrawal = async (id, adminNote = '') => {
    const updated = await api.withdrawalsAPI.approve(id, adminNote);
    await refreshData();
    return updated;
  };

  const rejectWithdrawal = async (id, adminNote = '') => {
    const updated = await api.withdrawalsAPI.reject(id, adminNote);
    await refreshData();
    return updated;
  };

  // Contingent Fund operations
  const contributeContingentFund = async (amount, description = '', memberId = null) => {
    const updated = await api.contingentAPI.contribute(amount, description, memberId);
    setContingentFund(updated);
    await refreshData();
    return updated;
  };

  const withdrawContingentFund = async (amount, description) => {
    const updated = await api.contingentAPI.withdraw(amount, description);
    setContingentFund(updated);
    await refreshData();
    return updated;
  };

  const runContingentDeductions = async () => {
    const res = await api.contingentAPI.runDeductions();
    if (res.summary) setContingentFund(res.summary);
    await refreshData();
    return res;
  };

  // Loans, Products & Guarantor operations
  const addLoan = async (loanData) => {
    const newLoan = await api.loansAPI.create({
      memberId: loanData.memberId,
      productId: loanData.productId || null,
      principal: loanData.principal,
      interestRate: loanData.interestRate,
      repaymentMonths: loanData.repaymentMonths,
      reason: loanData.reason || '',
      status: loanData.status || 'Active',
      guarantorIds: loanData.guarantorIds || [],
    });
    await refreshData();
    return newLoan;
  };

  const createLoanProduct = async (productData) => {
    const created = await api.loansAPI.createProduct(productData);
    await refreshData();
    return created;
  };

  const updateLoanProduct = async (id, updates) => {
    const updated = await api.loansAPI.updateProduct(id, updates);
    await refreshData();
    return updated;
  };

  const respondToGuarantorRequest = async (loanId, decision, note = '') => {
    if (!user) throw new Error('User must be logged in');
    const updated = await api.loansAPI.respondGuarantor(loanId, user.id, decision, note);
    await refreshData();
    return updated;
  };

  const approveLoan = async (id) => {
    await api.loansAPI.approve(id);
    await refreshData();
  };

  const rejectLoan = async (id) => {
    await api.loansAPI.reject(id);
    await refreshData();
  };

  const recordLoanRepayment = async (loanId, amount, paymentMethod = 'Cash', transactionId = '') => {
    const updatedLoan = await api.loansAPI.recordRepayment(loanId, amount, paymentMethod, transactionId);
    await refreshData();
    return updatedLoan;
  };

  // Notifications
  const markNotificationRead = async (id) => {
    await api.notificationsAPI.markRead(id);
    setNotifications((prev) => prev.map((n) => (n.id === id ? { ...n, read: true } : n)));
  };

  const markAllNotificationsRead = async () => {
    if (!user) return;
    const recipientId = user.role === 'Admin' ? 'admin' : user.id;
    await api.notificationsAPI.markAllRead(recipientId);
    setNotifications((prev) => prev.map((n) => ({ ...n, read: true })));
  };

  const runDueReminders = async () => {
    const result = await api.notificationsAPI.runReminders();
    await loadUserScopedData(user);
    return result;
  };

  // AGM & Dividend Reports
  const getAgmReport = async (year, payoutRatio = 70) => {
    return api.reportsAPI.getAgmReport(year, payoutRatio);
  };

  const distributeDividends = async (year, distributions) => {
    const res = await api.reportsAPI.distributeDividends(year, distributions);
    await refreshData();
    return res;
  };

  const changePassword = async (currentPassword, newPassword) => {
    return api.authAPI.changePassword(currentPassword, newPassword);
  };

  const resetAllData = async () => {
    if (!window.confirm('Are you sure you want to delete ALL members, savings, and loans? This cannot be undone.')) {
      return false;
    }
    try {
      for (const member of members) {
        await api.membersAPI.delete(member.id);
      }
      setMembers([]);
      setSavings([]);
      setLoans([]);
      setWithdrawals([]);
      return true;
    } catch (err) {
      setError(err.message);
      return false;
    }
  };

  // Helper selectors
  const getMember = (id) => members.find((m) => m.id === id) || null;
  const getMemberName = (id) => members.find((m) => m.id === id)?.name || 'Unknown';

  const getMemberContingentDeductions = (memberId) =>
    (contingentFund.entries || [])
      .filter((e) => e.memberId === memberId && e.type === 'MonthlyContribution' && e.direction === 'Credit')
      .reduce((acc, e) => acc + Number(e.amount || 0), 0);

  const getMemberApprovedWithdrawals = (memberId) =>
    withdrawals
      .filter((w) => w.memberId === memberId && w.status === 'Approved')
      .reduce((acc, w) => acc + Number(w.grossAmount || 0), 0);

  const getMemberPendingWithdrawals = (memberId) =>
    withdrawals
      .filter((w) => w.memberId === memberId && w.status === 'Pending')
      .reduce((acc, w) => acc + Number(w.grossAmount || 0), 0);

  const getMemberPersonalSavings = (memberId) => {
    const gross = savings
      .filter((s) => s.memberId === memberId && s.status === 'Verified' && s.category !== 'Shares')
      .reduce((acc, curr) => acc + Number(curr.amount), 0);
    return Math.max(0, gross - getMemberApprovedWithdrawals(memberId) - getMemberContingentDeductions(memberId));
  };

  const getMemberWithdrawableSavings = (memberId) =>
    Math.max(0, getMemberPersonalSavings(memberId) - getMemberPendingWithdrawals(memberId));

  const getMemberContributionMonths = (memberId) => {
    const months = new Set(
      savings
        .filter((s) => s.memberId === memberId && s.status === 'Verified' && s.category !== 'Shares' && s.category !== 'Dividend')
        .map((s) => String(s.date || '').slice(0, 7))
        .filter(Boolean)
    );
    return months.size;
  };

  const getTotalSavings = () => {
    const gross = savings
      .filter((s) => s.status === 'Verified' && s.category !== 'Shares')
      .reduce((acc, s) => acc + Number(s.amount), 0);
    const withdrawn = withdrawals
      .filter((w) => w.status === 'Approved')
      .reduce((acc, w) => acc + Number(w.grossAmount || 0), 0);
    return Math.max(0, gross - withdrawn - Number(contingentFund.totalMonthlyContributions || 0));
  };

  const getTotalShareCapital = () =>
    members.reduce((acc, m) => acc + Number(m.shareCapital || (m.shares || 0) * 50000), 0);

  const getTotalLoansIssued = () =>
    loans
      .filter((l) => l.status === 'Active' || l.status === 'Paid')
      .reduce((acc, l) => acc + Number(l.principal), 0);

  const getTotalLoanRepayments = () =>
    loans
      .filter((l) => l.status === 'Active' || l.status === 'Paid')
      .reduce((acc, l) => acc + Number(l.amountPaid || 0), 0);

  const getAvailableCash = () => {
    const totalDeposits = savings
      .filter((s) => s.status === 'Verified')
      .reduce((acc, s) => acc + Number(s.amount), 0);
    const netWithdrawnPayouts = withdrawals
      .filter((w) => w.status === 'Approved')
      .reduce((acc, w) => acc + Number(w.netAmount || 0), 0);
    const manualContingentCredits = (contingentFund.entries || [])
      .filter((e) => e.type === 'ManualCredit' && e.direction === 'Credit')
      .reduce((acc, e) => acc + Number(e.amount || 0), 0);
    const contingentAdminDebits = Number(contingentFund.totalDebits || 0);

    return (
      totalDeposits +
      getTotalLoanRepayments() +
      manualContingentCredits -
      getTotalLoansIssued() -
      netWithdrawnPayouts -
      contingentAdminDebits
    );
  };

  const getMemberShareCapital = (memberId) => {
    const member = members.find((m) => m.id === memberId);
    if (!member) return { shares: 0, shareCapital: 0 };
    const cap = Number(member.shareCapital || (member.shares || 0) * 50000);
    return {
      shares: Number(member.shares || Math.floor(cap / 50000)),
      shareCapital: cap,
    };
  };

  const getMemberActiveLoan = (memberId) => {
    return loans.find(
      (l) => l.memberId === memberId && (l.status === 'Active' || l.status === 'Pending' || l.status === 'AwaitingGuarantors')
    );
  };

  const getMemberLoans = (memberId) => {
    return loans.filter((l) => l.memberId === memberId);
  };

  // New rule: >= 3 monthly contributions, >= 200,000 savings, >= 2 guarantors with >= 150,000 each
  const getMemberLoanEligibilityDetails = (memberId) => {
    const activeLoan = getMemberActiveLoan(memberId);
    const contributionMonths = getMemberContributionMonths(memberId);
    const currentSavings = getMemberPersonalSavings(memberId);
    const eligibleGuarantors = members.filter(
      (m) => m.id !== memberId && m.role !== 'Admin' && m.eligibleAsGuarantor
    );

    const reasons = [];
    if (activeLoan) reasons.push('You already have an active or pending loan.');
    if (contributionMonths < 3) reasons.push(`At least 3 monthly contributions required (current: ${contributionMonths}/3).`);
    if (currentSavings < 200000) reasons.push(`Minimum savings of UGX 200,000 required (current: UGX ${currentSavings.toLocaleString()}).`);
    if (eligibleGuarantors.length < 2) reasons.push(`At least 2 eligible guarantors (each with ≥ UGX 150,000 savings) are needed (available: ${eligibleGuarantors.length}).`);

    const eligible = !activeLoan && contributionMonths >= 3 && currentSavings >= 200000 && eligibleGuarantors.length >= 2;
    return {
      eligible,
      eligibleAmount: eligible ? currentSavings * 3 : 0,
      hasActiveLoan: Boolean(activeLoan),
      contributionMonths,
      minMonths: 3,
      currentSavings,
      minSavings: 200000,
      eligibleGuarantorsCount: eligibleGuarantors.length,
      minGuarantors: 2,
      reasons,
    };
  };

  const getMemberLoanEligibility = (memberId) => getMemberLoanEligibilityDetails(memberId).eligibleAmount;

  const getMemberRecentSavings = (memberId) => {
    return savings
      .filter((s) => s.memberId === memberId)
      .sort((a, b) => new Date(b.date) - new Date(a.date));
  };

  if (isLoading) {
    return <div className="loading-screen">Loading SACCO data...</div>;
  }

  return (
    <SaccoContext.Provider
      value={{
        user,
        login,
        registerMember,
        logout,
        changePassword,
        resetAllData,
        members,
        savings,
        loans,
        loanProducts,
        withdrawals,
        contingentFund,
        notifications,
        guarantorRequests,
        paymentTransactions,
        addMember,
        editMember,
        updateMemberKyc,
        approveMember,
        rejectMember,
        removeMember,
        addSaving,
        verifySaving,
        requestWithdrawal,
        approveWithdrawal,
        rejectWithdrawal,
        contributeContingentFund,
        withdrawContingentFund,
        runContingentDeductions,
        addLoan,
        createLoanProduct,
        updateLoanProduct,
        respondToGuarantorRequest,
        approveLoan,
        rejectLoan,
        recordLoanRepayment,
        processAirtelPayment,
        initiateFlutterwavePayment,
        verifyFlutterwavePayment,
        markNotificationRead,
        markAllNotificationsRead,
        runDueReminders,
        getAgmReport,
        distributeDividends,
        getMember,
        getMemberName,
        getTotalSavings,
        getTotalShareCapital,
        getTotalLoansIssued,
        getTotalLoanRepayments,
        getAvailableCash,
        getMemberPersonalSavings,
        getMemberWithdrawableSavings,
        getMemberContributionMonths,
        getMemberShareCapital,
        getMemberActiveLoan,
        getMemberLoans,
        getMemberLoanEligibility,
        getMemberLoanEligibilityDetails,
        getMemberRecentSavings,
        refreshData,
        error,
        isLoading: false,
      }}
    >
      {children}
    </SaccoContext.Provider>
  );
};

export const useSacco = () => useContext(SaccoContext);
