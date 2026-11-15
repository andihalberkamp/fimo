import { PinTanClient } from "fints-lib";
import type { BankAdapter, Transaction, TransferRequest } from "./types";

type Config = { id: string; url: string; user: string; blz: string };

// Read-only FinTS access. Library types are unverified (no build was possible), hence `any`.
export class FintsAdapter implements BankAdapter {
  constructor(private cfg: Config) {}
  get id() { return this.cfg.id; }

  private client(pin: string): any {
    return new PinTanClient({
      url: this.cfg.url, name: this.cfg.user, pin, blz: this.cfg.blz,
      productId: process.env.FINTS_PRODUCT_ID,
    } as any);
  }

  private async load(pin: string, from: Date, to: Date) {
    const client = this.client(pin);
    const accounts = await client.accounts();
    if (!accounts.length) throw new Error("No account found.");
    return (await client.statements(accounts[0], from, to)) as any[]; // first account only; selection to follow
  }

  private map(statements: any[]): Transaction[] {
    return statements.flatMap((s) => s.transactions ?? []).map((t: any) => ({
      date: new Date(t.valueDate ?? t.entryDate).toISOString().slice(0, 10),
      amount: Number(t.amount),
      counterparty: t.descriptionStructured?.name ?? "",
      reference: t.descriptionStructured?.reference?.text ?? t.description ?? "",
    }));
  }

  async overview(pin: string) {
    const to = new Date();
    const statements = await this.load(pin, new Date(to.getTime() - 30 * 864e5), to);
    const last = statements[statements.length - 1];
    const raw = last?.closingBalance?.value;
    return { balance: raw === undefined ? null : Number(raw), transactions: this.map(statements) };
  }

  async getBalance(pin: string) { return (await this.overview(pin)).balance ?? 0; }

  async getTransactions(pin: string, from: string, to: string) {
    return this.map(await this.load(pin, new Date(from), new Date(to)));
  }

  async prepareTransfer(_pin: string, _t: TransferRequest): Promise<{ needsTan: boolean }> {
    throw new Error("Transfers are not implemented yet.");
  }
}
