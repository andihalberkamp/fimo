import { NextResponse } from "next/server";
import { notify } from "@/lib/notify";

export async function POST() {
  const result = await notify({ kind: "test", title: "Test notification", body: "Notifications from fimo work on this device.", url: "/settings" });
  return NextResponse.json(result);
}
