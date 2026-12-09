# Properties settings

The plugin writes the aliases into the note's properties (the YAML frontmatter at the top of the note).

- Later mentions say properties.
- Works beside `Frontmatter Markdown Links` and Preserve Frontmatter Formatting.
- Reads `app.metadataCache.getFileCache(file)?.frontmatter`.
- See [[Frontmatter]] and <https://example.com/#frontmatter>.

> The reporter wrote: "my frontmatter vanished".

```yaml
# frontmatter
aliases: []
```
