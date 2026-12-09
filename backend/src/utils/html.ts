import sanitizeHtml from "sanitize-html";

/**
 * Sanitizes outbound email HTML while preserving standard formatting tags and inline styles.
 */
export function sanitizeEmailHtml(dirtyHtml: string): string {
  return sanitizeHtml(dirtyHtml, {
    allowedTags: sanitizeHtml.defaults.allowedTags.concat([
      "img",
      "h1",
      "h2",
      "h3",
      "u",
      "span",
    ]),
    allowedAttributes: {
      ...sanitizeHtml.defaults.allowedAttributes,
      "*": ["style", "class"],
      img: ["src", "alt", "width", "height"],
      a: ["href", "target", "rel"],
    },
  });
}

/**
 * Strips HTML markup, scripts, and styles into normalized plain text.
 */
export function stripHtmlToPlainText(html: string): string {
  return html
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Produces a short plain-text preview snippet from email HTML content.
 */
export function buildTextSnippet(html: string, maxLength = 180): string {
  return stripHtmlToPlainText(html).slice(0, maxLength);
}
