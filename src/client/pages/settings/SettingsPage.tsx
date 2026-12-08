import React, { useEffect, useState } from 'react';
import { KeyRound, Shield, Sliders, User } from 'lucide-react';
import { UserRole } from '../../../shared/types.ts';
import { useAuth } from '../../context/AuthContext.tsx';
import { useToast } from '../../context/ToastContext.tsx';
import { ApiClientError, apiFetch } from '../../lib/api.ts';
import { PWAInstallButton } from '../../components/pwa/PWAInstallButton.tsx';

interface AdminUserRow {
  id: string;
  email: string;
  fullName: string;
  role: UserRole;
  reliabilityScore: number;
  pointsBalance: number;
  isActive: boolean;
}

export function SettingsPage() {
  const { user, departments, refreshUser } = useAuth();
  const { notify } = useToast();

  const [fullName, setFullName] = useState(user?.fullName || '');
  const [phone, setPhone] = useState(user?.phone || '');
  const [departmentId, setDepartmentId] = useState(user?.departmentId || '');
  const [leaderboardOptIn, setLeaderboardOptIn] = useState(
    Boolean(user?.leaderboardOptIn)
  );
  const [savingProfile, setSavingProfile] = useState(false);

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [savingPassword, setSavingPassword] = useState(false);

  // Admin-only user directory & reward config
  const [adminUsers, setAdminUsers] = useState<AdminUserRow[]>([]);
  const [pointsPerReport, setPointsPerReport] = useState(10);
  const [dailyLimit, setDailyLimit] = useState(2);

  useEffect(() => {
    if (!user) return;
    setFullName(user.fullName);
    setPhone(user.phone || '');
    setDepartmentId(user.departmentId || '');
    setLeaderboardOptIn(user.leaderboardOptIn);

    if (user.role === 'administrator') {
      apiFetch<{ users: AdminUserRow[] }>('/api/admin/users')
        .then((res) => setAdminUsers(res.users))
        .catch(() => {});
      apiFetch<{ config: { pointsPerVerifiedReport: number; dailyReportLimit: number } }>(
        '/api/rewards/catalog'
      )
        .then((res) => {
          setPointsPerReport(res.config.pointsPerVerifiedReport);
          setDailyLimit(res.config.dailyReportLimit);
        })
        .catch(() => {});
    }
  }, [user]);

  if (!user) {
    return (
      <div className="max-w-xl mx-auto rounded-xl border border-slate-200 bg-white p-6">
        <h1 className="font-display text-lg font-semibold text-slate-900">
          Profile & Settings
        </h1>
        <p className="mt-2 text-sm text-slate-600">
          Sign in to view and manage your personal profile, notification preferences, and CampusCredits settings.
        </p>
      </div>
    );
  }

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingProfile(true);
    try {
      await apiFetch('/api/auth/profile', {
        method: 'PATCH',
        body: JSON.stringify({
          fullName,
          phone: phone || null,
          departmentId: departmentId || null,
          leaderboardOptIn,
        }),
      });
      await refreshUser();
      notify('Personal profile updated.', 'success');
    } catch (err) {
      notify(
        err instanceof ApiClientError ? err.message : 'Failed to update profile',
        'error'
      );
    } finally {
      setSavingProfile(false);
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingPassword(true);
    try {
      await apiFetch('/api/auth/password', {
        method: 'PATCH',
        body: JSON.stringify({ currentPassword, newPassword }),
      });
      setCurrentPassword('');
      setNewPassword('');
      notify('Password updated and other sessions rotated.', 'success');
    } catch (err) {
      notify(
        err instanceof ApiClientError ? err.message : 'Could not change password',
        'error'
      );
    } finally {
      setSavingPassword(false);
    }
  };

  const handleUpdateUserRole = async (targetId: string, role: UserRole) => {
    try {
      await apiFetch(`/api/admin/users/${targetId}`, {
        method: 'PATCH',
        body: JSON.stringify({ role }),
      });
      notify('User role updated and recorded in audit log.', 'success');
      const res = await apiFetch<{ users: AdminUserRow[] }>('/api/admin/users');
      setAdminUsers(res.users);
    } catch (err) {
      notify(
        err instanceof ApiClientError ? err.message : 'Failed to update role',
        'error'
      );
    }
  };

  const handleSaveRewardConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch('/api/admin/rewards/config', {
        method: 'PATCH',
        body: JSON.stringify({
          pointsPerVerifiedReport: Number(pointsPerReport),
          duplicateConfirmPoints: 0,
          dailyReportLimit: Number(dailyLimit),
          lowReliabilityThreshold: 50,
          lowReliabilityDailyCap: 1,
          spamPenaltyPoints: 20,
          voucherTtlMinutes: 30,
          campusTimezone: 'Asia/Kolkata',
        }),
      });
      notify('CampusCredits configuration saved.', 'success');
      await refreshUser();
    } catch (err) {
      notify(
        err instanceof ApiClientError ? err.message : 'Could not save reward config',
        'error'
      );
    }
  };

  return (
    <div className="max-w-4xl space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-xl font-bold text-slate-900">
            Account Profile & Settings
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            {user.email} · {user.role.replace('_', ' ')} · Reliability{' '}
            <span className="font-mono">{user.reliabilityScore}/100</span>
          </p>
        </div>
        <PWAInstallButton />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <form
          onSubmit={handleSaveProfile}
          className="rounded-xl border border-slate-200 bg-white p-5 space-y-4"
        >
          <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
            <User className="w-4 h-4 text-teal-700" />
            <span>Personal Information</span>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Full Name
            </label>
            <input
              type="text"
              required
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              className="w-full min-h-[44px] rounded-lg border border-slate-300 px-3 text-sm"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Phone Number
            </label>
            <input
              type="text"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="+91 ..."
              className="w-full min-h-[44px] rounded-lg border border-slate-300 px-3 text-sm"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Department
            </label>
            <select
              value={departmentId}
              onChange={(e) => setDepartmentId(e.target.value)}
              className="w-full min-h-[44px] rounded-lg border border-slate-300 px-3 text-sm bg-white"
            >
              <option value="">Unassigned</option>
              {departments.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
            </select>
          </div>

          <label className="flex items-center gap-2.5 text-xs text-slate-700 cursor-pointer">
            <input
              type="checkbox"
              checked={leaderboardOptIn}
              onChange={(e) => setLeaderboardOptIn(e.target.checked)}
              className="h-4 w-4 rounded border-slate-300 text-teal-700"
            />
            <span>Show my first name & initials on the CampusCredits leaderboard</span>
          </label>

          <button
            type="submit"
            disabled={savingProfile}
            className="min-h-[44px] rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800"
          >
            {savingProfile ? 'Saving...' : 'Save Profile Changes'}
          </button>
        </form>

        <form
          onSubmit={handleChangePassword}
          className="rounded-xl border border-slate-200 bg-white p-5 space-y-4 h-fit"
        >
          <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
            <KeyRound className="w-4 h-4 text-teal-700" />
            <span>Security & Password</span>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Current Password
            </label>
            <input
              type="password"
              required
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
              className="w-full min-h-[44px] rounded-lg border border-slate-300 px-3 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              New Password (min 8 chars)
            </label>
            <input
              type="password"
              required
              minLength={8}
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              className="w-full min-h-[44px] rounded-lg border border-slate-300 px-3 text-sm"
            />
          </div>
          <button
            type="submit"
            disabled={savingPassword}
            className="min-h-[44px] rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50"
          >
            {savingPassword ? 'Updating...' : 'Update Password'}
          </button>
        </form>
      </div>

      {user.role === 'administrator' && (
        <div className="space-y-5">
          <form
            onSubmit={handleSaveRewardConfig}
            className="rounded-xl border border-slate-200 bg-white p-5 space-y-4"
          >
            <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
              <Sliders className="w-4 h-4 text-teal-700" />
              <span>Admin CampusCredits Economy Controls</span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Points Per Verified Report
                </label>
                <input
                  type="number"
                  min={1}
                  max={100}
                  value={pointsPerReport}
                  onChange={(e) => setPointsPerReport(Number(e.target.value))}
                  className="w-full min-h-[44px] rounded-lg border border-slate-300 px-3 text-sm font-mono"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Daily Report Limit Per Student
                </label>
                <input
                  type="number"
                  min={1}
                  max={10}
                  value={dailyLimit}
                  onChange={(e) => setDailyLimit(Number(e.target.value))}
                  className="w-full min-h-[44px] rounded-lg border border-slate-300 px-3 text-sm font-mono"
                />
              </div>
            </div>
            <button
              type="submit"
              className="min-h-[44px] rounded-lg bg-teal-700 px-4 py-2 text-xs font-semibold text-white hover:bg-teal-800"
            >
              Update Reward Parameters
            </button>
          </form>

          <div className="rounded-xl border border-slate-200 bg-white p-4 sm:p-5">
            <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 mb-3">
              <Shield className="w-4 h-4 text-teal-700" />
              <span>Campus User Role Directory</span>
            </div>

            {/* Mobile Cards */}
            <div className="md:hidden divide-y divide-slate-100">
              {adminUsers.map((u) => (
                <div key={u.id} className="py-3 space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-xs font-medium text-slate-900 truncate">
                        {u.fullName}
                      </div>
                      <div className="text-[11px] text-slate-500 truncate">{u.email}</div>
                    </div>
                    <div className="text-right text-[11px] font-mono shrink-0">
                      <div>{u.pointsBalance} pts</div>
                      <div className="text-slate-500">{u.reliabilityScore}/100</div>
                    </div>
                  </div>
                  <select
                    value={u.role}
                    onChange={(e) =>
                      handleUpdateUserRole(u.id, e.target.value as UserRole)
                    }
                    className="w-full min-h-[40px] rounded-lg border border-slate-200 bg-white px-2.5 text-xs"
                  >
                    <option value="student">Student</option>
                    <option value="maintenance_staff">Maintenance Staff</option>
                    <option value="department_manager">Department Manager</option>
                    <option value="administrator">Administrator</option>
                  </select>
                </div>
              ))}
            </div>

            {/* Desktop Table */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-200 text-slate-500">
                  <tr>
                    <th className="py-2 pr-4">User</th>
                    <th className="py-2 pr-4">Role</th>
                    <th className="py-2 pr-4 text-right">Reliability</th>
                    <th className="py-2 text-right">Credits</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {adminUsers.map((u) => (
                    <tr key={u.id}>
                      <td className="py-2.5 pr-4">
                        <div className="font-medium text-slate-900">{u.fullName}</div>
                        <div className="text-[11px] text-slate-500">{u.email}</div>
                      </td>
                      <td className="py-2.5 pr-4">
                        <select
                          value={u.role}
                          onChange={(e) =>
                            handleUpdateUserRole(u.id, e.target.value as UserRole)
                          }
                          className="min-h-[36px] rounded border border-slate-200 bg-white px-2 text-xs"
                        >
                          <option value="student">Student</option>
                          <option value="maintenance_staff">Maintenance Staff</option>
                          <option value="department_manager">Department Manager</option>
                          <option value="administrator">Administrator</option>
                        </select>
                      </td>
                      <td className="py-2.5 pr-4 text-right font-mono tabular-nums">
                        {u.reliabilityScore}/100
                      </td>
                      <td className="py-2.5 text-right font-mono tabular-nums font-semibold">
                        {u.pointsBalance}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
