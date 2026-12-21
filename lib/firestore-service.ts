import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  increment,
  limit,
  onSnapshot,
  orderBy,
  query,
  runTransaction,
  setDoc,
  updateDoc,
  writeBatch,
  type Unsubscribe,
} from 'firebase/firestore';
import { getFirestoreDb } from './firebase';
import type {
  Account,
  AccountType,
  Budget,
  BudgetWithUsage,
  Category,
  CategoryBreakdownPoint,
  DailySeriesPoint,
  DashboardPayload,
  Goal,
  Transaction,
  TransactionType,
} from './types';

function userCol(uid: string, name: string) {
  return collection(getFirestoreDb(), 'users', uid, name);
}

function userDoc(uid: string, name: string, id: string) {
  return doc(getFirestoreDb(), 'users', uid, name, id);
}

function makeId(prefix: string): string {
  const rand =
    typeof crypto !== 'undefined' && crypto.randomUUID
      ? crypto.randomUUID().slice(0, 10)
      : Math.random().toString(36).slice(2, 12);
  return `${prefix}_${rand}`;
}

export async function ensureUserSeeded(uid: string): Promise<void> {
  const catSnap = await getDocs(query(userCol(uid, 'categories'), limit(1)));
  if (!catSnap.empty) return;

  const db = getFirestoreDb();
  const batch = writeBatch(db);
  const nowIso = new Date().toISOString();

  const defaultCategories: Category[] = [
    { id: 'cat_food', name: 'Makan & Kopi', type: 'expense', icon: 'utensils', color: '#f97316' },
    { id: 'cat_transport', name: 'Transportasi', type: 'expense', icon: 'car', color: '#06b6d4' },
    { id: 'cat_bills', name: 'Tagihan & Listrik', type: 'expense', icon: 'zap', color: '#eab308' },
    { id: 'cat_shop', name: 'Belanja', type: 'expense', icon: 'shopping-bag', color: '#ec4899' },
    { id: 'cat_fun', name: 'Hiburan', type: 'expense', icon: 'sparkles', color: '#8b5cf6' },
    { id: 'cat_health', name: 'Kesehatan', type: 'expense', icon: 'heart', color: '#ef4444' },
    { id: 'cat_salary', name: 'Gaji Bulanan', type: 'income', icon: 'briefcase', color: '#10b981' },
    { id: 'cat_freelance', name: 'Freelance', type: 'income', icon: 'laptop', color: '#3b82f6' },
  ];

  for (const cat of defaultCategories) {
    batch.set(userDoc(uid, 'categories', cat.id), cat);
  }

  const accSnap = await getDocs(query(userCol(uid, 'accounts'), limit(1)));
  if (accSnap.empty) {
    const starterAccounts: Account[] = [
      { id: 'acc_bca', name: 'Rekening Utama', type: 'bank', balance: 0, accent: '#0ea5e9', createdAt: nowIso },
      { id: 'acc_ewallet', name: 'E-Wallet / QRIS', type: 'ewallet', balance: 0, accent: '#10b981', createdAt: nowIso },
      { id: 'acc_cash', name: 'Dompet Tunai', type: 'cash', balance: 0, accent: '#f59e0b', createdAt: nowIso },
    ];
    for (const acc of starterAccounts) {
      batch.set(userDoc(uid, 'accounts', acc.id), acc);
    }
  }

  await batch.commit();
}

export interface RawFinanceState {
  accounts: Account[];
  categories: Category[];
  transactions: Transaction[];
  budgets: Budget[];
  goals: Goal[];
}

export function subscribeUserFinanceData(
  uid: string,
  onUpdate: (partial: Partial<RawFinanceState>) => void,
  onError: (err: Error) => void
): Unsubscribe {
  const unsubs: Unsubscribe[] = [];

  unsubs.push(
    onSnapshot(
      query(userCol(uid, 'accounts'), orderBy('createdAt', 'asc')),
      (snap) => {
        const accounts = snap.docs.map((d) => ({ ...(d.data() as Account), id: d.id }));
        onUpdate({ accounts });
      },
      (err) => onError(err)
    )
  );

  unsubs.push(
    onSnapshot(
      query(userCol(uid, 'categories'), orderBy('name', 'asc')),
      (snap) => {
        const categories = snap.docs.map((d) => ({ ...(d.data() as Category), id: d.id }));
        onUpdate({ categories });
      },
      (err) => onError(err)
    )
  );

  unsubs.push(
    onSnapshot(
      query(userCol(uid, 'transactions'), orderBy('date', 'desc')),
      (snap) => {
        const transactions = snap.docs
          .map((d) => ({ ...(d.data() as Transaction), id: d.id }))
          .sort((a, b) => {
            const byDate = b.date.localeCompare(a.date);
            return byDate !== 0 ? byDate : b.createdAt.localeCompare(a.createdAt);
          });
        onUpdate({ transactions });
      },
      (err) => onError(err)
    )
  );

  unsubs.push(
    onSnapshot(
      userCol(uid, 'budgets'),
      (snap) => {
        const budgets = snap.docs.map((d) => ({ ...(d.data() as Budget), id: d.id }));
        onUpdate({ budgets });
      },
      (err) => onError(err)
    )
  );

  unsubs.push(
    onSnapshot(
      query(userCol(uid, 'goals'), orderBy('createdAt', 'asc')),
      (snap) => {
        const goals = snap.docs.map((d) => ({ ...(d.data() as Goal), id: d.id }));
        onUpdate({ goals });
      },
      (err) => onError(err)
    )
  );

  return () => {
    for (const unsub of unsubs) unsub();
  };
}

export function buildDashboardPayload(
  month: string,
  state: RawFinanceState
): DashboardPayload {
  const monthTransactions = state.transactions.filter(
    (tx) => tx.date.slice(0, 7) === month
  );

  const totalBalance = state.accounts.reduce(
    (sum, acc) => sum + Number(acc.balance || 0),
    0
  );

  let monthIncome = 0;
  let monthExpense = 0;
  const spentByCategory = new Map<string, number>();
  const dailyMap = new Map<string, { income: number; expense: number }>();

  for (const tx of monthTransactions) {
    if (tx.type === 'income') {
      monthIncome += tx.amount;
      const day = dailyMap.get(tx.date) ?? { income: 0, expense: 0 };
      day.income += tx.amount;
      dailyMap.set(tx.date, day);
    } else if (tx.type === 'expense') {
      monthExpense += tx.amount;
      if (tx.categoryId) {
        spentByCategory.set(
          tx.categoryId,
          (spentByCategory.get(tx.categoryId) ?? 0) + tx.amount
        );
      }
      const day = dailyMap.get(tx.date) ?? { income: 0, expense: 0 };
      day.expense += tx.amount;
      dailyMap.set(tx.date, day);
    }
  }

  const catMap = new Map(state.categories.map((c) => [c.id, c]));

  const budgets: BudgetWithUsage[] = state.budgets
    .filter((b) => b.month === month)
    .map((b) => {
      const cat = catMap.get(b.categoryId);
      return {
        ...b,
        spent: spentByCategory.get(b.categoryId) ?? 0,
        categoryName: cat?.name ?? 'Kategori',
        categoryIcon: cat?.icon ?? 'circle',
        categoryColor: cat?.color ?? '#64748b',
      };
    })
    .sort((a, b) => a.categoryName.localeCompare(b.categoryName));

  const dailySeries: DailySeriesPoint[] = Array.from(dailyMap.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .slice(-10)
    .map(([date, val]) => ({
      date,
      label: date.slice(8, 10),
      income: val.income,
      expense: val.expense,
    }));

  const categoryBreakdown: CategoryBreakdownPoint[] = Array.from(
    spentByCategory.entries()
  )
    .map(([categoryId, total]) => {
      const cat = catMap.get(categoryId);
      return {
        categoryId,
        name: cat?.name ?? 'Lainnya',
        color: cat?.color ?? '#64748b',
        icon: cat?.icon ?? 'circle',
        total,
        share: monthExpense > 0 ? Math.round((total / monthExpense) * 100) : 0,
      };
    })
    .sort((a, b) => b.total - a.total);

  return {
    month,
    totalBalance,
    monthIncome,
    monthExpense,
    accounts: state.accounts,
    categories: state.categories,
    transactions: monthTransactions,
    budgets,
    goals: state.goals,
    dailySeries,
    categoryBreakdown,
  };
}

export async function addCategory(
  uid: string,
  input: { name: string; type: 'expense' | 'income'; icon?: string; color?: string }
): Promise<Category> {
  const id = makeId('cat');
  const payload: Category = {
    id,
    name: input.name.trim(),
    type: input.type,
    icon: input.icon || 'circle',
    color: input.color || (input.type === 'income' ? '#10b981' : '#64748b'),
  };
  await setDoc(userDoc(uid, 'categories', id), payload);
  return payload;
}

export async function addAccount(
  uid: string,
  input: { name: string; type: AccountType; balance: number; accent: string }
): Promise<void> {
  const id = makeId('acc');
  const payload: Account = {
    id,
    name: input.name.trim(),
    type: input.type,
    balance: Math.round(input.balance),
    accent: input.accent,
    createdAt: new Date().toISOString(),
  };
  await setDoc(userDoc(uid, 'accounts', id), payload);
}

export async function updateAccount(
  uid: string,
  accountId: string,
  updates: { name: string; balance: number }
): Promise<void> {
  await updateDoc(userDoc(uid, 'accounts', accountId), {
    name: updates.name.trim(),
    balance: Math.round(updates.balance),
  });
}

export async function removeAccount(uid: string, accountId: string): Promise<void> {
  await deleteDoc(userDoc(uid, 'accounts', accountId));
}

export async function addTransaction(
  uid: string,
  input: {
    type: TransactionType;
    amount: number;
    accountId: string;
    toAccountId?: string | null;
    categoryId?: string | null;
    note?: string;
    date: string;
  }
): Promise<void> {
  const amount = Math.round(input.amount);
  if (amount <= 0) throw new Error('Nominal harus lebih dari 0');
  const toAccountId = input.type === 'transfer' ? input.toAccountId ?? null : null;
  if (input.type === 'transfer' && (!toAccountId || toAccountId === input.accountId)) {
    throw new Error('Akun tujuan transfer harus berbeda dari akun asal');
  }

  const db = getFirestoreDb();
  const id = makeId('tx');
  const txPayload: Transaction = {
    id,
    type: input.type,
    amount,
    accountId: input.accountId,
    toAccountId,
    categoryId: input.type === 'transfer' ? null : input.categoryId ?? null,
    note: (input.note ?? '').trim(),
    date: input.date,
    createdAt: new Date().toISOString(),
  };

  await runTransaction(db, async (trx) => {
    const accRef = userDoc(uid, 'accounts', input.accountId);
    const accSnap = await trx.get(accRef);
    if (!accSnap.exists()) throw new Error('Akun tidak ditemukan');

    let toSnap = null;
    const toRef = toAccountId ? userDoc(uid, 'accounts', toAccountId) : null;
    if (toRef) {
      toSnap = await trx.get(toRef);
      if (!toSnap.exists()) throw new Error('Akun tujuan tidak ditemukan');
    }

    trx.set(userDoc(uid, 'transactions', id), txPayload);

    if (input.type === 'income') {
      trx.update(accRef, { balance: increment(amount) });
    } else if (input.type === 'expense') {
      trx.update(accRef, { balance: increment(-amount) });
    } else if (input.type === 'transfer' && toRef) {
      trx.update(accRef, { balance: increment(-amount) });
      trx.update(toRef, { balance: increment(amount) });
    }
  });
}

export async function removeTransaction(uid: string, tx: Transaction): Promise<void> {
  const db = getFirestoreDb();
  await runTransaction(db, async (trx) => {
    const txRef = userDoc(uid, 'transactions', tx.id);
    const accRef = userDoc(uid, 'accounts', tx.accountId);
    const accSnap = await trx.get(accRef);

    const toRef = tx.toAccountId ? userDoc(uid, 'accounts', tx.toAccountId) : null;
    const toSnap = toRef ? await trx.get(toRef) : null;

    trx.delete(txRef);

    if (accSnap.exists()) {
      if (tx.type === 'income') {
        trx.update(accRef, { balance: increment(-tx.amount) });
      } else if (tx.type === 'expense') {
        trx.update(accRef, { balance: increment(tx.amount) });
      } else if (tx.type === 'transfer') {
        trx.update(accRef, { balance: increment(tx.amount) });
      }
    }

    if (tx.type === 'transfer' && toRef && toSnap?.exists()) {
      trx.update(toRef, { balance: increment(-tx.amount) });
    }
  });
}

export async function addTransactionsBulk(
  uid: string,
  accountId: string,
  items: {
    type: 'expense' | 'income';
    amount: number;
    categoryId: string | null;
    note: string;
    date: string;
  }[]
): Promise<number> {
  const valid = items.filter(
    (item) => Number.isFinite(item.amount) && Math.round(item.amount) > 0
  );
  if (valid.length === 0) return 0;

  const db = getFirestoreDb();
  const batch = writeBatch(db);
  const createdAt = new Date().toISOString();
  let balanceDelta = 0;

  for (const item of valid) {
    const amount = Math.round(item.amount);
    const id = makeId('tx');
    const payload: Transaction = {
      id,
      type: item.type,
      amount,
      accountId,
      toAccountId: null,
      categoryId: item.categoryId ?? null,
      note: item.note.trim().slice(0, 120),
      date: item.date,
      createdAt,
    };
    batch.set(userDoc(uid, 'transactions', id), payload);
    balanceDelta += item.type === 'income' ? amount : -amount;
  }

  if (balanceDelta !== 0) {
    batch.update(userDoc(uid, 'accounts', accountId), {
      balance: increment(balanceDelta),
    });
  }

  await batch.commit();
  return valid.length;
}

export async function saveBudget(
  uid: string,
  categoryId: string,
  limitAmount: number,
  month: string
): Promise<void> {
  const limitVal = Math.round(limitAmount);
  if (limitVal <= 0) throw new Error('Batas anggaran harus lebih dari 0');
  const id = `${month}_${categoryId}`;
  const payload: Budget = {
    id,
    categoryId,
    limitAmount: limitVal,
    month,
  };
  await setDoc(userDoc(uid, 'budgets', id), payload);
}

export async function removeBudget(uid: string, budgetId: string): Promise<void> {
  await deleteDoc(userDoc(uid, 'budgets', budgetId));
}

export async function addGoal(
  uid: string,
  input: {
    name: string;
    targetAmount: number;
    currentAmount?: number;
    deadline?: string | null;
    color: string;
    icon: string;
  }
): Promise<void> {
  const targetAmount = Math.round(input.targetAmount);
  const currentAmount = Math.max(0, Math.round(input.currentAmount ?? 0));
  if (targetAmount <= 0) throw new Error('Target tabungan harus lebih dari 0');

  const id = makeId('goal');
  const payload: Goal = {
    id,
    name: input.name.trim(),
    targetAmount,
    currentAmount,
    deadline: input.deadline || null,
    color: input.color,
    icon: input.icon,
    createdAt: new Date().toISOString(),
  };
  await setDoc(userDoc(uid, 'goals', id), payload);
}

export async function depositGoal(
  uid: string,
  goalId: string,
  deltaAmount: number
): Promise<void> {
  const delta = Math.round(deltaAmount);
  await updateDoc(userDoc(uid, 'goals', goalId), {
    currentAmount: increment(delta),
  });
}

export async function removeGoal(uid: string, goalId: string): Promise<void> {
  await deleteDoc(userDoc(uid, 'goals', goalId));
}
