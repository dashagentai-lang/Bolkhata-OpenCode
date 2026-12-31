export const DB_NAME = 'bol-khata-oc';
export const DB_VERSION = 1;
export const APP_ID = 'bol-khata-oc';
export const STORES = Object.freeze(['customers', 'txns', 'meta']);

const memory = {
  customers: new Map(),
  txns: new Map(),
  meta: new Map()
};

let dbPromise = null;

function useMemory() {
  return typeof globalThis.indexedDB === 'undefined' || globalThis.indexedDB === null;
}

export function __resetMemory() {
  memory.customers.clear();
  memory.txns.clear();
  memory.meta.clear();
  return true;
}

export const resetForTests = __resetMemory;

function requestToPromise(request) {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

function transactionDone(tx) {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error || new Error('Transaction aborted'));
  });
}

export function getDb() {
  if (useMemory()) return Promise.resolve(null);
  if (dbPromise) return dbPromise;

  dbPromise = new Promise((resolve, reject) => {
    const request = globalThis.indexedDB.open(DB_NAME, DB_VERSION);

    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains('customers')) {
        db.createObjectStore('customers', { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains('txns')) {
        const txns = db.createObjectStore('txns', { keyPath: 'id' });
        if (!txns.indexNames.contains('customerId')) {
          txns.createIndex('customerId', 'customerId', { unique: false });
        }
      }
      if (!db.objectStoreNames.contains('meta')) {
        db.createObjectStore('meta', { keyPath: 'key' });
      }
    };

    request.onsuccess = () => resolve(request.result);
    request.onerror = () => {
      dbPromise = null;
      reject(request.error);
    };
    request.onblocked = () => {
      dbPromise = null;
      reject(new Error('IndexedDB open blocked'));
    };
  });

  return dbPromise;
}

export async function loadLedger() {
  if (useMemory()) {
    return {
      customers: Array.from(memory.customers.values()),
      txns: Array.from(memory.txns.values())
    };
  }

  const db = await getDb();
  const tx = db.transaction(['customers', 'txns'], 'readonly');
  const customersRequest = tx.objectStore('customers').getAll();
  const txnsRequest = tx.objectStore('txns').getAll();
  const [customers, txns] = await Promise.all([
    requestToPromise(customersRequest),
    requestToPromise(txnsRequest)
  ]);
  return { customers, txns };
}

export async function putCustomer(customer) {
  if (!customer || typeof customer !== 'object' || !customer.id) {
    throw new Error('Invalid customer');
  }
  if (useMemory()) {
    memory.customers.set(customer.id, customer);
    return customer;
  }

  const db = await getDb();
  const tx = db.transaction('customers', 'readwrite');
  tx.objectStore('customers').put(customer);
  await transactionDone(tx);
  return customer;
}

export async function putTxn(txn) {
  if (!txn || typeof txn !== 'object' || !txn.id) {
    throw new Error('Invalid transaction');
  }
  if (useMemory()) {
    memory.txns.set(txn.id, txn);
    return txn;
  }

  const db = await getDb();
  const tx = db.transaction('txns', 'readwrite');
  tx.objectStore('txns').put(txn);
  await transactionDone(tx);
  return txn;
}

export async function deleteTxn(id) {
  if (useMemory()) {
    return memory.txns.delete(id);
  }

  const db = await getDb();
  const tx = db.transaction('txns', 'readwrite');
  tx.objectStore('txns').delete(id);
  await transactionDone(tx);
  return true;
}

export async function clearAll() {
  if (useMemory()) {
    memory.customers.clear();
    memory.txns.clear();
    memory.meta.clear();
    return true;
  }

  const db = await getDb();
  const tx = db.transaction(STORES, 'readwrite');
  for (const name of STORES) tx.objectStore(name).clear();
  await transactionDone(tx);
  return true;
}

export async function exportLedger() {
  const { customers, txns } = await loadLedger();
  return {
    app: APP_ID,
    version: 1,
    exportedAt: new Date().toISOString(),
    customers,
    txns
  };
}

function validateLedgerData(data) {
  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    throw new Error('Invalid backup: expected an object');
  }
  if (!Array.isArray(data.customers) || !Array.isArray(data.txns)) {
    throw new Error('Invalid backup: customers and txns must be arrays');
  }

  for (const customer of data.customers) {
    if (!customer || typeof customer !== 'object') {
      throw new Error('Invalid backup: customer must be an object');
    }
    if (typeof customer.id !== 'string' || !customer.id.trim()) {
      throw new Error('Invalid backup: customer.id is required');
    }
    if (typeof customer.name !== 'string' || !customer.name.trim()) {
      throw new Error('Invalid backup: customer.name is required');
    }
  }

  for (const txn of data.txns) {
    if (!txn || typeof txn !== 'object') {
      throw new Error('Invalid backup: transaction must be an object');
    }
    if (typeof txn.id !== 'string' || !txn.id.trim()) {
      throw new Error('Invalid backup: txn.id is required');
    }
    if (typeof txn.customerId !== 'string' || !txn.customerId.trim()) {
      throw new Error('Invalid backup: txn.customerId is required');
    }
    if (txn.kind !== 'credit' && txn.kind !== 'payment') {
      throw new Error('Invalid backup: txn.kind must be credit or payment');
    }
    if (!Number.isFinite(Number(txn.amount)) || Number(txn.amount) <= 0) {
      throw new Error('Invalid backup: txn.amount must be positive');
    }
  }
}

export async function importLedger(data) {
  validateLedgerData(data);
  const customers = data.customers;
  const txns = data.txns;
  const counts = { customers: customers.length, txns: txns.length };

  if (useMemory()) {
    memory.customers.clear();
    memory.txns.clear();
    memory.meta.clear();
    for (const customer of customers) memory.customers.set(customer.id, customer);
    for (const txn of txns) memory.txns.set(txn.id, txn);
    return counts;
  }

  const db = await getDb();
  await new Promise((resolve, reject) => {
    const tx = db.transaction(STORES, 'readwrite');
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error || new Error('Import aborted'));

    for (const name of STORES) tx.objectStore(name).clear();
    const customerStore = tx.objectStore('customers');
    const txnStore = tx.objectStore('txns');
    for (const customer of customers) customerStore.put(customer);
    for (const txn of txns) txnStore.put(txn);
  });

  return counts;
}
