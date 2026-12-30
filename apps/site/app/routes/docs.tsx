import { useFumadocsLoader } from "fumadocs-core/source/client";
import { DocsLayout } from "fumadocs-ui/layouts/docs";
import { DocsBody, DocsDescription, DocsPage, DocsTitle, MarkdownCopyButton, ViewOptionsPopover } from "fumadocs-ui/layouts/docs/page";
import { use } from "react";
import { useMDXComponents } from "@/components/mdx";
import { baseOptions } from "@/lib/layout.shared";
import { pageMeta } from "@/lib/seo";
import { getPageMarkdownUrl, gitConfig } from "@/lib/shared";
import { docs, source } from "@/lib/source";
import type { Route } from "./+types/docs";

export async function loader({ params }: Route.LoaderArgs) {
  const slugs = params["*"].split("/").filter((v) => v.length > 0);
  const page = source.getPage(slugs);
  if (!page) throw new Response("Not found", { status: 404 });

  return {
    path: page.path,
    url: page.url,
    title: page.data.title,
    description: page.data.description,
    markdownUrl: getPageMarkdownUrl(page).url,
    pageTree: await source.serializePageTree(source.getPageTree()),
  };
}

// One title and description per page. Rendering them inside the page as well left the root's generic title first.
export function meta({ loaderData }: Route.MetaArgs) {
  if (!loaderData) return [{ title: "Docs · GridCue" }];
  return pageMeta({
    title: `${loaderData.title} · GridCue`,
    description: loaderData.description ?? "GridCue developer docs.",
    path: loaderData.url,
  });
}

function Content({ path, markdownUrl }: { path: string; markdownUrl: string }) {
  const page = docs.getPage(path);
  if (!page) throw new Error(`unknown page: ${path}`);

  // content is loaded lazily, call `page.preload()` in your loader to avoid suspending
  const { toc } = use(page.load());
  const Mdx = page.body;

  return (
    <DocsPage toc={toc} full={page.full}>
      <DocsTitle>{page.title}</DocsTitle>
      <DocsDescription>{page.description}</DocsDescription>
      <div className="flex flex-row gap-2 items-center border-b -mt-4 pb-6">
        <MarkdownCopyButton markdownUrl={markdownUrl} />
        <ViewOptionsPopover
          markdownUrl={markdownUrl}
          githubUrl={`https://github.com/${gitConfig.user}/${gitConfig.repo}/blob/${gitConfig.branch}/apps/site/content/docs/${path}`}
        />
      </div>
      <DocsBody>
        <Mdx components={useMDXComponents()} />
      </DocsBody>
    </DocsPage>
  );
}

// The pinned sidebar takes the same floating card as Fumadocs' hover panel in the collapsed state
// (fumadocs-ui layouts/docs/slots/sidebar.js), so pinning and collapsing never move or reshape it.
const pinnedSidebarCard =
  "data-[collapsed=false]:inset-y-2 data-[collapsed=false]:w-(--fd-sidebar-width) data-[collapsed=false]:rounded-xl data-[collapsed=false]:border data-[collapsed=false]:shadow-lg data-[collapsed=false]:translate-x-2 rtl:data-[collapsed=false]:-translate-x-2";

export default function Page({ loaderData }: Route.ComponentProps) {
  const { pageTree, path, markdownUrl } = useFumadocsLoader(loaderData);

  return (
    <DocsLayout {...baseOptions()} tree={pageTree} sidebar={{ className: pinnedSidebarCard }}>
      <Content path={path} markdownUrl={markdownUrl} />
    </DocsLayout>
  );
}
