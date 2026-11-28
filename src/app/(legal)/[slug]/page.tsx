import { notFound } from "next/navigation";
import { getLegalPage } from "@/lib/sanity";

export const revalidate = 300;

export default async function Legal({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  if (!["imprint", "terms"].includes(slug)) notFound();
  const page = await getLegalPage(slug);
  return (
    <article className="legal">
      <div className="page-head"><div><p className="eyebrow">Legal</p><h1>{page?.title ?? (slug === "imprint" ? "Imprint" : "Terms")}</h1></div></div>
      <div className="body">{page?.body ?? "Content coming soon (manage it in Sanity)."}</div>
    </article>
  );
}
