'use client';

import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { adminService } from '@/services/adminService';
import { authService } from '@/services/authService';
import type { Profile } from '@/types';

export default function AdminAdministratorsPage() {
  const { t, i18n } = useTranslation('admin');
  const [administrators, setAdministrators] = useState<Profile[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [currentUserId, setCurrentUserId] = useState<string | null>(null);
  const [pendingDelete, setPendingDelete] = useState<Profile | null>(null);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    Promise.all([adminService.getProfilesByRole('admin'), authService.getSession()]).then(([adminResult, sessionResult]) => {
      setAdministrators(adminResult.data ?? []);
      setCurrentUserId(sessionResult.data?.user?.id ?? null);
      setLoadError(Boolean(adminResult.error));
      setLoading(false);
    });
  }, []);

  const deleteAdministrator = async () => {
    if (!pendingDelete) return;
    setDeleting(true);
    setActionError(null);
    const result = await adminService.deleteUser(pendingDelete.id);
    if (result.error) {
      const knownErrors = new Set([
        'cannot_delete_self',
        'cannot_delete_last_admin',
        'user_has_protected_records',
        'user_not_found',
      ]);
      setActionError(knownErrors.has(result.error)
        ? t(`admin.users.errors.${result.error}`)
        : t('admin.users.errors.user_delete_failed'));
    } else {
      setAdministrators((current) => current.filter((administrator) => administrator.id !== pendingDelete.id));
    }
    setDeleting(false);
    setPendingDelete(null);
  };

  return (
    <div>
      <div className="mb-8">
        <p className="text-xs font-bold uppercase tracking-[0.2em] text-red-700">
          {t('admin.administrators.securityLabel')}
        </p>
        <h1 className="mt-2 text-xl font-bold text-zinc-900">
          {t('admin.administrators.title')}
        </h1>
        <p className="mt-1 max-w-2xl text-sm text-zinc-500">
          {t('admin.administrators.subtitle')}
        </p>
      </div>

      {actionError && (
        <div className="mb-4 border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          {actionError}
        </div>
      )}

      {loadError ? (
        <div className="border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          {t('admin.errors.loadFailed')}
        </div>
      ) : loading ? (
        <div className="border border-zinc-200 bg-white py-16 text-center text-sm text-zinc-400">—</div>
      ) : administrators.length === 0 ? (
        <div className="border border-dashed border-zinc-300 bg-white py-16 text-center text-sm text-zinc-500">
          {t('admin.administrators.empty')}
        </div>
      ) : (
        <div className="overflow-x-auto border border-zinc-200 bg-white">
          <table className="min-w-full divide-y divide-zinc-100 text-sm">
            <thead className="bg-zinc-50">
              <tr>
                {['name', 'email', 'city', 'status', 'created', 'actions'].map((column) => (
                  <th key={column} className="px-4 py-3 text-left text-xs font-medium uppercase tracking-wide text-zinc-500">
                    {column === 'actions'
                      ? t('admin.users.actions')
                      : t(`admin.administrators.${column}`)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-100">
              {administrators.map((administrator) => (
                <tr key={administrator.id} className="hover:bg-zinc-50">
                  <td className="whitespace-nowrap px-4 py-3 font-semibold text-zinc-900">
                    {administrator.full_name || '—'}
                  </td>
                  <td className="whitespace-nowrap px-4 py-3 text-zinc-600">{administrator.email}</td>
                  <td className="whitespace-nowrap px-4 py-3 text-zinc-600">{administrator.city ?? '—'}</td>
                  <td className="whitespace-nowrap px-4 py-3">
                    <span className={`inline-flex px-2 py-1 text-xs font-semibold ${administrator.is_banned ? 'bg-red-50 text-red-700' : 'bg-emerald-50 text-emerald-700'}`}>
                      {administrator.is_banned
                        ? t('admin.administrators.banned')
                        : t('admin.administrators.active')}
                    </span>
                  </td>
                  <td className="whitespace-nowrap px-4 py-3 text-zinc-600">
                    {new Intl.DateTimeFormat(i18n.language, { dateStyle: 'medium' }).format(new Date(administrator.created_at))}
                  </td>
                  <td className="whitespace-nowrap px-4 py-3">
                    {administrator.id !== currentUserId ? (
                      <button
                        type="button"
                        onClick={() => setPendingDelete(administrator)}
                        className="text-xs font-bold text-red-800 hover:underline"
                      >
                        {t('admin.users.delete')}
                      </button>
                    ) : (
                      <span className="text-xs text-zinc-400">—</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <div className="mt-5 border-l-4 border-zinc-900 bg-zinc-100 px-4 py-3 text-sm leading-6 text-zinc-700">
        {t('admin.administrators.restrictedRoleNote')}
      </div>

      {pendingDelete && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 px-4">
          <div className="w-full max-w-sm bg-white p-6 shadow-xl">
            <p className="text-sm font-semibold text-zinc-900">{pendingDelete.full_name || pendingDelete.email}</p>
            <p className="mt-2 text-sm leading-6 text-zinc-700">{t('admin.users.confirmDelete')}</p>
            <div className="mt-6 flex justify-end gap-3">
              <button
                type="button"
                onClick={() => setPendingDelete(null)}
                disabled={deleting}
                className="border border-zinc-300 px-4 py-2 text-sm font-medium text-zinc-700 hover:bg-zinc-50 disabled:opacity-50"
              >
                {t('common.cancel', { ns: 'common' })}
              </button>
              <button
                type="button"
                onClick={deleteAdministrator}
                disabled={deleting}
                className="bg-red-700 px-4 py-2 text-sm font-bold text-white hover:bg-red-800 disabled:opacity-50"
              >
                {deleting ? '…' : t('admin.users.delete')}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
