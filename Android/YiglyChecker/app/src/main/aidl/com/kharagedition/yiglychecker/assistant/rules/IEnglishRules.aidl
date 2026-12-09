// The English rules (Harper) in their own process: HarperService.kt serves it, RemoteHarper.kt calls it.
package com.kharagedition.yiglychecker.assistant.rules;

interface IEnglishRules {
    /**
     * Harper's lints of each input as JSON (null for an input Harper failed on), or null when Harper is
     * unavailable or does not have the Himalayan word list yet. himalayan: the fixed word list, sent
     * once per connection (null afterwards); user: the personal dictionary in Harper's form.
     */
    String[] lint(in String[] inputs, in String[] himalayan, in String[] user);
}
