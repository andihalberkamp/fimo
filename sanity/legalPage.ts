// Sanity schema: register it in the Studio's schemaTypes. Create two documents with slugs "imprint" and "terms".
export const legalPage = {
  name: "legalPage", title: "Legal page", type: "document",
  fields: [
    { name: "title", type: "string", title: "Title" },
    { name: "slug", type: "slug", title: "Slug", options: { source: "title" } },
    { name: "body", type: "text", title: "Text", rows: 20 },
  ],
};
