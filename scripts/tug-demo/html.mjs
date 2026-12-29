// Puts the demo into one HTML document and checks that it asks for nothing outside itself (`pnpm demo:tug`). Pure code.

/** Keeps a script from ending its own element, or from opening a comment that would hide the end. */
export const escapeScript = (/** @type {string} */ js) =>
  js.replace(/<\/(script)/gi, "<\\/$1").replace(/<!--/g, "<\\!--");

const escapeStyle = (/** @type {string} */ css) => css.replace(/<\/(style)/gi, "<\\/$1");

/** The season cursors of the app's CSS are not part of the demo. */
export const dropSeasonAssets = (/** @type {string} */ css) =>
  css.replace(/url\(\s*(["']?)\/seasons\/[^)]*\1\s*\)/g, "url(data:,)");

/**
 * What in the styles or the markup would be fetched. Text inside the script is not looked at: the script's requests are
 * checked by running the file.
 * @param {string} html @returns {string[]}
 */
export function remoteReferences(html) {
  const found = [];
  const markup = html.replace(/(<script\b[^>]*>)[\s\S]*?<\/script>/gi, "$1</script>");
  for (const m of markup.matchAll(/<style\b[^>]*>([\s\S]*?)<\/style>/gi)) {
    for (const url of m[1].matchAll(/url\(\s*["']?(?!data:|#)([^"')]*)/gi)) found.push(url[1]);
    for (const at of m[1].matchAll(/@import\b[^;]*/gi)) found.push(at[0]);
  }
  const tags = markup.replace(/(<style\b[^>]*>)[\s\S]*?<\/style>/gi, "$1</style>");
  for (const m of tags.matchAll(
    /<(?:script|link|img|image|source|iframe|video|audio|object|embed)\b[^>]*?\s(?:src|href|data|srcset)\s*=\s*["']?(?!data:|#)([^"'\s>]+)/gi,
  ))
    found.push(m[1]);
  return found;
}

/** @param {{ title: string, css: string, js: string }} parts */
export function assembleHtml({ title, css, js }) {
  const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<link rel="icon" href="data:,">
<title>${title}</title>
<style>
${escapeStyle(dropSeasonAssets(css))}
</style>
</head>
<body>
<div id="root"></div>
<script>
${escapeScript(js)}
</script>
</body>
</html>
`;
  const remote = remoteReferences(html);
  if (remote.length > 0) throw new Error(`The demo would fetch: ${remote.slice(0, 5).join(", ")}`);
  return html;
}
