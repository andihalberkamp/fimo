import { eurCents, formatDate } from "./money";
import type { Transfer } from "./transfers";

export const statusBadge: Record<Transfer["status"], [string, string]> = {
  scheduled: ["Scheduled", ""], ready: ["Ready to approve", "amber"], done: ["Done", "ok"], cancelled: ["Cancelled", ""],
};

export const triggerText = (t: Transfer) => t.triggerType === "date"
  ? `On ${formatDate(t.executeOn)}`
  : `When ${t.bank} balance ≥ ${eurCents(t.balanceThresholdCents ?? 0)}`;
