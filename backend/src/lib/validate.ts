import sanitizeHtml from "sanitize-html";

// Sanitized rich text for CMS/blog/policy content: strip scripts, event handlers, iframes.
export function sanitizeRichText(html: string): string {
  return sanitizeHtml(html, {
    allowedTags: ["p", "br", "strong", "em", "u", "s", "a", "ul", "ol", "li", "h1", "h2", "h3", "h4", "blockquote", "code", "pre", "img", "table", "thead", "tbody", "tr", "th", "td", "hr", "span", "div"],
    allowedAttributes: {
      a: ["href", "title", "rel"],
      img: ["src", "alt", "width", "height"],
      "*": ["class"],
    },
    allowedSchemes: ["http", "https", "mailto"],
    transformTags: {
      a: (tagName, attribs) => ({ tagName, attribs: { ...attribs, rel: "noopener noreferrer" } }),
    },
  });
}

export function validateAttributes(values: Record<string, unknown>, defs: { key: string; type: string; required: boolean; validation?: unknown }[]): string[] {
  const errors: string[] = [];
  for (const def of defs) {
    const v = values[def.key];
    if (v === undefined || v === null || v === "") {
      if (def.required) errors.push(`${def.key} is required`);
      continue;
    }
    const val = def.validation as { min?: number; max?: number; pattern?: string; allowedValues?: unknown[] } | undefined;
    switch (def.type) {
      case "INTEGER":
        if (!Number.isInteger(Number(v))) errors.push(`${def.key} must be an integer`);
        break;
      case "DECIMAL":
        if (Number.isNaN(Number(v))) errors.push(`${def.key} must be a number`);
        break;
      case "BOOLEAN":
        if (typeof v !== "boolean") errors.push(`${def.key} must be a boolean`);
        break;
      case "SINGLE_SELECT":
        if (val?.allowedValues && !val.allowedValues.includes(v)) errors.push(`${def.key} has an invalid value`);
        break;
      case "MULTI_SELECT":
        if (!Array.isArray(v)) errors.push(`${def.key} must be an array`);
        else if (val?.allowedValues && v.some((x) => !val.allowedValues!.includes(x))) errors.push(`${def.key} has an invalid value`);
        break;
      case "DATE":
        if (Number.isNaN(Date.parse(String(v)))) errors.push(`${def.key} must be a date`);
        break;
      default:
        break;
    }
    if (typeof v === "number" && val) {
      if (val.min !== undefined && v < val.min) errors.push(`${def.key} must be >= ${val.min}`);
      if (val.max !== undefined && v > val.max) errors.push(`${def.key} must be <= ${val.max}`);
    }
    if (typeof v === "string" && val?.pattern && !new RegExp(val.pattern).test(v)) errors.push(`${def.key} does not match the required pattern`);
  }
  return errors;
}
