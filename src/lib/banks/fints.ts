import { randomUUID } from "node:crypto";
import { FinTSClient, FinTSConfig, HttpClient, Message } from "lib-fints";
import type { BankAccount, ClientResponse, Statement } from "lib-fints";
import { isValidIban, normalizeIban } from "@/lib/epc";
import { BankRequestError, loginFailureCodes } from "./errors";
import {
  checkFintsReply, libraryTrace, looksLikeBase64, NotFintsReplyError, outlineFintsText, repairFintsText, serverPageError,
} from "./fintsRepair";
import type {
  AccountOverview, BankAdapter, BankAnswerInfo, BankDiagnostics, FetchOptions, FetchResult, Transaction,
} from "./types";

type Config = { id: string; url: string; user: string; blz: string; productId: string };

// The subset of FinTSClient used here, so tests can substitute a fake bank.
export type FintsClientLike = Pick<FinTSClient,
  "config" | "synchronize" | "synchronizeWithTan" | "selectTanMethod" | "selectTanMedia" |
  "canGetAccountStatements" | "getAccountStatements" | "getAccountStatementsWithTan">;
export type ClientFactory = (cfg: Config, pin: string) => FintsClientLike;

// Repair bank replies before lib-fints decodes them (see fintsRepair.ts). Installed once per process.
const decodeKey = Symbol.for("fimo.fintsRepair");
const MessageClass = Message as unknown as Record<symbol, boolean> & { decode: (text: string, parted?: string) => Message };
// Outlines of the latest replies (segment names and lengths only), shown when decoding fails.
let recentReplies: string[][] = [];
if (!MessageClass[decodeKey]) {
  const original = MessageClass.decode.bind(Message);
  MessageClass.decode = (text, parted) => {
    const repaired = repairFintsText(text);
    recentReplies = [...recentReplies.slice(-1), outlineFintsText(repaired)];
    checkFintsReply(text);
    return original(repaired, parted);
  };
  MessageClass[decodeKey] = true;
}

// lib-fints' HttpClient base64-decodes any 200 reply, so an HTML page from the bank's web server or
// firewall turns into garbage. This copy of sendMessage (lib-fints 1.5.3, without debug output)
// reads the body first and reports such a page in plain words. Installed once per process.
const httpKey = Symbol.for("fimo.fintsHttp");
type Sendable = { encode(): string; supportsPartedResponseSegments?: boolean; orderResponseSegId?: string };
const HttpProto = (HttpClient as unknown as { prototype?: Record<symbol, boolean> & { url: string; sendMessage(m: Sendable): Promise<Message> } })?.prototype;
if (HttpProto && !HttpProto[httpKey]) {
  HttpProto.sendMessage = async function (this: { url: string }, message: Sendable) {
    const body = Buffer.from(message.encode(), "latin1").toString("base64");
    const response = await fetch(this.url, { method: "POST", headers: { "Content-Type": "text/plain" }, body });
    const text = await response.text();
    if (!response.ok || !looksLikeBase64(text)) throw serverPageError(response.status, text);
    const decoded = Buffer.from(text, "base64").toString("latin1");
    return MessageClass.decode(decoded, message.supportsPartedResponseSegments ? message.orderResponseSegId : undefined);
  };
  HttpProto[httpKey] = true;
}

const PRODUCT_VERSION = "0.1.0";
const SESSION_TTL_MS = 5 * 60_000;
const STATEMENT_DAYS = 30;
const MAX_ACCOUNTS = 5;
const MAX_STATUS_REQUESTS = 60;
const MAX_FAILED_LOGINS = 2; // the first attempt plus at most one retry
const LOGIN_LOCK_MS = 30 * 60_000;

// Steps of one fetch. Every step opens its own FinTS dialog, i.e. its own PIN login.
type Step = { kind: "sync"; round: 1 | 2 } | { kind: "statements"; index: number };

type Session = {
  bank: string;
  client: FintsClientLike;
  options: FetchOptions;
  step: Step;
  accounts: BankAccount[];
  results: AccountOverview[];
  answers: BankAnswerInfo[];
  statusRequests: number;
  pendingRef?: string;
  expires: number;
};

// Pending TAN steps live only in this process's memory. They hold the dialog state, never the PIN.
const sessions = new Map<string, Session>();
const failedLogins = new Map<string, { count: number; at: number }>();

// lib-fints prints the full bank response to the console when it cannot decode it. That text
// can contain the login name and account data, so it is dropped. Debug logging stays disabled.
const patched = Symbol.for("fimo.fintsConsoleFilter");
const consoleRef = console as Console & { [patched]?: boolean };
if (!consoleRef[patched]) {
  const original = console.error.bind(console);
  console.error = (...args: unknown[]) => {
    if (typeof args[0] === "string" && /^(Error decoding response message|Response Message Content)/.test(args[0])) return;
    original(...args);
  };
  consoleRef[patched] = true;
}

const defaultFactory: ClientFactory = (cfg, pin) =>
  new FinTSClient(FinTSConfig.forFirstTimeUse(cfg.productId, PRODUCT_VERSION, cfg.url, cfg.blz, cfg.user, pin));

const stepName = (step: Step) =>
  step.kind === "sync" ? (step.round === 1 ? "sync_initial" : "sync_tan_method") : `statements_${step.index + 1}`;

const day = (d: Date | undefined) => (d ? new Date(d).toISOString().slice(0, 10) : "");

// In SEPA bookings the remote account number is the counterparty's IBAN and the bank ID its BIC.
function counterpartyAccount(t: Statement["transactions"][number]) {
  const iban = normalizeIban(t.remoteAccountNumber ?? "");
  if (!isValidIban(iban)) return {};
  const bic = (t.remoteBankId ?? "").replace(/\s/g, "").toUpperCase();
  return { counterpartyIban: iban, ...(/^[A-Z0-9]{8}([A-Z0-9]{3})?$/.test(bic) ? { counterpartyBic: bic } : {}) };
}

function mapTransactions(statements: Statement[]): Transaction[] {
  return statements.flatMap((s) => s.transactions ?? []).map((t) => ({
    date: day(t.valueDate ?? t.entryDate),
    amount: Number(t.amount),
    counterparty: t.remoteName ?? "",
    reference: t.purpose ?? t.bookingText ?? "",
    ...counterpartyAccount(t),
  }));
}

function cleanupSessions(now = Date.now()) {
  for (const [id, s] of sessions) if (s.expires < now) sessions.delete(id);
}

export class FintsAdapter implements BankAdapter {
  constructor(private cfg: Config, private createClient: ClientFactory = defaultFactory) {}
  get id() { return this.cfg.id; }

  async fetchAccounts(pin: string, options: FetchOptions = {}): Promise<FetchResult> {
    cleanupSessions();
    const failures = failedLogins.get(this.cfg.id);
    if (failures && failures.count >= MAX_FAILED_LOGINS && Date.now() - failures.at < LOGIN_LOCK_MS) {
      throw new BankRequestError(
        "Two logins to this bank failed in a row. Fimo blocks further attempts for 30 minutes so that your PIN does not get locked. Check your PIN in the bank's own app first.",
        "login_guard", "sync_initial", this.diagnostics(undefined, []),
      );
    }
    const session: Session = {
      bank: this.cfg.id, client: this.createClient(this.cfg, pin), options, step: { kind: "sync", round: 1 },
      accounts: [], results: [], answers: [], statusRequests: 0, expires: Date.now() + SESSION_TTL_MS,
    };
    return this.withPin(session, pin, () => this.drive(session));
  }

  async continueWithTan(sessionId: string, pin: string, tan?: string): Promise<FetchResult> {
    cleanupSessions();
    const session = sessions.get(sessionId);
    if (!session || session.bank !== this.cfg.id) {
      throw new BankRequestError(
        "The TAN step expired or is unknown (it is kept for 5 minutes on one server instance). Start the fetch again.",
        "tan_session", "tan_continue", this.diagnostics(undefined, []),
      );
    }
    sessions.delete(sessionId);
    return this.withPin(session, pin, () => this.drive(session, { tan: tan || undefined }));
  }

  // The PIN is only present in the library config while a request is running.
  private async withPin<T>(session: Session, pin: string, run: () => Promise<T>): Promise<T> {
    session.client.config.pin = pin;
    try { return await run(); } finally { session.client.config.pin = undefined; }
  }

  private async drive(s: Session, resume?: { tan?: string }): Promise<FetchResult> {
    for (;;) {
      const name = stepName(s.step);
      let response: ClientResponse;
      recentReplies = [];
      try {
        response = resume ? await this.continueStep(s, resume.tan) : await this.startStep(s);
      } catch (e) {
        if (e instanceof BankRequestError) throw e;
        this.noteLogin(s, false);
        const trace = e instanceof NotFintsReplyError ? "" : libraryTrace(e);
        throw new BankRequestError(
          e instanceof Error ? e.message : "FinTS request failed.", "client", name,
          { ...this.diagnostics(s.client, s.answers), ...(trace ? { decodeFailure: { trace, replies: recentReplies } } : {}) },
          e instanceof Error ? e.constructor.name : "UnknownError",
        );
      }
      // Continuations (TAN entry, approval status checks) repeat similar answers; keep only the latest round.
      const label = resume ? `${name}_tan` : name;
      if (resume) s.answers = s.answers.filter((a) => a.step !== label);
      s.answers.push(...response.bankAnswers.map((a) => ({ step: label, code: a.code, text: a.text })));
      resume = undefined;

      if (!response.success) {
        this.noteLogin(s, false);
        throw new BankRequestError(this.rejectionMessage(s), "bank_rejected", name, this.diagnostics(s.client, s.answers));
      }
      if (s.step.kind === "sync" && s.step.round === 1) this.noteLogin(s, true);
      if (response.requiresTan) return this.pause(s, response);
      if (!this.completeStep(s, response)) {
        return { status: "done", accounts: s.results, ...this.diagnostics(s.client, s.answers) };
      }
    }
  }

  private startStep(s: Session): Promise<ClientResponse> {
    if (s.step.kind === "sync") return s.client.synchronize();
    const to = new Date();
    return s.client.getAccountStatements(s.accounts[s.step.index], new Date(to.getTime() - STATEMENT_DAYS * 864e5), to);
  }

  private continueStep(s: Session, tan?: string): Promise<ClientResponse> {
    const method = s.client.config.selectedTanMethod;
    if (method?.isDecoupled) {
      s.statusRequests++;
      const limit = method.decoupled?.maxStatusRequests || MAX_STATUS_REQUESTS;
      if (s.statusRequests > limit) {
        throw new BankRequestError("The approval was not confirmed in time. Start the fetch again.", "client",
          stepName(s.step), this.diagnostics(s.client, s.answers));
      }
      tan = undefined;
    } else if (!tan) {
      throw new BankRequestError("Enter the TAN shown by your bank.", "client", stepName(s.step), this.diagnostics(s.client, s.answers));
    }
    const ref = s.pendingRef ?? "";
    return s.step.kind === "sync" ? s.client.synchronizeWithTan(ref, tan) : s.client.getAccountStatementsWithTan(ref, tan);
  }

  private pause(s: Session, response: ClientResponse): FetchResult {
    if (!response.tanReference) {
      throw new BankRequestError("The bank requested a TAN without a reference.", "bank_rejected", stepName(s.step),
        this.diagnostics(s.client, s.answers));
    }
    s.pendingRef = response.tanReference;
    s.expires = Date.now() + SESSION_TTL_MS;
    const sessionId = randomUUID();
    sessions.set(sessionId, s);
    const method = s.client.config.selectedTanMethod;
    const decoupled = method?.decoupled;
    const photo = response.tanPhoto ?
      `data:${response.tanPhoto.mimeType};base64,${Buffer.from(response.tanPhoto.image).toString("base64")}` : null;
    return {
      status: "tan_required", sessionId, challenge: response.tanChallenge ?? "", decoupled: !!method?.isDecoupled,
      tanMediaName: response.tanMediaName ?? null, photo,
      pollAfterSeconds: Math.max(2, s.statusRequests === 0 ?
        decoupled?.waitingSecondsBeforeFirstStatusRequest ?? 0 : decoupled?.waitingSecondsBetweenStatusRequests ?? 0),
      ...this.diagnostics(s.client, s.answers),
    };
  }

  // Records the result of a finished step and moves on. Returns false when everything is done.
  private completeStep(s: Session, response: ClientResponse): boolean {
    s.statusRequests = 0;
    const { client, step, options } = s;
    if (step.kind === "sync" && step.round === 1) {
      const ids = client.config.bankingInformation.bpd?.availableTanMethodIds ?? [];
      if (!ids.length) {
        throw new BankRequestError("The bank did not offer any TAN method for this login.", "bank_rejected",
          stepName(step), this.diagnostics(client, s.answers));
      }
      client.selectTanMethod(options.tanMethodId && ids.includes(options.tanMethodId) ? options.tanMethodId : ids[0]);
      s.step = { kind: "sync", round: 2 };
      return true;
    }
    if (step.kind === "sync") {
      const method = client.config.selectedTanMethod;
      const media = method?.activeTanMedia ?? [];
      if (media.length) client.selectTanMedia(options.tanMedia && media.includes(options.tanMedia) ? options.tanMedia : media[0]);
      s.accounts = (client.config.bankingInformation.upd?.bankAccounts ?? [])
        .filter((a) => client.canGetAccountStatements(a)).slice(0, MAX_ACCOUNTS);
      if (!s.accounts.length) return false;
      s.step = { kind: "statements", index: 0 };
      return true;
    }
    const account = s.accounts[step.index];
    const statements = (response as ClientResponse & { statements?: Statement[] }).statements ?? [];
    const last = statements[statements.length - 1];
    s.results.push({
      iban: account.iban ?? null,
      label: account.product || account.accountType,
      currency: last?.closingBalance?.currency ?? account.currency ?? "EUR",
      balance: last?.closingBalance?.value === undefined ? null : Number(last.closingBalance.value),
      transactions: mapTransactions(statements),
    });
    if (step.index + 1 >= s.accounts.length) return false;
    s.step = { kind: "statements", index: step.index + 1 };
    return true;
  }

  // Only the first dialog checks the PIN for the first time; count its outcome per bank.
  private noteLogin(s: Session, ok: boolean) {
    if (!(s.step.kind === "sync" && s.step.round === 1)) return;
    if (ok) { failedLogins.delete(this.cfg.id); return; }
    const prev = failedLogins.get(this.cfg.id);
    failedLogins.set(this.cfg.id, { count: (prev?.count ?? 0) + 1, at: Date.now() });
  }

  private rejectionMessage(s: Session): string {
    const codes = s.answers.map((a) => String(a.code).padStart(4, "0"));
    if (codes.includes("9078")) {
      return "The bank rejected this app's FinTS product registration (9078). Banks adopt new registrations with a delay; check FINTS_PRODUCT_ID and try again later.";
    }
    if (codes.some((c) => loginFailureCodes.has(c))) {
      return "The bank rejected the login. Do not retry until you have checked your PIN and login name, or the PIN may be locked.";
    }
    return "The bank rejected the request. See the bank's messages below.";
  }

  private diagnostics(client: FintsClientLike | undefined, answers: BankAnswerInfo[]): BankDiagnostics {
    const config = client?.config;
    const method = config?.selectedTanMethod;
    return {
      tanMethods: (config?.availableTanMethods ?? []).map((m) => ({ id: m.id, name: m.name, decoupled: m.isDecoupled })),
      selectedTanMethodId: method?.id ?? null,
      tanMedia: method?.activeTanMedia ?? [],
      selectedTanMedia: config?.tanMediaName ?? null,
      bankAnswers: answers,
      bankMessages: config?.bankingInformation.bankMessages ?? [],
    };
  }
}
