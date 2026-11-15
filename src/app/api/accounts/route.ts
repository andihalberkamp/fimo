import { NextResponse } from "next/server";
import { getAdapter } from "@/lib/banks";

export async function POST(req: Request) {
  try {
    const { bank, pin } = await req.json();
    return NextResponse.json(await getAdapter(String(bank)).overview(String(pin)));
  } catch (e) {
    // return the error text without the PIN
    return NextResponse.json({ error: e instanceof Error ? e.message : "Request failed." }, { status: 502 });
  }
}
