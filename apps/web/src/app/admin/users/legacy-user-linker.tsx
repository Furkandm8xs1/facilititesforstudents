'use client';

import { useActionState } from 'react';

import type { AdminUser } from '@/lib/api';

import { linkLegacyUserAction, type UserRolesActionState } from './actions';
import { roleOptions } from './role-options';

const initialState: UserRolesActionState = { status: 'idle', message: '' };
const currentYear = new Date().getFullYear();

export function LegacyUserLinker({
  user,
  rowNumber,
}: {
  user: AdminUser;
  rowNumber: number;
}) {
  const [state, formAction, pending] = useActionState(
    linkLegacyUserAction,
    initialState,
  );

  return (
    <details className="user-table-row">
      <summary className="user-table-summary">
        <span className="user-row-number">
          {String(rowNumber).padStart(2, '0')}
        </span>
        <span className="user-row-name">
          <strong>
            {user.firstName} {user.lastName}
          </strong>
        </span>
        <span className="user-row-contact">
          <strong>{user.phoneE164}</strong>
          {user.email ? <small>{user.email}</small> : null}
        </span>
        <span className="user-status user-status-LEGACY_UNLINKED">
          Zitadel bağlı değil
        </span>
        <span className="user-row-role-count">—</span>
        <span className="user-row-action">
          <span className="row-action-open">Hesap bağla</span>
          <span className="row-action-close">Kapat</span>
        </span>
      </summary>

      <form className="user-row-role-form" action={formAction}>
        <input
          type="hidden"
          name="profileId"
          value={user.profileId ?? user.id}
        />
        <div className="form-grid">
          <label>
            <span>Talebe kodu (1-170)</span>
            <input
              name="studentCode"
              type="number"
              inputMode="numeric"
              min={1}
              max={170}
              step={1}
              defaultValue={user.studentCode ?? ''}
              placeholder="26"
              required
            />
            <small>{state.errors?.studentCode}</small>
          </label>
          <label>
            <span>Giriş yılı</span>
            <input
              name="entryYear"
              type="number"
              inputMode="numeric"
              min={2000}
              max={2100}
              step={1}
              defaultValue={user.entryYear ?? currentYear}
              required
            />
            <small>{state.errors?.entryYear}</small>
          </label>
        </div>

        <div className="form-grid">
          <label>
            <span>E-posta (Opsiyonel)</span>
            <input
              name="email"
              type="email"
              maxLength={254}
              defaultValue={user.email ?? ''}
              placeholder="ornek@alan.com (isteğe bağlı)"
              autoComplete="off"
            />
            <small>{state.errors?.email}</small>
          </label>
          <label>
            <span>Geçici parola</span>
            <input
              name="temporaryPassword"
              type="password"
              minLength={10}
              maxLength={128}
              autoComplete="new-password"
              placeholder="Örn. Gecici1234!"
              required
            />
            <small>
              {state.errors?.temporaryPassword ??
                'En az 10 karakter; büyük/küçük harf, rakam ve sembol.'}
            </small>
          </label>
        </div>

        <div className="user-role-grid">
          {roleOptions.map((role) => (
            <label className="role-option user-role-option" key={role.value}>
              <input type="checkbox" name="roles" value={role.value} />
              <span>
                <strong>{role.label}</strong>
                <small>{role.description}</small>
              </span>
            </label>
          ))}
        </div>

        <footer className="user-role-footer">
          <p
            className={`form-message form-message-${state.status}`}
            aria-live="polite"
          >
            {state.message}
          </p>
          <button className="primary-action" disabled={pending}>
            {pending ? 'Bağlanıyor…' : 'Zitadel hesabı oluştur ve bağla'}
          </button>
        </footer>
      </form>
    </details>
  );
}
