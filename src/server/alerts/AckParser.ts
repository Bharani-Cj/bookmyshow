/**
 * Decides whether a WhatsApp reply means "stop ringing".
 * Accepts: OK, okay, ack, stop, got it, done, yes, 👍, ✅ — optionally with the 4-digit code
 * ("OK 4821"), and the Meta reply-button id ("ack:4821").
 */
export class AckParser {
  private static readonly WORDS = /^\s*(ok(ay)?|k|ack(nowledged?)?|stop|got\s*it|done|yes|y|seen|booked|👍|✅|👌)\b/iu;
  private static readonly EMOJI = /^\s*(👍|✅|👌|🙏)/u;

  static parse(text: string): { ack: boolean; code?: string } {
    const t = String(text ?? '').trim();
    const button = /^ack:(\d{4})$/i.exec(t);
    if (button) return { ack: true, code: button[1] };
    const code = /\b(\d{4})\b/.exec(t)?.[1];
    if (AckParser.WORDS.test(t) || AckParser.EMOJI.test(t)) return { ack: true, code };
    if (/^\d{4}$/.test(t)) return { ack: true, code: t };
    return { ack: false };
  }
}
