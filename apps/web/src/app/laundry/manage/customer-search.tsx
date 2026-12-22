'use client';

import { useActionState, useState } from 'react';

import type { LaundryMachine, LaundryOwner, LaundryTariffs } from '@/lib/api';

import {
  searchLaundryCustomersAction,
  type LaundryCustomerSearchState,
} from '../actions';
import { NewLoadForm } from './new-load-form';

const initialState: LaundryCustomerSearchState = {
  status: 'idle',
  message: '',
  customers: [],
};

export function CustomerSearch({
  machines,
  tariffs,
}: {
  machines: LaundryMachine[];
  tariffs: LaundryTariffs;
}) {
  const [state, formAction, pending] = useActionState(
    searchLaundryCustomersAction,
    initialState,
  );
  const [selectedProfileId, setSelectedProfileId] = useState('');
  const selectedCustomer =
    state.customers.find(
      (customer) => customer.userProfileId === selectedProfileId,
    ) ?? (state.customers.length === 1 ? state.customers[0] : undefined);

  return (
    <section aria-labelledby="customer-search-title">
      <div className="laundry-search-heading">
        <div>
          <p className="eyebrow">Yeni yük</p>
          <h2 id="customer-search-title">Öğrenciyi bul</h2>
        </div>
        <form action={formAction} className="search-form">
          <input
            name="query"
            type="search"
            minLength={1}
            maxLength={100}
            placeholder="Talebe kodu (ör. 26), ad, e-posta veya telefon…"
            autoComplete="off"
            required
          />
          <button className="primary-action" disabled={pending}>
            {pending ? 'Aranıyor…' : 'Öğrenci ara'}
          </button>
        </form>
      </div>

      {state.message ? (
        <p
          className={`form-message form-message-${state.status}`}
          aria-live="polite"
        >
          {state.message}
        </p>
      ) : null}

      {state.customers.length > 0 ? (
        <div className="laundry-customer-results">
          {state.customers.map((customer) => (
            <CustomerButton
              customer={customer}
              selected={
                selectedCustomer?.userProfileId === customer.userProfileId
              }
              onSelect={setSelectedProfileId}
              key={customer.userProfileId}
            />
          ))}
        </div>
      ) : null}

      {selectedCustomer ? (
        <NewLoadForm
          customer={selectedCustomer}
          machines={machines}
          tariffs={tariffs}
        />
      ) : null}
    </section>
  );
}

function CustomerButton({
  customer,
  selected,
  onSelect,
}: {
  customer: LaundryOwner;
  selected: boolean;
  onSelect: (userProfileId: string) => void;
}) {
  const codeLabel =
    customer.studentCode != null
      ? customer.studentId
        ? `#${customer.studentCode} (${customer.studentId})`
        : `#${customer.studentCode}`
      : null;
  const details = [codeLabel, customer.phoneE164, customer.email]
    .filter(Boolean)
    .join(' · ');

  return (
    <button
      className={selected ? 'laundry-customer-selected' : ''}
      type="button"
      onClick={() => onSelect(customer.userProfileId)}
    >
      <strong>
        {customer.firstName} {customer.lastName}
      </strong>
      <span>{details}</span>
    </button>
  );
}
