import { t } from '../i18n/t';

export type MentorErrorKind = 'key' | 'limit' | 'model' | 'timeout' | 'network' | 'no_key' | 'unknown';

/** Classifies a raw provider/server error so the panel can say what happened in plain words. */
export function classifyMentorError(raw: string): MentorErrorKind {
  const s = raw.toLowerCase();
  if (s === 'no_key') return 'no_key';
  if (
    /invalid[^a-z]*(x-)?api[- _]?key|api key not valid|incorrect api key|invalid authentication|unauthori[sz]ed|authentication|permission|forbidden|http 40[13]\b|no auth credentials/.test(
      s,
    )
  ) {
    return 'key';
  }
  if (/http 429|rate.?limit|quota|insufficient|credits|billing|too many requests/.test(s)) return 'limit';
  if (/model[^.]*(not found|does not exist|not available|unknown)|no endpoints found|http 404|invalid model/.test(s)) {
    return 'model';
  }
  if (/timeout|timed out|abort/.test(s)) return 'timeout';
  if (/failed to fetch|networkerror|network error|load failed|econn|offline/.test(s)) return 'network';
  return 'unknown';
}

export interface MentorErrorView {
  title: string;
  message: string;
  /** Raw technical text, shown collapsed. */
  detail: string;
}

export function describeMentorError(raw: string, providerLabel: string | null): MentorErrorView {
  const kind = classifyMentorError(raw);
  const provider = providerLabel ?? t('mentor.err.providerFallback');
  return {
    title: t('mentor.err.title'),
    message: t(`mentor.err.${kind}`).replace('{provider}', provider),
    detail: raw.slice(0, 400),
  };
}

/** Friendly message + collapsed technical detail, built with DOM text nodes only. */
export function renderMentorError(host: HTMLElement, view: MentorErrorView): void {
  host.replaceChildren();
  const msg = document.createElement('p');
  msg.className = 'sdq-mentor__err';
  msg.setAttribute('data-testid', 'mentor-error-message');
  msg.textContent = view.message;
  host.append(msg);
  if (view.detail) {
    const details = document.createElement('details');
    details.className = 'sdq-mentor__err-detail';
    const summary = document.createElement('summary');
    summary.textContent = t('mentor.err.detail');
    const code = document.createElement('code');
    code.setAttribute('data-testid', 'mentor-error-detail');
    code.textContent = view.detail;
    details.append(summary, code);
    host.append(details);
  }
}
