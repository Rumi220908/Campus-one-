import React, { useState } from 'react';
import { Eye, Lock, Mail, QrCode, ShieldCheck, UserCheck, Wrench } from 'lucide-react';
import { UserRole } from '../../../shared/types.ts';
import { useAuth } from '../../context/AuthContext.tsx';
import { useToast } from '../../context/ToastContext.tsx';
import { ApiClientError } from '../../lib/api.ts';

interface AuthPageProps {
  onSuccess: () => void;
  onQuickQrDemo: () => void;
}

const ROLE_OPTIONS: Array<{
  role: UserRole;
  label: string;
  hint: string;
}> = [
  { role: 'student', label: 'Student', hint: 'Report issues, verify fixes, earn CampusCredits' },
  { role: 'administrator', label: 'Administrator', hint: 'Campus-wide oversight, quotas & ledger audit' },
  { role: 'maintenance_staff', label: 'Maintenance Staff', hint: 'Assigned repairs, inspections & resolution logs' },
  { role: 'department_manager', label: 'Department Manager', hint: 'Verify fixes, triage queues & counter ops' },
];

export function AuthPage({ onSuccess, onQuickQrDemo }: AuthPageProps) {
  const { login, register, demoLogin, setGuestMode, departments } = useAuth();
  const { notify } = useToast();

  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [selectedRole, setSelectedRole] = useState<UserRole>('student');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [fullName, setFullName] = useState('');
  const [campusIdNumber, setCampusIdNumber] = useState('');
  const [phone, setPhone] = useState('');
  const [departmentId, setDepartmentId] = useState<string>('');
  const [inviteCode, setInviteCode] = useState('');
  const [rememberMe, setRememberMe] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleDemoClick = async (role: UserRole) => {
    setErrorMsg(null);
    setSubmitting(true);
    try {
      const user = await demoLogin(role);
      notify(`Signed in as ${user.fullName}`, 'success');
      onSuccess();
    } catch (err) {
      const msg = err instanceof ApiClientError ? err.message : 'Demo login failed.';
      setErrorMsg(msg);
    } finally {
      setSubmitting(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSubmitting(true);
    try {
      if (mode === 'login') {
        const user = await login({
          email,
          password,
          expectedRole: selectedRole,
          rememberMe,
        });
        notify(`Welcome back, ${user.fullName}`, 'success');
      } else {
        const user = await register({
          fullName,
          email,
          password,
          role: selectedRole,
          departmentId: departmentId || null,
          campusIdNumber: campusIdNumber || undefined,
          phone: phone || undefined,
          inviteCode: inviteCode || undefined,
          rememberMe,
        });
        notify(`Account created for ${user.fullName}`, 'success');
      }
      onSuccess();
    } catch (err) {
      setErrorMsg(
        err instanceof ApiClientError ? err.message : 'Authentication failed.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col lg:flex-row">
      {/* Left Brand / Value Context Panel */}
      <div className="bg-slate-900 text-white px-5 py-6 lg:w-[44%] lg:px-12 lg:py-14 flex flex-col justify-between">
        <div>
          <div className="flex items-center justify-between">
            <span className="font-display text-xl font-bold tracking-tight text-white">
              CampusOne
            </span>
            <span className="text-xs font-mono text-teal-300">
              Operations Platform
            </span>
          </div>

          <h1 className="mt-6 lg:mt-10 font-display text-2xl sm:text-3xl font-bold tracking-tight leading-tight max-w-md [text-wrap:balance]">
            The operations nervous system of a campus.
          </h1>
          <p className="mt-3 lg:mt-4 text-sm text-slate-300 leading-relaxed max-w-md">
            Scan any campus asset QR code to report faults in under 10 seconds, route repairs with hybrid AI triage, reward verified reporting with CampusCredits, and eliminate recurring infrastructure blindspots.
          </p>

          <div className="mt-6 lg:mt-8 grid grid-cols-1 sm:grid-cols-2 gap-3 max-w-md">
            <button
              type="button"
              onClick={onQuickQrDemo}
              className="flex items-center justify-center gap-2 min-h-[44px] rounded-lg bg-teal-600 px-4 py-2.5 text-sm font-medium text-white hover:bg-teal-500 transition-colors"
            >
              <QrCode className="w-4 h-4" />
              <span>Test Public QR Scan</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setGuestMode(true);
                onSuccess();
              }}
              className="flex items-center justify-center gap-2 min-h-[44px] rounded-lg border border-slate-700 bg-slate-800/80 px-4 py-2.5 text-sm font-medium text-slate-100 hover:bg-slate-800 transition-colors"
            >
              <Eye className="w-4 h-4" />
              <span>Guest Read-Only</span>
            </button>
          </div>
        </div>

        {/* One-Click Frictionless Judge Demo Strip */}
        <div className="mt-6 lg:mt-10 pt-5 lg:pt-6 border-t border-slate-800">
          <p className="text-xs font-medium text-slate-300 mb-3">
            Instant Demo Access (Seeded Data · No Registration Required)
          </p>
          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              disabled={submitting}
              onClick={() => handleDemoClick('student')}
              className="flex items-center gap-2 min-h-[44px] rounded-lg border border-slate-700 bg-slate-800 px-3 py-2 text-left text-xs font-medium text-white hover:border-teal-500 transition-colors"
            >
              <UserCheck className="w-4 h-4 text-teal-400 shrink-0" />
              <div>
                <div>Try as Student</div>
                <div className="text-[11px] text-slate-400 font-mono">40 pts · 1 away</div>
              </div>
            </button>
            <button
              type="button"
              disabled={submitting}
              onClick={() => handleDemoClick('maintenance_staff')}
              className="flex items-center gap-2 min-h-[44px] rounded-lg border border-slate-700 bg-slate-800 px-3 py-2 text-left text-xs font-medium text-white hover:border-teal-500 transition-colors"
            >
              <Wrench className="w-4 h-4 text-teal-400 shrink-0" />
              <div>
                <div>Try as Staff</div>
                <div className="text-[11px] text-slate-400">Facilities Tech</div>
              </div>
            </button>
            <button
              type="button"
              disabled={submitting}
              onClick={() => handleDemoClick('department_manager')}
              className="flex items-center gap-2 min-h-[44px] rounded-lg border border-slate-700 bg-slate-800 px-3 py-2 text-left text-xs font-medium text-white hover:border-teal-500 transition-colors"
            >
              <ShieldCheck className="w-4 h-4 text-teal-400 shrink-0" />
              <div>
                <div>Try as Manager</div>
                <div className="text-[11px] text-slate-400">Dept Lead</div>
              </div>
            </button>
            <button
              type="button"
              disabled={submitting}
              onClick={() => handleDemoClick('administrator')}
              className="flex items-center gap-2 min-h-[44px] rounded-lg border border-slate-700 bg-slate-800 px-3 py-2 text-left text-xs font-medium text-white hover:border-teal-500 transition-colors"
            >
              <Lock className="w-4 h-4 text-teal-400 shrink-0" />
              <div>
                <div>Try as Admin</div>
                <div className="text-[11px] text-slate-400">Full Governance</div>
              </div>
            </button>
          </div>
        </div>
      </div>

      {/* Right Auth Form Panel */}
      <div className="flex-1 flex items-center justify-center px-5 py-8 lg:px-12">
        <div className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-6 sm:p-8">
          <div className="flex items-center justify-between border-b border-slate-200 pb-4">
            <div>
              <h2 className="font-display text-lg font-semibold text-slate-900">
                {mode === 'login' ? 'Sign in to CampusOne' : 'Create campus account'}
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                {mode === 'login'
                  ? 'Default portal is Student; select another role below if applicable.'
                  : 'Students register immediately; staff roles require an invite code.'}
              </p>
            </div>
            <div className="flex rounded-lg bg-slate-100 p-1">
              <button
                type="button"
                onClick={() => {
                  setMode('login');
                  setErrorMsg(null);
                }}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors ${
                  mode === 'login'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Sign In
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode('register');
                  setErrorMsg(null);
                }}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors ${
                  mode === 'register'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Register
              </button>
            </div>
          </div>

          {errorMsg && (
            <div
              role="alert"
              className="mt-4 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-800"
            >
              {errorMsg}
            </div>
          )}

          <form onSubmit={handleSubmit} className="mt-5 space-y-4">
            {mode === 'register' && (
              <div>
                <label
                  htmlFor="auth-fullname"
                  className="block text-xs font-medium text-slate-700 mb-1"
                >
                  Full Name
                </label>
                <input
                  id="auth-fullname"
                  type="text"
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="Ananya Sharma"
                  className="w-full min-h-[44px] rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-teal-600 focus:outline-none"
                />
              </div>
            )}

            <div>
              <label
                htmlFor="auth-email"
                className="block text-xs font-medium text-slate-700 mb-1"
              >
                Campus Email
              </label>
              <div className="relative">
                <Mail className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  id="auth-email"
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="name@campusone.edu"
                  className="w-full min-h-[44px] rounded-lg border border-slate-300 pl-9 pr-3 py-2 text-sm text-slate-900 focus:border-teal-600 focus:outline-none"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="auth-password"
                className="block text-xs font-medium text-slate-700 mb-1"
              >
                Password
              </label>
              <input
                id="auth-password"
                type="password"
                required
                minLength={mode === 'register' ? 8 : 6}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                className="w-full min-h-[44px] rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-teal-600 focus:outline-none"
              />
            </div>

            {mode === 'register' && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label
                    htmlFor="auth-campus-id"
                    className="block text-xs font-medium text-slate-700 mb-1"
                  >
                    Campus ID (Optional)
                  </label>
                  <input
                    id="auth-campus-id"
                    type="text"
                    value={campusIdNumber}
                    onChange={(e) => setCampusIdNumber(e.target.value)}
                    placeholder="STU-2026-104"
                    className="w-full min-h-[44px] rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-teal-600 focus:outline-none"
                  />
                </div>
                <div>
                  <label
                    htmlFor="auth-dept"
                    className="block text-xs font-medium text-slate-700 mb-1"
                  >
                    Department
                  </label>
                  <select
                    id="auth-dept"
                    value={departmentId}
                    onChange={(e) => setDepartmentId(e.target.value)}
                    className="w-full min-h-[44px] rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 bg-white focus:border-teal-600 focus:outline-none"
                  >
                    <option value="">Select department</option>
                    {departments.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            )}

            {/* Default Student + Options Below for Admin, Maintenance Staff, Department Manager */}
            <div className="pt-1">
              <div className="flex items-center justify-between mb-1.5">
                <span className="text-xs font-medium text-slate-700">
                  Account Role (Student default)
                </span>
                <span className="text-[11px] text-slate-500">
                  Verified server-side
                </span>
              </div>
              <div className="grid grid-cols-2 gap-2">
                {ROLE_OPTIONS.map((opt) => (
                  <button
                    key={opt.role}
                    type="button"
                    onClick={() => setSelectedRole(opt.role)}
                    className={`min-h-[44px] rounded-lg border px-3 py-2 text-left text-xs font-medium transition-colors ${
                      selectedRole === opt.role
                        ? 'border-teal-600 bg-teal-50 text-teal-900'
                        : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
              <p className="mt-1.5 text-[11px] text-slate-500">
                {ROLE_OPTIONS.find((r) => r.role === selectedRole)?.hint}
              </p>
            </div>

            {mode === 'register' && selectedRole !== 'student' && (
              <div>
                <label
                  htmlFor="auth-invite"
                  className="block text-xs font-medium text-slate-700 mb-1"
                >
                  Staff / Admin Invite Code
                </label>
                <input
                  id="auth-invite"
                  type="text"
                  required
                  value={inviteCode}
                  onChange={(e) => setInviteCode(e.target.value)}
                  placeholder="Required for elevated role registration"
                  className="w-full min-h-[44px] rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-teal-600 focus:outline-none"
                />
              </div>
            )}

            <label className="flex items-center gap-2.5 text-xs text-slate-700 cursor-pointer select-none py-1">
              <input
                type="checkbox"
                checked={rememberMe}
                onChange={(e) => setRememberMe(e.target.checked)}
                className="h-4 w-4 rounded border-slate-300 text-teal-700 focus:ring-teal-600"
              />
              <span>Remember me (keep me signed in until I log out)</span>
            </label>

            <button
              type="submit"
              disabled={submitting}
              className="w-full min-h-[46px] rounded-lg bg-slate-900 px-4 py-2.5 text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-60 transition-colors"
            >
              {submitting
                ? 'Authenticating...'
                : mode === 'login'
                ? `Sign In as ${ROLE_OPTIONS.find((r) => r.role === selectedRole)?.label}`
                : 'Create Account'}
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
