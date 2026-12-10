import type { MetaDescriptor } from "react-router";

export const siteOrigin = "https://gridcue.dev";

/**
 * A page's title, description, canonical URL and link-card tags. A route's `meta` replaces the root's, so every
 * route returns the whole set. The canonical URL points Previews and other copies of a page at gridcue.dev.
 */
export function pageMeta({ title, description, path }: { title: string; description: string; path: string }): MetaDescriptor[] {
  const url = path === "/" ? siteOrigin : `${siteOrigin}${path}`;
  return [
    { title },
    { name: "description", content: description },
    { tagName: "link", rel: "canonical", href: url },
    { property: "og:title", content: title },
    { property: "og:description", content: description },
    { property: "og:url", content: url },
  ];
}
