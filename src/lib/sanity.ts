import { createClient } from "next-sanity";

export const sanity = createClient({
  projectId: process.env.NEXT_PUBLIC_SANITY_PROJECT_ID!,
  dataset: process.env.NEXT_PUBLIC_SANITY_DATASET || "production",
  apiVersion: "2024-01-01",
  useCdn: true,
});

export const getLegalPage = (slug: string) =>
  sanity.fetch<{ title: string; body: string } | null>(
    `*[_type=="legalPage" && slug.current==$slug][0]{title, body}`, { slug });
