export interface BoardMemberDetails {
  contact: string;
  phone: string;
  bio: string;
}

export function formatBoardMemberBody(details: BoardMemberDetails): string {
  const lines: string[] = [];
  const contact = details.contact.trim();
  const phone = details.phone.trim();
  const bio = details.bio.trim();

  if (contact) lines.push(`Contact: ${contact}`);
  if (phone) lines.push(`Phone: ${phone}`);
  if (bio) {
    if (lines.length > 0) lines.push('');
    lines.push(bio);
  }
  return lines.join('\n').slice(0, 100000);
}

export function parseBoardMemberBody(rawBody: string): BoardMemberDetails {
  const text = (rawBody || '').trim();
  if (!text) {
    return { contact: '', phone: '', bio: '' };
  }

  let contact = '';
  let phone = '';
  const bioLines: string[] = [];

  for (const line of text.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!contact && /^contact\s*:/i.test(trimmed)) {
      contact = trimmed.replace(/^contact\s*:/i, '').trim();
      continue;
    }
    if (!phone && /^(phone|tel|phone number)\s*:/i.test(trimmed)) {
      phone = trimmed.replace(/^(phone|tel|phone number)\s*:/i, '').trim();
      continue;
    }
    bioLines.push(line);
  }

  return {
    contact,
    phone,
    bio: bioLines.join('\n').trim(),
  };
}
