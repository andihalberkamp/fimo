import { apiRoute } from "@/lib/api";
import { recentNotifications } from "@/lib/notify";

export const GET = apiRoute("notifications", async (req) => {
  const limit = Math.min(Math.max(Number(new URL(req.url).searchParams.get("limit")) || 30, 1), 100);
  return { notifications: await recentNotifications(limit) };
});
