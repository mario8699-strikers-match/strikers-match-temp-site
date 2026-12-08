'use client';

import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { adminService } from '@/services/adminService';
import type { Profile } from '@/types';

export default function AdminAdministratorsPage() {
  const { t, i18n } = useTranslation('admin');
  const [administrators, setAdministrators] = useState<Profile[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);

  useEffect(() => {
    adminService.getProfilesByRole('admin').then(({ data, error: loadError }) => {
      setAdministrators(data ?? []);
      setError(Boolean(loadError));
      setLoading(false);
    });
  }, []);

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

      {error ? (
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
                {['name', 'email', 'city', 'status', 'created'].map((column) => (
                  <th key={column} className="px-4 py-3 text-left text-xs font-medium uppercase tracking-wide text-zinc-500">
                    {t(`admin.administrators.${column}`)}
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
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <div className="mt-5 border-l-4 border-zinc-900 bg-zinc-100 px-4 py-3 text-sm leading-6 text-zinc-700">
        {t('admin.administrators.restrictedRoleNote')}
      </div>
    </div>
  );
}
