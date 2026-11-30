// ============================================
// Sign-in handoff pages: /desktop-signin (Yigly Desktop) and /extension-signin (browser extension).
// Keys are "handoff.name". {account} is the signed-in account, shown in bold.
// Button labels of the other apps (“Sign in with your browser”, “Sign in”) stay in English inside
// quotes, because that is what those apps show today.
// Tibetan needs a native speaker's review before it is final.
// ============================================

const en = {
  "handoff.yourAccount": "your Yigly account",
  "handoff.otherAccount": "Use a different account",

  "handoff.desktop.openFromApp": "Open this page from Yigly Desktop: click “Sign in with your browser” in the app.",
  "handoff.desktop.signInFirst": "Sign in to use Yigly in every app on this computer.",
  "handoff.desktop.sending": "Signing you in to Yigly Desktop… You can close this tab when it says you’re signed in.",
  "handoff.desktop.confirm": "Sign in to Yigly Desktop on this computer as {account}?",
  "handoff.desktop.onlyIf": "Only continue if you just clicked “Sign in with your browser” in the Yigly Desktop app.",
  "handoff.desktop.failed": "That didn’t work. Try again, or start again from Yigly Desktop.",
  "handoff.desktop.button": "Sign in to Yigly Desktop",

  "handoff.ext.openFromExt": "Open this page from the Yigly browser extension: click “Sign in” in the extension.",
  "handoff.ext.signInFirst": "Sign in to use Yigly in your browser.",
  "handoff.ext.looking": "Looking for the Yigly extension…",
  "handoff.ext.missing": "The Yigly extension is not waiting for a sign-in. Click “Sign in” in the extension again, and use the tab it opens.",
  "handoff.ext.sending": "Signing you in to the Yigly extension…",
  "handoff.ext.done": "Signed in. You can close this tab.",
  "handoff.ext.confirm": "Sign in to the Yigly browser extension as {account}?",
  "handoff.ext.onlyIf": "Only continue if you just clicked “Sign in” in the Yigly extension.",
  "handoff.ext.refused": "The extension refused this sign-in. Start again from the extension.",
  "handoff.ext.failed": "That didn’t work. Try again, or start again from the extension.",
  "handoff.ext.button": "Sign in to the Yigly extension",
};

const bo: Record<keyof typeof en, string> = {
  "handoff.yourAccount": "ཁྱེད་ཀྱི་ Yigly ཐོ་ཁོངས།",
  "handoff.otherAccount": "ཐོ་ཁོངས་གཞན་ཞིག་བེད་སྤྱོད།",

  "handoff.desktop.openFromApp": "Yigly Desktop ནས་ཤོག་ངོས་འདི་ཁ་ཕྱེ་རོགས། མཉེན་ཆས་ནང་ “ཁྱེད་ཀྱི་དྲ་བཤར་ཆས་ནས་ནང་འཛུལ།” ལ་མནན།",
  "handoff.desktop.signInFirst": "གློག་ཀླད་འདིའི་མཉེན་ཆས་ཚང་མའི་ནང་ Yigly བེད་སྤྱོད་པར་ནང་འཛུལ་གནང་།",
  "handoff.desktop.sending": "Yigly Desktop ལ་ནང་འཛུལ་བྱེད་བཞིན་པ། ནང་འཛུལ་ཟིན་ཞེས་མཐོང་རྗེས་ཤོག་བྱང་འདི་ཁ་རྒྱག་ཆོག",
  "handoff.desktop.confirm": "གློག་ཀླད་འདིའི་ Yigly Desktop ལ་ {account} ཐོག་ནས་ནང་འཛུལ་བྱེད་དམ།",
  "handoff.desktop.onlyIf": "Yigly Desktop ནང་ “ཁྱེད་ཀྱི་དྲ་བཤར་ཆས་ནས་ནང་འཛུལ།” ལ་ད་ལྟ་མནན་པ་ཡིན་ན་མ་གཏོགས་མུ་མཐུད་མ་གནང་།",
  "handoff.desktop.failed": "འགྲུབ་མ་སོང་། ཡང་བསྐྱར་ཚོད་ལྟ་གནང་། ཡང་ན་ Yigly Desktop ནས་བསྐྱར་དུ་འགོ་འཛུགས།",
  "handoff.desktop.button": "Yigly Desktop ལ་ནང་འཛུལ།",

  "handoff.ext.openFromExt": "Yigly དྲ་བཤར་ཆས་ཀྱི་ཁ་སྣོན་ནས་ཤོག་ངོས་འདི་ཁ་ཕྱེ་རོགས། ཁ་སྣོན་ནང་ “ནང་འཛུལ།” ལ་མནན།",
  "handoff.ext.signInFirst": "དྲ་བཤར་ཆས་ནང་ Yigly བེད་སྤྱོད་པར་ནང་འཛུལ་གནང་།",
  "handoff.ext.looking": "Yigly ཁ་སྣོན་འཚོལ་བཞིན་པ།",
  "handoff.ext.missing": "Yigly ཁ་སྣོན་གྱིས་ནང་འཛུལ་ལ་སྒུག་མེད། ཁ་སྣོན་ནང་ “ནང་འཛུལ།” ལ་ཡང་བསྐྱར་མནན་ནས་དེས་ཁ་ཕྱེ་བའི་ཤོག་བྱང་བེད་སྤྱོད་གནང་།",
  "handoff.ext.sending": "Yigly ཁ་སྣོན་ལ་ནང་འཛུལ་བྱེད་བཞིན་པ།",
  "handoff.ext.done": "ནང་འཛུལ་ཟིན། ཤོག་བྱང་འདི་ཁ་རྒྱག་ཆོག",
  "handoff.ext.confirm": "Yigly དྲ་བཤར་ཆས་ཁ་སྣོན་ལ་ {account} ཐོག་ནས་ནང་འཛུལ་བྱེད་དམ།",
  "handoff.ext.onlyIf": "Yigly ཁ་སྣོན་ནང་ “ནང་འཛུལ།” ལ་ད་ལྟ་མནན་པ་ཡིན་ན་མ་གཏོགས་མུ་མཐུད་མ་གནང་།",
  "handoff.ext.refused": "ཁ་སྣོན་གྱིས་ནང་འཛུལ་འདི་ངོས་ལེན་མ་བྱས། ཁ་སྣོན་ནས་བསྐྱར་དུ་འགོ་འཛུགས།",
  "handoff.ext.failed": "འགྲུབ་མ་སོང་། ཡང་བསྐྱར་ཚོད་ལྟ་གནང་། ཡང་ན་ཁ་སྣོན་ནས་བསྐྱར་དུ་འགོ་འཛུགས།",
  "handoff.ext.button": "Yigly ཁ་སྣོན་ལ་ནང་འཛུལ།",
};

export const handoffMessages = { en, bo };
