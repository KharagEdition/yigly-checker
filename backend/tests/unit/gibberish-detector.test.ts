import { detectGibberish } from '../../src/utils/gibberish-detector';

// Invented texts shaped like real informal messages (typos, numbered lines, short questions).
const ISSUE_LIST = [
  'in screenshot 2-4:',
  'we have a problem with the apply all buton and how it apllies the fixs.',
  'issue 1: it apply one fix at a time but when we know every fix why not diretcly do all at once whn we click aply all.',
  'issue 2: it also dont keep the formating, liek bullet points get turned in to paragrphs.',
  'issue 3:',
  'whe i clik undo it dont show what was undone and the sugestions are gone.',
  'issue 4: when i add a word to the dictonary it should say words xyz was added with an undo option.',
  'issue 5:',
  'it shows 1/1000 words, does this mean we can only add 1000? why not more? just a question.',
  'issue 6: ok?',
].join('\n');

const LONG_TEXT = (ISSUE_LIST + '\n\n').repeat(12).slice(0, 4990);

describe('detectGibberish', () => {
  it.each([
    ['too short', 'ab'],
    ['one letter repeated', 'aaaaaa'],
    ['one symbol repeated', '!!!!!!!'],
    ['keyboard row', 'qwerty'],
    ['keyboard row, long', 'qwertyuiop'],
    ['home row', 'asdfghjkl'],
    ['bottom row', 'zxcvbnm'],
    ['home row repeated', 'asdf asdf asdf asdf'],
    ['digits and symbols', '12345 !!!'],
    ['digits only', '12345 67890'],
    ['alphabet run', 'abcdefg'],
    ['alphabet run, short', 'xyz'],
    ['random letters', 'asdkjh qwpoei zxmnbv'],
    ['random letters 2', 'xkqzt vbnmr lkjhg pqwz'],
    ['one random word', 'zxmnbv'],
    ['no vowels', 'hmmmm bcdfgh'],
    ['repeated letters in words', 'jjjjjjjj kkkkkkk llllllll'],
    ['mash with line breaks', 'sdfgsdfg\r\nhjklhjkl\r\nfghjfghj'],
    ['punctuation only', '?!?! ... ;;; ---'],
  ])('flags %s', (_name, text) => {
    expect(detectGibberish(text)).toBe(true);
  });

  it.each([
    ['grammar error', 'She go to school every day.'],
    ['long clusters', 'The strengths of this approach are clear.'],
    ['rhythm', 'Eight months later, the rhythms returned.'],
    ['tch / nch', 'I watched the match at lunch.'],
    ['acronyms', 'NASA and the FBI said so.'],
    ['Tibetan', 'བཀྲ་ཤིས་བདེ་ལེགས།'],
    ['Tibetan inside English', 'Hello བཀྲ་ཤིས་བདེ་ལེགས། world'],
    ['rsts', 'Their worst fears were realised.'],
    // Regression: one "xyz" in a long real message rejected all of it (UNINTELLIGIBLE_INPUT).
    ['numbered issue list with typos and "xyz"', ISSUE_LIST],
    ['same list with CRLF line breaks', ISSUE_LIST.replace(/\n/g, '\r\n')],
    ['near 5000 characters', LONG_TEXT],
    ['mentions abcd', 'pick one of the options abcd, i think the anser is c.'],
    ['mentions qwerty', 'my new qwerty keybord is realy nice to type on.'],
    ['order number', 'my order 123456789 has not arived yet, can you chek?'],
    ['placeholder text', 'replace xyz with the real name befor sending pls'],
    ['heavy typos', 'teh meetng is tmrw at 3pm pls dont be late, we need to dicsus the budjet'],
    ['very heavy typos', 'i realy dont undrestand wht u mean, can u explane agin plz'],
    ['short questions on lines', 'why?\nhow?\nok?\nwhen?\n1.\n2.\n3.'],
    ['duplicated words after half-applied fixes', 'we we need to to fix fix this this before before friday'],
    ['broken spacing', 'we  have    issue  with   yigly  apply all   and  also how it   appy the fixes'],
    ['words glued together mid-edit', 'we have issue withyigly applyall and alsohow it appy thefixes'],
    ['informal stretched words', 'that was soooo good, thanks a lot!!!'],
    ['URL in text', 'see https://example.com/docs/page for the detials'],
    ['few Tibetan words with typos', 'pls chek this བཀྲ་ཤིས་ and tel me if its rite'],
    ['mostly numbers with words', 'Totals: 12, 15, 18 and 21 items in rows 3-5.'],
    ['Chinese', '这是一个测试句子。'],
    ['Hindi', 'यह एक परीक्षण वाक्य है।'],
  ])('accepts %s', (_name, text) => {
    expect(detectGibberish(text)).toBe(false);
  });
});
