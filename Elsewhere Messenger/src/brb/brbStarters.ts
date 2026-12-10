// Starter lines for brb.exe, word for word from docs/away-message-maker/DESIGN.md (Cyber's voice).
// No song lyrics here: people can type their own.

export type StarterMood = 'emo' | 'flirty' | 'sleepy' | 'chaotic' | 'cryptic' | 'horoscope'

export const BRB_STARTERS: { mood: StarterMood; lines: string[] }[] = [
  { mood: 'emo', lines: [
    '~*if u need me im in my room listening 2 the same song 47 times*~',
    'not ignoring u, just ignoring everyone',
    'my heart is on airplane mode',
    'gone. pls dont check on me (check on me)',
    '~*sad girl hours*~ brb never',
    'writing poetry about u in my notes app',
  ] },
  { mood: 'flirty', lines: [
    'away but thinking abt u (dont make it weird)',
    'out getting cute. back soon to ruin ur day',
    'if this is my crush… hiiii',
    'brb fixing my lipgloss for nobody in particular',
    'message me something nice and maybe ill come back',
    'away. but for u? i could be persuaded',
  ] },
  { mood: 'sleepy', lines: [
    'zzz… if this is important leave a message after the yawn',
    'napping. do not perceive me',
    'asleep. dreaming in 240p',
    'power nap: day 3',
    'gone to bed. the bed won.',
    "zzz. wake me up when it's 2007",
  ] },
  { mood: 'chaotic', lines: [
    'currently: banned from the group chat. again.',
    'brb committing to a bit',
    'out causing problems. back to cause more',
    'away. do not ask what happened at the mall',
    'my phone is at 2% and so am i',
    "fighting a pigeon. it's personal",
  ] },
  { mood: 'cryptic', lines: [
    "it's 3:33. you know why.",
    'the signal is getting closer',
    "don't answer if it calls back",
    'i saw the static move',
    'away until the transmission ends',
    'check the guestbook. something signed it.',
  ] },
  { mood: 'horoscope', lines: [
    'mercury is in retrograde and so am i',
    'my moon sign said stay in bed',
    'the stars said log off. i listened',
    'scorpio season: do not text me',
    'busy manifesting. leave ur vibes at the tone',
    "my rising sign is 'away'",
  ] },
]

export const MAX_AWAY_LENGTH = 280
