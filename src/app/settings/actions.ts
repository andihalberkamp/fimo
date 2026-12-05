"use server";
import { revalidatePath } from "next/cache";
import { revokeDevice } from "@/lib/apiAuth";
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

export async function disconnectDevice(f: FormData) {
  const id = String(f.get("id"));
  if (/^[0-9a-f-]{36}$/i.test(id)) await revokeDevice(id);
  revalidatePath("/settings");
}
