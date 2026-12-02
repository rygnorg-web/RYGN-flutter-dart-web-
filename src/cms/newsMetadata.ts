export const NEWS_TYPES = [
  'Education',
  'Humanitarian',
  'Advocacy',
  'Community',
  'Press Release',
  'Field Dispatch',
] as const;

export type NewsArticleType = (typeof NEWS_TYPES)[number];

export function formatNewsSubtitle(newsType: string, leadOrDate: string): string {
  const cleanType = newsType.trim() || 'Community';
  const cleanLead = leadOrDate.trim();
  const combined = cleanLead ? `${cleanType} · ${cleanLead}` : cleanType;
  return combined.slice(0, 500);
}

export function parseNewsSubtitle(
  subtitle: string,
  fallbackType = 'Community'
): { newsType: string; summaryText: string } {
  const raw = (subtitle || '').trim();
  if (!raw) {
    return { newsType: fallbackType, summaryText: '' };
  }

  const separatorIdx = raw.indexOf('·');
  if (separatorIdx > 0) {
    const candidateType = raw.slice(0, separatorIdx).trim();
    const rest = raw.slice(separatorIdx + 1).trim();
    if (candidateType.length >= 2 && candidateType.length <= 40) {
      return {
        newsType: candidateType,
        summaryText: rest,
      };
    }
  }

  const matchedBuiltIn = NEWS_TYPES.find(
    t => t.toLowerCase() === raw.toLowerCase()
  );
  if (matchedBuiltIn) {
    return { newsType: matchedBuiltIn, summaryText: '' };
  }

  return {
    newsType: fallbackType,
    summaryText: raw,
  };
}
