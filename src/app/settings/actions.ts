"use server";
import { revalidatePath } from "next/cache";
import { deletePin } from "@/lib/bankData";
import { disconnectMail } from "@/lib/mail/graph";

export async function forgetPin(f: FormData) {
  const bank = String(f.get("bank"));
  if (bank === "postbank" || bank === "unicredit") await deletePin(bank);
  revalidatePath("/settings"); revalidatePath("/accounts");
}

export async function disconnectMailbox() {
  await disconnectMail();
  revalidatePath("/settings");
}
