import { Fragment, type ReactNode } from "react";
import { BRAND, EmailLayout, calloutVariants, headingStyle } from "./_layout/EmailLayout";

export interface BrandedTextEmailProps {
  preview: string;
  /**
   * Pre-rendered HTML body — used by the templated message engine
   * (e.g. birthday cron) so it can keep its own templating but still get
   * the branded shell.
   */
  htmlBody: string;
  /** Styled pieces (details table, button) dropped in where the body has `blockMarker(name)`. */
  blocks?: Record<string, ReactNode>;
}

export const blockMarker = (name: string) => `<!--block:${name}-->`;

const bodyStyle = { fontSize: "15px", lineHeight: "24px", color: BRAND.body };

const inlineCss = (style: Record<string, string | number>) =>
  Object.entries(style)
    .map(([k, v]) => `${k.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`)}:${String(v).replace(/"/g, "'")}`)
    .join(";");

/** Admin-written HTML stays plain: a bare <h2> becomes the brand heading, <blockquote> the yellow callout. */
const brandTags = (html: string) =>
  html
    .replace(/<h2>/g, `<h2 class="ph-heading" style="${inlineCss(headingStyle)}">`)
    .replace(/<blockquote>/g, `<blockquote style="${inlineCss(calloutVariants.info)}">`);

export function BrandedTextEmail({ preview, htmlBody, blocks = {} }: BrandedTextEmailProps) {
  // split with a capture group: [html, blockName, html, blockName, html, ...]
  const parts = htmlBody.split(/<!--block:(\w+)-->/);
  return (
    <EmailLayout preview={preview}>
      {parts.map((part, i) =>
        i % 2 ? (
          <Fragment key={i}>{blocks[part]}</Fragment>
        ) : (
          part.trim() && <div key={i} style={bodyStyle} dangerouslySetInnerHTML={{ __html: brandTags(part) }} />
        ),
      )}
    </EmailLayout>
  );
}

export default BrandedTextEmail;
