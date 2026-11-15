import { notFound } from "next/navigation";
import { getLegalPage } from "@/lib/sanity";

export const revalidate = 300;

export default async function Legal({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  if (!["imprint", "terms"].includes(slug)) notFound();
  const page = await getLegalPage(slug);
  return (
    <main>
      <h1>{page?.title ?? slug.toUpperCase()}</h1>
      <p style={{ whiteSpace: "pre-wrap" }}>{page?.body ?? "Content coming soon (manage it in Sanity)."}</p>
    </main>
  );
}
