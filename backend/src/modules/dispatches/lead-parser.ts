const EMAIL_REGEX = /^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/;

export interface ParsedLead {
  email: string;
  name: string | null;
}

export interface LeadParseResult {
  validLeads: ParsedLead[];
  invalidEntries: string[];
  totalDetected: number;
}

export function parseLeadContent(rawText: string): LeadParseResult {
  const lines = rawText
    .replace(/\r\n/g, "\n")
    .split(/\n+/)
    .map((line) => line.trim())
    .filter(Boolean);

  const seen = new Set<string>();
  const validLeads: ParsedLead[] = [];
  const invalidEntries: string[] = [];

  for (let lineIdx = 0; lineIdx < lines.length; lineIdx++) {
    const line = lines[lineIdx];
    const cells = line
      .split(/[,;\t]+/)
      .map((c) => c.replace(/^["']|["']$/g, "").trim())
      .filter(Boolean);

    if (cells.length === 0) continue;

    // Skip common CSV header lines
    if (
      lineIdx === 0 &&
      cells.some((c) => /^(email|email_address|e-mail|recipient)$/i.test(c))
    ) {
      continue;
    }

    const emailCell = cells.find((c) => EMAIL_REGEX.test(c));
    if (emailCell) {
      const normalized = emailCell.toLowerCase();
      if (!seen.has(normalized)) {
        seen.add(normalized);
        const nameCell = cells.find((c) => c !== emailCell && !c.includes("@")) ?? null;
        validLeads.push({ email: normalized, name: nameCell });
      }
      continue;
    }

    for (const token of cells) {
      if (token.includes("@")) {
        invalidEntries.push(token);
      }
    }
  }

  return {
    validLeads,
    invalidEntries,
    totalDetected: validLeads.length,
  };
}
