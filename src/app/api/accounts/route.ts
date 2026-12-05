import { NextResponse } from "next/server";
import { handleBankRequest } from "@/lib/bankRequest";

// Decoupled approval and multi-account fetches can take a while.
export const maxDuration = 60;

// Request shapes: see handleBankRequest.
export async function POST(req: Request) {
  const { status, body } = await handleBankRequest(() => req.json(), "/api/accounts");
  return NextResponse.json(body, { status });
}
