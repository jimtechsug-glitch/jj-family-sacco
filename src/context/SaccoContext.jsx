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

        const [membersList, savingsList, loansList, productsList] = await Promise.all([
          api.membersAPI.getAll(),
          api.savingsAPI.getAll(),
          api.loansAPI.getAll(),
          api.loansAPI.getProducts().catch(() => []),
        ]);
        setMembers(membersList);
        setSavings(savingsList);
        setLoans(loansList);
        setLoanProducts(productsList);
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
  }, [loadUserScopedData]);

  // Refresh data from backend
  const refreshData = useCallback(async (overrideUser = undefined) => {
    const targetUser = overrideUser !== undefined ? overrideUser : user;
    if (!targetUser || !api.getToken()) return;
    try {
      const [membersList, savingsList, loansList, productsList] = await Promise.all([
        api.membersAPI.getAll(),
        api.savingsAPI.getAll(),
        api.loansAPI.getAll(),
        api.loansAPI.getProducts().catch(() => []),
      ]);
      setMembers(membersList);
      setSavings(savingsList);
      setLoans(loansList);
      setLoanProducts(productsList);
      await loadUserScopedData(targetUser);
    } catch (err) {
      console.error('Failed to refresh data:', err);
      setError(err.message);
    }
  }, [user, loadUserScopedData]);

  // API-based authentication
  const login = async (username, password) => {
    try {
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

  // Savings operations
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
      return true;
    } catch (err) {
      setError(err.message);
      return false;
    }
  };

  // Helper selectors
  const getMember = (id) => members.find((m) => m.id === id) || null;
  const getMemberName = (id) => members.find((m) => m.id === id)?.name || 'Unknown';

  const getTotalSavings = () =>
    savings
      .filter((s) => s.status === 'Verified' && s.category !== 'Shares')
      .reduce((acc, s) => acc + Number(s.amount), 0);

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

  const getAvailableCash = () =>
    savings.filter((s) => s.status === 'Verified').reduce((acc, s) => acc + Number(s.amount), 0) +
    getTotalLoanRepayments() -
    getTotalLoansIssued();

  const getMemberPersonalSavings = (memberId) => {
    return savings
      .filter((s) => s.memberId === memberId && s.status === 'Verified' && s.category !== 'Shares')
      .reduce((acc, curr) => acc + Number(curr.amount), 0);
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

  const getMemberLoanEligibility = (memberId) => {
    const activeLoan = getMemberActiveLoan(memberId);
    if (activeLoan) return 0;
    const member = members.find((m) => m.id === memberId);
    if (!member) return 0;
    const joinDate = new Date(member.joinedAt);
    const sixMonthsAgo = new Date();
    sixMonthsAgo.setMonth(sixMonthsAgo.getMonth() - 6);
    if (joinDate > sixMonthsAgo) return 0;
    return getMemberPersonalSavings(memberId) * 3;
  };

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
        logout,
        changePassword,
        resetAllData,
        members,
        savings,
        loans,
        loanProducts,
        notifications,
        guarantorRequests,
        paymentTransactions,
        addMember,
        editMember,
        updateMemberKyc,
        removeMember,
        addSaving,
        verifySaving,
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
        getMemberShareCapital,
        getMemberActiveLoan,
        getMemberLoans,
        getMemberLoanEligibility,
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
