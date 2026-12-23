/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */
// One clean version of what the partner says. The same text is shown, stored,
// read aloud and compared with the microphone, so an emoji read out by the
// voice ("winking face") can never come back as something the user said.

// Signs such as © or ™ count as pictographs too, but they are ordinary text.
const PICTOGRAPH = '(?![©®™‼⁉])\\p{Extended_Pictographic}';
const EMOJI = new RegExp(
  `(?:${PICTOGRAPH}|\\p{Regional_Indicator})` +
    `(?:[\\u{FE0E}\\u{FE0F}\\u{20E3}\\p{Emoji_Modifier}\\u{E0020}-\\u{E007F}]|\\u{200D}\\p{Extended_Pictographic})*` +
    '|[\\u{FE0F}\\u{20E3}\\p{Emoji_Modifier}]',
  'gu',
);
const EMOTICON = /(^|\s)(?:[:;=]['-]?[)(DPp3]+|\^[_.]?\^|<3)(?=$|[\s.,!?])/g;
const SHORTCODE = /:[a-z][a-z0-9_+-]{2,}:/g;

export function stripEmoji(text: string): string {
  return text
    .replace(EMOJI, ' ')
    .replace(SHORTCODE, ' ')
    .replace(EMOTICON, '$1')
    .replace(/[^\S\n]+/g, ' ')
    .replace(/ +([.,!?;:…。、！？])/g, '$1')
    .trim();
}

const EMOTION_TAG = /\[(?:happy|sad|angry|surprised|relaxed|neutral)\]/gi;
/** Gestures some models act out, such as "*smiles*" or "(mỉm cười)". */
const GESTURE =
  /[*(（]\s*(?:mỉm cười|cười|nháy mắt|gật đầu|smil|wink|nod|giggl|laugh|chuckl|blush|微笑|笑|ウインク|うなず)[^*()（）\n]{0,40}[*)）]/giu;
/** Models that continue the script write the user's next line themselves. */
const INVENTED_TURN = /(?:\s*\||\n)\s*(?:User|Người dùng|ユーザー)\s*[:：][\s\S]*$/i;

/** Reduce a partner reply to the words that should be shown, stored and spoken. */
export function toSpokenText(text: string): string {
  return stripEmoji(
    text
      .replace(INVENTED_TURN, '')
      .replace(/^\s*\[[a-z]+\]\s*/i, '')
      .replace(EMOTION_TAG, ' ')
      .replace(/^\s*(?:Assistant|Miko)\s*[:：]\s*/i, '')
      .replace(GESTURE, ' ')
      .replace(/[*_`#>~]+/g, ''),
  )
    .replace(/\s+/g, ' ')
    .trim();
}
