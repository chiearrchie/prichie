'use client';

import Image from 'next/image';
import { useEffect, useMemo, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import {
  ArrowDownLeft,
  ArrowLeftRight,
  ArrowUpRight,
  Banknote,
  ChevronLeft,
  ChevronRight,
  Cloud,
  CreditCard,
  FileSpreadsheet,
  LayoutGrid,
  LogOut,
  Moon,
  Pencil,
  PiggyBank,
  Plus,
  Receipt,
  ScanLine,
  Search,
  Sun,
  Target,
  Trash2,
  Wallet,
} from 'lucide-react';
import { LiquidAuthScreen } from '@/components/auth/LiquidAuthScreen';
import { AmbientBackdrop } from '@/components/glass/AmbientBackdrop';
import { CashflowChart } from '@/components/glass/CashflowChart';
import { CategoryIcon } from '@/components/glass/CategoryIcon';
import { LiquidModal } from '@/components/glass/LiquidModal';
import { ImportStatementModal } from '@/components/modals/ImportStatementModal';
import { ScanReceiptModal } from '@/components/modals/ScanReceiptModal';
import { getFirebaseAuth, signOutUser } from '@/lib/firebase';
import {
  addAccount,
  addCategory,
  addGoal,
  addTransaction,
  buildDashboardPayload,
  depositGoal,
  ensureUserSeeded,
  removeAccount,
  removeBudget,
  removeGoal,
  removeTransaction,
  saveBudget,
  subscribeUserFinanceData,
  updateAccount,
  type RawFinanceState,
} from '@/lib/firestore-service';
import {
  formatCompactIDR,
  formatIDR,
  formatMonthLabel,
  formatShortDate,
  formatShortMonthLabel,
  getCurrentMonthKey,
  getTodayDateKey,
} from '@/lib/format';
import type {
  Account,
  AccountType,
  Transaction,
  TransactionType,
} from '@/lib/types';

type TabKey = 'overview' | 'transactions' | 'budgets' | 'goals';

const EMPTY_FINANCE_STATE: RawFinanceState = {
  accounts: [],
  categories: [],
  transactions: [],
  budgets: [],
  goals: [],
};

function shiftMonth(monthKey: string, delta: number): string {
  const [y, m] = monthKey.split('-').map(Number);
  const date = new Date(y, m - 1 + delta, 1);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
}

export function PriChieApp() {
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);

  const [rawState, setRawState] = useState<RawFinanceState>(EMPTY_FINANCE_STATE);
  const [syncReady, setSyncReady] = useState(false);
  const [month, setMonth] = useState<string>(getCurrentMonthKey());
  const [tab, setTab] = useState<TabKey>('overview');
  const [dark, setDark] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Filters on Transactions tab
  const [txFilter, setTxFilter] = useState<'all' | TransactionType>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');

  // Modal controls
  const [txModalOpen, setTxModalOpen] = useState(false);
  const [importModalOpen, setImportModalOpen] = useState(false);
  const [scanModalOpen, setScanModalOpen] = useState(false);
  const [accountModalOpen, setAccountModalOpen] = useState(false);
  const [editAccountTarget, setEditAccountTarget] = useState<Account | null>(null);
  const [budgetModalOpen, setBudgetModalOpen] = useState(false);
  const [goalModalOpen, setGoalModalOpen] = useState(false);

  // Transaction form
  const [txType, setTxType] = useState<TransactionType>('expense');
  const [txAmount, setTxAmount] = useState('');
  const [txAccountId, setTxAccountId] = useState('');
  const [txToAccountId, setTxToAccountId] = useState('');
  const [txCategoryId, setTxCategoryId] = useState('');
  const [txNote, setTxNote] = useState('');
  const [txDate, setTxDate] = useState(getTodayDateKey());
  const [txCalcOpen, setTxCalcOpen] = useState(false);
  const [txCalcExpr, setTxCalcExpr] = useState('');
  const [txNewCategoryOpen, setTxNewCategoryOpen] = useState(false);
  const [txNewCategoryName, setTxNewCategoryName] = useState('');

  // Account form (add & edit)
  const [accName, setAccName] = useState('');
  const [accType, setAccType] = useState<AccountType>('bank');
  const [accBalance, setAccBalance] = useState('');
  const [accAccent, setAccAccent] = useState('#0ea5e9');
  const [editAccName, setEditAccName] = useState('');
  const [editAccBalance, setEditAccBalance] = useState('');

  // Budget form
  const [bgtCategoryId, setBgtCategoryId] = useState('');
  const [bgtLimit, setBgtLimit] = useState('');

  // Goal form
  const [goalName, setGoalName] = useState('');
  const [goalTarget, setGoalTarget] = useState('');
  const [goalCurrent, setGoalCurrent] = useState('');
  const [goalDeadline, setGoalDeadline] = useState('');
  const [goalColor, setGoalColor] = useState('#0ea5e9');

  // Theme initialization
  useEffect(() => {
    const saved = window.localStorage.getItem('prichie-theme');
    const prefersDark =
      saved === 'dark' ||
      (!saved && window.matchMedia('(prefers-color-scheme: dark)').matches);
    setDark(prefersDark);
    document.documentElement.classList.toggle('dark', prefersDark);
  }, []);

  const toggleTheme = () => {
    const next = !dark;
    setDark(next);
    document.documentElement.classList.toggle('dark', next);
    window.localStorage.setItem('prichie-theme', next ? 'dark' : 'light');
  };

  // Firebase Auth listener
  useEffect(() => {
    const auth = getFirebaseAuth();
    const unsub = onAuthStateChanged(auth, (currentUser) => {
      setUser(currentUser);
      setAuthReady(true);
      if (!currentUser) {
        setRawState(EMPTY_FINANCE_STATE);
        setSyncReady(false);
      }
    });
    return () => unsub();
  }, []);

  // Firestore real-time subscription
  useEffect(() => {
    if (!user) return;
    let active = true;
    let unsub: (() => void) | undefined;

    setSyncReady(false);
    setErrorMsg(null);

    ensureUserSeeded(user.uid)
      .then(() => {
        if (!active) return;
        unsub = subscribeUserFinanceData(
          user.uid,
          (partial) => {
            setRawState((prev) => ({ ...prev, ...partial }));
            setSyncReady(true);
          },
          (err) => {
            const msg = err.message || '';
            if (msg.includes('permission') || msg.includes('PERMISSION_DENIED')) {
              setErrorMsg(
                'Akses Firestore ditolak. Pastikan Cloud Firestore sudah dibuat dan Security Rules untuk users/{userId} sudah di-Publish di Firebase Console.'
              );
            } else {
              setErrorMsg(`Sinkronisasi Firestore gagal: ${msg}`);
            }
          }
        );
      })
      .catch((err) => {
        if (!active) return;
        const msg = err instanceof Error ? err.message : String(err);
        if (msg.includes('permission') || msg.includes('PERMISSION_DENIED')) {
          setErrorMsg(
            'Akses Firestore ditolak. Pastikan Cloud Firestore sudah dibuat dan Security Rules untuk users/{userId} sudah di-Publish di Firebase Console.'
          );
        } else {
          setErrorMsg(`Gagal menyiapkan database Firebase: ${msg}`);
        }
      });

    return () => {
      active = false;
      unsub?.();
    };
  }, [user]);

  const data = useMemo(
    () => buildDashboardPayload(month, rawState),
    [month, rawState]
  );

  // Keep form select defaults synced once accounts/categories load
  useEffect(() => {
    if (!txAccountId && data.accounts[0]) setTxAccountId(data.accounts[0].id);
    if (!txToAccountId && data.accounts[1]) setTxToAccountId(data.accounts[1].id);
    if (!txCategoryId) {
      const def = data.categories.find((c) => c.type === 'expense');
      if (def) setTxCategoryId(def.id);
    }
    if (!bgtCategoryId) {
      const def = data.categories.find((c) => c.type === 'expense');
      if (def) setBgtCategoryId(def.id);
    }
  }, [data.accounts, data.categories, txAccountId, txToAccountId, txCategoryId, bgtCategoryId]);

  const accountMap = useMemo(
    () => new Map(data.accounts.map((a) => [a.id, a])),
    [data.accounts]
  );

  const categoryMap = useMemo(
    () => new Map(data.categories.map((c) => [c.id, c])),
    [data.categories]
  );

  const filteredTransactions = useMemo(() => {
    return data.transactions.filter((tx) => {
      if (txFilter !== 'all' && tx.type !== txFilter) return false;
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const catName = tx.categoryId
          ? categoryMap.get(tx.categoryId)?.name.toLowerCase() ?? ''
          : '';
        const accNameMatch = accountMap.get(tx.accountId)?.name.toLowerCase() ?? '';
        const noteMatch = tx.note.toLowerCase();
        return catName.includes(q) || accNameMatch.includes(q) || noteMatch.includes(q);
      }
      return true;
    });
  }, [data.transactions, txFilter, searchQuery, categoryMap, accountMap]);

  if (!authReady) {
    return (
      <div className="relative flex min-h-screen items-center justify-center px-4">
        <AmbientBackdrop />
        <div className="liquid-glass flex flex-col items-center gap-3 rounded-[28px] px-8 py-6 text-center">
          <div className="relative h-14 w-14 overflow-hidden rounded-2xl shadow-md">
            <Image
              src="/prichie-logo.png"
              alt="PriChie"
              fill
              sizes="56px"
              priority
              className="scale-[1.06] object-cover"
            />
          </div>
          <p className="text-sm font-bold text-slate-800 dark:text-white">
            Menyiapkan PriChie...
          </p>
        </div>
      </div>
    );
  }

  if (!user) {
    return <LiquidAuthScreen dark={dark} onToggleTheme={toggleTheme} />;
  }

  const openQuickTxModal = (presetType: TransactionType = 'expense') => {
    setTxType(presetType);
    const defaultCat = data.categories.find(
      (c) => c.type === (presetType === 'income' ? 'income' : 'expense')
    );
    setTxCategoryId(defaultCat?.id ?? '');
    if (!txAccountId && data.accounts[0]) setTxAccountId(data.accounts[0].id);
    if (!txToAccountId && data.accounts[1]) setTxToAccountId(data.accounts[1].id);
    setTxCalcOpen(false);
    setTxCalcExpr('');
    setTxNewCategoryOpen(false);
    setTxNewCategoryName('');
    setTxModalOpen(true);
  };

  const submitNewTxCategory = async () => {
    const name = txNewCategoryName.trim();
    if (!name || txType === 'transfer' || !user) return;
    try {
      const created = await addCategory(user.uid, {
        name,
        type: txType,
      });
      setTxCategoryId(created.id);
      setTxNewCategoryName('');
      setTxNewCategoryOpen(false);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal menambah kategori');
    }
  };

  const evaluateTxCalc = () => {
    const expr = txCalcExpr.trim();
    if (!expr) return;
    const sanitized = expr.replace(/,/g, '.').replace(/\s+/g, '');
    if (!/^[0-9+\-*/().]+$/.test(sanitized)) return;
    try {
      // eslint-disable-next-line no-new-func
      const result = Function(`"use strict"; return (${sanitized});`)();
      if (typeof result === 'number' && Number.isFinite(result)) {
        const normalized = Math.max(0, Math.round(result));
        setTxAmount(String(normalized));
        setTxCalcExpr(String(normalized));
      }
    } catch {
      // ignore invalid expression
    }
  };

  const appendTxCalc = (token: string) => {
    setTxCalcExpr((prev) => (prev + token).slice(0, 40));
  };

  const backspaceTxCalc = () => {
    setTxCalcExpr((prev) => prev.slice(0, -1));
  };

  const submitTransaction = async (e: React.FormEvent) => {
    e.preventDefault();
    const numeric = Number(txAmount.replace(/[^\d]/g, ''));
    const chosenAccount = txAccountId || data.accounts[0]?.id;
    if (!numeric || numeric <= 0 || !chosenAccount) return;

    try {
      await addTransaction(user.uid, {
        type: txType,
        amount: numeric,
        accountId: chosenAccount,
        toAccountId: txType === 'transfer' ? txToAccountId : null,
        categoryId: txType === 'transfer' ? null : txCategoryId,
        note: txNote,
        date: txDate,
      });
      setTxAmount('');
      setTxNote('');
      setTxModalOpen(false);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal menyimpan transaksi');
    }
  };

  const handleDeleteTx = async (tx: Transaction) => {
    try {
      await removeTransaction(user.uid, tx);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal menghapus transaksi');
    }
  };

  const submitAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!accName.trim()) return;
    const balance = Number(accBalance.replace(/[^\d-]/g, '') || 0);
    try {
      await addAccount(user.uid, {
        name: accName,
        type: accType,
        balance,
        accent: accAccent,
      });
      setAccName('');
      setAccBalance('');
      setAccountModalOpen(false);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal menambah akun');
    }
  };

  const openEditAccount = (acc: Account) => {
    setEditAccountTarget(acc);
    setEditAccName(acc.name);
    setEditAccBalance(String(acc.balance));
  };

  const submitEditAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editAccountTarget || !editAccName.trim()) return;
    const balance = Number(editAccBalance.replace(/[^\d-]/g, '') || 0);
    try {
      await updateAccount(user.uid, editAccountTarget.id, {
        name: editAccName,
        balance,
      });
      setEditAccountTarget(null);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal memperbarui akun');
    }
  };

  const handleDeleteAccount = async (id: string) => {
    try {
      await removeAccount(user.uid, id);
      setEditAccountTarget(null);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal menghapus akun');
    }
  };

  const submitBudget = async (e: React.FormEvent) => {
    e.preventDefault();
    const limitAmount = Number(bgtLimit.replace(/[^\d]/g, ''));
    const catId = bgtCategoryId || data.categories.find((c) => c.type === 'expense')?.id;
    if (!catId || !limitAmount) return;
    try {
      await saveBudget(user.uid, catId, limitAmount, month);
      setBgtLimit('');
      setBudgetModalOpen(false);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal menyimpan anggaran');
    }
  };

  const submitGoal = async (e: React.FormEvent) => {
    e.preventDefault();
    const targetAmount = Number(goalTarget.replace(/[^\d]/g, ''));
    const currentAmount = Number(goalCurrent.replace(/[^\d]/g, '') || 0);
    if (!goalName.trim() || !targetAmount) return;
    try {
      await addGoal(user.uid, {
        name: goalName,
        targetAmount,
        currentAmount,
        deadline: goalDeadline || null,
        color: goalColor,
        icon: 'sparkles',
      });
      setGoalName('');
      setGoalTarget('');
      setGoalCurrent('');
      setGoalDeadline('');
      setGoalModalOpen(false);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal membuat target tabungan');
    }
  };

  const netMonth = data.monthIncome - data.monthExpense;

  return (
    <div className="relative min-h-screen pb-[calc(9.5rem+env(safe-area-inset-bottom))] sm:pb-[calc(6.25rem+env(safe-area-inset-bottom))]">
      <AmbientBackdrop />

      {/* Top Floating Liquid Glass Bar */}
      <header className="sticky top-0 z-30 mx-auto max-w-5xl px-3 pt-[max(0.75rem,env(safe-area-inset-top))] sm:px-4 sm:pt-4">
        <div className="liquid-glass-pill flex items-center justify-between gap-1.5 rounded-full px-2.5 py-1.5 sm:gap-2 sm:px-5 sm:py-2">
          <div className="flex shrink-0 items-center gap-2">
            <div className="relative h-8 w-8 shrink-0 overflow-hidden rounded-[10px] shadow-[0_6px_18px_-4px_rgba(14,165,233,0.55)] ring-1 ring-white/50 dark:ring-white/20 sm:h-10 sm:w-10 sm:rounded-[13px]">
              <Image
                src="/prichie-logo.png"
                alt="Logo PriChie"
                fill
                sizes="40px"
                priority
                className="scale-[1.06] object-cover"
              />
            </div>
            <div className="hidden sm:block">
              <span className="block text-sm font-extrabold tracking-tight text-slate-900 dark:text-white">
                PriChie
              </span>
              <span className="block max-w-[130px] truncate text-[11px] font-medium text-slate-500 dark:text-slate-400">
                {user.displayName || user.email}
              </span>
            </div>
          </div>

          {/* Month Switcher Pill */}
          <div className="liquid-glass-tile flex min-w-0 items-center gap-0.5 rounded-full px-1 py-0.5 sm:gap-1 sm:px-1.5 sm:py-1">
            <button
              type="button"
              onClick={() => setMonth((m) => shiftMonth(m, -1))}
              aria-label="Bulan sebelumnya"
              className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-slate-600 transition hover:bg-white/60 dark:text-slate-300 dark:hover:bg-white/10 sm:h-7 sm:w-7"
            >
              <ChevronLeft className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
            </button>
            <button
              type="button"
              onClick={() => setMonth(getCurrentMonthKey())}
              className="truncate px-1 text-[11px] font-semibold text-slate-800 dark:text-slate-100 sm:px-2 sm:text-sm"
            >
              <span className="sm:hidden">{formatShortMonthLabel(month)}</span>
              <span className="hidden sm:inline">{formatMonthLabel(month)}</span>
            </button>
            <button
              type="button"
              onClick={() => setMonth((m) => shiftMonth(m, 1))}
              aria-label="Bulan berikutnya"
              className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-slate-600 transition hover:bg-white/60 dark:text-slate-300 dark:hover:bg-white/10 sm:h-7 sm:w-7"
            >
              <ChevronRight className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
            </button>
          </div>

          {/* Right Controls */}
          <div className="flex shrink-0 items-center gap-1 sm:gap-1.5">
            <button
              type="button"
              onClick={() => setScanModalOpen(true)}
              aria-label="Scan Struk"
              title="Scan Struk / QRIS"
              className="liquid-glass-tile hidden h-9 items-center gap-1.5 rounded-full px-2.5 text-xs font-semibold text-slate-700 transition hover:scale-105 dark:text-slate-200 sm:flex"
            >
              <ScanLine className="h-4 w-4 text-sky-600 dark:text-sky-400" />
              <span className="hidden lg:inline">Scan</span>
            </button>
            <button
              type="button"
              onClick={() => setImportModalOpen(true)}
              aria-label="Import Mutasi"
              title="Import Mutasi CSV / Excel"
              className="liquid-glass-tile hidden h-9 items-center gap-1.5 rounded-full px-2.5 text-xs font-semibold text-slate-700 transition hover:scale-105 dark:text-slate-200 sm:flex"
            >
              <FileSpreadsheet className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
              <span className="hidden lg:inline">Import</span>
            </button>
            <button
              type="button"
              onClick={toggleTheme}
              aria-label="Ganti tema terang atau gelap"
              className="liquid-glass-tile flex h-8 w-8 items-center justify-center rounded-full text-slate-700 transition hover:scale-105 dark:text-slate-200 sm:h-9 sm:w-9"
            >
              {dark ? <Sun className="h-3.5 w-3.5 sm:h-4 sm:w-4" /> : <Moon className="h-3.5 w-3.5 sm:h-4 sm:w-4" />}
            </button>
            <button
              type="button"
              onClick={() => signOutUser()}
              aria-label="Keluar"
              title="Keluar dari akun"
              className="liquid-glass-tile flex h-8 w-8 items-center justify-center rounded-full text-slate-700 transition hover:scale-105 hover:text-rose-600 dark:text-slate-200 sm:h-9 sm:w-9"
            >
              <LogOut className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
            </button>
            <button
              type="button"
              onClick={() => openQuickTxModal('expense')}
              aria-label="Catat transaksi"
              className="liquid-button-primary hidden items-center justify-center gap-1.5 rounded-full text-xs font-semibold sm:inline-flex sm:h-auto sm:w-auto sm:px-4 sm:py-2 sm:text-sm"
            >
              <Plus className="h-4 w-4" />
              <span>Catat</span>
            </button>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="mx-auto max-w-5xl space-y-4 px-3 pt-4 sm:space-y-5 sm:px-4 sm:pt-5">
        {errorMsg && (
          <div className="liquid-glass flex items-center justify-between gap-3 rounded-2xl border-rose-300/60 px-4 py-3 text-xs font-medium text-rose-700 dark:text-rose-300">
            <span>{errorMsg}</span>
            <button type="button" onClick={() => setErrorMsg(null)} className="shrink-0 underline">
              Tutup
            </button>
          </div>
        )}

        {tab === 'overview' && (
          <>
            {/* Hero Balance Glass Card */}
            <section className="liquid-glass rounded-[24px] p-4 sm:rounded-[30px] sm:p-7">
              <div className="flex flex-col justify-between gap-4 sm:gap-6 md:flex-row md:items-center">
                <div>
                  <div className="inline-flex items-center gap-1.5 rounded-full bg-white/55 px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-sky-700 dark:bg-white/10 dark:text-sky-300 sm:px-3 sm:py-1 sm:text-[11px]">
                    <Cloud className="h-3 w-3 text-emerald-500" />
                    {syncReady ? 'Firebase Cloud · Sinkron Real-Time' : 'Menghubungkan Cloud...'}
                  </div>
                  <p className="mt-2.5 text-xs font-medium text-slate-500 dark:text-slate-400 sm:mt-3">
                    Total Kekayaan Bersih
                  </p>
                  <h1 className="mt-0.5 text-2xl font-extrabold tracking-tight text-slate-900 dark:text-white sm:mt-1 sm:text-4xl">
                    {formatIDR(data.totalBalance)}
                  </h1>
                  <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400 sm:mt-1.5 sm:text-xs">
                    Selisih arus kas bulan ini:{' '}
                    <span
                      className={
                        netMonth >= 0
                          ? 'font-semibold text-emerald-600 dark:text-emerald-400'
                          : 'font-semibold text-rose-600 dark:text-rose-400'
                      }
                    >
                      {netMonth >= 0 ? '+' : ''}
                      {formatIDR(netMonth)}
                    </span>
                  </p>
                </div>

                {/* Quick KPI Tiles */}
                <div className="grid grid-cols-2 gap-2.5 sm:min-w-[320px] sm:gap-3">
                  <button
                    type="button"
                    onClick={() => openQuickTxModal('income')}
                    className="liquid-glass-tile rounded-2xl p-3 text-left transition hover:scale-[1.02] sm:p-4"
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400 sm:text-xs">
                        Pemasukan
                      </span>
                      <span className="flex h-6 w-6 items-center justify-center rounded-full bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 sm:h-7 sm:w-7">
                        <ArrowDownLeft className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
                      </span>
                    </div>
                    <p className="mt-1.5 text-sm font-bold text-slate-900 dark:text-white sm:mt-2 sm:text-lg">
                      {formatCompactIDR(data.monthIncome)}
                    </p>
                    <p className="mt-0.5 text-[10px] text-emerald-600 dark:text-emerald-400 sm:text-[11px]">
                      + Pemasukan
                    </p>
                  </button>

                  <button
                    type="button"
                    onClick={() => openQuickTxModal('expense')}
                    className="liquid-glass-tile rounded-2xl p-3 text-left transition hover:scale-[1.02] sm:p-4"
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400 sm:text-xs">
                        Pengeluaran
                      </span>
                      <span className="flex h-6 w-6 items-center justify-center rounded-full bg-rose-500/15 text-rose-600 dark:text-rose-400 sm:h-7 sm:w-7">
                        <ArrowUpRight className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
                      </span>
                    </div>
                    <p className="mt-1.5 text-sm font-bold text-slate-900 dark:text-white sm:mt-2 sm:text-lg">
                      {formatCompactIDR(data.monthExpense)}
                    </p>
                    <p className="mt-0.5 text-[10px] text-rose-600 dark:text-rose-400 sm:text-[11px]">
                      + Pengeluaran
                    </p>
                  </button>
                </div>
              </div>

              {/* Mobile quick actions strip (Scan & Import) */}
              <div className="mt-3 grid grid-cols-2 gap-2.5 sm:hidden">
                <button
                  type="button"
                  onClick={() => setScanModalOpen(true)}
                  className="liquid-glass-tile inline-flex items-center justify-center gap-1.5 rounded-full py-2 text-xs font-semibold text-slate-700 dark:text-slate-200"
                >
                  <ScanLine className="h-3.5 w-3.5 text-sky-600 dark:text-sky-400" />
                  Scan Struk
                </button>
                <button
                  type="button"
                  onClick={() => setImportModalOpen(true)}
                  className="liquid-glass-tile inline-flex items-center justify-center gap-1.5 rounded-full py-2 text-xs font-semibold text-slate-700 dark:text-slate-200"
                >
                  <FileSpreadsheet className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                  Import Mutasi
                </button>
              </div>
            </section>

            {/* Accounts Strip */}
            <section className="space-y-2.5">
              <div className="flex items-center justify-between px-1">
                <h2 className="text-sm font-bold tracking-tight text-slate-800 dark:text-slate-100">
                  Rekening & Dompet
                </h2>
                <button
                  type="button"
                  onClick={() => setAccountModalOpen(true)}
                  className="liquid-glass-tile inline-flex items-center gap-1 rounded-full px-3 py-1 text-xs font-semibold text-sky-700 transition hover:scale-105 dark:text-sky-300"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Tambah Akun
                </button>
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                {data.accounts.map((acc) => (
                  <div
                    key={acc.id}
                    className="liquid-glass group rounded-3xl p-4 transition hover:-translate-y-0.5"
                  >
                    <div className="flex items-center justify-between">
                      <span
                        className="flex h-9 w-9 items-center justify-center rounded-2xl text-white shadow-sm"
                        style={{ backgroundColor: acc.accent }}
                      >
                        {acc.type === 'bank' ? (
                          <CreditCard className="h-4 w-4" />
                        ) : acc.type === 'ewallet' ? (
                          <Wallet className="h-4 w-4" />
                        ) : (
                          <Banknote className="h-4 w-4" />
                        )}
                      </span>
                      <div className="flex items-center gap-1.5">
                        <span className="rounded-full bg-white/50 px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-slate-600 dark:bg-white/10 dark:text-slate-300">
                          {acc.type === 'bank' ? 'Bank' : acc.type === 'ewallet' ? 'E-Wallet' : 'Tunai'}
                        </span>
                        <button
                          type="button"
                          onClick={() => openEditAccount(acc)}
                          aria-label={`Edit ${acc.name}`}
                          className="rounded-full p-1 text-slate-400 transition hover:bg-white/60 hover:text-slate-700 dark:hover:bg-white/10 dark:hover:text-white"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                    <p className="mt-3 text-xs font-medium text-slate-500 dark:text-slate-400">
                      {acc.name}
                    </p>
                    <p className="mt-0.5 text-lg font-bold tracking-tight text-slate-900 dark:text-white">
                      {formatIDR(acc.balance)}
                    </p>
                  </div>
                ))}
              </div>
            </section>

            {/* Chart & Category Breakdown */}
            <section className="grid grid-cols-1 gap-5 lg:grid-cols-5">
              <div className="liquid-glass rounded-[28px] p-5 lg:col-span-3">
                <div className="mb-3 flex items-center justify-between">
                  <div>
                    <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                      Arus Kas Harian
                    </h2>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Pemasukan vs pengeluaran bulan berjalan
                    </p>
                  </div>
                </div>
                <CashflowChart data={data.dailySeries} />
              </div>

              <div className="liquid-glass rounded-[28px] p-5 lg:col-span-2">
                <div className="mb-3 flex items-center justify-between">
                  <div>
                    <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                      Porsi Pengeluaran
                    </h2>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Bagian dari total pengeluaran bulan ini
                    </p>
                  </div>
                </div>
                {data.categoryBreakdown.length === 0 ? (
                  <p className="py-10 text-center text-xs text-slate-500 dark:text-slate-400">
                    Belum ada pengeluaran tercatat.
                  </p>
                ) : (
                  <div className="space-y-3">
                    {data.categoryBreakdown.slice(0, 5).map((item) => (
                      <div key={item.categoryId} className="space-y-1.5">
                        <div className="flex items-center justify-between text-xs">
                          <span className="inline-flex items-center gap-2 font-medium text-slate-800 dark:text-slate-100">
                            <span
                              className="flex h-6 w-6 items-center justify-center rounded-lg text-white"
                              style={{ backgroundColor: item.color }}
                            >
                              <CategoryIcon name={item.icon} className="h-3.5 w-3.5" />
                            </span>
                            {item.name}
                          </span>
                          <span className="font-semibold text-slate-700 dark:text-slate-200">
                            {formatCompactIDR(item.total)}{' '}
                            <span className="text-slate-400">({item.share}%)</span>
                          </span>
                        </div>
                        <div className="h-2 overflow-hidden rounded-full bg-slate-900/10 dark:bg-white/10">
                          <div
                            className="h-full rounded-full transition-all duration-500"
                            style={{
                              width: `${Math.max(4, item.share)}%`,
                              backgroundColor: item.color,
                            }}
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </section>

            {/* Recent Transactions + Budgets Snapshot */}
            <section className="grid grid-cols-1 gap-5 lg:grid-cols-2">
              <div className="liquid-glass rounded-[28px] p-5">
                <div className="mb-3 flex items-center justify-between">
                  <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                    Transaksi Terbaru
                  </h2>
                  <button
                    type="button"
                    onClick={() => setTab('transactions')}
                    className="text-xs font-semibold text-sky-600 hover:underline dark:text-sky-400"
                  >
                    Lihat semua
                  </button>
                </div>
                <div className="space-y-2.5">
                  {data.transactions.slice(0, 5).map((tx) => {
                    const cat = tx.categoryId ? categoryMap.get(tx.categoryId) : null;
                    const acc = accountMap.get(tx.accountId);
                    const toAcc = tx.toAccountId ? accountMap.get(tx.toAccountId) : null;
                    return (
                      <div
                        key={tx.id}
                        className="liquid-glass-tile flex items-center justify-between gap-3 rounded-2xl px-3.5 py-2.5"
                      >
                        <div className="flex items-center gap-3">
                          <span
                            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-white"
                            style={{
                              backgroundColor:
                                tx.type === 'transfer'
                                  ? '#0ea5e9'
                                  : cat?.color ?? '#64748b',
                            }}
                          >
                            {tx.type === 'transfer' ? (
                              <ArrowLeftRight className="h-4 w-4" />
                            ) : (
                              <CategoryIcon name={cat?.icon ?? 'circle'} className="h-4 w-4" />
                            )}
                          </span>
                          <div className="min-w-0">
                            <p className="truncate text-xs font-semibold text-slate-900 dark:text-white sm:text-sm">
                              {tx.note || (tx.type === 'transfer' ? 'Transfer Saldo' : cat?.name ?? 'Transaksi')}
                            </p>
                            <p className="truncate text-[11px] text-slate-500 dark:text-slate-400">
                              {formatShortDate(tx.date)} · {acc?.name ?? 'Akun'}
                              {toAcc ? ` → ${toAcc.name}` : ''}
                            </p>
                          </div>
                        </div>
                        <span
                          className={`shrink-0 text-xs font-bold sm:text-sm ${
                            tx.type === 'income'
                              ? 'text-emerald-600 dark:text-emerald-400'
                              : tx.type === 'expense'
                              ? 'text-rose-600 dark:text-rose-400'
                              : 'text-sky-600 dark:text-sky-400'
                          }`}
                        >
                          {tx.type === 'income' ? '+' : tx.type === 'expense' ? '-' : ''}
                          {formatIDR(tx.amount)}
                        </span>
                      </div>
                    );
                  })}
                  {data.transactions.length === 0 && (
                    <p className="py-8 text-center text-xs text-slate-500 dark:text-slate-400">
                      Belum ada transaksi di bulan ini. Klik &ldquo;+ Catat&rdquo; atau &ldquo;Scan&rdquo; untuk mulai.
                    </p>
                  )}
                </div>
              </div>

              {/* Budgets Snapshot */}
              <div className="liquid-glass rounded-[28px] p-5">
                <div className="mb-3 flex items-center justify-between">
                  <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                    Pantau Anggaran
                  </h2>
                  <button
                    type="button"
                    onClick={() => setTab('budgets')}
                    className="text-xs font-semibold text-sky-600 hover:underline dark:text-sky-400"
                  >
                    Atur budget
                  </button>
                </div>
                <div className="space-y-3">
                  {data.budgets.slice(0, 4).map((b) => {
                    const pct = Math.round((b.spent / b.limitAmount) * 100);
                    const statusLabel =
                      pct >= 100 ? 'Habis' : pct >= 80 ? 'Hampir habis' : 'Aman';
                    const barColor =
                      pct >= 100
                        ? 'bg-rose-500'
                        : pct >= 80
                        ? 'bg-amber-500'
                        : 'bg-emerald-500';
                    return (
                      <div key={b.id} className="liquid-glass-tile rounded-2xl p-3.5">
                        <div className="flex items-center justify-between text-xs">
                          <span className="inline-flex items-center gap-2 font-semibold text-slate-900 dark:text-white">
                            <span
                              className="flex h-6 w-6 items-center justify-center rounded-lg text-white"
                              style={{ backgroundColor: b.categoryColor }}
                            >
                              <CategoryIcon name={b.categoryIcon} className="h-3.5 w-3.5" />
                            </span>
                            {b.categoryName}
                          </span>
                          <span
                            className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                              pct >= 100
                                ? 'bg-rose-500/15 text-rose-600 dark:text-rose-400'
                                : pct >= 80
                                ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                                : 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                            }`}
                          >
                            {statusLabel} · {pct}%
                          </span>
                        </div>
                        <div className="mt-2 h-2 overflow-hidden rounded-full bg-slate-900/10 dark:bg-white/10">
                          <div
                            className={`h-full rounded-full transition-all duration-500 ${barColor}`}
                            style={{ width: `${Math.min(100, pct)}%` }}
                          />
                        </div>
                        <div className="mt-1.5 flex justify-between text-[11px] text-slate-500 dark:text-slate-400">
                          <span>Terpakai {formatIDR(b.spent)}</span>
                          <span>Batas {formatIDR(b.limitAmount)}</span>
                        </div>
                      </div>
                    );
                  })}
                  {data.budgets.length === 0 && (
                    <p className="py-8 text-center text-xs text-slate-500 dark:text-slate-400">
                      Belum ada anggaran bulan ini.
                    </p>
                  )}
                </div>
              </div>
            </section>
          </>
        )}

        {tab === 'transactions' && (
          <section className="liquid-glass rounded-[30px] p-5 sm:p-6">
            <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
              <div>
                <h1 className="text-lg font-extrabold text-slate-900 dark:text-white">
                  Semua Transaksi
                </h1>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {filteredTransactions.length} catatan di {formatMonthLabel(month)}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setScanModalOpen(true)}
                  className="liquid-glass-tile inline-flex items-center gap-1.5 rounded-full px-3.5 py-2 text-xs font-semibold text-slate-800 transition hover:scale-105 dark:text-slate-100"
                >
                  <ScanLine className="h-3.5 w-3.5 text-sky-600 dark:text-sky-400" />
                  Scan Struk
                </button>
                <button
                  type="button"
                  onClick={() => setImportModalOpen(true)}
                  className="liquid-glass-tile inline-flex items-center gap-1.5 rounded-full px-3.5 py-2 text-xs font-semibold text-slate-800 transition hover:scale-105 dark:text-slate-100"
                >
                  <FileSpreadsheet className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                  Import Mutasi
                </button>
                <button
                  type="button"
                  onClick={() => openQuickTxModal('expense')}
                  className="liquid-button-primary inline-flex items-center justify-center gap-1.5 rounded-full px-4 py-2 text-xs font-semibold"
                >
                  <Plus className="h-4 w-4" />
                  Tambah Transaksi
                </button>
              </div>
            </div>

            {/* Search & Segmented Filter */}
            <div className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-center">
              <div className="relative flex-1">
                <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Cari catatan, kategori, atau akun..."
                  className="liquid-input pl-10"
                />
              </div>
              <div className="liquid-glass-tile grid grid-cols-4 rounded-full p-1 sm:inline-flex">
                {(
                  [
                    ['all', 'Semua'],
                    ['expense', 'Keluar'],
                    ['income', 'Masuk'],
                    ['transfer', 'Transfer'],
                  ] as const
                ).map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setTxFilter(key)}
                    className={`rounded-full px-2 py-1.5 text-[11px] font-semibold transition sm:px-3 sm:text-xs ${
                      txFilter === key
                        ? 'bg-white text-slate-900 shadow-sm dark:bg-white/20 dark:text-white'
                        : 'text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            <div className="mt-4 space-y-2.5">
              {filteredTransactions.map((tx) => {
                const cat = tx.categoryId ? categoryMap.get(tx.categoryId) : null;
                const acc = accountMap.get(tx.accountId);
                const toAcc = tx.toAccountId ? accountMap.get(tx.toAccountId) : null;
                return (
                  <div
                    key={tx.id}
                    className="liquid-glass-tile flex items-center justify-between gap-3 rounded-2xl px-4 py-3"
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <span
                        className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl text-white"
                        style={{
                          backgroundColor:
                            tx.type === 'transfer' ? '#0ea5e9' : cat?.color ?? '#64748b',
                        }}
                      >
                        {tx.type === 'transfer' ? (
                          <ArrowLeftRight className="h-4 w-4" />
                        ) : (
                          <CategoryIcon name={cat?.icon ?? 'circle'} className="h-4 w-4" />
                        )}
                      </span>
                      <div className="min-w-0">
                        <p className="truncate text-sm font-semibold text-slate-900 dark:text-white">
                          {tx.note || (tx.type === 'transfer' ? 'Transfer Antar Akun' : cat?.name ?? 'Transaksi')}
                        </p>
                        <p className="truncate text-xs text-slate-500 dark:text-slate-400">
                          {formatShortDate(tx.date)} · {cat?.name ?? 'Transfer'} · {acc?.name ?? 'Akun'}
                          {toAcc ? ` → ${toAcc.name}` : ''}
                        </p>
                      </div>
                    </div>
                    <div className="flex shrink-0 items-center gap-3">
                      <span
                        className={`text-sm font-bold ${
                          tx.type === 'income'
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : tx.type === 'expense'
                            ? 'text-rose-600 dark:text-rose-400'
                            : 'text-sky-600 dark:text-sky-400'
                        }`}
                      >
                        {tx.type === 'income' ? '+' : tx.type === 'expense' ? '-' : ''}
                        {formatIDR(tx.amount)}
                      </span>
                      <button
                        type="button"
                        onClick={() => handleDeleteTx(tx)}
                        aria-label="Hapus transaksi"
                        className="rounded-full p-1.5 text-slate-400 transition hover:bg-rose-500/15 hover:text-rose-600"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                );
              })}
              {filteredTransactions.length === 0 && (
                <p className="py-12 text-center text-sm text-slate-500 dark:text-slate-400">
                  Tidak ada transaksi yang cocok.
                </p>
              )}
            </div>
          </section>
        )}

        {tab === 'budgets' && (
          <section className="liquid-glass rounded-[30px] p-5 sm:p-6">
            <div className="flex items-center justify-between gap-3">
              <div>
                <h1 className="text-lg font-extrabold text-slate-900 dark:text-white">
                  Anggaran Bulanan
                </h1>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Atur batas pengeluaran tiap kategori untuk {formatMonthLabel(month)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setBudgetModalOpen(true)}
                className="liquid-button-primary inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-xs font-semibold"
              >
                <Plus className="h-4 w-4" />
                Atur Budget
              </button>
            </div>

            <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2">
              {data.budgets.map((b) => {
                const pct = Math.round((b.spent / b.limitAmount) * 100);
                const remaining = b.limitAmount - b.spent;
                const statusLabel =
                  pct >= 100 ? 'Habis' : pct >= 80 ? 'Hampir habis' : 'Aman';
                const barColor =
                  pct >= 100
                    ? 'from-rose-500 to-orange-400'
                    : pct >= 80
                    ? 'from-amber-500 to-yellow-400'
                    : 'from-emerald-500 to-teal-400';

                return (
                  <div key={b.id} className="liquid-glass-tile rounded-3xl p-4">
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-3">
                        <span
                          className="flex h-10 w-10 items-center justify-center rounded-2xl text-white"
                          style={{ backgroundColor: b.categoryColor }}
                        >
                          <CategoryIcon name={b.categoryIcon} className="h-4 w-4" />
                        </span>
                        <div>
                          <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                            {b.categoryName}
                          </h3>
                          <p className="text-xs text-slate-500 dark:text-slate-400">
                            {remaining >= 0
                              ? `Sisa ${formatIDR(remaining)}`
                              : `Melebihi ${formatIDR(Math.abs(remaining))}`}
                          </p>
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <span
                          className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                            pct >= 100
                              ? 'bg-rose-500/15 text-rose-600 dark:text-rose-400'
                              : pct >= 80
                              ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                              : 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                          }`}
                        >
                          {statusLabel} · {pct}%
                        </span>
                        <button
                          type="button"
                          onClick={() => removeBudget(user.uid, b.id)}
                          aria-label="Hapus anggaran"
                          className="rounded-full p-1 text-slate-400 hover:bg-rose-500/15 hover:text-rose-600"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>

                    <div className="mt-4 h-2.5 overflow-hidden rounded-full bg-slate-900/10 dark:bg-white/10">
                      <div
                        className={`h-full rounded-full bg-gradient-to-r transition-all duration-500 ${barColor}`}
                        style={{ width: `${Math.min(100, pct)}%` }}
                      />
                    </div>
                    <div className="mt-2 flex justify-between text-xs font-medium text-slate-600 dark:text-slate-300">
                      <span>{formatIDR(b.spent)}</span>
                      <span>{formatIDR(b.limitAmount)}</span>
                    </div>
                  </div>
                );
              })}
              {data.budgets.length === 0 && (
                <div className="col-span-full py-12 text-center text-sm text-slate-500 dark:text-slate-400">
                  Belum ada budget. Klik &ldquo;Atur Budget&rdquo; untuk memulai.
                </div>
              )}
            </div>
          </section>
        )}

        {tab === 'goals' && (
          <section className="liquid-glass rounded-[30px] p-5 sm:p-6">
            <div className="flex items-center justify-between gap-3">
              <div>
                <h1 className="text-lg font-extrabold text-slate-900 dark:text-white">
                  Target Tabungan
                </h1>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Sisihkan dana secara bertahap untuk impianmu
                </p>
              </div>
              <button
                type="button"
                onClick={() => setGoalModalOpen(true)}
                className="liquid-button-primary inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-xs font-semibold"
              >
                <Plus className="h-4 w-4" />
                Target Baru
              </button>
            </div>

            <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2">
              {data.goals.map((g) => {
                const pct = Math.min(100, Math.round((g.currentAmount / g.targetAmount) * 100));
                return (
                  <div key={g.id} className="liquid-glass-tile rounded-3xl p-4">
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-3">
                        <span
                          className="flex h-10 w-10 items-center justify-center rounded-2xl text-white"
                          style={{ backgroundColor: g.color }}
                        >
                          <CategoryIcon name={g.icon} className="h-4 w-4" />
                        </span>
                        <div>
                          <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                            {g.name}
                          </h3>
                          <p className="text-xs text-slate-500 dark:text-slate-400">
                            {g.deadline ? `Target: ${formatShortDate(g.deadline)}` : 'Tanpa tenggat'}
                          </p>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => removeGoal(user.uid, g.id)}
                        aria-label="Hapus target"
                        className="rounded-full p-1 text-slate-400 hover:bg-rose-500/15 hover:text-rose-600"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>

                    <div className="mt-4 flex items-baseline justify-between">
                      <span className="text-base font-extrabold text-slate-900 dark:text-white">
                        {formatIDR(g.currentAmount)}
                      </span>
                      <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                        dari {formatIDR(g.targetAmount)} ({pct}%)
                      </span>
                    </div>

                    <div className="mt-2 h-2.5 overflow-hidden rounded-full bg-slate-900/10 dark:bg-white/10">
                      <div
                        className="h-full rounded-full transition-all duration-500"
                        style={{ width: `${pct}%`, backgroundColor: g.color }}
                      />
                    </div>

                    <div className="mt-4 flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() => depositGoal(user.uid, g.id, 100_000)}
                        className="liquid-glass-tile rounded-full px-3 py-1 text-xs font-semibold text-sky-700 transition hover:scale-105 dark:text-sky-300"
                      >
                        + Rp 100 rb
                      </button>
                      <button
                        type="button"
                        onClick={() => depositGoal(user.uid, g.id, 500_000)}
                        className="liquid-glass-tile rounded-full px-3 py-1 text-xs font-semibold text-emerald-700 transition hover:scale-105 dark:text-emerald-300"
                      >
                        + Rp 500 rb
                      </button>
                    </div>
                  </div>
                );
              })}
              {data.goals.length === 0 && (
                <div className="col-span-full py-12 text-center text-sm text-slate-500 dark:text-slate-400">
                  Belum ada target tabungan. Buat target pertamamu!
                </div>
              )}
            </div>
          </section>
        )}
      </main>

      {/* Mobile floating action button */}
      <button
        type="button"
        onClick={() => openQuickTxModal('expense')}
        aria-label="Catat transaksi"
        className="liquid-button-primary fixed bottom-[calc(5.7rem+env(safe-area-inset-bottom))] left-1/2 z-50 inline-flex h-14 min-w-[176px] -translate-x-1/2 items-center justify-center gap-2 rounded-full px-6 text-sm font-bold shadow-[0_16px_36px_-10px_rgba(14,165,233,0.75)] sm:hidden"
      >
        <span className="flex h-7 w-7 items-center justify-center rounded-full bg-white/20">
          <Plus className="h-4 w-4" />
        </span>
        <span>Catat Transaksi</span>
      </button>

      {/* Bottom Floating iOS 26 Liquid Glass Pill Dock */}
      <nav
        aria-label="Navigasi utama"
        className="fixed bottom-[max(0.75rem,env(safe-area-inset-bottom))] left-1/2 z-40 w-[calc(100%-1.5rem)] max-w-md -translate-x-1/2"
      >
        <div className="liquid-glass-pill grid grid-cols-4 gap-0.5 rounded-full p-1 sm:gap-1 sm:p-1.5">
          {(
            [
              ['overview', 'Ringkasan', LayoutGrid],
              ['transactions', 'Transaksi', Receipt],
              ['budgets', 'Anggaran', Target],
              ['goals', 'Tabungan', PiggyBank],
            ] as const
          ).map(([key, label, Icon]) => {
            const active = tab === key;
            return (
              <button
                key={key}
                type="button"
                onClick={() => setTab(key)}
                className={`flex flex-col items-center justify-center gap-0.5 rounded-full py-1.5 text-[10px] font-semibold transition sm:py-2 sm:text-[11px] ${
                  active
                    ? 'bg-white/85 text-sky-700 shadow-sm dark:bg-white/15 dark:text-sky-300'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
                }`}
              >
                <Icon className="h-4 w-4" />
                <span>{label}</span>
              </button>
            );
          })}
        </div>
      </nav>

      {/* Modal: Catat Transaksi */}
      <LiquidModal
        open={txModalOpen}
        title="Catat Transaksi"
        subtitle="Tersimpan ke Firebase dan langsung sinkron ke semua perangkat"
        onClose={() => setTxModalOpen(false)}
      >
        <form onSubmit={submitTransaction} className="space-y-3.5">
          <div className="liquid-glass-tile grid grid-cols-3 rounded-full p-1">
            {(
              [
                ['expense', 'Pengeluaran'],
                ['income', 'Pemasukan'],
                ['transfer', 'Transfer'],
              ] as const
            ).map(([k, label]) => (
              <button
                key={k}
                type="button"
                onClick={() => {
                  setTxType(k);
                  if (k !== 'transfer') {
                    const firstCat = data.categories.find((c) => c.type === k);
                    if (firstCat) setTxCategoryId(firstCat.id);
                  }
                }}
                className={`rounded-full py-1.5 text-xs font-semibold transition ${
                  txType === k
                    ? 'bg-white text-slate-900 shadow-sm dark:bg-white/20 dark:text-white'
                    : 'text-slate-600 dark:text-slate-300'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <div>
            <div className="mb-1 flex items-center justify-between gap-2">
              <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300">
                Nominal (Rp)
              </label>
              <button
                type="button"
                onClick={() => setTxCalcOpen((v) => !v)}
                className="liquid-glass-tile rounded-full px-2.5 py-1 text-[10px] font-semibold text-sky-700 transition hover:scale-105 dark:text-sky-300"
              >
                {txCalcOpen ? 'Tutup kalkulator' : 'Kalkulator'}
              </button>
            </div>
            <input
              type="number"
              min={1}
              required
              value={txAmount}
              onChange={(e) => setTxAmount(e.target.value)}
              placeholder="Contoh: 50000"
              className="liquid-input"
            />
            {txCalcOpen && (
              <div className="liquid-glass-tile mt-2 rounded-2xl p-3">
                <div className="mb-2 flex items-center gap-2">
                  <input
                    type="text"
                    inputMode="decimal"
                    value={txCalcExpr}
                    onChange={(e) => setTxCalcExpr(e.target.value.replace(/[^0-9+\-*/().,\s]/g, ''))}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        evaluateTxCalc();
                      }
                    }}
                    placeholder="Contoh: 12000+8500+3000"
                    className="liquid-input"
                  />
                  <button
                    type="button"
                    onClick={evaluateTxCalc}
                    className="liquid-button-primary shrink-0 rounded-xl px-3 py-2 text-xs font-bold"
                  >
                    =
                  </button>
                </div>
                <div className="grid grid-cols-4 gap-1.5">
                  {['7','8','9','/','4','5','6','*','1','2','3','-','0','.','C','+'].map((key) => (
                    <button
                      key={key}
                      type="button"
                      onClick={() => {
                        if (key === 'C') {
                          setTxCalcExpr('');
                          return;
                        }
                        appendTxCalc(key);
                      }}
                      className="liquid-glass-tile rounded-xl px-2 py-2 text-xs font-semibold text-slate-700 transition hover:scale-[1.02] dark:text-slate-200"
                    >
                      {key}
                    </button>
                  ))}
                </div>
                <div className="mt-2 flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={backspaceTxCalc}
                    className="text-[11px] font-semibold text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200"
                  >
                    Hapus 1 karakter
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      evaluateTxCalc();
                      setTxCalcOpen(false);
                    }}
                    className="text-[11px] font-semibold text-sky-700 hover:underline dark:text-sky-300"
                  >
                    Pakai hasil
                  </button>
                </div>
                <p className="mt-1 text-[10px] text-slate-500 dark:text-slate-400">
                  Mendukung + - * / dan tanda kurung. Hasil akan mengisi nominal.
                </p>
              </div>
            )}
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-300">
                {txType === 'transfer' ? 'Dari Akun' : 'Akun'}
              </label>
              <select
                value={txAccountId}
                onChange={(e) => setTxAccountId(e.target.value)}
                className="liquid-input"
              >
                {data.accounts.map((a) => (
                  <option key={a.id} value={a.id} className="text-slate-900">
                    {a.name}
                  </option>
                ))}
              </select>
            </div>

            {txType === 'transfer' ? (
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-300">
                  Ke Akun
                </label>
                <select
                  value={txToAccountId}
                  onChange={(e) => setTxToAccountId(e.target.value)}
                  className="liquid-input"
                >
                  {data.accounts.map((a) => (
                    <option key={a.id} value={a.id} className="text-slate-900">
                      {a.name}
                    </option>
                  ))}
                </select>
              </div>
            ) : (
              <div>
                <div className="mb-1 flex items-center justify-between gap-2">
                  <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300">
                    Kategori
                  </label>
                  <button
                    type="button"
                    onClick={() => setTxNewCategoryOpen((v) => !v)}
                    className="text-[10px] font-semibold text-sky-700 hover:underline dark:text-sky-300"
                  >
                    {txNewCategoryOpen ? 'Batal' : '+ Kategori'}
                  </button>
                </div>
                <select
                  value={txCategoryId}
                  onChange={(e) => setTxCategoryId(e.target.value)}
                  className="liquid-input"
                >
                  {data.categories
                    .filter((c) => c.type === txType)
                    .map((c) => (
                      <option key={c.id} value={c.id} className="text-slate-900">
                        {c.name}
                      </option>
                    ))}
                </select>
                {txNewCategoryOpen && (
                  <div className="mt-2 flex items-center gap-2">
                    <input
                      type="text"
                      value={txNewCategoryName}
                      onChange={(e) => setTxNewCategoryName(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          void submitNewTxCategory();
                        }
                      }}
                      placeholder={`Kategori ${txType === 'income' ? 'pemasukan' : 'pengeluaran'} baru`}
                      className="liquid-input"
                    />
                    <button
                      type="button"
                      onClick={() => void submitNewTxCategory()}
                      className="liquid-button-primary shrink-0 rounded-xl px-3 py-2 text-xs font-bold"
                    >
                      Simpan
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-300">
                Tanggal
              </label>
              <input
                type="date"
                required
                value={txDate}
                onChange={(e) => setTxDate(e.target.value)}
                className="liquid-input"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-300">
                Catatan
              </label>
              <input
                type="text"
                value={txNote}
                onChange={(e) => setTxNote(e.target.value)}
                placeholder="Opsional..."
                className="liquid-input"
              />
            </div>
          </div>

          <button type="submit" className="liquid-button-primary w-full rounded-full py-2.5 text-sm font-bold">
            Simpan Transaksi
          </button>
        </form>
      </LiquidModal>

      {/* Modal: Tambah Akun */}
      <LiquidModal
        open={accountModalOpen}
        title="Tambah Akun / Dompet"
        subtitle="Simpan saldo rekening bank, e-wallet, atau uang tunai"
        onClose={() => setAccountModalOpen(false)}
      >
        <form onSubmit={submitAccount} className="space-y-3.5">
          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-300">
              Nama Akun
            </label>
            <input
              type="text"
              required
              value={accName}
              onChange={(e) => setAccName(e.target.value)}
              placeholder="Contoh: BCA / GoPay / Tunai"
              className="liquid-input"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-300">
                Jenis
              </label>
              <select
                value={accType}
                onChange={(e) => setAccType(e.target.value as AccountType)}
                className="liquid-input"
              >
                <option value="bank" className="text-slate-900">Bank</option>
                <option value="ewallet" className="text-slate-900">E-Wallet</option>
                <option value="cash" className="text-slate-900">Tunai</option>
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-300">
                Saldo Awal (Rp)
              </label>
              <input
                type="number"
                value={accBalance}
                onChange={(e) => setAccBalance(e.target.value)}
                placeholder="0"
                className="liquid-input"
              />
            </div>
          </div>
          <div>
            <label className="mb-1.5 block text-xs font-semibold text-slate-600 dark:text-slate-300">
              Warna Aksen
            </label>
            <div className="flex gap-2">
              {['#0ea5e9', '#10b981', '#8b5cf6', '#f59e0b', '#ec4899'].map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => setAccAccent(c)}
                  className={`h-7 w-7 rounded-full transition ${
                    accAccent === c ? 'ring-2 ring-slate-900 ring-offset-2 dark:ring-white' : ''
                  }`}
                  style={{ backgroundColor: c }}
                />
              ))}
            </div>
          </div>
          <button type="submit" className="liquid-button-primary w-full rounded-full py-2.5 text-sm font-bold">
            Simpan Akun
          </button>
        </form>
      </LiquidModal>

      {/* Modal: Edit / Sesuaikan Saldo Akun */}
      <LiquidModal
        open={Boolean(editAccountTarget)}
        title="Edit Akun & Saldo"
        subtitle="Sesuaikan nama atau saldo terkini rekening/dompet ini"
        onClose={() => setEditAccountTarget(null)}
      >
        <form onSubmit={submitEditAccount} className="space-y-3.5">
          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-300">
              Nama Akun
            </label>
            <input
              type="text"
              required
              value={editAccName}
              onChange={(e) => setEditAccName(e.target.value)}
              className="liquid-input"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-300">
              Saldo Sekarang (Rp)
            </label>
            <input
              type="number"
              required
              value={editAccBalance}
              onChange={(e) => setEditAccBalance(e.target.value)}
              className="liquid-input"
            />
          </div>
          <div className="flex items-center gap-2 pt-1">
            <button type="submit" className="liquid-button-primary flex-1 rounded-full py-2.5 text-sm font-bold">
              Simpan Perubahan
            </button>
            {editAccountTarget && data.accounts.length > 1 && (
              <button
                type="button"
                onClick={() => handleDeleteAccount(editAccountTarget.id)}
                className="liquid-glass-tile rounded-full px-4 py-2.5 text-xs font-bold text-rose-600 hover:bg-rose-500/15"
              >
                Hapus
              </button>
            )}
          </div>
        </form>
      </LiquidModal>

      {/* Modal: Atur Budget */}
      <LiquidModal
        open={budgetModalOpen}
        title="Atur Anggaran Bulanan"
        subtitle={`Berlaku untuk ${formatMonthLabel(month)}`}
        onClose={() => setBudgetModalOpen(false)}
      >
        <form onSubmit={submitBudget} className="space-y-3.5">
          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-300">
              Kategori Pengeluaran
            </label>
            <select
              value={bgtCategoryId}
              onChange={(e) => setBgtCategoryId(e.target.value)}
              className="liquid-input"
            >
              {data.categories
                .filter((c) => c.type === 'expense')
                .map((c) => (
                  <option key={c.id} value={c.id} className="text-slate-900">
                    {c.name}
                  </option>
                ))}
            </select>
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-300">
              Batas Anggaran (Rp)
            </label>
            <input
              type="number"
              min={1}
              required
              value={bgtLimit}
              onChange={(e) => setBgtLimit(e.target.value)}
              placeholder="Contoh: 1500000"
              className="liquid-input"
            />
          </div>
          <button type="submit" className="liquid-button-primary w-full rounded-full py-2.5 text-sm font-bold">
            Simpan Anggaran
          </button>
        </form>
      </LiquidModal>

      {/* Modal: Target Tabungan */}
      <LiquidModal
        open={goalModalOpen}
        title="Buat Target Tabungan"
        subtitle="Pantau progres tabunganmu setiap saat"
        onClose={() => setGoalModalOpen(false)}
      >
        <form onSubmit={submitGoal} className="space-y-3.5">
          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-300">
              Nama Target
            </label>
            <input
              type="text"
              required
              value={goalName}
              onChange={(e) => setGoalName(e.target.value)}
              placeholder="Contoh: Beli MacBook / Dana Darurat"
              className="liquid-input"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-300">
                Target Nominal (Rp)
              </label>
              <input
                type="number"
                min={1}
                required
                value={goalTarget}
                onChange={(e) => setGoalTarget(e.target.value)}
                placeholder="10000000"
                className="liquid-input"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-300">
                Terkumpul Awal (Rp)
              </label>
              <input
                type="number"
                min={0}
                value={goalCurrent}
                onChange={(e) => setGoalCurrent(e.target.value)}
                placeholder="0"
                className="liquid-input"
              />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-300">
                Tenggat (Opsional)
              </label>
              <input
                type="date"
                value={goalDeadline}
                onChange={(e) => setGoalDeadline(e.target.value)}
                className="liquid-input"
              />
            </div>
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-600 dark:text-slate-300">
                Warna
              </label>
              <div className="flex gap-2 pt-1.5">
                {['#0ea5e9', '#10b981', '#8b5cf6', '#f59e0b', '#ec4899'].map((c) => (
                  <button
                    key={c}
                    type="button"
                    onClick={() => setGoalColor(c)}
                    className={`h-6 w-6 rounded-full transition ${
                      goalColor === c ? 'ring-2 ring-slate-900 ring-offset-2 dark:ring-white' : ''
                    }`}
                    style={{ backgroundColor: c }}
                  />
                ))}
              </div>
            </div>
          </div>
          <button type="submit" className="liquid-button-primary w-full rounded-full py-2.5 text-sm font-bold">
            Simpan Target
          </button>
        </form>
      </LiquidModal>

      <ImportStatementModal
        open={importModalOpen}
        uid={user.uid}
        accounts={data.accounts}
        categories={data.categories}
        onClose={() => setImportModalOpen(false)}
      />

      <ScanReceiptModal
        open={scanModalOpen}
        uid={user.uid}
        accounts={data.accounts}
        categories={data.categories}
        onClose={() => setScanModalOpen(false)}
      />
    </div>
  );
}
