'use client';

import { useActionState, useEffect, useRef, useState } from 'react';

import { createUserAction, type CreateUserFormState } from './actions';
import { CountryPhoneInput } from './country-phone-input';
import { roleOptions } from '../role-options';

const initialCreateUserState: CreateUserFormState = {
  status: 'idle',
  message: '',
};

const currentYear = new Date().getFullYear();

function formatPreviewStudentId(yearText: string, codeText: string): string {
  const year = Number.parseInt(yearText, 10);
  const code = Number.parseInt(codeText, 10);
  if (
    !Number.isSafeInteger(year) ||
    year < 2000 ||
    year > 2100 ||
    !Number.isSafeInteger(code) ||
    code < 1 ||
    code > 170
  ) {
    return '';
  }
  return `${String(year % 100).padStart(2, '0')}${String(code).padStart(2, '0')}`;
}

export function CreateUserForm() {
  const [state, formAction, pending] = useActionState(
    createUserAction,
    initialCreateUserState,
  );
  const formRef = useRef<HTMLFormElement>(null);
  const [studentCode, setStudentCode] = useState('');
  const [entryYear, setEntryYear] = useState(String(currentYear));
  const previewStudentId = formatPreviewStudentId(entryYear, studentCode);

  useEffect(() => {
    if (state.status === 'success') {
      formRef.current?.reset();
    }
  }, [state.status, state.message]);

  return (
    <form
      className="admin-form"
      action={formAction}
      ref={formRef}
      onReset={() => {
        setStudentCode('');
        setEntryYear(String(currentYear));
      }}
    >
      <div className="form-grid">
        <label>
          <span>Ad</span>
          <input name="firstName" maxLength={80} autoComplete="off" required />
          <small>{state.errors?.firstName}</small>
        </label>
        <label>
          <span>Soyad</span>
          <input name="lastName" maxLength={80} autoComplete="off" required />
          <small>{state.errors?.lastName}</small>
        </label>
      </div>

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
            placeholder="26"
            value={studentCode}
            onChange={(event) => setStudentCode(event.target.value)}
            required
          />
          <small>
            {state.errors?.studentCode ??
              (previewStudentId
                ? `Oluşacak benzersiz student_id: ${previewStudentId}`
                : 'Aktif talebeler arasında tekil olmalı (1-170).')}
          </small>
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
            value={entryYear}
            onChange={(event) => setEntryYear(event.target.value)}
            required
          />
          <small>
            {state.errors?.entryYear ??
              'Yıl + kod ile kalıcı student_id üretilir.'}
          </small>
        </label>
      </div>

      <CountryPhoneInput error={state.errors?.phoneE164} />

      <label>
        <span>E-posta (Opsiyonel)</span>
        <input
          name="email"
          type="email"
          maxLength={254}
          placeholder="ornek@alan.com (isteğe bağlı)"
          autoComplete="off"
        />
        <small>
          {state.errors?.email ??
            'Boş bırakılabilir; giriş uluslararası telefon numarasıyla yapılır.'}
        </small>
      </label>

      <label>
        <span>Geçici parola</span>
        <input
          name="temporaryPassword"
          type="password"
          minLength={10}
          maxLength={128}
          autoComplete="new-password"
          required
        />
        <small>
          {state.errors?.temporaryPassword ??
            'En az 10 karakter; büyük harf, küçük harf, rakam ve sembol içermelidir. Kullanıcı ilk girişte bu parolayı değiştirecek.'}
        </small>
      </label>

      <fieldset>
        <legend>Roller</legend>
        <div className="base-role">
          <strong>Portal kullanıcısı</strong>
          <span>Her hesaba otomatik atanır.</span>
        </div>
        <div className="role-grid">
          {roleOptions.map((role) => (
            <label className="role-option" key={role.value}>
              <input type="checkbox" name="roles" value={role.value} />
              <span>
                <strong>{role.label}</strong>
                <small>{role.description}</small>
              </span>
            </label>
          ))}
        </div>
        {state.errors?.roles ? (
          <small className="field-error">{state.errors.roles}</small>
        ) : null}
      </fieldset>

      <div className="form-footer">
        <p
          className={`form-message form-message-${state.status}`}
          aria-live="polite"
        >
          {state.message}
        </p>
        <button className="primary-action form-submit" disabled={pending}>
          {pending ? 'Kullanıcı oluşturuluyor…' : 'Kullanıcı oluştur'}
        </button>
      </div>
    </form>
  );
}
