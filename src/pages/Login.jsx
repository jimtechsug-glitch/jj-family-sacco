import { useState } from 'react';
import { useSacco } from '../context/SaccoContext';
import { Eye, EyeOff, CheckCircle2, UserPlus, LogIn } from 'lucide-react';
import classes from './Login.module.css';
import AppLogo from '../assets/logo.png';

const EMPTY_REG = {
  fullName: '',
  nationalId: '',
  phoneNumber: '',
  nextOfKinName: '',
  nextOfKinRelationship: '',
  nextOfKinPhone: '',
  username: '',
  password: '',
  confirmPassword: ''
};

const Login = () => {
  const { login, registerMember, error: contextError } = useSacco();
  const [mode, setMode] = useState('login'); // 'login' | 'register'
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [regForm, setRegForm] = useState(EMPTY_REG);
  const [regSuccess, setRegSuccess] = useState(null);
  const [error, setError] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [showPassword, setShowPassword] = useState(false);

  const switchMode = (nextMode) => {
    setMode(nextMode);
    setError('');
    setRegSuccess(null);
  };

  const handleLoginSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setIsLoading(true);
    try {
      const success = await login(username, password);
      if (!success) {
        setError('Invalid username/password, or account awaiting approval.');
      }
    } catch (err) {
      setError(err.message || 'Login failed');
    } finally {
      setIsLoading(false);
    }
  };

  const handleRegisterSubmit = async (e) => {
    e.preventDefault();
    setError('');

    if (regForm.password.length < 4) {
      setError('Password must be at least 4 characters');
      return;
    }
    if (regForm.password !== regForm.confirmPassword) {
      setError('Passwords do not match');
      return;
    }

    setIsLoading(true);
    try {
      const res = await registerMember({
        fullName: regForm.fullName,
        nationalId: regForm.nationalId,
        phoneNumber: regForm.phoneNumber,
        nextOfKinName: regForm.nextOfKinName,
        nextOfKinRelationship: regForm.nextOfKinRelationship,
        nextOfKinPhone: regForm.nextOfKinPhone,
        username: regForm.username,
        password: regForm.password
      });
      setRegSuccess(res);
      setUsername(res.username || '');
      setPassword('');
      setRegForm(EMPTY_REG);
    } catch (err) {
      setError(err.message || 'Registration failed');
    } finally {
      setIsLoading(false);
    }
  };

  const displayedError = error && mode === 'login' && contextError
    ? contextError
    : error;

  return (
    <div className={classes.loginContainer}>
      <div className={`glass-panel ${classes.loginBox} ${mode === 'register' ? classes.registerBox : ''}`}>
        <div className={classes.logo}>
          <img src={AppLogo} alt="J&J Family SACCO" className={classes.logoIcon} />
          <h2>Family Sacco Portal</h2>
        </div>

        <div className={classes.modeTabs} role="tablist" aria-label="Authentication mode">
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'login'}
            className={`${classes.modeTab} ${mode === 'login' ? classes.modeTabActive : ''}`}
            onClick={() => switchMode('login')}
          >
            <LogIn size={16} />
            Sign In
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'register'}
            className={`${classes.modeTab} ${mode === 'register' ? classes.modeTabActive : ''}`}
            onClick={() => switchMode('register')}
          >
            <UserPlus size={16} />
            Register to Join
          </button>
        </div>

        {mode === 'login' ? (
          <form onSubmit={handleLoginSubmit}>
            {displayedError && <div className={classes.error}>{displayedError}</div>}

            <div className="form-group">
              <label>Username</label>
              <input
                type="text"
                className="form-control"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="Admin or Member Name"
                autoComplete="username"
                required
              />
            </div>

            <div className="form-group">
              <label>Password</label>
              <div className={classes.passwordWrapper}>
                <input
                  type={showPassword ? 'text' : 'password'}
                  className="form-control"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter password"
                  autoComplete="current-password"
                  required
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

            <button
              type="submit"
              className="btn btn-primary"
              style={{ width: '100%', marginTop: '1rem' }}
              disabled={isLoading}
            >
              {isLoading ? 'Logging in...' : 'Login'}
            </button>
          </form>
        ) : regSuccess ? (
          <div className={classes.successBox}>
            <CheckCircle2 size={44} color="var(--success)" />
            <h3>Application Submitted!</h3>
            <p className="text-muted">
              Thank you, <strong>{regSuccess.name}</strong>. Your request to join J&amp;J Family SACCO is now{' '}
              <strong>pending admin approval</strong>.
            </p>
            <div className={classes.credentialBox}>
              <span>Your Login Username</span>
              <strong>{regSuccess.username}</strong>
            </div>
            <p className="text-muted" style={{ fontSize: '0.82rem' }}>
              Keep your username and chosen password safe. You will be able to log in once the Admin approves your account.
            </p>
            <button
              type="button"
              className="btn btn-primary"
              style={{ width: '100%' }}
              onClick={() => switchMode('login')}
            >
              Back to Sign In
            </button>
          </div>
        ) : (
          <form onSubmit={handleRegisterSubmit}>
            <p className="text-muted" style={{ fontSize: '0.86rem', marginBottom: '1rem', textAlign: 'center' }}>
              Apply to become a SACCO member. Admin approval is required before signing in.
            </p>
            {displayedError && <div className={classes.error}>{displayedError}</div>}

            <div className={classes.formGrid}>
              <div className={`form-group ${classes.fullSpan}`}>
                <label>Full Names *</label>
                <input
                  type="text"
                  className="form-control"
                  value={regForm.fullName}
                  onChange={(e) => setRegForm({ ...regForm, fullName: e.target.value })}
                  placeholder="e.g. Jane Namukasa"
                  required
                />
              </div>

              <div className="form-group">
                <label>National ID (NIN) *</label>
                <input
                  type="text"
                  className="form-control"
                  value={regForm.nationalId}
                  onChange={(e) => setRegForm({ ...regForm, nationalId: e.target.value })}
                  placeholder="e.g. CF90012345678X"
                  required
                />
              </div>

              <div className="form-group">
                <label>Phone Number *</label>
                <input
                  type="tel"
                  className="form-control"
                  value={regForm.phoneNumber}
                  onChange={(e) => setRegForm({ ...regForm, phoneNumber: e.target.value })}
                  placeholder="e.g. 077XXXXXXX"
                  required
                />
              </div>

              <div className={`form-group ${classes.sectionDivider}`}>
                <span>Next of Kin Details</span>
              </div>

              <div className="form-group">
                <label>Next of Kin Full Names *</label>
                <input
                  type="text"
                  className="form-control"
                  value={regForm.nextOfKinName}
                  onChange={(e) => setRegForm({ ...regForm, nextOfKinName: e.target.value })}
                  placeholder="e.g. John Mukasa"
                  required
                />
              </div>

              <div className="form-group">
                <label>Next of Kin Phone *</label>
                <input
                  type="tel"
                  className="form-control"
                  value={regForm.nextOfKinPhone}
                  onChange={(e) => setRegForm({ ...regForm, nextOfKinPhone: e.target.value })}
                  placeholder="e.g. 075XXXXXXX"
                  required
                />
              </div>

              <div className="form-group">
                <label>Relationship</label>
                <input
                  type="text"
                  className="form-control"
                  value={regForm.nextOfKinRelationship}
                  onChange={(e) => setRegForm({ ...regForm, nextOfKinRelationship: e.target.value })}
                  placeholder="Spouse, Parent, Sibling..."
                />
              </div>

              <div className="form-group">
                <label>Preferred Username</label>
                <input
                  type="text"
                  className="form-control"
                  value={regForm.username}
                  onChange={(e) => setRegForm({ ...regForm, username: e.target.value })}
                  placeholder="Auto-generated if blank"
                  autoComplete="username"
                />
              </div>

              <div className="form-group">
                <label>Password *</label>
                <div className={classes.passwordWrapper}>
                  <input
                    type={showPassword ? 'text' : 'password'}
                    className="form-control"
                    value={regForm.password}
                    onChange={(e) => setRegForm({ ...regForm, password: e.target.value })}
                    placeholder="Min 4 characters"
                    autoComplete="new-password"
                    minLength={4}
                    required
                  />
                  <button
                    type="button"
                    className={classes.visibilityToggle}
                    onClick={() => setShowPassword(!showPassword)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                  >
                    {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                  </button>
                </div>
              </div>

              <div className="form-group">
                <label>Confirm Password *</label>
                <input
                  type={showPassword ? 'text' : 'password'}
                  className="form-control"
                  value={regForm.confirmPassword}
                  onChange={(e) => setRegForm({ ...regForm, confirmPassword: e.target.value })}
                  placeholder="Repeat password"
                  autoComplete="new-password"
                  minLength={4}
                  required
                />
              </div>
            </div>

            <button
              type="submit"
              className="btn btn-primary"
              style={{ width: '100%', marginTop: '0.5rem' }}
              disabled={isLoading}
            >
              {isLoading ? 'Submitting...' : 'Submit Membership Request'}
            </button>
          </form>
        )}
      </div>
    </div>
  );
};

export default Login;
