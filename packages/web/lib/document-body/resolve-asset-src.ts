/**
 * The shared document-local asset resolution rule.
 *
 * Extracted VERBATIM from `components/organisms/DocumentBody.tsx` so the page
 * renderer and the unfurl derivation resolve a figure source through ONE pass:
 * an absolute `https?://` source passes through unchanged; anything else is
 * joined onto `assetBase` (the token-scoped `/d/<token>/assets` route), with a
 * trailing slash on the base and a leading slash on the source normalised
 * away. Because `DocumentBody` and the unfurl head's hero nomination both call
 * this one function, the hero can never point at an asset the body itself does
 * not serve (`07-ui-infrastructure.md:148`).
 */
export function resolveAssetSrc(src: string, assetBase: string): string {
  if (/^https?:\/\//.test(src)) return src;
  return `${assetBase.replace(/\/$/, "")}/${src.replace(/^\//, "")}`;
}
