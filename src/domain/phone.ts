/** Phone number helpers (E.164). Shared by UI (validation) and server (sending). */
export class Phone {
  /**
   * "98765 43210" → "+919876543210" (default country 91), "+1 415…" kept as-is,
   * "whatsapp:+91…" / "919876…" accepted. Returns null when it can't be a phone number.
   */
  static normalize(input: string, defaultCountry = '91'): string | null {
    let s = String(input ?? '').trim().replace(/^whatsapp:/i, '');
    const plus = s.startsWith('+') || s.startsWith('00');
    s = s.replace(/^00/, '').replace(/\D/g, '');
    if (!s) return null;
    if (!plus) {
      if (s.length === 11 && s.startsWith('0')) s = s.slice(1);
      if (s.length === 10) s = defaultCountry + s;
    }
    return s.length >= 10 && s.length <= 15 ? `+${s}` : null;
  }

  /** "+919876543210" → "919876543210" (Meta wants digits only). */
  static digits(e164: string): string {
    return e164.replace(/\D/g, '');
  }

  /** "+919876543210" → "+91 98••• ••210" */
  static mask(e164: string): string {
    const d = Phone.digits(e164);
    if (d.length < 8) return e164;
    const cc = d.length > 10 ? d.slice(0, d.length - 10) : '';
    const n = d.slice(cc.length);
    return `${cc ? `+${cc} ` : ''}${n.slice(0, 2)}••• ••${n.slice(-3)}`;
  }

  /** "+919876543210" → "+91 98765 43210" */
  static pretty(e164: string): string {
    const d = Phone.digits(e164);
    if (d.length === 12 && d.startsWith('91')) return `+91 ${d.slice(2, 7)} ${d.slice(7)}`;
    return e164;
  }
}
