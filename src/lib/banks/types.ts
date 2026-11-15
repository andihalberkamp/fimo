// Common interface for all banks (UniCredit, Postbank, more later).
// The PIN is passed on every call and never stored.
export type Transaction = { date: string; amount: number; counterparty: string; reference: string };

export type TransferRequest = {
  recipientName: string; iban: string; amount: number; reference: string; executionDate?: string;
};

export interface BankAdapter {
  readonly id: "unicredit" | "postbank" | string;
  getBalance(pin: string): Promise<number>;
  getTransactions(pin: string, from: string, to: string): Promise<Transaction[]>;
  // Submits the transfer; the bank then requires TAN approval.
  overview(pin: string): Promise<{ balance: number | null; transactions: Transaction[] }>;
  prepareTransfer(pin: string, t: TransferRequest): Promise<{ needsTan: boolean; challenge?: string }>;
}
