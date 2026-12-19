export type AccountType = 'bank' | 'ewallet' | 'cash';
export type TransactionType = 'expense' | 'income' | 'transfer';
export type CategoryType = 'expense' | 'income';

export interface Account {
  id: string;
  name: string;
  type: AccountType;
  balance: number;
  accent: string;
  createdAt: string;
}

export interface Category {
  id: string;
  name: string;
  type: CategoryType;
  icon: string;
  color: string;
}

export interface Transaction {
  id: string;
  type: TransactionType;
  amount: number;
  accountId: string;
  toAccountId: string | null;
  categoryId: string | null;
  note: string;
  date: string; // YYYY-MM-DD
  createdAt: string;
}

export interface Budget {
  id: string;
  categoryId: string;
  limitAmount: number;
  month: string; // YYYY-MM
}

export interface BudgetWithUsage extends Budget {
  spent: number;
  categoryName: string;
  categoryIcon: string;
  categoryColor: string;
}

export interface Goal {
  id: string;
  name: string;
  targetAmount: number;
  currentAmount: number;
  deadline: string | null;
  color: string;
  icon: string;
  createdAt: string;
}

export interface DailySeriesPoint {
  date: string;
  label: string;
  income: number;
  expense: number;
}

export interface CategoryBreakdownPoint {
  categoryId: string;
  name: string;
  color: string;
  icon: string;
  total: number;
  share: number;
}

export interface DashboardPayload {
  month: string;
  totalBalance: number;
  monthIncome: number;
  monthExpense: number;
  accounts: Account[];
  categories: Category[];
  transactions: Transaction[];
  budgets: BudgetWithUsage[];
  goals: Goal[];
  dailySeries: DailySeriesPoint[];
  categoryBreakdown: CategoryBreakdownPoint[];
}
