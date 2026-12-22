// A list the suffixes catch that is not a vault-path filter, named in the rule's `allowedNames` option.
interface Settings {
  readonly sitemapPaths: readonly string[];
}

export function isSitemapRequest(requestPath: string, settings: Settings): boolean {
  return settings.sitemapPaths.some((sitemapPath) => requestPath.startsWith(sitemapPath));
}
