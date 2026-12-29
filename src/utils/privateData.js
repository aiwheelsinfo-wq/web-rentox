// Include old persistent data when upgrading from earlier releases.
export function clearPrivateData(storage = sessionStorage) {
  for (const key of Object.keys(storage)) {
    if (/^(search_|rentox_agent_|rentox_cust_)/.test(key) ||
        ['cust_phone_number', 'user_role', 'agent_commission', 'user_phone',
         'rentox_jwt_token', 'rentox_reg_token'].includes(key)) {
      storage.removeItem(key);
    }
  }
}

// Cookies are shared by tabs. Invalidate old account views when another tab signs in or out.
let version;
export function signalAccountChange() {
  version = String(Date.now());
  localStorage.setItem('rentox_account_change', version);
}

export function watchAccountChanges() {
  clearPrivateData(localStorage);
  version = localStorage.getItem('rentox_account_change');
  const sync = () => {
    if (localStorage.getItem('rentox_account_change') !== version) {
      clearPrivateData();
      window.location.replace('/');
    }
  };
  window.addEventListener('storage', sync);
  window.addEventListener('pageshow', sync);
}
