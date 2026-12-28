import React, { useState, useEffect } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import '../styles/Auth.css';
import '../styles/LandingPage.css';
import LearnoQubeLogo from '../components/LearnoQubeLogo';
import { authAPI } from '../services/api';

const EMAIL_REGEX = /^[a-zA-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?(?:\.[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?)+$/;
const RESEND_COOLDOWN_SECONDS = 60;
const STEP_LABELS = ['Email', 'OTP', 'New Password'];

const ForgotPassword = () => {
  const [step, setStep] = useState('email'); // 'email' | 'otp' | 'password'
  const [email, setEmail] = useState('');
  const [targetEmail, setTargetEmail] = useState('');
  const [otp, setOtp] = useState('');
  const [verificationToken, setVerificationToken] = useState('');
  const [resetToken, setResetToken] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [isTestMode, setIsTestMode] = useState(false);
  const [resendCooldown, setResendCooldown] = useState(0);
  const [infoMessage, setInfoMessage] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [resending, setResending] = useState(false);
  const [success, setSuccess] = useState(false);
  const navigate = useNavigate();

  useEffect(() => {
    if (resendCooldown <= 0) return undefined;
    const timer = setTimeout(() => {
      setResendCooldown((prev) => Math.max(0, prev - 1));
    }, 1000);
    return () => clearTimeout(timer);
  }, [resendCooldown]);

  useEffect(() => {
    if (!success) return undefined;
    const redirectTimer = setTimeout(() => {
      navigate('/login');
    }, 3000);
    return () => clearTimeout(redirectTimer);
  }, [success, navigate]);

  const handleOtpChange = (e) => {
    const digitsOnly = e.target.value.replace(/\D/g, '').slice(0, 6);
    setOtp(digitsOnly);
  };

  const requestResetOtp = async (normalizedEmail) => {
    const response = await authAPI.sendPasswordResetOtp({ email: normalizedEmail });
    const data = response.data;
    setVerificationToken(data.verificationToken);
    setTargetEmail(data.email || normalizedEmail);
    setIsTestMode(Boolean(data.isTestMode));
    setResendCooldown(RESEND_COOLDOWN_SECONDS);
    setOtp('');
    setInfoMessage(
      data.isTestMode
        ? 'Development mode: Email provider is not configured, so check the backend console for the 6-digit OTP or Ethereal preview link.'
        : `We sent a 6-digit password reset code to ${data.email || normalizedEmail}.`
    );
  };

  const handleSendOtp = async (e) => {
    e.preventDefault();
    setError('');
    setInfoMessage('');

    const normalizedEmail = email.trim().toLowerCase();
    if (!EMAIL_REGEX.test(normalizedEmail)) {
      setError('Please enter a valid email address');
      return;
    }

    setLoading(true);
    try {
      await requestResetOtp(normalizedEmail);
      setStep('otp');
    } catch (err) {
      setError(err.response?.data?.error || err.error || 'Failed to send password reset code');
    } finally {
      setLoading(false);
    }
  };

  const handleResendOtp = async () => {
    if (resendCooldown > 0 || resending || loading) return;
    setError('');
    setResending(true);
    try {
      await requestResetOtp(targetEmail || email.trim().toLowerCase());
    } catch (err) {
      setError(err.response?.data?.error || err.error || 'Failed to resend password reset code');
    } finally {
      setResending(false);
    }
  };

  const handleChangeEmail = () => {
    setStep('email');
    setOtp('');
    setVerificationToken('');
    setResetToken('');
    setTargetEmail('');
    setNewPassword('');
    setConfirmPassword('');
    setError('');
    setInfoMessage('');
  };

  const handleVerifyOtp = async (e) => {
    e.preventDefault();
    setError('');

    if (!/^\d{6}$/.test(otp)) {
      setError('Please enter the 6-digit verification code');
      return;
    }

    setLoading(true);
    try {
      const response = await authAPI.verifyPasswordResetOtp({
        email: targetEmail || email.trim().toLowerCase(),
        otp,
        verificationToken
      });
      setResetToken(response.data.resetToken);
      setVerificationToken('');
      setOtp('');
      setInfoMessage(`OTP verified for ${response.data.email || targetEmail}. Enter your new password below.`);
      setStep('password');
    } catch (err) {
      setError(err.response?.data?.error || err.error || 'Invalid verification code. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  const handleResetPassword = async (e) => {
    e.preventDefault();
    setError('');

    if (newPassword.length < 6) {
      setError('Password must be at least 6 characters long');
      return;
    }

    if (newPassword !== confirmPassword) {
      setError('Passwords do not match');
      return;
    }

    setLoading(true);
    try {
      await authAPI.resetPassword({
        email: targetEmail || email.trim().toLowerCase(),
        resetToken,
        newPassword
      });
      setSuccess(true);
    } catch (err) {
      setError(err.response?.data?.error || err.error || 'Failed to reset password. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  const activeStepIndex = step === 'email' ? 0 : step === 'otp' ? 1 : 2;

  return (
    <div className="landing-container">
      <div className="animated-bg">
        <div className="blob blob-1"></div>
        <div className="blob blob-2"></div>
        <div className="blob blob-3"></div>
        <div className="blob blob-4"></div>
        <div className="blob blob-5"></div>
      </div>
      <div className="auth-container" style={{ position: 'relative', zIndex: 1 }}>
        <div className="auth-card">
          <div className="flex items-center justify-center gap-2 mb-6 select-none">
            <LearnoQubeLogo className="w-9 h-9 shrink-0" />
            <span className="font-bold text-3xl tracking-wide bg-gradient-to-r from-purple-600 to-indigo-600 bg-clip-text text-transparent">LearnoQube</span>
          </div>

          {success ? (
            <div className="text-center py-8 space-y-4 animate-fade-in">
              <div className="w-16 h-16 bg-emerald-500/10 dark:bg-emerald-500/20 text-emerald-500 border border-emerald-500/20 rounded-full flex items-center justify-center mx-auto shadow-saas animate-bounce">
                <svg xmlns="http://www.w3.org/2000/svg" className="h-8 w-8" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={3}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
                </svg>
              </div>
              <h3 className="text-xl font-extrabold text-slate-800 dark:text-white" style={{ marginTop: '16px' }}>
                Password Reset Successful!
              </h3>
              <p className="text-xs text-slate-400 dark:text-slate-500 font-semibold leading-relaxed">
                Your password has been updated.<br />
                Redirecting you to the login page...
              </p>
              <div className="w-8 h-8 border-4 border-indigo-500 border-t-transparent rounded-full animate-spin mx-auto mt-6"></div>
              <p style={{ marginTop: '12px' }}>
                <Link to="/login">Go to Login now</Link>
              </p>
            </div>
          ) : (
            <>
              <h3>
                {step === 'email'
                  ? 'Forgot Password'
                  : step === 'otp'
                    ? 'Verify OTP'
                    : 'Set New Password'}
              </h3>

              <div className="reset-steps" aria-label="Password reset progress">
                {STEP_LABELS.map((label, idx) => (
                  <div
                    key={label}
                    className={`reset-step ${idx === activeStepIndex ? 'active' : ''} ${idx < activeStepIndex ? 'completed' : ''}`}
                  >
                    <span className="reset-step-dot">{idx < activeStepIndex ? '✓' : idx + 1}</span>
                    <span className="reset-step-label">{label}</span>
                  </div>
                ))}
              </div>

              {infoMessage && <div className="info-message">{infoMessage}</div>}
              {error && <div className="error-message">{error}</div>}

              {step === 'email' && (
                <form onSubmit={handleSendOtp}>
                  <div className="form-group">
                    <label>Registered Email</label>
                    <input
                      type="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="Enter your email address"
                      required
                      disabled={loading}
                    />
                  </div>
                  <button type="submit" disabled={loading}>
                    {loading ? 'Sending OTP...' : 'Send OTP'}
                  </button>
                </form>
              )}

              {step === 'otp' && (
                <>
                  <form onSubmit={handleVerifyOtp}>
                    <div className="form-group">
                      <label>Enter 6-Digit OTP Code</label>
                      <input
                        type="text"
                        name="otp"
                        inputMode="numeric"
                        autoComplete="one-time-code"
                        placeholder="000000"
                        value={otp}
                        onChange={handleOtpChange}
                        maxLength={6}
                        required
                        disabled={loading}
                        className="otp-input"
                      />
                      <p className="otp-helper-text">
                        {isTestMode
                          ? `Target email: ${targetEmail}`
                          : `Sent to ${targetEmail}. Expires in 10 minutes.`}
                      </p>
                    </div>
                    <button type="submit" disabled={loading || otp.length !== 6}>
                      {loading ? 'Verifying OTP...' : 'Verify OTP'}
                    </button>
                  </form>

                  <div className="otp-actions">
                    <button
                      type="button"
                      onClick={handleResendOtp}
                      disabled={resendCooldown > 0 || resending || loading}
                      className="auth-link-btn"
                    >
                      {resending
                        ? 'Resending...'
                        : resendCooldown > 0
                          ? `Resend code in ${resendCooldown}s`
                          : 'Resend code'}
                    </button>
                    <span className="otp-action-divider">•</span>
                    <button
                      type="button"
                      onClick={handleChangeEmail}
                      disabled={loading}
                      className="auth-link-btn"
                    >
                      Change email
                    </button>
                  </div>
                </>
              )}

              {step === 'password' && (
                <form onSubmit={handleResetPassword}>
                  <div className="form-group">
                    <label>New Password</label>
                    <input
                      type="password"
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
                      placeholder="Minimum 6 characters"
                      minLength={6}
                      required
                      disabled={loading}
                    />
                  </div>
                  <div className="form-group">
                    <label>Confirm New Password</label>
                    <input
                      type="password"
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      placeholder="Re-enter your new password"
                      minLength={6}
                      required
                      disabled={loading}
                    />
                  </div>
                  <button type="submit" disabled={loading}>
                    {loading ? 'Resetting Password...' : 'Reset Password'}
                  </button>
                </form>
              )}

              <p>Remember your password? <Link to="/login">Back to Login</Link></p>
            </>
          )}
        </div>
      </div>
    </div>
  );
};

export default ForgotPassword;
