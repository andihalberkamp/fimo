import { apiRoute } from "@/lib/api";
import { latestBalances } from "@/lib/bankData";
import { monthlySpending, spendingByCategory, transferStats } from "@/lib/dashboard";
import { getStats, upcomingInvoices } from "@/lib/invoices";
import { recentNotifications } from "@/lib/notify";

export const GET = apiRoute("dashboard", async () => {
  const [stats, balances, months, categories, transfers, upcoming, notifications] = await Promise.all([
    getStats(), latestBalances(), monthlySpending(), spendingByCategory(30), transferStats(), upcomingInvoices(5), recentNotifications(5),
  ]);
  return { stats, balances, months, categories, transfers, upcoming, notifications };
});
