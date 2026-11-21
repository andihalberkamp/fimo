import { defineQuery } from "next-sanity";
import { client } from "@/sanity/lib/client";

const LEGAL_PAGE_QUERY = defineQuery(
  `*[_type == "legalPage" && slug.current == $slug][0]{title, body}`
);

export const getLegalPage = (slug: string) =>
  client.fetch(LEGAL_PAGE_QUERY, { slug }, { next: { revalidate: 300 } });
