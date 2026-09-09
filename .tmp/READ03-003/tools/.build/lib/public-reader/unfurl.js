// packages/web/lib/document-body/resolve-asset-src.ts
function resolveAssetSrc(src, assetBase) {
  if (/^https?:\/\//.test(src)) return src;
  return `${assetBase.replace(/\/$/, "")}/${src.replace(/^\//, "")}`;
}

// packages/web/lib/public-reader/unfurl.ts
var PUBLIC_DOCS_ORIGIN = process.env.PUBLIC_DOCS_ORIGIN;
function publishedInstantFromArticle(article) {
  const publishedFrom = typeof article.publishedAt === "string" && article.publishedAt.trim().length > 0 ? article.publishedAt : typeof article.date === "string" && article.date.trim().length > 0 ? article.date : typeof article.createdAt === "number" ? article.createdAt : 0;
  return new Date(publishedFrom);
}
function resolveUpdatedAt(article, publishedInstant) {
  const updatedAt = typeof article.updatedAt === "string" && article.updatedAt.trim().length > 0 ? article.updatedAt : publishedInstant.toISOString();
  return updatedAt;
}
function stripMarkdownToProse(markdown) {
  return markdown.replace(/```[\s\S]*?```/g, "").replace(/`[^`\n]+`/g, "").replace(/<script[\s\S]*?<\/script>/gi, "").replace(/<[^>]+>/g, "").replace(/!\[[^\]]*\]\([^)]*\)/g, "").replace(/\[([^\]]+)\]\([^)]*\)/g, "$1").replace(/^\s*#{1,6}\s+.*$/gm, "").replace(/^\s*>\s?/gm, "").replace(/^\s*[*\-+]\s+/gm, "").replace(/^\s*\d+\.\s+/gm, "").replace(/\*\*([^*]+)\*\*/g, "$1").replace(/__([^_]+)__/g, "$1").replace(/\*([^*]+)\*/g, "$1").replace(/_([^_]+)_/g, "$1").replace(/\s+/g, " ").trim();
}
function sentenceBoundedDescription(prose, title) {
  const MAX = 200;
  const window = prose.slice(0, MAX);
  let cut = -1;
  for (const term of [".", "!", "?"]) {
    const index = window.lastIndexOf(term);
    if (index > cut) cut = index;
  }
  let result = cut >= 0 ? window.slice(0, cut + 1).trim() : window.trim();
  if (cut < 0) {
    const space = result.lastIndexOf(" ");
    result = (space > 0 ? result.slice(0, space) : result).trim();
  }
  if (result.length === 0 || result === title) {
    result = window.trim();
  }
  return result;
}
function nominateHeroAsset(markdown, assetBase) {
  const markdownImage = /!\[[^\]]*\]\(([^)]+)\)/.exec(markdown);
  if (markdownImage) {
    const src = (markdownImage[1] ?? "").trim().split(/\s+/)[0];
    if (src) return resolveAssetSrc(src, assetBase);
  }
  const htmlImage = /<img[^>]*\bsrc=["']([^"']+)["']/.exec(markdown);
  if (htmlImage?.[1]) return resolveAssetSrc(htmlImage[1], assetBase);
  return null;
}
function deriveUnfurlMeta({
  article,
  token,
  servingOrigin
}) {
  const override = PUBLIC_DOCS_ORIGIN?.trim();
  const origin = override && override.length > 0 ? override.replace(/\/+$/, "") : servingOrigin;
  const title = typeof article.title === "string" ? article.title : "";
  const markdown = typeof article.content === "string" ? article.content : "";
  const publishedInstant = publishedInstantFromArticle(article);
  const publishedTime = publishedInstant.toISOString();
  const updatedAt = resolveUpdatedAt(article, publishedInstant);
  const description = sentenceBoundedDescription(
    stripMarkdownToProse(markdown),
    title
  );
  const pageUrl = `${origin}/d/${token}`;
  const imageUrl = `${origin}/d/${token}/opengraph-image?v=${updatedAt}`;
  return {
    title,
    description,
    alternates: { canonical: pageUrl },
    openGraph: {
      type: "article",
      title,
      description,
      url: pageUrl,
      images: [imageUrl],
      publishedTime
    },
    twitter: {
      card: "summary_large_image",
      title,
      description
    }
  };
}
export {
  deriveUnfurlMeta,
  nominateHeroAsset,
  publishedInstantFromArticle
};
